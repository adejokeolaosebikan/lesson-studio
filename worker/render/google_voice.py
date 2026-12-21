"""Google Cloud narration. Keep word starts on the same sample clock as the exported audio."""
import base64
import io
import logging
import subprocess
import wave
from xml.sax.saxutils import escape

import imageio_ffmpeg

from .config import DEFAULT_VOICE
from .kokoro_voice import speed_of

URL = "https://texttospeech.googleapis.com/v1beta1/text:synthesize"
RATE = 24000


def chunks(text):
    """The SSML limit includes the tags and escaped characters, in UTF-8 bytes."""
    tokens = text.split()
    while tokens:
        parts = []
        size = len("<speak></speak>")
        boundary = 0
        for i, word in enumerate(tokens):
            part = (f' <mark name="w{i}"/>' if i else "") + escape(word)
            size += len(part.encode())
            if size > 5000:
                break
            parts.append(part)
            if word.endswith((".", "!", "?")):
                boundary = i + 1
        if not parts:
            raise ValueError("Word exceeds Google's input limit")
        count = boundary if len(parts) < len(tokens) and boundary else len(parts)
        yield tokens[:count], "<speak>" + "".join(parts[:count]) + "</speak>"
        tokens = tokens[count:]


def synthesize(session, text, rate):
    samples = bytearray()
    words = []
    for tokens, ssml in chunks(text):
        response = session.post(URL, timeout=30, json={
            "input": {"ssml": ssml},
            "voice": {"name": DEFAULT_VOICE.removeprefix("google:"), "languageCode": "en-US"},
            "audioConfig": {"audioEncoding": "LINEAR16", "sampleRateHertz": RATE, "speakingRate": speed_of(rate)},
            "enableTimePointing": ["SSML_MARK"],
        })
        response.raise_for_status()
        result = response.json()
        with wave.open(io.BytesIO(base64.b64decode(result["audioContent"], validate=True))) as wav:
            if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (1, 2, RATE):
                raise ValueError("Unexpected Google audio format")
            pcm = wav.readframes(wav.getnframes())
        offset = len(samples) / (2 * RATE)
        marks = {m["markName"]: float(m["timeSeconds"]) for m in result.get("timepoints", [])}
        starts = [0.] + [marks[f"w{i}"] for i in range(1, len(tokens))]
        ends = starts[1:] + [len(pcm) / (2 * RATE)]
        for token, start, end in zip(tokens, starts, ends, strict=True):
            if not start < end:
                raise ValueError("Invalid Google word timing")
            words.append({"w": token, "t": offset + start, "d": end - start})
        samples.extend(pcm)
    return samples, words


def speak(text, rate, path):
    try:
        import google.auth
        from google.auth.transport.requests import AuthorizedSession

        credentials, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
        with AuthorizedSession(credentials) as session:
            samples, words = synthesize(session, text, rate)
    except Exception as exc:
        # Never log a provider response, script, credential or project identifier.
        status = getattr(getattr(exc, "response", None), "status_code", None)
        logging.warning("Google narration unavailable (%s, HTTP %s). Trying Kokoro.", type(exc).__name__, status)
        raise RuntimeError("Google narration unavailable") from exc
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-v", "error", "-f", "s16le", "-ar", str(RATE),
                    "-ac", "1", "-i", "-", "-codec:a", "libmp3lame", "-b:a", "96k", path],
                   input=samples, check=True)
    return words

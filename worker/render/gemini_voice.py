"""Google's Gemini voices (Fola, Varo): a second voice engine next to edge-tts.

Why it is built this way (all measured, see the pull request):
- Gemini returns only audio: no word timings. So each SENTENCE is spoken on its own request; its exact length is then known,
  and the words inside it are spread over that length by letter count. Card reveals work by sentence, so they stay exact;
  caption highlighting inside a sentence is approximate.
- Not every Gemini voice keeps its tone from one sentence to the next. Fola and Varo were checked by ear; Sulafat and Bodi drifted
  and are not offered.
- Google limits how fast requests may arrive ("429 too many requests"), so a refused request waits and tries again.
"""
from __future__ import annotations

import base64
import io
import json
import os
import re
import subprocess
import time
import wave
import urllib.error
import urllib.request

import imageio_ffmpeg

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

PREFIX = "gemini:"
MODEL = "gemini-3.8-flash-tts"
ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
SENTENCE_GAP = 0.4  # seconds of quiet between sentences (more than the caption splitter's 0.35, so captions break there)

# The voices that held their tone from sentence to sentence when listened to. Name -> the voice of the same gender used if
# Google fails (no key, daily limit, outage), so the video is still made (a video never mixes voices). Fola's backup is Heart,
# the free voice the team picked; the offered picker lists only Fola, Varo stays usable if a lesson ever names it.
VOICES = {
    "Fola": "kokoro:af_heart",
    "Varo": "en-US-AndrewNeural",
}


def is_gemini(voice: str) -> bool:
    return voice.startswith(PREFIX)


def voice_name(voice: str) -> str:
    return voice[len(PREFIX):]


def split_sentences(text: str) -> list[str]:
    return [s for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s]


def word_timings(sentences: list[str], lengths: list[float], gap: float = SENTENCE_GAP) -> list[dict]:
    """[{t, d, w}] for every spoken word. Sentence k starts after the lengths and gaps before it; inside it the words share its
    length in proportion to their letters (a long word takes longer to say). Punctuation is dropped, like edge-tts does."""
    out: list[dict] = []
    t0 = 0.0
    for sentence, length in zip(sentences, lengths):
        words = [w for w in (x.strip(".,;:!?\"'()[]") for x in sentence.split()) if w]
        weights = [max(1, len(w)) for w in words]
        total = sum(weights) or 1
        t = t0
        for w, wt in zip(words, weights):
            d = length * wt / total
            out.append({"t": round(t, 3), "d": round(d, 3), "w": w})
            t += d
        t0 += length + gap
    return out


def _tempo(rate: str) -> float:
    """'-10%' -> 0.9. Gemini has no speed setting, so the pace is applied to the finished audio (pitch unchanged)."""
    m = re.fullmatch(r"([+-]\d+)%", rate.strip())
    return 1 + int(m.group(1)) / 100 if m else 1.0


def _request(text: str, name: str, key: str, tries: int = 6) -> bytes:
    """Speaks one piece of text; returns 24 kHz mono 16-bit PCM bytes. Waits and retries when Google says slow down."""
    body = {"contents": [{"parts": [{"text": text}]}], "generationConfig": {
        "responseModalities": ["AUDIO"],
        "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": name}}}}}
    req = urllib.request.Request(ENDPOINT.format(model=MODEL), data=json.dumps(body).encode(),
                                 headers={"x-goog-api-key": key, "Content-Type": "application/json"})
    last: Exception | None = None
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                d = json.load(r)
            data = d["candidates"][0]["content"]["parts"][0]["inlineData"]["data"]
            with wave.open(io.BytesIO(base64.b64decode(data))) as w:
                if w.getframerate() != 24000 or w.getnchannels() != 1:
                    raise RuntimeError("Gemini sent audio in an unexpected format")
                return w.readframes(w.getnframes())
        except urllib.error.HTTPError as e:
            last = RuntimeError(f"Gemini said HTTP {e.code}")  # never include the request: it carries the key
            if e.code == 429:
                try:
                    said = e.read().decode("utf-8", "replace")
                except Exception:
                    said = ""
                if "per_day" in said:  # the daily allowance is used up: waiting minutes won't help, so move to the backup voice now
                    raise RuntimeError("Gemini's daily limit for this voice is used up") from None
            if e.code not in (429, 500, 503):
                break
        except (urllib.error.URLError, TimeoutError, KeyError, IndexError, wave.Error, RuntimeError) as e:
            last = RuntimeError(f"Gemini request failed: {type(e).__name__}")
        time.sleep(min(60, 5 * (attempt + 1) ** 2 / 2))
    raise RuntimeError(str(last))


def speak(text: str, voice: str, rate: str, path: str, key: str) -> list[dict]:
    """Records `text` to `path` (mp3, like the other engine) and returns its word timings."""
    sentences = split_sentences(text)
    pcm, lengths, silence = bytearray(), [], b"\x00\x00" * int(24000 * SENTENCE_GAP)
    for i, s in enumerate(sentences):
        chunk = _request(s, voice_name(voice), key)
        lengths.append(len(chunk) / 2 / 24000)
        pcm += chunk
        if i < len(sentences) - 1:
            pcm += silence
    tempo = _tempo(rate)
    if tempo != 1.0:
        lengths = [x / tempo for x in lengths]
    cmd = [FFMPEG, "-y", "-loglevel", "error", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", "-"]
    if tempo != 1.0:
        cmd += ["-filter:a", f"atempo={tempo:.4f}"]
    cmd += ["-codec:a", "libmp3lame", "-b:a", "96k", path]
    subprocess.run(cmd, input=bytes(pcm), check=True)
    return word_timings(sentences, lengths, SENTENCE_GAP / tempo)


def api_key() -> str | None:
    """GEMINI_API_KEY from the environment (the cloud job) or ~/.lesson-studio/gemini.env (this PC). Never printed."""
    if os.environ.get("GEMINI_API_KEY"):
        return os.environ["GEMINI_API_KEY"].strip()
    path = os.path.join(os.path.expanduser("~"), ".lesson-studio", "gemini.env")
    try:
        for line in open(path, encoding="utf-8").read().splitlines():
            k, _, v = line.partition("=")
            if k.strip() == "GEMINI_API_KEY" and v.strip():
                return v.strip()
    except OSError:
        pass
    return None

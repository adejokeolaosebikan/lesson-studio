"""Kokoro: a free, open-source voice that runs inside the video maker (no outside service, no per-video fee).

Voice ids look like "kokoro:af_heart" (Heart, an American woman: picked by ear in a blind test). Kokoro reports when each word
starts and ends, so captions and card animations are exact, like the Microsoft voice.

Why it is loaded lazily: the model needs the `kokoro` package and PyTorch (about 1 GB), which are installed in the cloud image
but not on every PC. If they are missing, `speak` raises a RuntimeError and the video is made with the backup voice instead.
"""
from __future__ import annotations

import os
import re
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess

import imageio_ffmpeg

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

PREFIX = "kokoro:"
SAMPLE_RATE = 24000
# The Kokoro voices offered (id after the prefix). Name -> the Microsoft voice used if Kokoro can't run, same gender.
VOICES = {"af_heart": "en-US-EmmaMultilingualNeural"}

_pipeline = None


def is_kokoro(voice: str) -> bool:
    return voice.startswith(PREFIX)


def voice_name(voice: str) -> str:
    return voice[len(PREFIX):]


def speed_of(rate: str) -> float:
    """'-10%' -> 0.9, '+10%' -> 1.1: the same pace words the app uses for the other voices."""
    m = re.fullmatch(r"([+-]\d+)%", rate.strip())
    return round(1 + int(m.group(1)) / 100, 2) if m else 1.0


def _load():
    """The Kokoro model, loaded once per run (about 10 seconds the first time)."""
    global _pipeline
    if _pipeline is None:
        try:
            from kokoro import KPipeline  # imported here: heavy, and not installed everywhere
        except ImportError as e:
            raise RuntimeError("The Kokoro voice isn't installed here") from e
        try:
            _pipeline = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")
        except Exception as e:  # noqa: BLE001 - a missing model file or no disk space: report, don't crash the whole job
            raise RuntimeError(f"The Kokoro voice couldn't start: {type(e).__name__}") from e
    return _pipeline


def collect(chunks) -> tuple[list, list[dict]]:
    """Joins what Kokoro returns piece by piece. `chunks` yield objects with .audio (float samples) and .tokens (each with .text,
    .start_ts, .end_ts, in seconds from the start of that piece). Returns (list of audio pieces, [{t, d, w}] for each spoken word)."""
    pieces, words, offset = [], [], 0.0
    for c in chunks:
        audio = getattr(c, "audio", None)
        if audio is None:
            continue
        samples = audio.detach().cpu().numpy() if hasattr(audio, "detach") else audio
        pieces.append(samples)
        last_end = offset
        for t in getattr(c, "tokens", None) or []:
            raw = (getattr(t, "text", "") or "").strip()
            text = raw.strip(".,;:!?\"'()[]- ")
            if not text or not any(ch.isalnum() for ch in text):
                # Sentence punctuation goes back onto the word before it ("last" + "." -> "last."): the captions start a new line
                # after it. Kokoro leaves almost no gap between sentences, so without this they would run together.
                if words and raw and all(ch in ".,;:!?" for ch in raw):
                    words[-1]["w"] += raw[-1]
                continue
            start, end = getattr(t, "start_ts", None), getattr(t, "end_ts", None)
            start = offset + start if start is not None else last_end
            end = offset + end if end is not None else start + 0.15
            words.append({"t": round(start, 3), "d": round(max(0.05, end - start), 3), "w": text})
            last_end = end
        offset += len(samples) / SAMPLE_RATE
    return pieces, words


def speak(text: str, voice: str, rate: str, path: str) -> list[dict]:
    """Records `text` to `path` (mp3, like the other engines) and returns its word timings."""
    import numpy as np

    from . import direction

    speed = .9 * speed_of(rate)
    if os.environ.get("KOKORO_ONNX") == "1":
        from .onnx_voice import record
        with TemporaryDirectory() as tmp:
            wav = Path(tmp) / "voice.wav"
            words = record(text, voice_name(voice), speed, wav)
            subprocess.run([FFMPEG, "-y", "-v", "error", "-i", str(wav), "-b:a", "96k", path], check=True)
            return words

    pipe = _load()

    def take(tokens, pace):
        spoken = [direction.spoken_form(t) for t in tokens]
        pieces, marks = collect(pipe(" ".join(spoken), voice=voice_name(voice), speed=pace))
        if not pieces or not marks:
            raise RuntimeError("The Kokoro voice made no sound")
        # Fold an expanded pronunciation back into the original caption token.
        sizes = [len(t.split()) for t in spoken]
        if sum(sizes) == len(marks):
            grouped = []
            start = 0
            for token, size in zip(tokens, sizes):
                first, last = marks[start], marks[start+size-1]
                grouped.append(dict(w=token, t=first["t"], d=last["t"] + last["d"] - first["t"]))
                start += size
            marks = grouped
        return direction.inspect_take(np.concatenate(pieces), SAMPLE_RATE, marks, pace, speed)

    try:
        samples, _, words, _ = direction.direct(direction.sentences(text.split()), take, speed)
    except Exception as e:  # noqa: BLE001
        raise RuntimeError(f"The Kokoro voice failed: {type(e).__name__}") from e
    pcm = (np.clip(samples, -1, 1) * 32767).astype(np.int16).tobytes()
    subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-f", "s16le", "-ar", str(SAMPLE_RATE), "-ac", "1", "-i", "-",
                    "-codec:a", "libmp3lame", "-b:a", "96k", path], input=pcm, check=True)
    return words

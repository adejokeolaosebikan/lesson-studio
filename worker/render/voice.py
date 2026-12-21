"""Cache one local Kokoro take and its word times per slide or beat."""
from __future__ import annotations

import json
import os
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

import imageio_ffmpeg

from . import onnx_voice
from .config import local_voice

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


def speak(text: str, voice: str, rate: str, path: str) -> list[dict]:
    voice = local_voice(voice)
    meta = Path(path + ".json")
    key = dict(direction="1-v1", text=text, voice=voice, rate=rate)
    try:
        saved = json.loads(meta.read_text(encoding="utf-8"))
        if (isinstance(saved, dict) and saved.get("words") and os.path.getsize(path)
                and all(saved.get(k) == v for k, v in key.items())):
            return saved["words"]
    except (OSError, ValueError):
        pass

    # Invalidate before rewriting. A failed encode must never match a previous key.
    meta.unlink(missing_ok=True)
    speed = .9 * (1 + int(rate.removesuffix("%")) / 100)
    with TemporaryDirectory() as tmp:
        wav = Path(tmp) / "voice.wav"
        try:
            words = onnx_voice.record(text, voice.removeprefix("kokoro:"), speed, wav)
        except Exception as exc:
            raise RuntimeError(f"Kokoro could not generate {voice}: {exc}") from exc
        subprocess.run([FFMPEG, "-y", "-v", "error", "-i", str(wav), "-b:a", "96k", path], check=True)
    meta.write_text(json.dumps({**key, "words": words}), encoding="utf-8")
    return words


def duration(path: str) -> float:
    """Length of an audio or video file in seconds, read from ffmpeg's description of it."""
    if str(path).endswith(".mp3"):
        # MP3 container durations include encoder padding. FFmpeg strips it
        # on decode, so summing container durations drifts on every beat.
        pcm = subprocess.run([FFMPEG, "-v", "error", "-i", path, "-ac", "1", "-ar", "24000",
                              "-f", "s16le", "-"], check=True, capture_output=True).stdout
        return len(pcm) / 48000
    out = subprocess.run([FFMPEG, "-i", path], capture_output=True, text=True).stderr
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", out)
    if not m:
        raise RuntimeError(f"Couldn't read the length of {path}")
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))

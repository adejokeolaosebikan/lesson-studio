"""The narration: one audio file per slide, with the time of every word (needed for captions and for card reveals).

Three engines: voices starting "kokoro:" run locally (kokoro_voice.py); voices starting "gemini:" are Google's premium voices (gemini_voice.py, needs a key, falls back to the next voice without one); the rest use edge-tts, which talks to Microsoft's free read-aloud service. That is an unofficial service: fine for private testing,
but not something to build a public product on. Everything that touches it is in this file, so swapping in Azure Speech
later means rewriting `_speak` only.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import subprocess
import time
from collections.abc import Callable

import edge_tts
import imageio_ffmpeg

from . import gemini_voice, kokoro_voice


FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


async def _speak(text: str, voice: str, rate: str, path: str) -> list[dict]:
    """Records `text` to `path` (mp3). Returns [{t, d, w}]: start, length (seconds) and text of each spoken word."""
    words: list[dict] = []
    with open(path, "wb") as f:
        async for chunk in edge_tts.Communicate(text, voice, rate=rate, boundary="WordBoundary").stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                # The service reports times in units of 100 nanoseconds.
                words.append({"t": chunk["offset"] / 1e7, "d": chunk["duration"] / 1e7, "w": chunk["text"]})
    return words


def cached(text: str, voice: str, rate: str, path: str) -> list[dict] | None:
    """The word timings saved beside a recording of exactly this text, voice and rate, or None.

    Why: re-rendering after a small edit shouldn't re-record every slide. A recording is reused only if the text, voice and
    pace are identical, so a changed slide is always re-recorded."""
    try:
        with open(path + ".json", encoding="utf-8") as f:
            c = json.load(f)
        if c["text"] == text and c["voice"] == voice and c["rate"] == rate and os.path.getsize(path) > 0:
            return c["words"]
    except (OSError, ValueError, KeyError):
        pass
    return None


def speak_all(
    texts: list[str],
    voices: list[str],
    rate: str,
    paths: list[str],
    tries: int = 3,
    on_slide: Callable[[int, int], None] | None = None,
    own: dict[int, list[dict]] | None = None,
) -> tuple[str, list[list[dict]]]:
    """One voice for every slide. If it fails anywhere, ALL slides are redone with the next voice: a video never mixes voices.
    Slides in `own` (index -> word timings) already have the person's own recording at their path and are skipped.
    Returns the voice that worked and each slide's word timings."""
    own = own or {}
    last: Exception | None = None
    for v in voices:
        timings: list[list[dict]] = []
        try:
            for n, (text, path) in enumerate(zip(texts, paths)):
                if on_slide:
                    on_slide(n, len(texts))
                if n in own:
                    timings.append(own[n])
                    continue
                words = cached(text, v, rate, path)
                if words:
                    timings.append(words)
                    continue
                if kokoro_voice.is_kokoro(v):  # runs here, no outside service; if it can't, the next voice takes the whole video
                    words = kokoro_voice.speak(text, v, rate, path)
                    timings.append(words)
                    with open(path + ".json", "w", encoding="utf-8") as f:
                        json.dump({"text": text, "voice": v, "rate": rate, "words": words}, f)
                    continue
                if gemini_voice.is_gemini(v):  # Google's premium voice: no key or a refusal sends the whole video to the next voice
                    key = gemini_voice.api_key()
                    if not key:
                        raise RuntimeError("no Gemini key is set")
                    words = gemini_voice.speak(text, v, rate, path, key)
                    timings.append(words)
                    with open(path + ".json", "w", encoding="utf-8") as f:
                        json.dump({"text": text, "voice": v, "rate": rate, "words": words}, f)
                    continue
                for attempt in range(tries):
                    try:
                        words = asyncio.run(_speak(text, v, rate, path))
                        if os.path.getsize(path) > 0 and words:
                            timings.append(words)
                            with open(path + ".json", "w", encoding="utf-8") as f:
                                json.dump({"text": text, "voice": v, "rate": rate, "words": words}, f)
                            break
                    except Exception as e:  # the service sometimes drops a request; retry, then give up on this voice
                        last = e
                    time.sleep(1.5 * (attempt + 1))
                else:
                    raise RuntimeError(f"{v} failed: {last}")
            return v, timings
        except RuntimeError as e:
            last = e
    raise RuntimeError(f"No voice worked for the whole video: {last}")


def duration(path: str) -> float:
    """Length of an audio or video file in seconds, read from ffmpeg's description of it."""
    out = subprocess.run([FFMPEG, "-i", path], capture_output=True, text=True).stderr
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", out)
    if not m:
        raise RuntimeError(f"Couldn't read the length of {path}")
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))

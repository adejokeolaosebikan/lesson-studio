"""A person's own recording of a slide's voiceover, used instead of the AI voice for that slide.

What happens to a recording:
1. It is downloaded from the private `slide-voice` bucket (like slide pictures; see images.py).
2. ffmpeg normalizes the volume and trims audio-only takes. Webcam takes retain their original clock.
3. Word timings (needed for captions and for cards appearing as the narrator reaches them) are worked out from the slide's
   script: the pauses in the recording mark the sentence breaks, and inside a sentence the words share its time by letters.
   If the pauses don't tell a believable story (someone read it differently from the script), the whole recording is spread
   over the script by letters instead. Captions follow the script, so people are told to read it as written.
"""
from __future__ import annotations

import os
import re
import subprocess
import tempfile
from collections.abc import Callable

import imageio_ffmpeg

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

PREFIX = "/api/slide-voice/"
_PATH = re.compile(r"^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9_-]{4,40}\.(webm|ogg|mp3|m4a|wav|camera\.(?:mp4|webm))$")
RATE = 16000  # sample rate used for looking at pauses

Fetch = Callable[[str], bytes | None]


class VoiceError(ValueError):  # a ValueError, so the worker shows its message to the person as written
    pass


def recording_path(section: dict, n: int) -> str | None:
    """The storage path of slide n's own recording, or None when the slide has none. Raises for an address that isn't valid."""
    rec = section.get("recording")
    src = rec.get("src") if isinstance(rec, dict) else None
    if not isinstance(src, str) or not src:
        return None
    path = src[len(PREFIX):] if src.startswith(PREFIX) else ""
    if not _PATH.match(path):
        raise VoiceError(f"The recording on slide {n} has an address that isn't valid. Record it again, or remove it.")
    return path


def clean_up_recording(raw: bytes, ext: str, out_mp3: str, camera: bool = False) -> None:
    """Normalize to 24 kHz mono. Preserve silence for webcam synchronization."""
    trim = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15"
    chain = f"highpass=f=70,{trim},areverse,{trim},areverse,loudnorm=I=-19:TP=-1.5:LRA=11"
    if camera:  # Keep the audio and picture origins together, including leading silence.
        chain = "aresample=async=1:first_pts=0,highpass=f=70,loudnorm=I=-19:TP=-1.5:LRA=11"
    with tempfile.TemporaryDirectory() as d:
        src = os.path.join(d, "in." + ext)
        with open(src, "wb") as f:
            f.write(raw)
        r = subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-i", src, "-t", "181", "-vn", "-af", chain, "-ar", "24000", "-ac", "1",
                            "-codec:a", "libmp3lame", "-b:a", "96k", out_mp3], capture_output=True, text=True, timeout=60)
    if r.returncode != 0 or not os.path.exists(out_mp3) or os.path.getsize(out_mp3) < 1000:
        raise VoiceError("A recording couldn't be read. Record that slide again, or remove the recording.")


def _pcm(mp3: str):
    import numpy as np

    out = subprocess.run([FFMPEG, "-loglevel", "error", "-i", mp3, "-f", "s16le", "-ar", str(RATE), "-ac", "1", "-"],
                         capture_output=True).stdout
    return np.frombuffer(out, dtype=np.int16).astype(float) / 32768


def split_sentences(text: str) -> list[str]:
    return [s for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s]


def sentence_lengths(x, sentences: list[str], rate: int = RATE) -> list[float] | None:
    """Each sentence's length in seconds (the pause after it included, so they add up to the recording), found from the pauses in
    the audio `x`; None when the pauses don't tell a believable story. The (n-1) longest quiet gaps are taken as the sentence
    breaks, and each resulting length must be within half to double of what the letters in that sentence suggest."""
    import numpy as np

    n = len(sentences)
    total = len(x) / rate
    if n == 1:
        return [total]
    hop = int(rate * 0.01)
    frames = len(x) // hop
    if frames < 10:
        return None
    rms = np.sqrt((x[: frames * hop].reshape(frames, hop) ** 2).mean(axis=1))
    quiet = rms < max(0.004, 0.06 * np.percentile(rms, 95))
    gaps, i = [], 0  # (length, middle) of each quiet stretch of 0.15 s or more that doesn't touch the start or end
    while i < frames:
        if quiet[i]:
            j = i
            while j < frames and quiet[j]:
                j += 1
            if j - i >= 15 and i > 0 and j < frames:
                gaps.append(((j - i) * 0.01, (i + j) / 2 * 0.01))
            i = j
        else:
            i += 1
    if len(gaps) < n - 1:
        return None
    cuts = sorted(m for _, m in sorted(gaps, reverse=True)[: n - 1])
    letters = [max(1, sum(c.isalpha() for c in s)) for s in sentences]
    bounds = [0.0] + cuts + [total]
    lengths = [b - a for a, b in zip(bounds, bounds[1:])]
    for got, want in zip(lengths, letters):
        expected = total * want / sum(letters)
        if not 0.5 * expected <= got <= 2.0 * expected:
            return None
    return lengths


def word_timings(sentences: list[str], lengths: list[float], speech_share: float = 0.88) -> list[dict]:
    """[{t, d, w}] for each word. Inside a sentence the words share its spoken part (the rest is the pause after it) by letters.
    Punctuation is left off the words, like the AI voice's timings."""
    out: list[dict] = []
    t0 = 0.0
    for sentence, length in zip(sentences, lengths):
        words = [w for w in (x.strip(".,;:!?\"'()[]") for x in sentence.split()) if w]
        weights = [max(1, len(w)) for w in words]
        total = sum(weights) or 1
        t = t0
        for w, wt in zip(words, weights):
            d = length * speech_share * wt / total
            out.append({"t": round(t, 3), "d": round(d, 3), "w": w})
            t += d
        t0 += length
    return out


def timings_for(mp3: str, narration: str) -> list[dict]:
    """Word timings for a cleaned-up recording of `narration`."""
    import numpy as np

    sentences = split_sentences(narration)
    x = _pcm(mp3)

    # Preserve silence in the track but exclude it from the caption clock.
    active = np.flatnonzero(np.abs(x) > max(.004, np.max(np.abs(x), initial=0) * .04))
    if not sentences or not len(active):
        raise VoiceError("A recording has no sound in it. Record that slide again.")
    offset = float(active[0]) / RATE
    x = x[active[0]:active[-1] + 1]
    total = len(x) / RATE
    lengths = sentence_lengths(x, sentences)
    if lengths is None:
        letters = [max(1, sum(c.isalpha() for c in s)) for s in sentences]
        lengths = [total * n / sum(letters) for n in letters]
    # A cut falls in the middle of a pause. Locate speech on each side
    # instead of highlighting the next word halfway through that pause.
    words = []
    start = 0
    for sentence, length in zip(sentences, lengths, strict=True):
        stop = start + round(length * RATE)
        part = x[start:stop]
        audible = np.flatnonzero(np.abs(part) > max(.004, np.max(np.abs(part), initial=0) * .04))
        first, last = (int(audible[0]), int(audible[-1]) + 1) if len(audible) else (0, len(part))
        onset = offset + (start + first) / RATE
        for word in word_timings([sentence], [(last - first) / RATE], speech_share=1):
            words.append({**word, "t": word["t"] + onset})
        start = stop
    return words


def prepare(sections: list[dict], fetch: Fetch, mp3s: list[str], cameras: dict[int, tuple[bytes, float]] | None = None) -> dict[int, list[dict]]:
    """For every slide that has its own recording: download it, clean it up into that slide's mp3 path, and work out the word
    timings. Returns {slide index (0-based): word timings}. Slides without a recording are left for the AI voice."""
    done: dict[int, list[dict]] = {}
    for i, section in enumerate(sections):
        path = recording_path(section, i + 1)
        if path is None:
            continue
        raw = fetch(path)
        if not raw:
            raise VoiceError(f"The recording on slide {i + 1} couldn't be loaded. Record it again, or remove it, then make the video.")
        for stale in (mp3s[i] + ".json",):  # an earlier AI recording of this slide must never be reused in its place
            try:
                os.remove(stale)
            except FileNotFoundError:
                pass
        camera = ".camera." in path
        clean_up_recording(raw, path.rsplit(".", 1)[1], mp3s[i], camera)
        if camera and cameras is not None:
            length = len(_pcm(mp3s[i])) / RATE
            if length > 180.5:
                raise VoiceError(f"The webcam take on slide {i + 1} is over three minutes.")
            cameras[i] = raw, length
        done[i] = timings_for(mp3s[i], section.get("narration") or "")
    return done

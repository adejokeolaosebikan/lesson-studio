"""Beats: a scene slide's voiceover as sentences, each introducing one card.

The web app only keeps beats while they add up to the narration, but the worker checks again: a job can come from an older
app version or a hand-edited plan, and a wrong beat would put a card at the wrong moment. Anything that doesn't check out
returns None and the slide is timed the old way, from key words in the finished audio.
"""
from __future__ import annotations

import re
import subprocess

import imageio_ffmpeg

from .states import CARD_DESIGNS, scene_timing

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

# A short breath between beats so sentences recorded separately don't run together.
GAP = 0.12
# A card starts this long after its sentence starts, so the eye is already on the slide when the first word lands.
LAG = 0.1


def _squash(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def usable(section: dict, index: int) -> list[dict] | None:
    """The slide's beats as [{say, show}] if they can be trusted, else None. `show` becomes the 0-based card number."""
    beats = section.get("beats")
    cards = section.get("cards") or []
    # Slide 0 is the cover, which never builds up; the states code makes the same choice.
    if index == 0 or not scene_timing(section) or section.get("design") not in CARD_DESIGNS or not cards:
        return None
    if not isinstance(beats, list) or not beats:
        return None
    out: list[dict] = []
    last = 0
    for b in beats:
        if not isinstance(b, dict) or not isinstance(b.get("say"), str) or not _squash(b["say"]):
            return None
        show = b.get("show")
        if show is None:
            out.append({"say": _squash(b["say"]), "show": None})
            continue
        if isinstance(show, bool) or not isinstance(show, int) or show <= last or show > len(cards):
            return None
        last = show
        out.append({"say": _squash(b["say"]), "show": show - 1})
    if last != len(cards) or sum(1 for b in out if b["show"] is not None) != len(cards):
        return None
    if _squash(" ".join(b["say"] for b in out)) != _squash(section.get("narration", "")):
        return None
    return out


def starts_of(durations: list[float]) -> list[float]:
    """Where each beat begins in the joined audio: after every earlier clip and the breath that follows it."""
    starts, t = [], 0.0
    for d in durations:
        starts.append(t)
        t += d + GAP
    return starts


def merge_words(words_per_beat: list[list[dict]], starts: list[float]) -> list[dict]:
    """All the beats' word timings on one clock (seconds from the start of the joined audio)."""
    return [{**w, "t": w["t"] + s} for words, s in zip(words_per_beat, starts, strict=True) for w in words]


def card_times(beats: list[dict], starts: list[float]) -> dict[int, float]:
    """card number (0-based) -> when its sentence starts in the joined audio."""
    return {b["show"]: s for b, s in zip(beats, starts, strict=True) if b["show"] is not None}


def card_times_from_words(beats: list[dict], words: list[dict]) -> dict[int, float] | None:
    """card number (0-based) -> when its sentence starts, for a slide recorded in one take.

    None if the voice's words don't line up with the beats' words (a backup voice may split them differently); the slide is
    then timed from key words instead."""
    counts = [sum(1 for w in b["say"].split() if w.strip(".,;:!?\"'()[]")) for b in beats]
    if sum(counts) != len(words):
        return None
    out, at = {}, 0
    for b, n in zip(beats, counts):
        if b["show"] is not None and n:
            out[b["show"]] = words[at]["t"]
        at += n
    return out


def join(clips: list[str], out_path: str) -> None:
    """One audio file from the beat clips, with a breath of silence after each but the last."""
    if len(clips) == 1:
        inputs = ["-i", clips[0]]
        graph = "[0:a]anull[a]"
    else:
        inputs = [x for c in clips for x in ("-i", c)]
        padded = "".join(f"[{i}:a]apad=pad_dur={GAP}[p{i}];" for i in range(len(clips) - 1))
        parts = "".join(f"[p{i}]" for i in range(len(clips) - 1)) + f"[{len(clips) - 1}:a]"
        graph = f"{padded}{parts}concat=n={len(clips)}:v=0:a=1[a]"
    subprocess.run([FFMPEG, "-y", "-loglevel", "error", *inputs, "-filter_complex", graph, "-map", "[a]",
                    "-c:a", "libmp3lame", "-b:a", "128k", out_path], check=True)

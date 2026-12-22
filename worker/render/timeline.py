"""When everything happens in the video: each slide's start and end, when each card appears, and the captions.

Pure arithmetic over the voice's word timings, so it can be tested without any audio. Ported from render_v2.py.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from .beats import LAG as BEAT_LAG
from .config import FADE, LEAD, OUTRO, PAUSE, PRE
from .states import Entry
from .motion import Animation


def norm(w: str) -> str:
    return re.sub(r"[^a-z0-9]", "", w.lower())


def reveal_times(reveals: list[dict], words: list[dict], voice_start: float, voice_len: float,
                 beat_times: dict[int, float] | None = None) -> list[float]:
    """When each picture appears: when the voice first says one of its key words, in order, never too close together.

    `beat_times` (card number -> seconds into the voice) says exactly when each card's sentence starts. Where it has a card,
    that moment is used and no word is guessed."""
    times: list[float] = []
    cursor = 0.0
    match_from = 0
    n = len(reveals)
    for k, r in enumerate(reveals):
        if r.get("start"):
            times.append(0.0)
            continue
        if "after" in r:  # a step of an animation: a fixed moment after the one before it
            times.append(times[-1] + r["after"])
            continue
        if beat_times is not None and r.get("card") in beat_times:
            hit = beat_times[r["card"]] + BEAT_LAG
            hit = max(hit, cursor + 0.5 if times else 0)
            if times:
                hit = max(hit, times[-1] + 0.05 - voice_start)
            cursor = hit
            times.append(voice_start + hit)
            continue
        keys = {norm(w) for w in r.get("words", []) if norm(w)}
        match = next((i for i in range(match_from, len(words))
                      if words[i]["t"] >= cursor and norm(words[i]["w"]) in keys), None)
        # A card the voice only mentions AFTER the next card's word (or never) must not hold that next card back:
        # it appears just before the next card instead of waiting for a word that comes too late.
        overtaken_by = None
        later = next((x for x in reveals[k + 1:] if "after" not in x and x.get("words")), None)
        if match is not None and later is not None:
            nkeys = {norm(w) for w in later["words"] if norm(w)}
            nxt = next((i for i in range(match_from, len(words))
                        if words[i]["t"] >= cursor and norm(words[i]["w"]) in nkeys), None)
            if nxt is not None and words[nxt]["t"] < words[match]["t"]:
                match = None
                overtaken_by = words[nxt]["t"]
        if match is not None:
            match_from = match + 1
            hit = words[match]["t"]
        elif overtaken_by is not None:
            hit = overtaken_by - 0.7
        else:  # the voice never said any of them: spread evenly through the slide instead
            hit = voice_len * k / max(1, n)
        lead = 0.3 if r.get("cut") else 0.15  # a moving card must be in place as the word lands, not start moving then
        hit = max(hit - lead, cursor + 0.5 if times else 0)
        # never earlier than the animation before it has finished (a card typed slowly can still be going)
        if r.get("first"):
            hit = min(hit, 0.6)  # a scene's first card must not leave the slide empty while the voice talks
        if times:
            hit = max(hit, times[-1] + 0.05 - voice_start)
        cursor = hit
        times.append(voice_start + hit)
    return times


def phrases(words: list[dict], max_words: int = 7) -> list[list[dict]]:
    """Short caption lines: break at punctuation, long gaps, or every few words."""
    out: list[list[dict]] = []
    cur: list[dict] = []
    for i, w in enumerate(words):
        cur.append(w)
        nxt = words[i + 1] if i + 1 < len(words) else None
        gap = (nxt["t"] - (w["t"] + w["d"])) if nxt else 1
        if len(cur) >= max_words or re.search(r"[.!?,:;]$", w["w"]) or gap > 0.35 or nxt is None:
            out.append(cur)
            cur = []
    return out


@dataclass
class SlideTiming:
    start: float            # the slide begins
    voice_start: float      # its voice begins
    end: float              # the voice and the pause after it have finished
    camera_end: float       # the slow camera push runs a little past the end, through the crossfade
    state_times: list[float]  # when each of its pictures appears
    camera_dir: int         # -1 or 1: which way the camera drifts, alternating slide to slide
    cuts: list[bool]        # per picture: True = switch to it with a hard cut (a step of an animation), not a crossfade
    focus_cards: list[tuple[int, float]] = field(default_factory=list)  # (card number, when it starts arriving): where the camera goes
    focus_boxes: dict[int, tuple[float, float, float, float]] = field(default_factory=dict)  # card number -> its box on the slide (0..1), read by the photographer
    layers: list = field(default_factory=list)  # a layered scene slide: each card's transparent picture (see layers.py)
    layer_times: list[float] = field(default_factory=list)  # ...and when each one starts arriving
    push: float = 3.5
    shake: float = 0
    ease: str = "smooth"
    focusX: float | None = None
    focusY: float | None = None
    animation: Animation | None = None
    waveform: list[int] | None = None
    presenter: bool = False


@dataclass
class Caption:
    words: list[dict]
    start: float
    end: float
    base: float             # the slide's voice start; word times are relative to it


@dataclass
class Timeline:
    slides: list[SlideTiming]
    voice_starts: list[float]
    outro_start: float
    total: float
    captions: list[Caption]
    walkthrough_end: bool = False


def layer_times(cards: int, beat_times: dict[int, float] | None, voice_start: float, voice_len: float) -> list[float]:
    """When each card of a layered slide starts arriving: its sentence's start plus a short lag. Without beat times (which
    can't normally happen for a layered slide) the cards are spread evenly through the voice."""
    out: list[float] = []
    for k in range(cards):
        at = beat_times[k] + BEAT_LAG if beat_times and k in beat_times else voice_len * (k + 1) / (cards + 1)
        at = min(at, voice_len - 0.4)  # never so late that the card is still arriving as the slide ends
        if out:
            at = max(at, out[-1] - voice_start + 0.05)
        out.append(voice_start + max(0.0, at))
    return out


def build_timeline(entries: list[Entry], durations: list[float], timings: list[list[dict]],
                   beats: list[dict[int, float] | None] | None = None) -> Timeline:
    """`durations[i]` is slide i's voice length in seconds; `timings[i]` its word timings (t, d, w).
    `beats[i]`, when the slide was recorded beat by beat, maps card number -> when its sentence starts."""
    slides: list[SlideTiming] = []
    voice_starts: list[float] = []
    captions: list[Caption] = []
    t = 0.0
    for i, entry in enumerate(entries):
        a = durations[i]
        lead = PRE if i == 0 else LEAD
        start, vstart = t, t + lead
        end = vstart + a + PAUSE
        # Late keywords or short narration can otherwise leave cards hidden at the cut.
        raw = reveal_times(entry.reveals, timings[i], vstart, a, beats[i] if beats else None)
        # Only the pictures the voice triggers are pulled in; the quick steps of an animation just follow their trigger.
        anchors = [j for j, r in enumerate(entry.reveals) if j > 0 and "after" not in r]
        spacing = min(0.5, a / max(1, len(anchors)))
        times = list(raw)
        times[0] = start
        for idx, j in enumerate(anchors):
            shift = min(raw[j], vstart + a - (len(anchors) - idx - 1) * spacing) - raw[j]
            m = j
            while m < len(raw) and (m == j or "after" in entry.reveals[m]):
                times[m] = raw[m] + shift
                m += 1
        slide = SlideTiming(start, vstart, end, end + FADE, times, 1 if i % 2 else -1,
                            [bool(r.get("cut")) for r in entry.reveals],
                            [(r["card"], times[j]) for j, r in enumerate(entry.reveals) if r.get("focus")])
        if entry.layered:
            slide.layer_times = layer_times(entry.layered, beats[i] if beats else None, vstart, a)
        slides.append(slide)
        voice_starts.append(vstart)
        for ch in phrases(timings[i]):
            captions.append(Caption(ch, vstart + ch[0]["t"], min(end, vstart + ch[-1]["t"] + ch[-1]["d"] + 0.25), vstart))
        t = end
    # a caption never runs into the next one
    for a, b in zip(captions, captions[1:]):
        a.end = min(a.end, b.start)
    return Timeline(slides, voice_starts, t, t + OUTRO, captions)


def srt(captions: list[Caption]) -> str:
    def ts(x: float) -> str:
        return f"{int(x // 3600):02}:{int(x % 3600 // 60):02}:{int(x % 60):02},{int(x * 1000 % 1000):03}"

    return "".join(
        f"{n}\n{ts(c.start)} --> {ts(c.end)}\n{' '.join(w['w'] for w in c.words)}\n\n" for n, c in enumerate(captions, 1)
    )

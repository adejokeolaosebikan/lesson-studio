"""Bind the browser's measured, seekable scene poses to the final speech track."""
from __future__ import annotations

from dataclasses import dataclass
import re


@dataclass
class Animation:
    kind: str
    starts: list[float]
    durations: list[float]
    paths: list[list[str]]
    reason: str = ""

    def pose(self, t: float) -> str | None:
        for start, length, frames in reversed(list(zip(self.starts, self.durations, self.paths))):
            if t >= start:
                i = round((len(frames) - 1) * min(1, (t - start) / length))
                return frames[i]
        return self.paths[0][0] if self.paths else None


def anchor(label: str, words: list[dict]) -> float | None:
    """A repeated label or a partial word is unsafe to point at."""
    def tokens(s):
        return re.findall(r"\w+", s.casefold())

    key = tokens(label)
    if not key:
        return None
    stream = [(token, w["t"]) for w in words for token in tokens(w["w"])]
    text = [token for token, _ in stream]
    hits = [time for i, (_, time) in enumerate(stream) if text[i:i+len(key)] == key]
    return hits[0] if len(hits) == 1 else None


def schedule(section, slide, states, words, speech, estimated):
    kind = states[0].kind
    if kind == "classic":
        requested = section.get("treatment") not in (None, "auto", "classic")
        reason = states[0].reason or ("Required content or target missing" if requested else "")
        return Animation(kind, [], [], [], reason)
    guide = kind == "guide"
    poses = [s.poses for s in (states if guide else states[1:])]
    n = len(poses)
    if not n or not all(poses) or speech < .55 * n:
        return Animation("classic", [], [], [], "Too little speech for distinct entrances")
    cards = section.get("cards") or []
    labels = [section.get("targetLabel", "")] if guide else [c.get("title", "") for c in cards]
    hits = [None if estimated else anchor(label or "", words) for label in labels]
    # Never jump to a different occurrence after a voice edit. Use broad, ordered beats instead.
    precise = len(hits) == n and all(x is not None for x in hits) and all(
        b - a >= .45 for a, b in zip(hits, hits[1:]))
    if guide and labels[0] and not precise:
        return Animation("classic", [], [], [], "No unique timed mention of the marked control")
    cues = hits if precise else [speech * i / n for i in range(n)]
    length = min(section.get("travel", .6), speech / n * .85)
    starts = []
    for i, cue in enumerate(cues):
        earliest = starts[-1] + length if starts else slide.start
        latest = slide.voice_start + speech - (n-i) * length
        starts.append(max(earliest, min(latest, slide.voice_start + cue - length * .42 + section.get("offset", 0))))
    return Animation(kind, starts, [length] * n, poses, "" if precise else "Even spacing · no unique ordered speech anchors")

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
    answer_onset = False
    # The speaker rarely says the labels "Question" and "Answer". Use the
    # measured answer onset instead of revealing the solution mid-question.
    if kind == "recall" and n == 2 and not estimated:
        answers = [i + 1 for i, word in enumerate(words) if "?" in word["w"]]
        if len(answers) == 1 and answers[0] < len(words):
            hits = [0, words[answers[0]]["t"]]
            answer_onset = True
    # Never jump to a different occurrence after a voice edit. Use broad, ordered beats instead.
    precise = len(hits) == n and all(x is not None for x in hits) and all(
        b - a >= .45 for a, b in zip(hits, hits[1:]))
    if guide and labels[0] and not precise:
        return Animation("classic", [], [], [], "No unique timed mention of the marked control")
    reason = "" if precise else "Even spacing · no unique ordered speech anchors"
    cues = hits if precise else [speech * i / n for i in range(n)]
    if not precise and not estimated and kind in {"terminal", "process", "checklist", "equation", "spotlight"}:
        # For one sentence per item, prefer the recorded phrase boundaries
        # over a clock division. Never override a conflicting timed label.
        boundaries = [0.0] + [b["t"] for a, b in zip(words, words[1:]) if a["w"].endswith((".", "?", "!"))]
        ends = boundaries[1:] + [speech]
        if len(boundaries) == n == len(hits) and all(
            end - start >= .55 and (hit is None or start <= hit < end)
            for start, end, hit in zip(boundaries, ends, hits)
        ):
            cues = boundaries
            reason = "Timed sentence boundaries"
        elif len(hits) == n and any(t is not None for t in hits[1:]):
            # Use a measured interior cue even when the surrounding labels
            # are paraphrased. Leave room for every intervening entrance.
            knots = [(i, t) for i, t in enumerate(hits) if t is not None]
            if knots[0][0] != 0:
                knots.insert(0, (0, 0.0))
            knots.append((n, speech))
            intervals = list(zip(knots, knots[1:]))
            if all(b - a >= .6 * (j - i) for (i, a), (j, b) in intervals):
                cues = [a + (b - a) * (k - i) / (j - i)
                        for (i, a), (j, b) in intervals for k in range(i, j)]
                reason = "Spaced between measured labels"
    # Establish the first comparison while the narrator sets the context.
    # Its exact label can come several seconds after an introductory paraphrase.
    if kind in {"compare", "bars"} and precise and cues[0] > 1 and not any(
        "?" in w["w"] and w["t"] < cues[0] for w in words
    ):
        cues = [0.0, *cues[1:]]
        reason = "Opening comparison with spoken context"
    length = min(section.get("travel", .6), speech / n * .85)
    starts = []
    for i, cue in enumerate(cues):
        earliest = starts[-1] + length if starts else slide.start
        latest = slide.voice_start + speech - (n-i) * length
        lead = 0 if answer_onset and i == 1 else length * .42
        starts.append(max(earliest, min(latest, slide.voice_start + cue - lead + section.get("offset", 0))))
    return Animation(kind, starts, [length] * n, poses, reason)

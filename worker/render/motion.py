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


def row_anchor(label, words, *, explicit=False):
    """Row two is a key. The value two in the preceding row is not."""
    if not re.fullmatch(r"0|[1-9]\d*", label):
        return anchor(label, words)
    small = "zero one two three four five six seven eight nine ten eleven twelve".split()
    forms = {label}
    if label in {str(i) for i in range(len(small))}:
        forms.add(small[int(label)])
    tokens = [re.sub(r"['’]s$", "", w["w"].casefold().strip(".,!?;:")) for w in words]
    hits = [w["t"] for i, w in enumerate(words) if tokens[i] in forms and
            (tokens[max(0,i-1):i] in (["row"], ["rowname"], ["rownames"]) or tokens[max(0,i-2):i] == ["row", "label"])]
    if hits:
        return hits[0] if len(hits) == 1 else None
    if explicit:
        return None
    exact = [w["t"] for w, token in zip(words, tokens) if token == label]
    return exact[0] if len(exact) == 1 else None


def table_anchors(labels, words):
    """Use the row number of a qualified label only if it identifies one row."""
    keys = [label.partition(" / ")[0] for label in labels]
    hits = []
    for key, label in zip(keys, labels):
        if key != label and key.isdecimal() and keys.count(key) == 1:
            hits.append(row_anchor(key, words, explicit=True))
        else:
            hits.append(row_anchor(label, words))
    return hits


def phrase_cues(cards, words, hits, speech):
    """Recover paraphrased labels from distinctive words on their own card."""
    def terms(text):
        return {t for t in re.findall(r"\w+", text.casefold()) if len(t) >= 4 and t not in {
            "this", "that", "what", "which", "your", "with", "from", "then", "each",
            "have", "when", "than", "they", "there", "here", "into", "will", "only",
        }}

    if len(cards) != len(hits) or len(cards) < 2:
        return None
    vocab = [terms(" ".join([c.get("title") or "", c.get("body") or "", *(c.get("items") or [])]))
             for c in cards]
    boundaries = [0.]
    for i in range(1, len(cards)):
        if hits[i] is not None:
            boundaries.append(hits[i])
            continue
        unique = vocab[i].difference(*vocab[:i], *vocab[i+1:])
        # Require two distinct clues in one sentence, or an unambiguous
        # title term. A repeated mention in different sentences is unsafe.
        matches = []
        start, seen = 0., set()
        title = terms(cards[i].get("title") or "")
        for j, word in enumerate(words):
            seen.update(terms(word["w"]) & unique)
            if j+1 == len(words) or word["w"].endswith((".", "?", "!")):
                if len(seen) >= 2 or title & seen:
                    matches.append(start)
                start, seen = (words[j+1]["t"] if j+1 < len(words) else speech), set()
        if len(matches) != 1:
            return None
        boundaries.append(matches[0])
    if hits[0] is not None and hits[0] >= boundaries[1]:
        return None
    if all(b - a >= .65 for a, b in zip(boundaries, boundaries[1:] + [speech])):
        return boundaries


def passage_cues(kind, cards, words, speech):
    """Repeated words can still form one unambiguous passage."""
    if kind == "spotlight":
        # Locate all quoted lines together. Matching each separately can
        # jump to a later repetition elsewhere in the narration.
        lines = [re.findall(r"\w+", (c.get("body") or "").casefold()) for c in cards]
        if not all(len(line) >= 2 for line in lines):
            return None
        passage = [token for line in lines for token in line]
        stream = [(token, w["t"]) for w in words for token in re.findall(r"\w+", w["w"].casefold())]
        tokens = [token for token, _ in stream]
        starts = [i for i in range(len(tokens) - len(passage) + 1) if tokens[i:i+len(passage)] == passage]
        if len(starts) != 1:
            return None
        index = starts[0]
        cues = []
        for line in lines:
            cues.append(stream[index][1])
            index += len(line)
    elif kind == "compare" and len(cards) == 2:
        # A later recap may repeat both labels. Only use the opening pair
        # if each statement names its own side and omits the opposite one.
        labels = [(c.get("title") or "").casefold() for c in cards]
        if not all(label.isalpha() and len(label) >= 4 for label in labels):
            return None
        start, cues = 0, []
        for i, word in enumerate(words):
            if "?" in word["w"]:
                return None
            if word["w"].endswith((".", "!")) or i == len(words)-1:
                tokens = re.findall(r"\w+", " ".join(w["w"] for w in words[start:i+1]).casefold())
                label = labels[len(cues)]
                if tokens.count(label) != 1 or label not in tokens[:3] or labels[1-len(cues)] in tokens:
                    return None
                cues.append(words[start]["t"])
                if len(cues) == 2:
                    break
                start = i+1
    else:
        return None
    if len(cues) == len(cards) and all(b-a >= .65 for a, b in zip(cues, cues[1:] + [speech])):
        return cues


def terminal_cues(cards, words, speech):
    """An opening explanation may already be about the second line of code."""
    if len(cards) != 2:
        return None

    def terms(text):
        return {t for t in re.findall(r"[a-z]{3,}", text.casefold())
                if t not in {"the", "this", "with", "for", "from", "and", "that", "you", "your"}}

    first, second = [terms(c.get("body") or "") for c in cards]
    specific = second - first
    if len(specific) < 2:
        return None
    heard = set()
    onset = None
    for word in words:
        tokens = terms(word["w"])
        if tokens & (first - second):
            return None
        if tokens & specific:
            if onset is None:
                onset = word["t"]
            heard.update(tokens & specific)
            if len(heard) >= 2 and onset < speech/2:
                return [0., max(.6, onset)] if speech >= 1.5 else None
        if word["w"].endswith((".", "!", "?")):
            break
    return None


def walkthrough(section, slide, state, words, speech, estimated):
    """Pin explicit actions to unique phrases. Distribute untimed actions between those pins."""
    n = len(state.steps)
    if not n or speech < .55*n:
        return Animation("classic", [], [], [], "Too little speech for walkthrough")
    pins = {0: 0., n: speech}
    for i, label in enumerate(state.anchors):
        if not label:
            continue
        hit = None if estimated else anchor(label, words)
        if hit is None:
            return Animation("classic", [], [], [], "Walkthrough cue missing or repeated")
        pins[i] = hit
    cues = []
    travel = section.get("travel", 1.)
    for i, j in zip(sorted(pins), sorted(pins)[1:]):
        interval = (pins[j] - pins[i]) / (j-i)
        if interval < .35:
            return Animation("classic", [], [], [], "Walkthrough cues too close or out of order")
        cues.extend(pins[i] + k*interval for k in range(j-i))
    # A quick click must not accelerate a slower action elsewhere in the scene.
    # Keep every pose inside the interval before the next action.
    actions = (section.get("tour") or {}).get("steps", [])
    starts, lengths = [], []
    for i, cue in enumerate(cues):
        available = (cues[i+1] if i+1<n else speech) - cue
        typing = i < len(actions) and actions[i].get("action") == "type"
        length = min(available, min(5., available*.90) if typing else travel)
        lead = min(.42*travel, .32) if not typing else 0
        earliest = starts[-1] + lengths[-1] if starts else slide.start
        start = slide.voice_start + cue + section.get("offset", 0) - lead
        latest = slide.voice_start + cue + available - length
        starts.append(max(earliest, min(latest, start)))
        lengths.append(length)
    return Animation("walkthrough", starts, lengths, state.steps)


def schedule(section, slide, states, words, speech, estimated):
    kind = states[0].kind
    if kind == "walkthrough":
        animation = walkthrough(section, slide, states[0], words, speech, estimated)
        if animation.reason and section.get("treatment") == "walkthrough":
            raise ValueError(f"Slide {states[0].page}: {animation.reason}. Check spoken cues or leave them blank.")
        return animation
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
    if estimated:
        hits = [None] * len(labels)
    elif kind == "table":
        hits = table_anchors([label or "" for label in labels], words)
    else:
        hits = [anchor(label or "", words) for label in labels]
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
    if not precise and not estimated and kind in {
        "terminal", "process", "checklist", "equation", "spotlight", "compare", "bars", "map", "stack", "table"
    }:
        # For one sentence per item, prefer the recorded phrase boundaries
        # over a clock division. Never override a conflicting timed label.
        boundaries = [0.0] + [b["t"] for a, b in zip(words, words[1:]) if a["w"].endswith((".", "?", "!"))]
        ends = boundaries[1:] + [speech]
        if kind == "terminal" and all(t is None for t in hits) and (
            opening := terminal_cues(cards, words, speech)
        ):
            cues = opening
            reason = "Opening phrase names the second command"
        elif len(boundaries) == n == len(hits) and all(
            end - start >= .55 and (hit is None or start <= hit < end)
            for start, end, hit in zip(boundaries, ends, hits)
        ):
            cues = boundaries
            reason = "Timed sentence boundaries"
        elif len(hits) == n and all(t is None for t in hits) and (
            passage := passage_cues(kind, cards, words, speech)
        ):
            cues = passage
            reason = "Matched passage in measured speech"
        elif len(hits) == n and None in hits[1:] and (phrases := phrase_cues(cards, words, hits, speech)):
            cues = phrases
            reason = "Distinctive card terms in measured sentences"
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
    # A one-word answer can be shorter than the transition. Fit the
    # animation into its recorded interval, without revealing it in advance.
    if answer_onset and precise and 0 < cues[1] < speech:
        length = min(length, cues[1], speech - cues[1])
    starts = []
    for i, cue in enumerate(cues):
        earliest = starts[-1] + length if starts else slide.start
        latest = slide.voice_start + speech - (n-i) * length
        lead = 0 if answer_onset and i == 1 else length * .42
        starts.append(max(earliest, min(latest, slide.voice_start + cue - lead + section.get("offset", 0))))
    return Animation(kind, starts, [length] * n, poses, reason)

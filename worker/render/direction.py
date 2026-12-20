"""Sentence-level audition for local synthesis. Captions always use the written tokens."""
from __future__ import annotations

import re
from ipaddress import ip_address
from dataclasses import dataclass

import numpy as np


def sentences(words):
    start = 0
    for i, token in enumerate(words):
        if i+1 == len(words):
            yield words[start:]
        elif (re.search(r'[.!?]["”’)]?$', token)
              and not re.fullmatch(r"(?:Mr|Ms|Mrs|Dr|Prof|St|e\.g|i\.e|[A-Z])\.", token)
              and any(c.isalnum() for w in words[start:i+1] for c in w)
              and any(c.isalnum() for c in words[i+1])):
            yield words[start:i+1]
            start = i+1


def spoken_form(token):
    version = re.fullmatch(r"IPv([46])(Address|Network|Interface)?([,.?!:;]?)", token)
    if version:
        number, kind, end = version.groups()
        label = "four" if number == "4" else "six"
        return "I P version " + label + (" " + kind.lower() if kind else "") + end

    # Keep the caption as a single token. A missing colon changes the example.
    literal = re.fullmatch(r"""['"‘“`]?([0-9A-Fa-f:.]+?)['"’”`]?([,.?!;]?)""", token)
    if literal and (token.count(".") >= 3 or token.count(":") >= 2):
        address, end = literal.groups()
        try:
            ip_address(address)
        except ValueError:
            return token
        digits = "zero one two three four five six seven eight nine".split()
        separators = {".": "dot", ":": "colon", "::": "double colon"}
        pieces = re.findall(r"::|.", address)
        return " ".join(digits[int(c)] if c.isdigit() else separators.get(c, c.upper())
                        for c in pieces) + end
    # Split technical identifiers without spelling punctuation in ordinary prose.
    if re.fullmatch(r"&[a-zA-Z_]\w*[,.;:?!]?", token):
        return "ampersand " + token[1:]
    m = re.fullmatch(r"([A-Za-z]+(?:[._][A-Za-z]+)*)([,.?!:;]?)", token)
    if not m:
        return token
    key, end = m.groups()
    if key.lower() in {"e.g", "i.e", "a.m", "p.m", "u.s", "u.k"}:
        return token
    if key in {"CSV", "TSV", "URL", "HTML", "CSS", "HTTP", "JSONL", "SQL", "UI", "API", "GDP", "GNP", "PDF", "CLI", "CPU"}:
        return " ".join(key) + end
    key = re.sub(r"(?<=[a-z])(?=[A-Z][a-z])", " ", key)
    return key.replace(".", " dot ").replace("_", " ") + end


@dataclass
class Take:
    samples: np.ndarray
    rate: int
    words: list[dict]
    start: int
    stop: int
    speed: float
    wpm: float
    pitch_span: float | None
    contrast: float | None
    cost: float


def pitch_span(audio, rate):
    """Approximate pitch spread in semitones over periodic 40 ms frames."""
    size = round(rate * .04)
    if len(audio) < size:
        return None
    frames = np.lib.stride_tricks.sliding_window_view(audio, size)[::size//2]
    frames = frames[np.mean(frames**2, axis=1) > .0004]
    if len(frames) < 8:
        return None
    spectra = np.fft.rfft(frames * np.hanning(size), n=size*2)
    ac = np.fft.irfft(np.abs(spectra)**2)[:, :size]
    lo, hi = rate//420, rate//75
    lags = np.argmax(ac[:, lo:hi], axis=1) + lo
    reliable = ac[np.arange(len(lags)), lags] > ac[:, 0]*.38
    if reliable.sum() < 8:
        return None
    low, high = np.percentile(rate/lags[reliable], [10, 90])
    return float(12*np.log2(high/low))


def energy_contrast(samples, rate, words):
    """Word-level RMS spread (dB). A low spread can flag uniform emphasis."""
    levels = []
    for word in words:
        a, b = (round(word[k]*rate) for k in ("t", "d"))
        window = samples[a:a+b]
        if len(window) and any(c.isalnum() for c in word["w"]):
            levels.append(10*np.log10(1e-9 + np.mean(window**2)))
    if len(levels) >= 6:
        return float(np.ptp(np.percentile(levels, [15, 85])))
    return None


def inspect_take(samples, rate, words, speed, requested):
    if not np.isfinite(samples).all() or not len(samples):
        raise ValueError("Non-finite or empty narration")
    audible = np.flatnonzero(abs(samples) > .003)
    if not len(audible):
        raise ValueError("Silent narration")
    start, stop = int(audible[0]), int(audible[-1]+1)
    count = sum(any(c.isalnum() for c in w["w"]) for w in words)
    wpm = 60 * count * rate / (stop-start)
    pitch = pitch_span(samples, rate)
    # A question or a single technical term can legitimately be very short.
    target = 165 * requested / .9
    cost = max(0., abs(wpm/target - 1) - .21) if count >= 6 else 0.
    if pitch is not None and count >= 6:
        cost += max(0., 2.2-pitch) / 5
    contrast = energy_contrast(samples, rate, words)
    if contrast is not None:
        cost += max(0., 1.8-contrast) / 5
    if np.max(abs(samples)) >= 1:
        cost += 1
    return Take(samples, rate, words, start, stop, speed, wpm, pitch, contrast, cost)


def direct(groups, synthesize, speed):
    chunks, timings, report = [], [], []
    length, last = 0, None
    for group in groups:
        first = take = synthesize(group, speed)
        def score(candidate):
            # Avoid a run of mechanically identical phrases. Accept a new
            # read only if it improves the combined delivery score.
            similar = (last and len(candidate.words) >= 6 and len(last.words) >= 6
                       and abs(candidate.wpm - last.wpm) < 4
                       and candidate.pitch_span is not None and last.pitch_span is not None
                       and abs(candidate.pitch_span-last.pitch_span) < .4)
            return candidate.cost + (.05 if similar else 0)

        retry = score(first) > .035
        if retry:
            # Bound the adjustment relative to the selected pace. Never change
            # the voice, rewrite captions or splice into a voiced syllable.
            factor = .94 if first.wpm > 165*speed/.9 else 1.055
            alt = synthesize(group, speed*factor)
            if score(alt) < score(first):
                take = alt
        rate = take.rate
        gap = 0
        if last:
            if last.rate != rate:
                raise ValueError("Inconsistent narration sample rates")
            desired = .72 if "?" in last.words[-1]["w"] else .34
            natural = len(last.samples) - last.stop + take.start
            gap = max(0, round(desired*rate) - natural)
            chunks.append(np.zeros(gap, dtype=take.samples.dtype))
            length += gap
        timings.extend({**m, "t": m["t"] + length/rate} for m in take.words)
        chunks.append(take.samples)
        length += len(take.samples)
        report.append(dict(attempts=1+int(retry), replaced=take is not first,
                           wpm=round(take.wpm, 1), pitch_span=take.pitch_span,
                           energy_span_db=take.contrast, added_pause_ms=round(gap*1000/rate),
                           first_cost=score(first), cost=score(take), speed=take.speed))
        last = take
    if not last:
        raise ValueError("No audible narration")
    return np.concatenate(chunks), last.rate, timings, report

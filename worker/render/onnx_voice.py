"""Local Kokoro narration with slide-relative word timings."""
from __future__ import annotations

import json
import os
import re
import wave
from functools import cache
from pathlib import Path

from . import direction, model


class NarrationError(RuntimeError):
    pass


@cache
def narrator():
    # Load only in the queue worker, never in the frame-drawing subprocesses.
    import onnxruntime as rt
    from kokoro_onnx import Kokoro

    root = model.installed()
    options = rt.SessionOptions()
    options.intra_op_num_threads = min(os.cpu_count() or 2, 6)
    options.add_session_config_entry("session.intra_op.allow_spinning", "0")
    session = rt.InferenceSession(str(root / model.MODEL), options, providers=["CPUExecutionProvider"])
    return Kokoro.from_session(session, str(root / model.VOICES))


def spoken_token(words: list[str], i: int) -> str:
    """Expand clear measurement ranges inside a single caption token."""
    token = words[i]
    # A hyphen alone is ambiguous (a score, date, identifier or subtraction).
    # Require a following unit or an explicit range label.
    match = re.fullmatch(r"(\d+(?:\.\d+)?)[-–](\d+(?:\.\d+)?)(%?)([.,;:?!]?)", token)
    if not match:
        return token
    low, high, percent, stop = match.groups()
    unit = words[i+1].rstrip(".,;:?!").casefold() if i+1 < len(words) else ""
    if not percent and not re.fullmatch(
        r"seconds?|minutes?|hours?|days?|weeks?|months?|years?|times|degrees?|percent|"
        r"centimeters?|met(?:er|re)s?|kilometers?|miles?|inches|feet|grams?|kilograms?|"
        r"band|range|interval|characters?|pages?|items?|mm|cm|km|kg|mg|mph|ms|hz", unit
    ):
        return token
    if float(low) >= float(high) or stop and not percent:
        return token
    return f"{low} to {high}{percent}{stop}"


def pronunciations(tokenizer, words: list[str], language: str) -> list[str]:
    # Keep context for homographs. When eSpeak joins words or expands numbers,
    # recover their boundaries before synthesis so later captions cannot drift.
    from phonemizer import phonemize

    # Group adjacent prose between numbers. A date on the slide should not
    # turn "we record" and "the record" into the same pronunciation.
    parts = [""] * len(words)
    isolated_indices = []
    start = 0
    for end in range(len(words) + 1):
        if end < len(words) and not any(c.isdigit() for c in words[end]):
            continue
        if end > start:
            phrase = tokenizer.phonemize(" ".join(words[start:end]), lang=language).split()
            if len(phrase) == end - start:
                parts[start:end] = phrase
            else:
                isolated_indices.extend(range(start, end))
        if end < len(words):
            isolated_indices.append(end)
        start = end + 1
    if isolated_indices:
        isolated = phonemize([spoken_token(words, i) for i in isolated_indices], language, preserve_punctuation=True,
                             with_stress=True, strip=True)
        for index, part in zip(isolated_indices, isolated, strict=True):
            parts[index] = " ".join(tokenizer.known(part).split())
    return parts


def word_times(words: list[str], parts: list[str], timings) -> list[dict]:
    # The engine may discard spaces at batch boundaries.
    spoken = [t for t in timings if not t.phoneme.isspace()]
    if "".join(t.phoneme for t in spoken) != "".join("".join(parts).split()):
        raise NarrationError("Kokoro returned incomplete timing data")
    result = []
    offset = 0
    for word, part in zip(words, parts, strict=True):
        end = offset + len("".join(part.split()))
        if end > offset:
            start = spoken[offset].start
            duration = spoken[end - 1].end - start
            if duration > 0:
                result.append({"t": start, "d": duration, "w": word})
        offset = end
    if not result:
        raise NarrationError("No spoken words on slide")
    return result


def record(text: str, voice: str, speed: float, path: Path) -> list[dict]:
    engine = narrator()
    language = "en-gb" if voice.startswith("b") else "en-us"

    def synthesize(words, pace):
        parts = pronunciations(engine.tokenizer, words, language)
        for i, token in enumerate(words):
            spoken = direction.spoken_form(token)
            if spoken != token:
                parts[i] = engine.tokenizer.phonemize(spoken, lang=language)
            if not parts[i].strip() and any(c.isascii() and c.isalnum() for c in token):
                raise NarrationError("Missing pronunciation in local speech")
        samples, rate, timings = engine.create_timed(
            " ".join(parts), voice, speed=pace, is_phonemes=True,
            sentence_pause=.34, clause_pause=.14,
        )
        marks = word_times(words, parts, timings)
        return direction.inspect_take(samples, rate, marks, pace, speed)

    samples, rate, result, report = direction.direct(direction.sentences(text.split()), synthesize, speed)
    path.with_suffix(".direction.json").write_text(json.dumps(report), encoding="utf-8")
    with wave.open(str(path), "wb") as wav:
        wav.setparams((1, 2, rate, 0, "NONE", "uncompressed"))
        wav.writeframes((samples.clip(-1, 1) * 32767).astype("<i2").tobytes())
    return result

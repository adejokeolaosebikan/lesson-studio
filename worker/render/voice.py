"""Local Kokoro narration with slide-relative word timings."""
from __future__ import annotations

import json
import os
import re
import subprocess
import wave
from collections.abc import Callable
from functools import cache
from pathlib import Path

import imageio_ffmpeg

from . import direction, model

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
ENGINE = "kokoro-v1.0-int8-duration-v1.1-direction3"


class NarrationError(RuntimeError):
    pass


@cache
def narrator():
    # Load only in the queue worker, never in the frame-drawing subprocesses.
    import onnxruntime as rt
    from kokoro_onnx import Kokoro

    root = model.prepare()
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
    fallback = []
    start = 0
    for end in range(len(words) + 1):
        if end < len(words) and not any(c.isdigit() for c in words[end]):
            continue
        if end > start:
            phrase = tokenizer.phonemize(" ".join(words[start:end]), lang=language).split()
            if len(phrase) == end - start:
                parts[start:end] = phrase
            else:
                fallback.extend(range(start, end))
        if end < len(words):
            fallback.append(end)
        start = end + 1
    if fallback:
        isolated = phonemize([spoken_token(words, i) for i in fallback], language, preserve_punctuation=True,
                             with_stress=True, strip=True)
        for index, part in zip(fallback, isolated, strict=True):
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


def recording(text: str, voice: str, speed: float, path: Path) -> list[dict]:
    metadata = path.with_suffix(path.suffix + ".json")
    key = dict(engine=ENGINE, text=text, voice=voice, speed=speed)
    try:
        saved = json.loads(metadata.read_text(encoding="utf-8"))
        if (isinstance(saved, dict) and all(saved.get(k) == v for k, v in key.items())
                and saved.get("words") and saved.get("bytes") == path.stat().st_size):
            return saved["words"]
    except (OSError, ValueError):
        pass

    metadata.unlink(missing_ok=True)
    words = record(text, voice, speed, path)
    metadata.write_text(json.dumps(dict(key, words=words, bytes=path.stat().st_size)), encoding="utf-8")
    return words


def speak_all(
    texts: list[str],
    voice: str | list[str],
    speed: float,
    paths: list[str],
    on_slide: Callable[[int, int], None] | None = None,
    own: dict[int, list[dict]] | None = None,
) -> list[list[dict]]:
    timings = []
    voices = [voice] * len(texts) if isinstance(voice, str) else voice
    for index, (text, path, speaker) in enumerate(zip(texts, paths, voices, strict=True)):
        if on_slide:
            on_slide(index, len(texts))
        if own and index in own:
            timings.append(own[index])
            continue
        try:
            timings.append(recording(text, speaker, speed, Path(path)))
        except Exception as exc:
            raise NarrationError(f"Local narration failed on slide {index + 1}") from exc
    return timings


def duration(path: str) -> float:
    """Length of an audio or video file in seconds, read from ffmpeg's description of it."""
    out = subprocess.run([FFMPEG, "-i", path], capture_output=True, text=True).stderr
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", out)
    if not m:
        raise RuntimeError(f"Couldn't read the length of {path}")
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))

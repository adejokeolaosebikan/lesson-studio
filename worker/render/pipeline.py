"""The whole job: a lesson plan in, a finished MP4 out. Reports what it is doing as it goes."""
from __future__ import annotations

import json
import logging
import os
import shutil
import subprocess
import time
from collections.abc import Callable

from .config import DEFAULT_VOICE, LEAD, OUTRO, PAUSE, PRE, SPEED_RATES, voice_chain
from .shots import take_shots
from .layers import Layer
from .states import build_states
from .timeline import build_timeline, srt
from .video import draw_video, mix_audio
from . import beats as beat_voice, own_voice
from .voice import duration, speak_all
from . import tracks
from .motion import schedule

Progress = Callable[[str, float, str], None]

# The share of the whole job each stage takes, roughly, so one overall bar moves smoothly. Measured, not guessed:
# drawing frames is by far the longest part.
STAGE_WEIGHTS = {"shots": 0.08, "voice": 0.12, "video": 0.72, "audio": 0.08}


def overall(stage: str, fraction: float) -> float:
    """Progress through the whole job, 0 to 1, from progress within one stage."""
    done = 0.0
    for name, weight in STAGE_WEIGHTS.items():
        if name == stage:
            return done + weight * max(0.0, min(1.0, fraction))
        done += weight
    return 1.0


def validate(plan: dict) -> None:
    sections = plan.get("sections")
    if not isinstance(sections, list) or len(sections) < 2:
        raise ValueError("A lesson needs at least two slides.")
    for i, s in enumerate(sections, 1):
        if not (s.get("narration") or "").strip():
            raise ValueError(f"Slide {i} has no voiceover.")


def clean_up(out_dir: str) -> None:
    """Delete the working files once the video is finished, keeping the video, captions and timeline.

    Why: the 4K pictures, the two audio mixes and the picture-only video add up to ~100 MB per lesson, which would fill the
    disk (and get synced, if the folder is in OneDrive). The recorded voice files are kept: they're small, and re-rendering
    after a small edit reuses them instead of re-recording every slide. Set KEEP_WORK=1 to keep everything for debugging."""
    if os.environ.get("KEEP_WORK") == "1":
        return
    shutil.rmtree(os.path.join(out_dir, "shots"), ignore_errors=True)
    for name in ("voices.wav", "music.wav", "video_only.mp4"):
        try:
            os.remove(os.path.join(out_dir, name))
        except FileNotFoundError:
            pass


def narration_tempo(durations: list[float], target: float | None, speed: str) -> float:
    """Fit a modest overrun without cutting words or changing an explicit slow/fast voice."""
    if speed != "normal" or not target:
        return 1.0
    fixed = PRE + LEAD * (len(durations) - 1) + PAUSE * len(durations) + OUTRO
    speech = sum(durations)
    if target <= fixed or speech + fixed <= target * 1.05:
        return 1.0
    return min(1.08, speech / (target - fixed))


def narrate(sections, voice, rate, paths, own, on_slide, beat_out=None):
    """Keep the existing whole-video fallback within each chosen speaker's slides.

    A scene slide with usable beats is recorded one beat at a time and joined into its usual single file, so a card can start
    exactly when its sentence does. `beat_out` (if given) receives {slide index: {card number: seconds into the slide's voice}}."""
    speakers = ["Your own voice"] * len(sections)
    timings = [own.get(i, []) for i in range(len(sections))]
    groups = {}
    for i, slide in enumerate(sections):
        if i not in own:
            groups.setdefault(slide.get("speaker") or voice, []).append(i)
    completed = len(own)
    for speaker, indices in groups.items():
        # One recording per slide, or one per beat; either way the whole group goes through speak_all together, so the
        # "never mix voices" fallback still covers the beat clips.
        pieces: list[tuple[int, str, str]] = []  # (slide, text, path)
        split: dict[int, list[dict]] = {}
        for i in indices:
            b = beat_voice.usable(sections[i], i) if beat_out is not None else None
            if b:
                split[i] = b
                base = paths[i][:-4] if paths[i].endswith(".mp3") else paths[i]
                pieces += [(i, x["say"], f"{base}_b{k + 1}.mp3") for k, x in enumerate(b)]
            else:
                pieces.append((i, sections[i]["narration"], paths[i]))
        seen: list[int] = []

        def progress(n, total, pieces=pieces, seen=seen, completed=completed):
            if not seen or seen[-1] != pieces[n][0]:
                seen.append(pieces[n][0])
                on_slide(pieces[n][0], completed + len(seen) - 1)

        used, words = speak_all([p[1] for p in pieces], voice_chain(speaker), rate, [p[2] for p in pieces], on_slide=progress)
        at = 0
        for i in indices:
            if i not in split:
                speakers[i], timings[i] = used, words[at]
                at += 1
                continue
            n = len(split[i])
            clips = [p[2] for p in pieces[at:at + n]]
            starts = beat_voice.starts_of([duration(c) for c in clips])
            beat_voice.join(clips, paths[i])
            speakers[i], timings[i] = used, beat_voice.merge_words(words[at:at + n], starts)
            onsets = [s + (w[0]["t"] if w else 0) for s, w in zip(starts, words[at:at + n], strict=True)]
            beat_out[i] = beat_voice.card_times(split[i], onsets)
            at += n
        completed += len(indices)
    return speakers, timings


def record_tracks(sections, voice, speed, mp3s, own, fetch_voice, report):
    beat_times: dict[int, dict[int, float]] = {}
    recordings = [os.path.splitext(p)[0] + ".wav" for p in mp3s]
    estimated = set(own)
    if own and os.getenv("QWEN_ALIGN_PYTHON"):
        try:
            aligned = tracks.qwen.align([(mp3s[i], sections[i]["narration"]) for i in own])
            own.update(dict(zip(own, aligned, strict=True)))
            estimated.clear()
        except (OSError, ValueError, subprocess.TimeoutExpired):
            logging.warning("Could not align recorded speech. Using estimated word times.")
    synthesized = {}
    for i, scene in enumerate(sections):
        speaker = scene.get("speaker") or voice
        if i not in own and (speaker.startswith("qwen_") or scene.get("reference")):
            synthesized[i] = "Personal Qwen voice" if scene.get("reference") else speaker
            tracks.prepare_qwen(scene, speaker, speed, recordings[i], fetch_voice)
    if synthesized:
        words = tracks.qwen.align([(recordings[i], sections[i]["narration"]) for i in synthesized])
        own.update(zip(synthesized, words, strict=True))
        if not os.getenv("QWEN_ALIGN_PYTHON"):
            estimated.update(synthesized)
    speakers, timings = narrate(
        sections, voice, SPEED_RATES[speed], mp3s, own,
        lambda i, done: report("voice", done / len(sections), f"Recording slide {i + 1} of {len(sections)}"),
        beat_out=beat_times,
    )
    for i, speaker in synthesized.items():
        speakers[i] = speaker
    # Personal takes cannot be cut into independently synthesized clips.
    # Bind their authored beats to the matching words in the one recording.
    for i in own:
        beats = beat_voice.usable(sections[i], i)
        if not beats:
            continue
        counts = [sum(any(c.isalnum() for c in w) for w in b["say"].split()) for b in beats]
        words = [w for w in timings[i] if any(c.isalnum() for c in w["w"])]
        if all(counts) and sum(counts) == len(words):
            starts = [words[sum(counts[:k])]["t"] for k in range(len(counts))]
            beat_times[i] = beat_voice.card_times(beats, starts)
    tracks.finish(sections, mp3s, recordings, timings, beat_times, synthesized)
    return speakers, timings, estimated, recordings, beat_times


def make_video(
    plan: dict,
    out_dir: str,
    app_url: str,
    token: str,
    voice: str | None = None,
    speed: str | None = None,
    captions: bool | None = None,
    on_progress: Progress | None = None,
    fetch_voice: own_voice.Fetch | None = None,
) -> dict:
    """Builds `lesson.mp4` in out_dir and returns {mp4, seconds, bytes, voice, captions, took}."""
    validate(plan)
    started = time.time()
    settings = plan.get("settings") or {}
    voice = voice or settings.get("voice") or DEFAULT_VOICE
    speed = speed or settings.get("speed") or "normal"
    captions_on = settings.get("captions", True) if captions is None else captions
    if speed not in SPEED_RATES:
        raise ValueError(f"Unknown speaking pace: {speed}")
    os.makedirs(out_dir, exist_ok=True)

    def report(stage: str, fraction: float, message: str) -> None:
        if on_progress:
            on_progress(stage, overall(stage, fraction), message)

    sections = plan["sections"]
    # Download each take once. A camera take supplies both the audio and the presenter inset.
    mp3s = [os.path.join(out_dir, f"voice{i}.mp3") for i in range(1, len(sections) + 1)]
    cameras: dict[int, tuple[bytes, float]] = {}
    if not fetch_voice and any(s.get("recording") for s in sections):
        raise ValueError("Render recorded slides through the lesson worker to access their private media.")
    own = own_voice.prepare(sections, fetch_voice, mp3s, cameras) if fetch_voice else {}
    layered = {i for i, s in enumerate(sections) if beat_voice.usable(s, i)}
    states, entries, outro_state = build_states(sections, plan.get("title", ""), layered)
    if plan.get("theme"):  # draw every picture, the closing card included, in the lesson's template
        for state in states:
            state.theme = plan["theme"]

    # How long each stage took, returned with the result: when a video is slow, this says where the time went.
    marks = {"start": time.time()}

    def mark(name: str) -> None:
        marks[name] = time.time()

    # 1. photograph every slide picture
    focus: dict[int, dict[int, tuple[float, float, float, float]]] = {}
    layers: dict[int, list[Layer | None]] = {}
    shots = take_shots(states, app_url, token, os.path.join(out_dir, "shots"), on_progress=report, focus_out=focus, layers_out=layers)
    mark("shots")

    # 2. record the voice, one file per slide
    speakers, timings, estimated, recordings, beat_times = record_tracks(
        sections, voice, speed, mp3s, own, fetch_voice, report)
    used_voice = speakers[0] if len(set(speakers)) == 1 else "Multiple voices"
    report("voice", 1.0, "Voice recorded")
    mark("voice")

    # 3. work out when everything happens
    durations = [duration(p) for p in recordings]
    tempo = 1.0 if own or any(s.get("pace", 1) != 1 for s in sections) else narration_tempo(durations, settings.get("durationSec"), speed)
    if tempo != 1:
        durations = [d / tempo for d in durations]
        timings = [[{**word, "t": word["t"] / tempo, "d": word["d"] / tempo} for word in slide] for slide in timings]
        beat_times = {i: {k: t / tempo for k, t in cards.items()} for i, cards in beat_times.items()}
    tl = build_timeline(entries, durations, timings, [beat_times.get(e.section) for e in entries])
    for i, slide in enumerate(tl.slides):  # where the camera may go on each scene slide
        slide.presenter = i in cameras
        slide.focus_boxes = focus.get(entries[i].section, {})
        slide.layers = layers.get(entries[i].section, [])
        if entries[i].layered and not slide.layers:
            raise RuntimeError(f"Slide {entries[i].section + 1} should be drawn from layers but none were photographed.")
    tl.walkthrough_end = bool(states[outro_state].content.get("walkthroughEnd"))

    sounds = []
    for i, (section, slide) in enumerate(zip(sections, tl.slides, strict=True)):
        slide.animation = schedule(section, slide, [states[j] for j in entries[i].states], timings[i], durations[i], i in estimated)
        if slide.animation.kind == "walkthrough":
            slide.waveform = tracks.peaks(recordings[i])
        if section.get("cue") in ("click", "chime"):
            sounds.append((slide.start + .15, section["cue"]))
        if section.get("beatSound") in ("click", "chime"):
            sounds.extend((t + d * .75, section["beatSound"]) for t, d in zip(slide.animation.starts, slide.animation.durations))
        for field in ("push", "shake", "ease", "focusX", "focusY"):
            if field in section:
                setattr(slide, field, section[field])

    # 4. draw the frames (several parts of the video at once)
    video_only = os.path.join(out_dir, "video_only.mp4")
    parts = draw_video(shots, [e.states for e in entries], outro_state, tl, video_only, captions_on, on_progress=report)
    mark("video")

    # 5. add the sound
    report("audio", 0.0, "Adding narration")
    out = os.path.join(out_dir, "lesson.mp4")
    mix_audio(video_only, recordings, tl.voice_starts, tl.total, out_dir, out, tempo, sounds, cameras)
    report("audio", 1.0, "Finished")
    mark("audio")

    with open(os.path.join(out_dir, "captions.srt"), "w", encoding="utf-8") as f:
        f.write(srt(tl.captions))
    with open(os.path.join(out_dir, "timeline.json"), "w", encoding="utf-8") as f:
        json.dump({"voice": used_voice, "total": tl.total, "voiceStarts": tl.voice_starts}, f)

    chapters = []
    for i, slide in enumerate(tl.slides):
        end = slide.voice_start + durations[i]
        words = []
        for word in timings[i]:
            start = min(end, max(slide.voice_start + word["t"], slide.voice_start))
            stop = min(end, start + word["d"])
            words.append(dict(start=round(start, 3), end=round(stop, 3), text=word["w"]))
        motion = slide.animation
        chapters.append(dict(animation=dict(kind=motion.kind, starts=motion.starts, durations=motion.durations,
                                            reason=motion.reason), start=round(slide.start, 3), end=round(slide.end, 3), voice=speakers[i],
                             speech=round(slide.voice_start, 3), stop=round(end, 3),
                             peaks=slide.waveform or tracks.peaks(recordings[i]), words=words, estimated=i in estimated))
    clean_up(out_dir)

    return {
        "mp4": out, "seconds": round(duration(out), 1), "bytes": os.path.getsize(out),
        "voice": used_voice, "captions": captions_on, "took": round(time.time() - started, 1), "parts": parts,
        "chapters": chapters,
        "music": False, "speed": speed, "target": settings.get("durationSec"),
        "stages": {
            "photographing": round(marks["shots"] - marks["start"], 1),
            "voice": round(marks["voice"] - marks["shots"], 1),
            "drawing": round(marks["video"] - marks["voice"], 1),
            "sound": round(marks["audio"] - marks["video"], 1),
        },
    }

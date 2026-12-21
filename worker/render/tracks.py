"""The preview and export share one signal path. Never apply filters to the cached original."""
from __future__ import annotations

import json
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

from . import own_voice, qwen, voice
from .config import SPEED_RATES
from .kokoro_voice import speed_of


def peaks(path: str, count=320):
    with wave.open(path) as wav:
        samples = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").astype(float)
    return [round(float(np.max(np.abs(chunk), initial=0)) * 100 / 32768)
            for chunk in np.array_split(samples, count)]


def process(src: Path, target: str, scene: dict, pace: float):
    pitch = 2 ** (scene.get("pitch", 0) / 12)
    filters = ["aresample=24000"]
    if scene.get("denoise", (scene.get("recording") or {}).get("denoise")):
        filters.append("afftdn=nr=12:nf=-42:tn=1")
    if pitch != 1:
        filters += [f"asetrate={round(24000 * pitch)}", "aresample=24000"]
    if pace != pitch:
        filters.append(f"atempo={pace / pitch}")
    if not scene.get("recording"):
        filters.append("loudnorm=I=-19:TP=-2:LRA=11")
    filters += [f"volume={float(scene.get('gain', 0))}dB", "alimiter=limit=0.89:level=0:latency=1"]
    subprocess.run([voice.FFMPEG, "-v", "error", "-y", "-i", str(src), "-af", ",".join(filters),
                    "-ar", "24000", "-ac", "1", target], check=True, timeout=60)


def prepare_qwen(scene, speaker, speed, target, fetch):
    text = scene["narration"]
    raw = Path(target).with_suffix(".raw.wav")
    reference = scene.get("reference")
    meta = raw.with_suffix(".wav.json")
    key = [qwen.MODELS["qwen-base" if reference else "qwen-tts"][1], text, speaker, reference]
    if not (raw.exists() and meta.exists() and meta.read_text() == json.dumps(key)):
        meta.unlink(missing_ok=True)
        with tempfile.TemporaryDirectory() as folder:
            example = None
            if reference:
                example = str(Path(folder) / "example.mp3")
                own_voice.prepare([dict(recording=reference, narration="Reference")], fetch, [example])
                if not 3 <= voice.duration(example) <= 90:
                    raise ValueError("Use a clean 3 to 90 second recording of your own voice as a reference.")
            qwen.synthesize(text, speaker, raw, example)
        meta.write_text(json.dumps(key))
    process(raw, target, scene, scene.get("pace", 1) * speed_of(SPEED_RATES[speed]))


def apply_tones(path, words, tones):
    """Crossfade into each adjustment inside its word boundaries. Never change the sample count."""
    spoken = [w for w in words if any(c.isalnum() for c in w["w"])]
    with wave.open(path) as wav:
        params = wav.getparams()
        samples = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").copy()
    rate = params.framerate
    for tone in tones:
        first, end = tone["first"], tone["end"]
        if not 0 <= first < end <= len(spoken):
            raise ValueError("Check the selected words or remove the passage adjustment.")
        start = round(rate * spoken[first]["t"])
        last = spoken[end-1]
        stop = min(len(samples), round(rate * (last["t"] + last["d"])))
        original = samples[start:stop].astype(np.float32)
        if len(original) < 2:
            raise ValueError("Select a longer passage for this adjustment.")
        changed = original
        if tone["pitch"]:
            from librosa.effects import pitch_shift

            # Pad with surrounding audio to avoid edge transients on short words.
            left = max(0, start - 2048)
            audio = samples[left:stop+2048].astype(np.float32)
            shifted = pitch_shift(audio, sr=rate, n_steps=tone["pitch"], n_fft=1024)
            changed = shifted[start-left:stop-left]
        changed = changed * 10 ** (tone["gain"] / 20)
        ramp = min(round(rate * .012), len(original) // 2)
        weight = np.ones(len(original))
        weight[:ramp] = np.linspace(0, 1, ramp)
        weight[-ramp:] = weight[:ramp][::-1]
        samples[start:stop] = np.clip(original + weight * (changed - original), -32767, 32767)
    with wave.open(path, "wb") as wav:
        wav.setparams(params)
        wav.writeframes(samples.tobytes())


def finish(sections, paths, outputs, timings, beats, synthesized):
    """Apply the same effects and time map to the preview, captions, camera and export."""
    for i, scene in enumerate(sections):
        if i not in synthesized:
            process(Path(paths[i]), outputs[i], scene, scene.get("pace", 1))
            ratio = voice.duration(outputs[i]) / voice.duration(paths[i])
            timings[i] = [{**w, "t": w["t"] * ratio, "d": w["d"] * ratio} for w in timings[i]]
            if i in beats:
                beats[i] = {k: t * ratio for k, t in beats[i].items()}
        if scene.get("tones"):
            apply_tones(outputs[i], timings[i], scene["tones"])

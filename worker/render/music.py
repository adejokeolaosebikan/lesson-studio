"""Light background music, generated from scratch so there is nothing to license.

Soft electric-piano arpeggios over a warm pad on a I-V-vi-IV chord progression, with a light shaker, in the style of
"positive corporate" stock tracks. Fades in and out. Ported unchanged from the old pipeline's make_music.py; the only
difference is that it is a function the renderer calls, not a script.
"""
import wave

import numpy as np

SR = 44100
BPM = 104
BEAT = 60 / BPM
# C major: C, G, Am, F (MIDI notes), one chord per bar
CHORDS = [[48, 55, 60, 64], [43, 50, 55, 59], [45, 52, 57, 60], [41, 48, 53, 57]]


def hz(m):
    return 440 * 2 ** ((m - 69) / 12)


def piano(f, dur):
    t = np.arange(int(dur * SR)) / SR
    tone = sum(a * np.sin(2 * np.pi * f * k * t) for k, a in ((1, 1), (2, 0.35), (3, 0.12), (4, 0.05)))
    env = np.exp(-t * 3.5) * np.minimum(1, t / 0.005)
    return tone * env


def pad(freqs, dur):
    t = np.arange(int(dur * SR)) / SR
    tone = sum(np.sin(2 * np.pi * f * d * t) for f in freqs for d in (0.997, 1.003)) / (2 * len(freqs))
    swell = np.minimum(1, t / 0.6) * np.minimum(1, (dur - t) / 0.6)
    return tone * swell


def shaker(dur, rng):
    n = int(dur * SR)
    noise = rng.standard_normal(n)
    noise = noise - np.convolve(noise, np.ones(8) / 8, mode="same")  # keep the hiss, drop the rumble
    t = np.arange(n) / SR
    return noise * np.exp(-t * 60)


def render(seconds):
    rng = np.random.default_rng(42)
    total = int(seconds * SR) + SR
    left, right = np.zeros(total), np.zeros(total)
    bar = 4 * BEAT
    t0, i = 0.0, 0
    while t0 < seconds:
        chord = CHORDS[i % len(CHORDS)]
        start = int(t0 * SR)
        p = pad([hz(m) for m in chord], bar) * 0.22
        end = min(total, start + len(p))
        left[start:end] += p[: end - start]
        right[start:end] += p[: end - start]
        # broken chord in eighth notes, an octave up, panned gently
        pattern = [0, 2, 1, 3, 2, 1, 3, 2]
        for k, idx in enumerate(pattern):
            s = int((t0 + k * BEAT / 2) * SR)
            if s >= total:
                break
            note = piano(hz(chord[idx] + 12), BEAT * 1.5) * 0.18
            e = min(total, s + len(note))
            pan = 0.35 + 0.3 * (k % 2)
            left[s:e] += note[: e - s] * (1 - pan)
            right[s:e] += note[: e - s] * pan
        for k in range(8):
            s = int((t0 + k * BEAT / 2) * SR)
            if s >= total:
                break
            sh = shaker(0.08, rng) * (0.05 if k % 2 else 0.025)
            e = min(total, s + len(sh))
            left[s:e] += sh[: e - s]
            right[s:e] += sh[: e - s]
        t0 += bar
        i += 1
    n = int(seconds * SR)
    mix = np.stack([left[:n], right[:n]], axis=1)
    fade_in, fade_out = int(1.5 * SR), int(3 * SR)
    mix[:fade_in] *= np.linspace(0, 1, fade_in)[:, None]
    mix[-fade_out:] *= np.linspace(1, 0, fade_out)[:, None]
    return mix / (np.abs(mix).max() + 1e-9) * 0.8


def write_wav(seconds: float, out_path: str) -> None:
    """Writes `seconds` of music to a 16-bit stereo wav file."""
    data = (render(seconds) * 32767).astype(np.int16)
    with wave.open(out_path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())

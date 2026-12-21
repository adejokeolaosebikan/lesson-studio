"""Light background music, generated from scratch so there is nothing to license.

An upbeat but gentle groove in G major (G, D, Em, C) at 100 BPM: a bright pad, a bouncy bass, a skipping marimba figure and
a very quiet hi-hat. It is meant to sit far under a voice, so nothing in it is loud or busy. The earlier slow, soft version
(long reverb, sparse notes) came across as sad, and the one before it (steady arpeggio plus shaker) as a ringtone.
Fades in and out. Everything is numpy arithmetic, so it needs no sound files.
"""
import wave

import numpy as np

SR = 44100
BPM = 100
BEAT = 60 / BPM
# G, D, Em, C as MIDI notes (root, third, fifth, octave or colour tone), one chord per bar
CHORDS = [[55, 59, 62, 67], [50, 57, 62, 66], [52, 59, 64, 67], [48, 55, 60, 64]]
CUTOFF = 5000  # Hz: rounds off the harshest top end
ROOM = 0.15    # how much of the sound is the small-room echo


def hz(m):
    return 440 * 2 ** ((m - 69) / 12)


def _t(dur):
    return np.arange(int(dur * SR)) / SR


def pad(freqs, dur):
    t = _t(dur)
    tone = np.zeros_like(t)
    for f in freqs:
        for d in (0.997, 1.003):  # two slightly detuned copies make it shimmer
            tone += np.sin(2 * np.pi * f * d * t) + 0.5 * np.sin(2 * np.pi * f * 2 * d * t)
    return tone / (2 * len(freqs)) * np.minimum(1, t / 0.25) * np.minimum(1, (dur - t) / 0.4)


def marimba(f, dur=0.9):
    t = _t(dur)
    return (np.sin(2 * np.pi * f * t) * np.exp(-t * 6) + 0.35 * np.sin(2 * np.pi * f * 4 * t) * np.exp(-t * 22)) * np.minimum(1, t / 0.002)


def bass(f, dur=0.5):
    t = _t(dur)
    return (np.sin(2 * np.pi * f * t) + 0.2 * np.sin(2 * np.pi * f * 2 * t)) * np.exp(-t * 5) * np.minimum(1, t / 0.004)


def hat(rng, dur=0.05):
    t = _t(dur)
    noise = rng.standard_normal(len(t))
    noise = noise - np.convolve(noise, np.ones(6) / 6, mode="same")  # keep the hiss, drop the rumble
    return noise * np.exp(-t * 75)


def _lowpass(x, cutoff):
    spec = np.fft.rfft(x, axis=0)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(spec * (1 / (1 + (f / cutoff) ** 4))[:, None], n=len(x), axis=0)


def _room(stereo, rng, wet=ROOM, seconds=0.9):
    n = int(seconds * SR)
    ir = np.stack([rng.standard_normal(n), rng.standard_normal(n)], 1) * np.exp(-_t(seconds) * 6)[:, None]
    size = len(stereo) + n
    fft = 1 << (size - 1).bit_length()
    out = np.fft.irfft(np.fft.rfft(stereo, fft, axis=0) * np.fft.rfft(ir, fft, axis=0), fft, axis=0)[: len(stereo)]
    out /= np.abs(out).max() + 1e-9
    return stereo * (1 - wet) + out * np.abs(stereo).max() * wet


def _add(buf, start, sig, gain, pan=0.5):
    s = int(start * SR)
    if s >= len(buf):
        return
    e = min(len(buf), s + len(sig))
    buf[s:e, 0] += sig[: e - s] * gain * (1 - pan)
    buf[s:e, 1] += sig[: e - s] * gain * pan


def render(seconds):
    rng = np.random.default_rng(11)
    buf = np.zeros((int((seconds + 3) * SR), 2))
    bar = 4 * BEAT
    t0, i = 0.0, 0
    while t0 < seconds + 2:
        ch = CHORDS[i % len(CHORDS)]
        _add(buf, t0, pad([hz(m) for m in ch], bar + 0.3), 0.20)
        for b in (0, 1.5, 2, 3.5):  # a bouncy bass: on the beat and just before the next
            _add(buf, t0 + b * BEAT, bass(hz(ch[0] - 12)), 0.34)
        for k, idx in zip((0, 0.75, 1.5, 2.5, 3, 3.5), (2, 3, 1, 3, 2, 1)):  # a catchy little skipping figure
            _add(buf, t0 + k * BEAT, marimba(hz(ch[idx] + 12)), 0.30, 0.35 + (0.3 if k % 1 else 0.0))
        for k in range(8):
            _add(buf, t0 + (k + 0.5) * BEAT / 2, hat(rng), 0.022 if k % 2 else 0.012, 0.6)
        t0 += bar
        i += 1
    n = int(seconds * SR)
    mix = _room(_lowpass(buf, CUTOFF), rng)[:n]
    fade_in, fade_out = min(int(1.0 * SR), n // 2), min(int(2.5 * SR), n // 2)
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

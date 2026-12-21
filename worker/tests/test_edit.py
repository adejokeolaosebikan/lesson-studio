import wave
from types import SimpleNamespace as Mark

import numpy as np
import pytest

from render.align import align_words
from render import tracks


def test_aligner_preserves_punctuation_and_resolves_tied_boundaries():
    spans = [Mark(text="One", start_time=0, end_time=.4), Mark(text="a", start_time=.4, end_time=.4),
             Mark(text="two", start_time=.4, end_time=.8), Mark(text="part", start_time=.8, end_time=1)]
    words = align_words(spans, "One, a two-part.")
    assert [w["w"] for w in words] == ["One,", "a", "two-part."]
    assert all(0 <= w["t"] < w["t"] + w["d"] <= 1 for w in words)
    assert all(w["t"] + w["d"] <= n["t"] for w, n in zip(words, words[1:]))
    tied = [Mark(text="A", start_time=0, end_time=0), Mark(text="test", start_time=0, end_time=.42)]
    a, b = align_words(tied, "A test")
    assert a["t"] == 0 and 0 < a["d"] <= b["t"] < b["t"] + b["d"] <= .42
    with pytest.raises(ValueError):
        align_words(spans, "One.")


def test_retired_reference_cannot_override_kokoro(monkeypatch, tmp_path):
    from render import pipeline
    calls = []

    def speak(text, speaker, rate, path):
        calls.append(speaker)
        with wave.open(path, "wb") as stream:
            stream.setparams((1, 2, 24000, 0, "NONE", "uncompressed"))
            stream.writeframes((10000 * np.sin(np.arange(48000) * .1)).astype("<i2").tobytes())
        return [dict(w=text, t=.1, d=1.5)]

    monkeypatch.setattr(pipeline, "speak", speak)
    scene = dict(narration="Hello.", reference={"src": "unused"}, pace=1.25, pitch=1, gain=-4, denoise=True)
    voices, words, estimated, paths, _ = pipeline.record_tracks(
        [scene], "kokoro:af_heart", "normal", [str(tmp_path / "a.mp3")], {}, lambda *_: None)
    assert calls == voices == ["kokoro:af_heart"]
    assert not estimated and words[0][0]["d"] == pytest.approx(1.2, abs=.1)
    assert tracks.voice.duration(paths[0]) == pytest.approx(1.6, abs=.1)
    assert max(tracks.peaks(paths[0])) > 0


def test_passage_pitch_and_gain_leave_neighbours_and_duration_unchanged(tmp_path):
    path = str(tmp_path / "original.wav")
    samples = (12000 * np.sin(np.arange(48000) * .1)).astype("<i2")
    with wave.open(path, "wb") as wav:
        wav.setparams((1, 2, 24000, 0, "NONE", "uncompressed"))
        wav.writeframes(samples.tobytes())
    words = [dict(t=i/2, d=.5, w=w) for i, w in enumerate("Keep this part intact".split())]
    tracks.apply_tones(path, words, [dict(first=1, end=3, pitch=2, gain=-6)])
    with wave.open(path) as wav:
        result = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2")
    assert np.array_equal(samples[:12000], result[:12000])
    assert np.array_equal(samples[36000:], result[36000:])
    assert 0 < result[12000:36000].std() < samples.std() * .7


def test_picker_samples_are_level_matched_after_mp3_encoding():
    from render.previews import ROOT, VOICE_IDS, measure

    for speaker in sorted(VOICE_IDS):
        loudness, peak = measure(ROOT / (speaker + ".mp3"))
        assert -21.5 <= loudness <= -19, (speaker, loudness)
        assert peak <= -1, (speaker, peak)

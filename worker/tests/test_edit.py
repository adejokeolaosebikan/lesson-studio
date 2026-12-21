import wave
from types import SimpleNamespace as Mark

import numpy as np
import pytest

from render.align import align_words
from render import qwen, tracks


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


def test_long_narration_preserves_words_and_bounds_generation():
    script = ("Read each line. " * 28 + "look " * 85).strip()
    parts = list(qwen.chunks(script))
    assert " ".join(parts) == script
    assert max(map(len, parts)) <= 300
    with pytest.raises(ValueError):
        list(qwen.chunks("x"*301))


def test_qwen_reuses_clean_audio_and_applies_new_filters_once(monkeypatch, tmp_path):
    calls = []

    def speak(text, speaker, path, reference):
        calls.append((text, speaker))
        with wave.open(str(path), "wb") as stream:
            stream.setparams((1, 2, 24000, 0, "NONE", "uncompressed"))
            stream.writeframes((10000 * np.sin(np.arange(48000) * .1)).astype("<i2").tobytes())

    monkeypatch.setattr(qwen, "synthesize", speak)
    monkeypatch.delenv("QWEN_ALIGN_PYTHON", raising=False)
    path = str(tmp_path / "slide.wav")

    def render(**fields):
        scene = dict(narration="Check the sound.", **fields)
        from render.pipeline import record_tracks
        voices, timings, estimated, _, _ = record_tracks(
            [scene], "qwen_ryan", "normal", [str(tmp_path / "slide.mp3")], {}, None, lambda *_: None)
        assert estimated == {0} and len(timings[0]) == 3
        assert max(tracks.peaks(path)) > 0
        return voices[0], tracks.voice.duration(path)

    assert render()[1] == pytest.approx(2, abs=.05)
    assert render(pace=1.25, pitch=1, gain=-4, denoise=True)[1] == pytest.approx(1.6, abs=.1)
    assert len(calls) == 1
    assert render(speaker="qwen_aiden")[0] == "qwen_aiden"
    assert len(calls) == 2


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

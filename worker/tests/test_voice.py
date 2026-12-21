"""Exercise the narration contract without requiring network access."""
import hashlib
import io
import socket
import wave
from types import SimpleNamespace

import pytest

from render import model, onnx_voice as voice


def test_download_is_verified_before_publish_and_cached(tmp_path, monkeypatch):
    monkeypatch.setenv("KOKORO_MODEL_DIR", str(tmp_path))
    monkeypatch.setattr(model, "DIGESTS", {"test": hashlib.sha256(b"correct").hexdigest()})
    responses = iter([b"invalid", b"correct"])
    monkeypatch.setattr(model, "urlopen", lambda url, timeout: io.BytesIO(next(responses)))
    with pytest.raises(RuntimeError, match="checksum"):
        model.prepare()
    assert not list(tmp_path.iterdir())
    model.prepare()
    assert (model.prepare() / "test").read_bytes() == b"correct"
    (tmp_path / "test").write_bytes(b"corrupt")
    with pytest.raises(RuntimeError, match="checksum"):
        model.prepare()


def test_word_timings_follow_written_numbers_across_pauses():
    parts = ["a", "bc de", "", "f"]
    marks = [SimpleNamespace(phoneme=c, start=i, end=i + 0.5) for i, c in enumerate("a bc def")]
    assert voice.word_times(["Pay", "$12", "—", "now."], parts, marks) == [
        {"w": "Pay", "t": 0, "d": 0.5},
        {"w": "$12", "t": 2, "d": 4.5},
        {"w": "now.", "t": 7, "d": 0.5},
    ]
    with pytest.raises(voice.NarrationError):
        voice.word_times(["Pay"], ["a"], [])


@pytest.mark.skipif(not (model.directory() / model.MODEL).exists(), reason="run python -m render.model first")
def test_offline_voice_covers_expanded_words_and_batch_joins(tmp_path, monkeypatch):
    def offline(*args):
        pytest.fail("local speech attempted a network connection")

    monkeypatch.setattr(socket.socket, "connect", offline)
    text = "Don't repeat the API fee of $34.50 on April 3rd. " * 12
    path = tmp_path / "voice.wav"
    words = voice.record(text, "af_heart", 0.9, path)
    assert [w["w"] for w in words] == text.split()
    with wave.open(str(path)) as wav:
        assert wav.getframerate() == 24000
        duration = wav.getnframes() / wav.getframerate()
    assert all(0 <= w["t"] < w["t"] + w["d"] <= duration for w in words)
    assert all(a["t"] + a["d"] <= b["t"] + 1e-6 for a, b in zip(words, words[1:]))


@pytest.mark.skipif(not (model.directory() / model.MODEL).exists(), reason="local model unavailable")
def test_number_preserves_context_and_question_timing(tmp_path):
    tokenizer = voice.narrator().tokenizer
    phrase = "We record the results. The record is ready."
    parts = voice.pronunciations(tokenizer, (phrase + " Why? Read 12,000.").split(), "en-us")
    assert parts[:8] == tokenizer.phonemize(phrase).split()
    assert parts[1] != parts[5] and " " in parts[-1]
    text = "Is that the last record? There are 12,000 in this batch."
    path = tmp_path / "question.wav"
    words = voice.record(text, "af_heart", .9, path)
    assert [w["w"] for w in words] == text.split()
    with wave.open(str(path)) as wav:
        duration = wav.getnframes() / wav.getframerate()
    assert words[-1]["t"] + words[-1]["d"] <= duration + .001
    assert all(a["t"] + a["d"] <= b["t"] + 1e-6 for a, b in zip(words, words[1:]))


def test_speak_only_clear_ranges_and_keep_original_caption_tokens():
    for original, expected in [("1-2 band", "1 to 2"), ("5–10 minutes", "5 to 10"),
                               ("3.5-4.5%", "3.5 to 4.5%"), ("3-1 score", "3-1"),
                               ("2026-03-11", "2026-03-11"), ("4-3", "4-3"), ("1-2", "1-2")]:
        assert voice.spoken_token(original.split(), 0) == expected


@pytest.mark.skipif(not (model.directory() / model.MODEL).exists(), reason="local model unavailable")
def test_range_caption_survives_real_synthesis(tmp_path):
    path = tmp_path / "range.wav"
    text = "Wait 10–20 minutes. Then check the result."
    marks = voice.record(text, "af_heart", .9, path)
    assert [m["w"] for m in marks] == text.split()
    assert all(a["t"] + a["d"] <= b["t"] + .001 for a, b in zip(marks, marks[1:]))

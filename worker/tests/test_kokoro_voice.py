"""Kokoro voice engine: word timings from its pieces, pace, and what happens when it isn't installed. The model is faked."""
import numpy as np
import pytest

from render import kokoro_voice as k
from render import voice as v
from render.config import voice_chain


class Tok:
    def __init__(self, text, start=None, end=None):
        self.text, self.start_ts, self.end_ts = text, start, end


class Piece:
    def __init__(self, seconds, tokens):
        self.audio = (np.sin(np.arange(int(24000 * seconds)) * 0.1) * 0.3).astype(np.float32)
        self.tokens = tokens


def test_ids_and_pace():
    assert k.is_kokoro("kokoro:af_heart") and not k.is_kokoro("en-US-EmmaNeural")
    assert k.voice_name("kokoro:af_heart") == "af_heart"
    assert k.speed_of("+0%") == 1.0 and k.speed_of("-10%") == 0.9 and k.speed_of("+10%") == 1.1


def test_words_get_their_times_and_later_pieces_start_after_earlier_ones():
    pieces, words = k.collect([
        Piece(2.0, [Tok("Hello", 0.1, 0.5), Tok(",", None, None), Tok("there", 0.6, 1.0)]),
        Piece(1.0, [Tok("Again", 0.2, 0.7)]),
    ])
    assert [w["w"] for w in words] == ["Hello,", "there", "Again"]
    assert words[0]["t"] == 0.1 and words[1]["t"] == 0.6
    assert abs(words[2]["t"] - 2.2) < 0.01  # second piece starts after the 2 s first piece
    assert len(pieces) == 2


def test_a_word_without_times_follows_the_one_before_it():
    _, words = k.collect([Piece(2.0, [Tok("One", 0.0, 0.5), Tok("two"), Tok("three", 1.0, 1.4)])])
    assert words[1]["t"] == 0.5 and words[1]["d"] > 0


def test_punctuation_is_not_a_word_but_sentence_marks_stay_on_the_word_before_so_captions_break_there():
    _, words = k.collect([Piece(2.0, [Tok("...", 0.0, 0.1), Tok("Okay", 0.1, 0.6), Tok("!", 0.6, 0.7), Tok("Next", 0.8, 1.2), Tok(",", None, None), Tok("one", 1.3, 1.6)])])
    assert [w["w"] for w in words] == ["Okay!", "Next,", "one"]


def test_speak_writes_an_mp3_and_returns_timings(monkeypatch, tmp_path):
    class Fake:
        def __call__(self, text, voice, speed):
            assert voice == "af_heart" and speed == .9
            yield Piece(2.0, [Tok("Hello", 0.1, 0.6), Tok("world", 0.7, 1.2)])
    monkeypatch.setattr(k, "_load", lambda: Fake())
    path = str(tmp_path / "v.mp3")
    words = k.speak("Hello world.", "kokoro:af_heart", "+0%", path)
    assert [w["w"] for w in words] == ["Hello", "world."] and (tmp_path / "v.mp3").stat().st_size > 1000


def test_a_model_that_fails_becomes_a_plain_error_not_a_crash(monkeypatch, tmp_path):
    class Broken:
        def __call__(self, *a, **kw):
            raise ValueError("boom with details")
    monkeypatch.setattr(k, "_load", lambda: Broken())
    with pytest.raises(RuntimeError, match="Kokoro voice failed: ValueError"):
        k.speak("Hi.", "kokoro:af_heart", "+0%", str(tmp_path / "v.mp3"))


def test_when_kokoro_is_not_installed_the_video_uses_the_backup_voice(monkeypatch, tmp_path):
    monkeypatch.setattr(k, "_pipeline", None)
    import builtins
    real = builtins.__import__
    monkeypatch.setattr(builtins, "__import__", lambda name, *a, **kw: (_ for _ in ()).throw(ImportError()) if name == "kokoro" else real(name, *a, **kw))
    async def fake_speak(text, voice, rate, path):
        open(path, "wb").write(b"mp3"); return [{"t": 0, "d": 1, "w": "hi"}]
    monkeypatch.setattr(v, "_speak", fake_speak)
    monkeypatch.setattr(v.time, "sleep", lambda s: None)
    used, timings = v.speak_all(["Hi there."], voice_chain("kokoro:af_heart"), "+0%", [str(tmp_path / "a.mp3")])
    assert used == "en-US-EmmaMultilingualNeural" and len(timings) == 1


def test_heart_falls_back_to_the_steady_microsoft_voice_first():
    assert voice_chain("kokoro:af_heart")[:2] == ["kokoro:af_heart", "en-US-EmmaMultilingualNeural"]

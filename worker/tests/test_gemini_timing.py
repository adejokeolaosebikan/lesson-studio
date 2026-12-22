"""Gemini sends no word timings, so they are worked out from the audio itself: speech start, speech end and pauses."""
import numpy as np
import pytest

from render import gemini_voice as G


def audio(*parts):
    """PCM bytes from (seconds, is_speech) stretches."""
    out = []
    for seconds, speech in parts:
        n = int(seconds * G.RATE)
        out.append((np.sin(np.arange(n) * 0.3) * (8000 if speech else 0)).astype("<i2"))
    return np.concatenate(out).tobytes()


def test_quiet_before_and_after_the_speech_does_not_move_the_words():
    words = G.sentence_timings("Open the app.", audio((0.5, False), (1.0, True), (0.7, False)))
    assert words[0]["t"] == pytest.approx(0.5, abs=0.02)
    assert words[-1]["t"] + words[-1]["d"] == pytest.approx(1.5, abs=0.02)


def test_the_words_after_a_comma_start_after_the_voices_pause():
    words = G.sentence_timings("First, restart.", audio((0.6, True), (0.4, False), (0.8, True)))
    assert [w["w"] for w in words] == ["First", "restart"]
    assert words[1]["t"] == pytest.approx(1.0, abs=0.02)


def test_a_comma_the_voice_did_not_pause_at_is_ignored():
    words = G.sentence_timings("Yes, go.", audio((0.2, False), (1.0, True)))
    assert words[0]["t"] == pytest.approx(0.2, abs=0.02)
    assert words[1]["t"] + words[1]["d"] == pytest.approx(1.2, abs=0.02)


def test_silent_audio_still_times_every_word():
    assert len(G.sentence_timings("Still here.", audio((1.0, False)))) == 2


def test_a_recording_times_later_sentences_from_the_joined_audio_at_the_chosen_pace(monkeypatch, tmp_path):
    monkeypatch.setattr(G, "_request", lambda *a, **k: audio((0.3, False), (1.0, True)))
    words = G.speak("One. Two.", "gemini:Fola", "+25%", str(tmp_path / "a.mp3"), "key")
    assert words[0]["t"] == pytest.approx(0.3 / 1.25, abs=0.02)
    assert words[1]["t"] == pytest.approx((1.3 + G.SENTENCE_GAP + 0.3) / 1.25, abs=0.02)


def test_a_slide_is_one_request_when_its_sentences_can_be_told_apart(monkeypatch, tmp_path):
    asked = []
    monkeypatch.setattr(G, "_request", lambda text, *a: asked.append(text) or audio((1.0, True), (0.6, False), (1.0, True)))
    words = G.speak("Open it. Save it.", "gemini:Fola", "+0%", str(tmp_path / "a.mp3"), "key")
    assert asked == ["Open it. Save it."]
    assert words[2]["t"] == pytest.approx(1.6, abs=0.02)


def test_a_slide_without_clear_pauses_is_recorded_sentence_by_sentence(monkeypatch, tmp_path):
    asked = []
    monkeypatch.setattr(G, "_request", lambda text, *a: asked.append(text) or audio((1.0, True)))
    G.speak("Open it. Save it.", "gemini:Fola", "+0%", str(tmp_path / "a.mp3"), "key")
    assert asked == ["Open it. Save it.", "Open it.", "Save it."]


def test_cards_in_a_one_take_slide_start_with_their_sentence():
    from render import beats
    b = [{"say": "Look here.", "show": None}, {"say": "First, open it.", "show": 0}, {"say": "Then save.", "show": 1}]
    words = [{"t": float(i), "d": 0.5, "w": "x"} for i in range(7)]
    assert beats.card_times_from_words(b, words) == {0: 2.0, 1: 5.0}
    assert beats.card_times_from_words(b, words[:-1]) is None


def test_a_card_slide_with_fola_is_recorded_once_and_its_cards_get_times(monkeypatch, tmp_path):
    from render import pipeline
    slide = {"design": "compare", "narration": "Look here. First, open it. Then save.", "cards": [{"title": "a"}, {"title": "b"}],
             "beats": [{"say": "Look here.", "show": None}, {"say": "First, open it.", "show": 1}, {"say": "Then save.", "show": 2}]}
    monkeypatch.setattr(pipeline.beat_voice, "usable", lambda s, i: [{**b, "show": None if b["show"] is None else b["show"] - 1} for b in s["beats"]])
    asked = []

    def fake_speak_all(texts, voices, rate, paths, on_slide=None):
        asked.extend(texts)
        return voices[0], [[{"t": float(n), "d": 0.5, "w": "x"} for n in range(7)]]

    monkeypatch.setattr(pipeline, "speak_all", fake_speak_all)
    cards = {}
    pipeline.narrate([slide], "gemini:Fola", "+0%", [str(tmp_path / "v.mp3")], {}, lambda *a: None, beat_out=cards)
    assert asked == [slide["narration"]]
    assert cards == {0: {0: 2.0, 1: 5.0}}

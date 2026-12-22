"""Google's premium voice (Fola): sentence timing, the key, and the fallback to the next voice."""
import io
import json
import urllib.error

import pytest

from render import gemini_voice as g
from render import voice as v
from render.voice import duration

KEY = "AIza-test-key-not-real"


def test_voice_ids_and_backups():
    assert g.is_gemini("gemini:Fola") and not g.is_gemini("kokoro:af_heart")
    assert g.voice_name("gemini:Fola") == "Fola"
    assert g.VOICES["Fola"] == "kokoro:af_heart"  # the free voice the team picked is Fola's backup


def test_text_is_spoken_one_sentence_at_a_time():
    assert g.split_sentences("First one. Second one! Third? Last") == ["First one.", "Second one!", "Third?", "Last"]


def test_word_times_follow_each_sentences_real_length():
    out = g.word_timings(["Hi there.", "Next."], [2.0, 1.0], gap=0.4)
    assert [w["w"] for w in out] == ["Hi", "there", "Next"]
    assert out[0]["t"] == 0.0 and abs(out[1]["t"] + out[1]["d"] - 2.0) < 0.01       # the words share the first sentence's 2 s
    assert abs(out[2]["t"] - 2.4) < 0.01                                              # the second starts after 2 s and the 0.4 s gap
    assert all(w["d"] > 0 for w in out)


def test_pace_setting_becomes_a_tempo():
    assert g._tempo("+0%") == 1.0 and abs(g._tempo("-10%") - 0.9) < 1e-9 and g._tempo("nonsense") == 1.0


def test_key_comes_from_the_environment_or_the_file(monkeypatch, tmp_path):
    monkeypatch.setenv("GEMINI_API_KEY", f" {KEY} ")
    assert g.api_key() == KEY
    monkeypatch.delenv("GEMINI_API_KEY")
    (tmp_path / ".lesson-studio").mkdir()
    (tmp_path / ".lesson-studio" / "gemini.env").write_text(f"OTHER=1\nGEMINI_API_KEY={KEY}\n", encoding="utf-8")
    monkeypatch.setattr(g.os.path, "expanduser", lambda p: str(tmp_path))
    assert g.api_key() == KEY
    (tmp_path / ".lesson-studio" / "gemini.env").write_text("GEMINI_API_KEY=\n", encoding="utf-8")
    assert g.api_key() is None


def _fake_pcm(seconds: float) -> bytes:
    return b"\x00\x01" * int(24000 * seconds)


def test_speak_without_clear_pauses_records_each_sentence_and_returns_timings(monkeypatch, tmp_path):
    calls = []
    monkeypatch.setattr(g, "_request", lambda text, name, key: calls.append((text, name, key)) or _fake_pcm(1.0 if text.startswith("One") else 0.5))
    path = str(tmp_path / "a.mp3")
    words = g.speak("One here. Two there.", "gemini:Fola", "+0%", path, KEY)
    assert calls == [("One here. Two there.", "Fola", KEY), ("One here.", "Fola", KEY), ("Two there.", "Fola", KEY)]
    assert abs(duration(path) - (1.0 + g.SENTENCE_GAP + 0.5)) < 0.2
    assert [w["w"] for w in words] == ["One", "here", "Two", "there"]
    assert abs(words[2]["t"] - (1.0 + g.SENTENCE_GAP)) < 0.01


def _http_error(code: int, body: str = "") -> urllib.error.HTTPError:
    return urllib.error.HTTPError("https://x", code, "err", {}, io.BytesIO(body.encode()))


def test_errors_never_contain_the_key(monkeypatch):
    monkeypatch.setattr(g.time, "sleep", lambda s: None)
    def boom(req, timeout):
        raise _http_error(400, f"bad key {KEY}")
    monkeypatch.setattr(g.urllib.request, "urlopen", boom)
    with pytest.raises(RuntimeError) as e:
        g._request("Hi.", "Fola", KEY)
    assert KEY not in str(e.value)


def test_a_used_up_daily_allowance_gives_up_at_once(monkeypatch):
    monkeypatch.setattr(g.time, "sleep", lambda s: pytest.fail("must not wait minutes for a daily limit"))
    def refused(req, timeout):
        raise _http_error(429, '{"error": {"details": [{"quotaId": "GenerateRequestsPerDayPerProjectPerModel"}], "x": "per_day"}}')
    monkeypatch.setattr(g.urllib.request, "urlopen", refused)
    with pytest.raises(RuntimeError, match="daily limit"):
        g._request("Hi.", "Fola", KEY)


def test_without_a_key_the_whole_video_moves_to_the_next_voice(monkeypatch, tmp_path):
    monkeypatch.setattr(g, "api_key", lambda: None)
    used = []
    async def fake_edge(text, voice, rate, path):
        used.append(voice)
        open(path, "wb").write(b"mp3")
        return [{"t": 0.0, "d": 0.2, "w": "Hi"}]
    monkeypatch.setattr(v, "_speak", fake_edge)
    monkeypatch.setattr(v.kokoro_voice, "is_kokoro", lambda x: False)
    voice, timings = v.speak_all(["Hi."], ["gemini:Fola", "en-US-EmmaMultilingualNeural"], "+0%", [str(tmp_path / "a.mp3")])
    assert voice == "en-US-EmmaMultilingualNeural" and used == ["en-US-EmmaMultilingualNeural"] and timings == [[{"t": 0.0, "d": 0.2, "w": "Hi"}]]


def test_with_a_key_fola_speaks_and_the_recording_is_reused(monkeypatch, tmp_path):
    monkeypatch.setattr(g, "api_key", lambda: KEY)
    calls = []
    def fake_speak(text, voice, rate, path, key):
        calls.append(text)
        open(path, "wb").write(b"mp3")
        return [{"t": 0.0, "d": 0.2, "w": "Hi"}]
    monkeypatch.setattr(g, "speak", fake_speak)
    path = str(tmp_path / "a.mp3")
    assert v.speak_all(["Hi."], ["gemini:Fola"], "+0%", [path])[0] == "gemini:Fola"
    assert json.load(open(path + ".json"))["voice"] == "gemini:Fola"
    v.speak_all(["Hi."], ["gemini:Fola"], "+0%", [path])
    assert calls == ["Hi."]  # the second run reuses the recording: no second paid request

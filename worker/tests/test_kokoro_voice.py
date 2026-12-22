import socket
import wave

import pytest

from render import model, onnx_voice, pipeline, voice
from render.config import VOICES


def test_no_runtime_download(tmp_path, monkeypatch):
    monkeypatch.setenv("KOKORO_MODEL_DIR", str(tmp_path))
    monkeypatch.setattr(model, "urlopen", lambda *_: pytest.fail("unexpected download"))
    with pytest.raises(RuntimeError, match="Kokoro is missing"):
        model.installed()


def test_failed_take_never_retries_another_voice(tmp_path, monkeypatch):
    calls = []

    def fail(text, preset, speed, path):
        calls.append(preset)
        raise RuntimeError("unavailable")

    monkeypatch.setattr(onnx_voice, "record", fail)
    with pytest.raises(RuntimeError, match="unavailable"):
        pipeline.narrate([dict(narration="Hi.")], "kokoro:af_bella", "+0%", [str(tmp_path / "v.mp3")],
                         {}, lambda *_: None)
    assert calls == ["af_bella"]


def test_only_identical_local_takes_reuse_the_cache(tmp_path, monkeypatch):
    calls = []

    def record(text, preset, speed, path):
        calls.append((preset, speed))
        with wave.open(str(path), "wb") as wav:
            wav.setparams((1, 2, 24000, 0, "NONE", "uncompressed"))
            wav.writeframes(bytes(48000))
        return [dict(t=.1, d=.5, w=text)]

    monkeypatch.setattr(onnx_voice, "record", record)
    path = str(tmp_path / "v.mp3")
    for name in ("kokoro:af_heart", "kokoro:af_heart", "kokoro:af_sarah"):
        assert voice.speak("Hello.", name, "+0%", path)[0]["w"] == "Hello."
    voice.speak("Hello.", "kokoro:af_sarah", "-10%", path)
    assert calls == [("af_heart", .9), ("af_sarah", .9), ("af_sarah", .81)]


@pytest.mark.skipif(not (model.directory() / model.MODEL).exists(), reason="run python -m render.model first")
def test_all_picker_voices_work_offline(tmp_path, monkeypatch):
    monkeypatch.setattr(socket.socket, "connect", lambda *_: pytest.fail("unexpected network access"))
    for name in VOICES:
        path = str(tmp_path / f"{name}.mp3")
        marks = voice.speak("Choose a lesson.", "kokoro:" + name, "+0%", path)
        assert [m["w"] for m in marks] == ["Choose", "a", "lesson."]
        assert marks[-1]["t"] + marks[-1]["d"] <= voice.duration(path) + .001


@pytest.mark.skipif(not (model.directory() / model.MODEL).exists(), reason="run python -m render.model first")
def test_audition_uses_local_kokoro(tmp_path, monkeypatch):
    from render.audition import preview

    monkeypatch.setattr(socket.socket, "connect", lambda *_: pytest.fail("unexpected network access"))
    data = dict(scene=dict(narration="Read this."), speaker="kokoro:bm_george", speed="normal")
    audio = preview(data, tmp_path, lambda _: pytest.fail("unexpected recording"))
    assert audio.startswith(b"RIFF") and len(audio) > 12000

from datetime import timedelta
from types import SimpleNamespace
import sys

from render import azure_voice, voice


def test_azure_word_times_use_seconds_and_ignore_punctuation(tmp_path, monkeypatch):
    callbacks = []
    synth = SimpleNamespace(synthesis_word_boundary=SimpleNamespace(connect=callbacks.append))

    def speak(markup):
        for kind in ("Word", "Punctuation"):
            callbacks[0](SimpleNamespace(boundary_type=kind, text="Draft", audio_offset=3500000,
                                         duration=timedelta(milliseconds=200)))
        return SimpleNamespace(get=lambda: SimpleNamespace(reason="done", audio_data=b"mp3"))

    synth.speak_ssml_async = speak
    api = SimpleNamespace(
        SpeechConfig=lambda **kw: SimpleNamespace(set_speech_synthesis_output_format=lambda x: None),
        SpeechSynthesisOutputFormat=SimpleNamespace(Audio24Khz48KBitRateMonoMp3=1),
        SpeechSynthesizer=lambda **kw: synth,
        SpeechSynthesisBoundaryType=SimpleNamespace(Word="Word"),
        ResultReason=SimpleNamespace(SynthesizingAudioCompleted="done"),
    )
    monkeypatch.setitem(sys.modules, "azure", SimpleNamespace(cognitiveservices=SimpleNamespace(speech=api)))
    monkeypatch.setitem(sys.modules, "azure.cognitiveservices", sys.modules["azure"].cognitiveservices)
    monkeypatch.setitem(sys.modules, "azure.cognitiveservices.speech", api)
    monkeypatch.setenv("AZURE_SPEECH_KEY", "fixture")
    monkeypatch.setenv("AZURE_SPEECH_REGION", "test")
    path = tmp_path / "voice.mp3"
    words = azure_voice.record("Draft", "en-US-JennyNeural", "+0%", str(path))
    assert words == [{"w": "Draft", "t": 0.35, "d": 0.2}]
    assert path.read_bytes() == b"mp3"


def test_switching_to_azure_invalidates_old_desktop_recordings(tmp_path, monkeypatch):
    path = tmp_path / "voice.mp3"
    path.write_bytes(b"audio")
    path.with_suffix(".mp3.json").write_text('{"text":"Draft","voice":"Jenny","rate":"+0%","words":[{"w":"Draft"}]}')
    monkeypatch.setenv("AZURE_SPEECH_KEY", "fixture")
    assert voice.cached("Draft", "Jenny", "+0%", str(path)) is None

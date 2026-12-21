import base64
import io
import wave

import pytest

from render import google_voice as provider, voice
from render.config import DEFAULT_VOICE, HEART, voice_chain


def test_request_and_word_clock(monkeypatch, tmp_path):
    import google.auth
    from google.auth.transport.requests import AuthorizedSession

    calls = []
    audio = io.BytesIO()
    with wave.open(audio, "wb") as out:
        out.setparams((1, 2, 24000, 0, "NONE", "uncompressed"))
        out.writeframes(b"\1\2" * 24000)

    class Reply:
        def raise_for_status(self):
            pass

        def json(self):
            return {"audioContent": base64.b64encode(audio.getvalue()).decode(),
                    "timepoints": [{"markName": "w1", "timeSeconds": .41}]}

    def post(self, url, **kw):
        assert url == provider.URL
        calls.append(kw["json"])
        return Reply()

    monkeypatch.setattr(google.auth, "default", lambda **kw: (google.auth.credentials.AnonymousCredentials(), None))
    monkeypatch.setattr(AuthorizedSession, "post", post)
    path = str(tmp_path / "voice.mp3")
    for _ in range(2):
        selected, words = voice.speak_all(["A&B <test>."], voice_chain(DEFAULT_VOICE), "-10%", [path])
        assert selected == DEFAULT_VOICE
        assert words[0][1]["t"] == .41
        assert words[0][1]["w"] == "<test>."
        assert voice.duration(path) == pytest.approx(1, abs=.001)
    assert len(calls) == 1
    body = calls[0]
    assert body["voice"]["name"] == "en-US-Neural2-F"
    assert body["audioConfig"]["speakingRate"] == .9
    assert body["enableTimePointing"] == ["SSML_MARK"]
    assert body["input"]["ssml"] == '<speak>A&amp;B <mark name="w1"/>&lt;test&gt;.</speak>'


def test_ssml_byte_limit_includes_tags_and_escapes():
    text = ("This & that. Résumé 日本語. " * 190).strip()
    pieces = list(provider.chunks(text))
    assert len(pieces) > 1
    assert all(len(ssml.encode()) <= 5000 for _, ssml in pieces)
    assert " ".join(token for tokens, _ in pieces for token in tokens) == text


def test_failure_on_second_clip_replaces_the_entire_group(monkeypatch, tmp_path):
    def cloud(text, rate, path):
        if text == "Two":
            raise RuntimeError("provider offline")
        return [dict(t=0, d=1, w="Google")]

    def local(text, speaker, rate, path):
        assert speaker == HEART
        return [dict(t=0, d=1, w="Local " + text)]

    monkeypatch.setattr(provider, "speak", cloud)
    monkeypatch.setattr(voice.kokoro_voice, "speak", local)
    selected, words = voice.speak_all(["One", "Two"], voice_chain(DEFAULT_VOICE), "+0%",
                                     [str(tmp_path / f"{i}.mp3") for i in range(2)])
    assert selected == HEART
    assert [w[0]["w"] for w in words] == ["Local One", "Local Two"]

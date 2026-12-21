"""A person's own recording of a slide: validation, clean-up, word timings and how it joins the video."""
import os
import subprocess

import numpy as np
import pytest

from render import own_voice as ov
from render import voice as v


def tone_wav(path, parts, rate=16000):
    """A WAV of (seconds, loud) pieces: loud ones are a tone, quiet ones silence."""
    import wave

    chunks = []
    for secs, loud in parts:
        n = int(rate * secs)
        chunks.append((np.sin(np.arange(n) * 0.3) * 9000).astype(np.int16) if loud else np.zeros(n, dtype=np.int16))
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
        w.writeframes(np.concatenate(chunks).tobytes())


GOOD = "11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222/abcd1234abcd.webm"


def test_a_slide_without_a_recording_has_no_path():
    assert ov.recording_path({"narration": "x"}, 1) is None
    assert ov.recording_path({"recording": {"src": ""}}, 1) is None


def test_a_valid_address_gives_its_storage_path():
    assert ov.recording_path({"recording": {"src": ov.PREFIX + GOOD}}, 1) == GOOD


@pytest.mark.parametrize("src", ["https://evil.example/a.webm", ov.PREFIX + "../../x.webm", ov.PREFIX + "a/b/c.exe"])
def test_an_address_that_is_not_ours_is_refused_with_a_message_naming_the_slide(src):
    with pytest.raises(ov.VoiceError, match="slide 3"):
        ov.recording_path({"recording": {"src": src}}, 3)


def test_clean_up_trims_the_silence_at_both_ends_and_makes_an_mp3(tmp_path):
    src = tmp_path / "in.wav"
    tone_wav(str(src), [(1.5, False), (2.0, True), (1.5, False)])
    out = str(tmp_path / "out.mp3")
    ov.clean_up_recording(src.read_bytes(), "wav", out)
    length = len(ov._pcm(out)) / ov.RATE
    assert 1.9 < length < 2.6  # about the 2 s of sound, not the 5 s file


def test_a_file_that_is_not_audio_gives_a_clear_message(tmp_path):
    with pytest.raises(ov.VoiceError, match="couldn't be read"):
        ov.clean_up_recording(b"this is not audio at all" * 100, "webm", str(tmp_path / "o.mp3"))


def test_pauses_between_sentences_set_the_sentence_times():
    x = np.concatenate([np.sin(np.arange(2 * 16000) * 0.3), np.zeros(8000), np.sin(np.arange(3 * 16000) * 0.3)]) * 0.3
    got = ov.sentence_lengths(x, ["Aaaa aaaa.", "Bbbb bbbb bbbb."])
    assert got is not None and abs(got[0] - 2.25) < 0.1 and abs(sum(got) - 5.5) < 0.02


def test_unclear_pauses_give_no_answer_so_the_whole_recording_is_spread_by_letters():
    x = np.sin(np.arange(5 * 16000) * 0.3) * 0.3
    assert ov.sentence_lengths(x, ["One.", "Two."]) is None


def test_words_share_each_sentence_by_letters():
    w = ov.word_timings(["Aa bbb.", "Cc."], [2.0, 1.0])
    assert [x["w"] for x in w] == ["Aa", "bbb", "Cc"]
    assert w[0]["t"] == 0 and w[2]["t"] == 2.0 and w[1]["t"] > w[0]["t"]


def test_prepare_cleans_each_recorded_slide_and_leaves_the_others_to_the_ai_voice(tmp_path):
    src = tmp_path / "rec.wav"
    tone_wav(str(src), [(0.5, False), (3.0, True), (0.5, False)])
    mp3s = [str(tmp_path / f"voice{i}.mp3") for i in (1, 2)]
    open(mp3s[1] + ".json", "w").write("{}")  # an old AI recording's cache must not survive
    sections = [{"narration": "Hello there. Second bit."}, {"narration": "x", "recording": {"src": ov.PREFIX + GOOD.replace(".webm", ".wav")}}]
    sections[0], sections[1] = sections[1], sections[0]
    sections[0]["narration"] = "Hello there. Second bit."
    got = ov.prepare(sections, lambda p: src.read_bytes(), mp3s)
    assert list(got) == [0] and os.path.getsize(mp3s[0]) > 0 and [w["w"] for w in got[0]] == ["Hello", "there", "Second", "bit"]
    assert os.path.exists(mp3s[1] + ".json")  # slide 2 has no recording: untouched


def test_a_recording_that_cannot_be_downloaded_stops_the_video_with_a_clear_message(tmp_path):
    sections = [{"narration": "Hi.", "recording": {"src": ov.PREFIX + GOOD}}]
    with pytest.raises(ov.VoiceError, match="slide 1 couldn't be loaded"):
        ov.prepare(sections, lambda p: None, [str(tmp_path / "v.mp3")])


def test_speak_all_skips_slides_that_have_their_own_recording(monkeypatch, tmp_path):
    spoken = []
    async def fake_speak(text, voice, rate, path):
        spoken.append(text); open(path, "wb").write(b"mp3"); return [{"t": 0, "d": 1, "w": "hi"}]
    monkeypatch.setattr(v, "_speak", fake_speak)
    own = {0: [{"t": 0, "d": 1, "w": "mine"}]}
    used, timings = v.speak_all(["one", "two"], ["en-US-X"], "+0%", [str(tmp_path / "a.mp3"), str(tmp_path / "b.mp3")], own=own)
    assert spoken == ["two"] and timings[0] == own[0] and used == "en-US-X"


def test_camera_keeps_silence_and_synchronizes_cards_to_recorded_phrases(tmp_path, monkeypatch):
    from render.pipeline import record_tracks
    from render.timeline import layer_times

    monkeypatch.delenv("QWEN_ALIGN_PYTHON", raising=False)
    src = tmp_path / "take.wav"
    tone_wav(str(src), [(.6, False), (1.5, True), (.5, False), (1.5, True), (.4, False)])
    recording = {"src": ov.PREFIX + GOOD.replace(".webm", ".camera.webm"), "denoise": True}
    slide = dict(design="compare", cards=[{}, {}], narration="First. Later.", recording=recording,
                 beats=[dict(say="First.", show=1), dict(say="Later.", show=2)], pace=1.25)
    paths = [str(tmp_path / f"v{i}.mp3") for i in range(2)]
    sections = [dict(recording=recording, narration="Intro."), slide]
    cameras = {}
    own = ov.prepare(sections, lambda _: src.read_bytes(), paths, cameras)
    assert cameras[1][1] == pytest.approx(4.5, abs=.02)
    _, words, estimated, tracks, beats = record_tracks(sections, "unused", "normal", paths, own, None, lambda *_: None)
    assert estimated == {0, 1}
    assert v.duration(tracks[1]) == pytest.approx(4.5 / 1.25, abs=.07)
    assert [w["t"] for w in words[1]] == pytest.approx([.6 / 1.25, 2.6 / 1.25], abs=.04)
    for at, word in zip(layer_times(2, beats[1], 5, 3.6), words[1], strict=True):
        assert 0 < 5 + word["t"] - at < .25


def test_personal_takes_keep_pause_timings_if_optional_alignment_fails(tmp_path, monkeypatch):
    from render import pipeline
    monkeypatch.setenv("QWEN_ALIGN_PYTHON", "missing")
    def unavailable(items):
        raise ValueError("alignment unavailable")
    monkeypatch.setattr(pipeline.tracks.qwen, "align", unavailable)
    src = tmp_path / "take.wav"
    tone_wav(str(src), [(1., True)])
    scene = {"narration": "Hello.", "recording": {"src": ov.PREFIX + GOOD}}
    paths = [str(tmp_path / "take.mp3")]
    own = ov.prepare([scene], lambda _: src.read_bytes(), paths)
    _, words, estimated, _, _ = pipeline.record_tracks([scene], "unused", "normal", paths, own, None, lambda *_: None)
    assert estimated == {0} and words[0][0]["w"] == "Hello"

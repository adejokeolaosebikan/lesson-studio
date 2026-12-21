import pytest

from render.pipeline import STAGE_WEIGHTS, clean_up, narration_tempo, overall, validate


def test_stage_weights_add_up_to_the_whole_job():
    assert sum(STAGE_WEIGHTS.values()) == pytest.approx(1.0)


def test_overall_progress_moves_forward_through_the_stages_and_never_leaves_0_to_1():
    points = [overall("shots", 0), overall("shots", 1), overall("voice", 0.5), overall("video", 0), overall("video", 1), overall("audio", 1)]
    assert points == sorted(points)
    assert points[0] == 0 and points[-1] == pytest.approx(1.0)
    assert overall("video", 5) <= 1.0 and overall("video", -3) >= overall("voice", 1)  # out-of-range input is clamped


def test_a_lesson_needs_two_slides_and_a_voiceover_on_each():
    validate({"sections": [{"narration": "a"}, {"narration": "b"}]})
    with pytest.raises(ValueError, match="at least two"):
        validate({"sections": [{"narration": "a"}]})
    with pytest.raises(ValueError, match="Slide 2 has no voiceover"):
        validate({"sections": [{"narration": "a"}, {"narration": "  "}]})
    with pytest.raises(ValueError):
        validate({})


def test_clean_up_removes_the_heavy_files_but_keeps_the_result_and_the_voice_recordings(tmp_path, monkeypatch):
    monkeypatch.delenv("KEEP_WORK", raising=False)
    (tmp_path / "shots").mkdir()
    (tmp_path / "shots" / "state0.png").write_bytes(b"x")
    for name in ("voices.wav", "music.wav", "video_only.mp4", "lesson.mp4", "captions.srt", "voice1.mp3", "voice1.mp3.json"):
        (tmp_path / name).write_bytes(b"x")
    clean_up(str(tmp_path))
    left = sorted(p.name for p in tmp_path.iterdir())
    assert left == ["captions.srt", "lesson.mp4", "voice1.mp3", "voice1.mp3.json"]


def test_clean_up_can_be_switched_off_and_never_fails_on_missing_files(tmp_path, monkeypatch):
    (tmp_path / "voices.wav").write_bytes(b"x")
    monkeypatch.setenv("KEEP_WORK", "1")
    clean_up(str(tmp_path))
    assert (tmp_path / "voices.wav").exists()
    monkeypatch.delenv("KEEP_WORK")
    clean_up(str(tmp_path / "nothing-here"))  # must not raise


def test_narration_fits_a_modest_overrun_without_speeding_up_pauses():
    speech = [28.5, 28.5]
    fixed = 1.2 + 0.35 + 2 * 0.4 + 3.2
    tempo = narration_tempo(speech, 59, "normal")
    assert sum(speech) / tempo + fixed == pytest.approx(59)
    assert narration_tempo(speech, 60, "normal") == 1
    assert narration_tempo(speech, 30, "normal") == 1.08
    assert narration_tempo(speech, None, "normal") == 1
    for speed in ("slower", "faster"):
        assert narration_tempo(speech, 58, speed) == 1


def test_caption_space_stays_clear_during_pauses():
    from types import SimpleNamespace

    from PIL import Image

    from render.video import CAPTION_BAND, H, W, render_frame

    slide = SimpleNamespace(start=0, frame=lambda t, size: Image.new("RGB", size, "blue"))
    timeline = SimpleNamespace(total=5, captions=[])
    white = Image.new("RGB", (W, H), "white")
    frame = render_frame(2, [slide], timeline, object(), white)
    assert frame.getpixel((W // 2, H - CAPTION_BAND - 1)) == (0, 0, 255)
    assert frame.getpixel((W // 2, H - CAPTION_BAND)) == (255, 255, 255)
    plain = render_frame(2, [slide], timeline, None, white)
    assert plain.getpixel((W // 2, H - 1)) == (0, 0, 255)


def test_recordings_override_speakers_and_fallback_applies_only_within_a_group(monkeypatch):
    from render import pipeline
    calls = []

    def fake_speak(texts, voices, rate, paths, on_slide):
        calls.append((texts, voices[0], paths))
        for i in range(len(paths)):
            on_slide(i, len(paths))
        return voices[0], [[{"w": t}] for t in texts]

    monkeypatch.setattr(pipeline, "speak_all", fake_speak)
    slides = [{"narration": "first"}, {"narration": "mine", "speaker": "en-US-EricNeural"},
              {"narration": "third", "speaker": "en-US-RogerNeural"}, {"narration": "last"}]
    voices, timings = pipeline.narrate(slides, "kokoro:af_heart", "+0%", list("abcd"),
                                       {1: [{"w": "mine"}]}, lambda *args: None)
    assert calls == [(["first", "last"], "kokoro:af_heart", ["a", "d"]), (["third"], "en-US-RogerNeural", ["c"])]
    assert voices == ["kokoro:af_heart", "Your own voice", "en-US-RogerNeural", "kokoro:af_heart"]
    assert [s[0]["w"] for s in timings] == ["first", "mine", "third", "last"]

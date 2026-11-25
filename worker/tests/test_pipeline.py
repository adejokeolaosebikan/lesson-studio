import pytest

from render.pipeline import STAGE_WEIGHTS, clean_up, overall, validate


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

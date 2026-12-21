"""Drawing the video in parallel chunks must give the same video as drawing it in one go."""
import subprocess

import imageio_ffmpeg
import numpy as np
import pytest
from PIL import Image

from render.config import FPS
from render.states import Entry
from render.timeline import build_timeline
from render.video import default_workers, draw_video, join_segments, split_ranges

FF = imageio_ffmpeg.get_ffmpeg_exe()


# ---------- cutting the frames into chunks ----------

@pytest.mark.parametrize("total,parts", [(100, 1), (100, 3), (7, 7), (7, 20), (2858, 6), (1, 4), (30, 5)])
def test_chunks_cover_every_frame_exactly_once_in_order(total, parts):
    r = split_ranges(total, parts)
    assert r[0][0] == 0 and r[-1][1] == total
    assert all(a[1] == b[0] for a, b in zip(r, r[1:])), "gap or overlap between chunks"
    assert all(b > a for a, b in r), "an empty chunk"


def test_chunks_are_nearly_equal_so_no_worker_is_left_waiting():
    sizes = [b - a for a, b in split_ranges(2858, 6)]
    assert max(sizes) - min(sizes) <= 1


def test_default_worker_count_is_sensible():
    assert 1 <= default_workers() <= 6


def test_render_workers_setting_overrides_the_default(monkeypatch):
    monkeypatch.setenv("RENDER_WORKERS", "2")
    assert default_workers() == 2
    monkeypatch.setenv("RENDER_WORKERS", "99")  # never more than six
    assert default_workers() == 6


@pytest.mark.parametrize("junk", ["", "0", "-3", "abc", "1.5"])
def test_nonsense_render_workers_setting_is_ignored(monkeypatch, junk):
    monkeypatch.setenv("RENDER_WORKERS", junk)
    assert 1 <= default_workers() <= 6


# ---------- joining ----------

def clip(path, color, seconds):
    subprocess.run([FF, "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"color=c={color}:s=320x180:r=30:d={seconds}",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", str(path)], check=True)


def frame_count(path):
    out = subprocess.run([FF, "-i", str(path), "-map", "0:v:0", "-c", "copy", "-f", "null", "-"], capture_output=True, text=True).stderr
    return int([l for l in out.splitlines() if "frame=" in l][-1].split("frame=")[1].split()[0])


def test_joining_keeps_every_frame_and_needs_no_re_encoding(tmp_path):
    a, b, out = tmp_path / "a.mp4", tmp_path / "b with 'quote'.mp4", tmp_path / "out.mp4"
    clip(a, "red", 1)
    clip(b, "blue", 2)
    join_segments([str(a), str(b)], str(out))
    assert frame_count(out) == frame_count(a) + frame_count(b) == 90
    assert not (tmp_path / "out.mp4.parts.txt").exists(), "the temporary list file should be removed"


def test_joining_works_with_relative_paths_as_the_command_line_uses(tmp_path, monkeypatch):
    # Regression: ffmpeg reads list entries relative to the list file's folder, which doubled a relative path.
    (tmp_path / "work" / "parts").mkdir(parents=True)
    monkeypatch.chdir(tmp_path)
    clip("work/parts/a.mp4", "red", 1)
    clip("work/parts/b.mp4", "blue", 1)
    join_segments(["work/parts/a.mp4", "work/parts/b.mp4"], "work/out.mp4")
    assert frame_count("work/out.mp4") == 60


# ---------- the whole thing: parallel == sequential ----------

def make_timeline(tmp_path):
    colors = [(200, 30, 30), (30, 160, 60), (30, 60, 200), (240, 200, 20)]
    paths = []
    for i, c in enumerate(colors):
        p = tmp_path / f"state{i}.png"
        Image.new("RGB", (640, 360), c).save(p)  # small pictures: the renderer scales anything to 1080p
        paths.append(str(p))
    entries = [Entry(0, [0], [{"start": True}]), Entry(1, [1, 2], [{"start": True}, {"card": 0, "words": ["alpha"]}])]
    words = lambda s: [{"t": i * 0.3, "d": 0.25, "w": w} for i, w in enumerate(s.split())]
    tl = build_timeline(entries, [1.0, 1.0], [words("one two three"), words("alpha beta gamma")])
    return paths, [e.states for e in entries], 3, tl


def decode_small(path, size=(64, 36)):
    """Every frame of the video, shrunk to 64x36, as numbers we can compare."""
    raw = subprocess.run([FF, "-loglevel", "error", "-i", str(path), "-vf", f"scale={size[0]}:{size[1]}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.uint8).reshape(-1, size[1], size[0], 3).astype(np.int16)


def test_parallel_video_matches_the_sequential_one(tmp_path):
    paths, state_index, outro, tl = make_timeline(tmp_path)
    one, many = tmp_path / "one.mp4", tmp_path / "many.mp4"

    assert draw_video(paths, state_index, outro, tl, str(one), False, workers=1) == 1
    assert draw_video(paths, state_index, outro, tl, str(many), False, workers=3) == 3

    a, b = decode_small(one), decode_small(many)
    assert len(a) == len(b) == int(tl.total * FPS), "frame counts differ"
    diff = np.abs(a - b).mean(axis=(1, 2, 3))
    assert diff.max() < 2.0, f"a frame differs by {diff.max():.1f} (worst frame {int(diff.argmax())})"

    # The seams between chunks must not show. step[k] is how much the picture changes from frame k to k+1; at a seam
    # that change must be about the same as the changes either side of it (a wrong time offset would make it jump).
    ranges = split_ranges(len(b), 3)
    step = np.abs(np.diff(b, axis=0)).mean(axis=(1, 2, 3))
    for _, end in ranges[:-1]:
        here = step[end - 1]
        around = max(step[end - 3], step[end - 2], step[end], step[end + 1])
        assert here <= around * 2 + 0.5, f"visible jump at the seam after frame {end - 1}: {here:.2f} vs {around:.2f} around it"
    assert not (tmp_path / "many.mp4.parts").exists(), "the temporary chunk folder should be removed"


def test_a_failing_chunk_reports_an_error_and_cleans_up(tmp_path):
    paths, state_index, outro, tl = make_timeline(tmp_path)
    (tmp_path / "state3.png").unlink()  # the closing card's picture is missing: the last chunk must fail
    out = tmp_path / "x.mp4"
    with pytest.raises(Exception):
        draw_video(paths, state_index, outro, tl, str(out), False, workers=3)
    assert not (tmp_path / "x.mp4.parts").exists()


def test_mux_keeps_final_picture_when_audio_ends_between_aac_packets(tmp_path):
    from render.video import mix_audio

    video = str(tmp_path / "picture.mp4")
    speech = str(tmp_path / "source.wav")
    output = str(tmp_path / "lesson.mp4")
    subprocess.run([FF, "-loglevel", "error", "-f", "lavfi", "-i", f"color=white:size=96x54:rate={FPS}",
                    "-frames:v", "1234", "-c:v", "libx264", video], check=True)
    subprocess.run([FF, "-loglevel", "error", "-f", "lavfi", "-i", "sine=d=0.3", speech], check=True)
    mix_audio(video, [speech], [1.2], 1234 / FPS, str(tmp_path), output)
    assert len(decode_small(output)) == 1234


@pytest.mark.parametrize("recovers", [True, False])
def test_short_audio_is_retried_once_before_replacing_the_export(tmp_path, monkeypatch, recovers):
    from render import video

    previous = tmp_path / "lesson.mp4"
    previous.write_bytes(b"previous")
    attempts = []

    def interrupted_mix(picture, recordings, starts, total, folder, path, *args):
        length = total if attempts and recovers else 1.2
        attempts.append(length)
        subprocess.run([FF, "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"sine=d={length}",
                        "-c:a", "aac", path], check=True)

    monkeypatch.setattr(video, "_mix_once", interrupted_mix)
    if recovers:
        video.mix_audio("video", [], [], 4, str(tmp_path), str(previous))
        assert previous.read_bytes() != b"previous"
    else:
        with pytest.raises(RuntimeError, match="audio duration"):
            video.mix_audio("video", [], [], 4, str(tmp_path), str(previous))
        assert previous.read_bytes() == b"previous"
    assert len(attempts) == 2


def test_webcam_inset_only_during_the_take_and_no_music_in_silence(tmp_path):
    from render.video import mix_audio
    video, take, mic, output = [str(tmp_path / f) for f in ("slides.mp4", "camera.mp4", "mic.wav", "out.mp4")]
    def generate(source, path):
        subprocess.run([FF, "-loglevel", "error", "-f", "lavfi", "-i", source, path], check=True)
    generate("color=white:size=640x360:rate=30:d=3", video)
    generate("color=red:size=320x240:rate=30:d=1", take)
    generate("sine=d=1", mic)
    mix_audio(video, [mic], [1], 3, str(tmp_path), output, cameras={0: ((tmp_path / "camera.mp4").read_bytes(), 1)})
    pixels = subprocess.check_output([FF, "-loglevel", "error", "-i", output, "-vf", "crop=8:8:480:120",
                                      "-f", "rawvideo", "-pix_fmt", "rgb24", "-"])
    frames = np.frombuffer(pixels, np.uint8).reshape(-1, 8, 8, 3)
    assert len(frames) == 90
    assert all(frames[t].mean() > 240 for t in (15, 75))
    assert frames[45, :, :, 0].mean() > 240 and frames[45, :, :, 1].mean() < 10
    pcm = subprocess.check_output([FF, "-loglevel", "error", "-i", output, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"])
    samples = np.frombuffer(pcm, "<i2")
    assert not samples[:14000].any() and not samples[34000:].any()
    assert samples[18000:30000].max() > 1000


def test_removing_music_restores_the_exact_dry_audio(tmp_path):
    from render.video import mix_audio
    video, take, output = [str(tmp_path / f) for f in ("slides.mp4", "voice.wav", "out.mp4")]
    for source, path in [("color=white:size=64x64:rate=30:d=3", video), ("sine=d=1", take)]:
        subprocess.run([FF, "-loglevel", "error", "-f", "lavfi", "-i", source, path], check=True)
    original = (tmp_path / "voice.wav").read_bytes()

    def export(volume):
        mix_audio(video, [take], [1], 3, str(tmp_path), output, music_volume=volume)
        return subprocess.check_output([FF, "-loglevel", "error", "-i", output, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"])

    dry = export(0)
    mixed = export(.02)
    assert any(mixed[:28000]) and not any(dry[:28000])
    assert dry == export(0)
    assert (tmp_path / "voice.wav").read_bytes() == original

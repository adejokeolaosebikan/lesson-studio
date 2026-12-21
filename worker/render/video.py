"""Draws the video frame by frame and mixes the sound. Ported from the old pipeline's render_v2.py.

How it works: for every frame (30 a second) we work out which slide picture is showing, crop and scale it a little for
the slow camera push, blend it with the previous picture while a card is fading in or a slide is changing, lay the caption
on top, and hand the finished frame to ffmpeg. Then ffmpeg adds narration and any presenter recordings.
"""
from __future__ import annotations

import math
import multiprocessing
import os
import shutil
import subprocess
import tempfile
import wave
from collections.abc import Callable
from concurrent.futures import ProcessPoolExecutor, wait
from dataclasses import dataclass

import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont

try:
    import lesson_frames
except ImportError:
    lesson_frames = None

from .config import CAPTION_HILITE, CRF, FADE, PAUSE, FOCUS_CAMERA, FOCUS_DIM, FOCUS_EDGE, FOCUS_HOLD, FOCUS_MOVE, FOCUS_ZOOM, FPS, H, INK, REVEAL, W, ZOOM, caption_font_path
from .layers import LayerSlide
from .timeline import Caption, Timeline

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
CAPTION_BAND = 126
Progress = Callable[[str, float, str], None]


def ease(x: float) -> float:
    """Smooth start and end (an S-curve) so fades and camera moves don't look mechanical."""
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


class CaptionPainter:
    """Word-by-word captions: white text on a dark pill, the word being spoken in red."""

    def __init__(self) -> None:
        self.font = ImageFont.truetype(caption_font_path(), 44)
        self.cache: dict[tuple[int, int, bool], Image.Image] = {}

    def image(self, chunk: list[dict], current: int, dark: bool = False) -> Image.Image:
        key = (id(chunk), current, dark)
        if key in self.cache:
            return self.cache[key]
        texts = [w["w"] for w in chunk]
        space = self.font.getlength(" ")
        widths = [self.font.getlength(t) for t in texts]
        text_w = sum(widths) + space * (len(texts) - 1)
        pad_x, pad_y, h = 34, 18, 44 + 2 * 18 + 8
        img = Image.new("RGBA", (int(text_w + 2 * pad_x), h), (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        d.rounded_rectangle((0, 0, img.width - 1, h - 1), radius=18, fill=INK + (215,))
        x = pad_x
        for i, (t, wd) in enumerate(zip(texts, widths)):
            highlight = (105, 243, 206) if dark else CAPTION_HILITE
            d.text((x, pad_y - 4), t, font=self.font, fill=highlight if i == current else (255, 255, 255))
            x += wd + space
        if img.width > W - 80:
            img = img.resize((W - 80, round(h * (W - 80) / img.width)), Image.LANCZOS)
        self.cache[key] = img
        return img


class CameraSource:
    """Keep one decoded copy per picture. Dense or nonstandard images use Pillow."""

    def __init__(self, path: str) -> None:
        with Image.open(path) as shot:
            self.width, self.height = shot.size
            image = shot.convert("RGB")
        self.image: Image.Image | None = image
        if lesson_frames and image.size == (3840, 2160) and (W, H, CAPTION_BAND) == (1920, 1080, 126):
            rgb = image.tobytes()
            mask = lesson_frames.flat_tiles(rgb)
            # Photograph-heavy slides offer little work to skip.
            if mask.count(b"\x01") >= len(mask) // 5:
                self.rgb, self.mask = rgb, mask
                self.image = None

    def resize(self, size: tuple[int, int], box: tuple[float, float, float, float]) -> Image.Image:
        if self.image is not None:
            return self.image.resize(size, Image.BICUBIC, box=box, reducing_gap=2.0)
        pixels = lesson_frames.resize(self.rgb, self.mask, size, box)
        return Image.frombytes("RGB", size, pixels)


def camera_at(t: float, start: float, end: float, direction: int, focus: list[tuple[float, tuple[float, float]]]) -> tuple[float, float, float]:
    """Where the camera is at time t: (centre x, centre y, zoom), centres as fractions of the picture.

    Without `focus` it is the slow push-in that drifts a little sideways. On a scene slide `focus` lists (when a card starts
    arriving, its centre): the camera starts on the whole slide, glides to each card as it arrives and holds there while the
    voice explains it, then pulls back to the whole slide a while after the last card. The crop never leaves the picture."""
    if not focus:
        p = min(1.0, max(0.0, (t - start) / max(0.1, end - start)))
        z = 1 + ZOOM * ease(p)
        return 0.5 + direction * (1 - 1 / z) / 4 * ease(p), 0.5, z
    if not FOCUS_CAMERA:
        return 0.5, 0.5, 1.0  # the picture stays still; only the spotlight (dim_at) follows the explanation
    keys = [(start, 0.5, 0.5, 1.0)] + [(tk - 0.1, c[0], c[1], 1 + FOCUS_ZOOM) for tk, c in focus]
    if focus[-1][0] + FOCUS_HOLD < end - 0.5:
        keys.append((focus[-1][0] + FOCUS_HOLD, 0.5, 0.5, 1 + ZOOM))
    i = max([j for j, k in enumerate(keys) if k[0] <= t] or [0])
    if i == 0:
        cx, cy, z = keys[0][1:]
    else:
        a, b = keys[i - 1], keys[i]
        m = ease((t - b[0]) / FOCUS_MOVE)
        cx, cy, z = (a[n] + (b[n] - a[n]) * m for n in (1, 2, 3))
    half = 1 / (2 * z)

    def keep(c: float) -> float:  # inside the picture, and not cropping more than FOCUS_EDGE off either side
        lo, hi = max(half, 1 - half - FOCUS_EDGE), min(1 - half, half + FOCUS_EDGE)
        return min(max(c, lo), hi) if lo <= hi else 0.5

    return keep(cx), 0.5, z  # sideways only: the footer line sits too near the bottom edge for the camera to move up or down


def dim_at(t: float, k: int, starts: list[float], end: float) -> float:
    """How faded card number `k` (its place in `starts`, the times the cards start arriving) is at time t: 0 = full strength.

    A card is at full strength while it is being explained; once the next card starts it fades towards the background, and
    when the camera pulls back after the last card everything comes back to full strength."""
    if t < starts[k] - 0.1:
        return 0.0  # not there yet
    d = 0.0
    if k + 1 < len(starts):
        d = FOCUS_DIM * ease((t - (starts[k + 1] - 0.1)) / 0.4)
    final = starts[-1] + FOCUS_HOLD
    if FOCUS_CAMERA and final < end - 0.5:  # (only with the camera: the pull-back is what brings everything back to full strength)
        d *= 1 - ease((t - final) / 0.6)
    return d


class Picture:
    """One slide's pictures with the camera move. Images load when first needed and are dropped once the video has moved on."""

    def __init__(self, paths: list[str], times: list[float], start: float, end: float, camera_dir: int, cuts: list[bool] | None = None, focus: list[tuple[float, tuple[float, float, float, float]]] | None = None) -> None:
        self.paths, self.times, self.start, self.end, self.dir = paths, times, start, end, camera_dir
        self.cards = focus or []  # (time it starts arriving, its box on the slide) for each card the camera should visit
        self.focus = [(t, (b[0] + b[2] / 2, b[1] + b[3] / 2)) for t, b in self.cards]
        self.cuts = cuts or [False] * len(paths)  # pictures that replace the last one outright instead of fading in
        self.push, self.shake, self.easing = ZOOM, 0, "smooth"
        self.animation = None
        self.focusX = self.focusY = None
        self._pose = None
        self._imgs: dict[int, CameraSource] = {}

    def _img(self, k: int) -> CameraSource:
        if k not in self._imgs:
            self._imgs[k] = CameraSource(self.paths[k])
        return self._imgs[k]

    def release(self) -> None:
        self._imgs.clear()
        self._pose = None

    def frame(self, t: float, size: tuple[int, int]) -> Image.Image:
        """The slide at time t: its current picture, fading in over the previous one, with the camera move."""
        path = self.animation.pose(t) if self.animation else None
        if path:
            if self._pose is None or self._pose[0] != path:
                self._pose = (path, CameraSource(path))
            return self._camera(self._pose[1], t, size)
        k = max(i for i, s in enumerate(self.times) if s <= t) if t >= self.times[0] else 0
        base = self._camera(self._img(k), t, size)
        if k > 0 and not self.cuts[k] and t - self.times[k] < REVEAL:
            prev = self._camera(self._img(k - 1), t, size)
            base = Image.blend(prev, base, ease((t - self.times[k]) / REVEAL))
        return base

    def _camera(self, img: CameraSource, t: float, size: tuple[int, int]) -> Image.Image:
        if self.cards and not (self.animation and self.animation.paths):
            return self._scene_camera(img, t, size)
        p = min(1.0, max(0.0, (t - self.start) / max(0.1, self.end - self.start)))
        progress = ease(p) if self.easing == "smooth" else p
        z = 1 + self.push * progress + self.shake
        sw, sh = img.width / z, img.height / z
        cx = img.width / 2 + self.dir * (img.width - sw) / 4 * ease(p)
        # Keep the excursion inside the overscan even at the first frame.
        cx += sw * self.shake * 0.2 * math.sin(t * 17)
        cy = img.height / 2 + sh * self.shake * 0.3 * math.sin(t * 23)
        if self.focusX is not None:
            cx = sw / 2 + (img.width - sw) * self.focusX / 100 + sw * self.shake * .2 * math.sin(t * 17)
        if self.focusY is not None:
            cy += (img.height - sh) * (self.focusY / 100 - .5)
        x = min(img.width - sw, max(0, cx - sw / 2))
        y = min(img.height - sh, max(0, cy - sh / 2))
        box = (x, y, min(img.width, x + sw), min(img.height, y + sh))
        return img.resize(size, box)

    def _scene_camera(self, img: CameraSource, t: float, size: tuple[int, int]) -> Image.Image:
        fx, fy, z = camera_at(t, self.start, self.end, self.dir, self.focus)
        sw, sh = img.width / z, img.height / z
        cx, cy = fx * img.width, fy * img.height
        # (a crop sitting exactly on the picture's edge can come out a hair outside it through rounding: the resizer refuses that)
        x0 = min(max(cx - sw / 2, 0.0), img.width - sw)
        y0 = min(max(cy - sh / 2, 0.0), img.height - sh)
        box = (x0, y0, x0 + sw, y0 + sh)
        out = img.resize(size, box)
        return self._spotlight(out, box, img, t) if self.cards else out

    def _spotlight(self, out: Image.Image, box: tuple[float, float, float, float], img: CameraSource, t: float) -> Image.Image:
        """Fade the cards that have already been explained towards the background, so the eye stays on the current one."""
        starts = [s for s, _ in self.cards]
        for k, (_, (bx, by, bw, bh)) in enumerate(self.cards):
            d = dim_at(t, k, starts, self.end)
            if d <= 0.004:
                continue
            pad = 0.006  # a little beyond the card so its shadow fades with it
            sx, sy = out.width / (box[2] - box[0]), out.height / (box[3] - box[1])
            x0 = max(0, round(((bx - pad) * img.width - box[0]) * sx)); y0 = max(0, round(((by - pad * 1.8) * img.height - box[1]) * sy))
            x1 = min(out.width, round(((bx + bw + pad) * img.width - box[0]) * sx)); y1 = min(out.height, round(((by + bh + pad * 1.8) * img.height - box[1]) * sy))
            if x1 <= x0 or y1 <= y0:
                continue
            colour = out.getpixel((max(0, x0 - 2), max(0, y0 - 2)))  # the background just outside the card's top-left corner
            region = out.crop((x0, y0, x1, y1))
            out.paste(Image.blend(region, Image.new("RGB", region.size, colour), d), (x0, y0))
        return out


@dataclass
class Job:
    """One chunk of the video: frames [start, end), drawn and encoded to its own segment file."""

    index: int
    start: int
    end: int
    shot_paths: list[str]
    state_index: list[list[int]]
    outro_state: int
    tl: Timeline
    seg_path: str
    captions_on: bool


def split_ranges(total: int, parts: int) -> list[tuple[int, int]]:
    """Cut `total` frames into `parts` contiguous, nearly equal ranges that together cover every frame exactly once."""
    parts = max(1, min(parts, total))
    base, extra = divmod(total, parts)
    out, at = [], 0
    for i in range(parts):
        n = base + (1 if i < extra else 0)
        out.append((at, at + n))
        at += n
    return out


def default_workers() -> int:
    """Use a bounded worker override, otherwise leave a couple of cores for the encoder and the user's PC."""
    forced = os.environ.get("RENDER_WORKERS", "").strip()
    if forced.isascii() and forced.isdigit() and int(forced) >= 1:
        return min(int(forced), 6)
    return max(1, min(6, (os.cpu_count() or 2) - 2))


# Set in each worker process (see _init_worker): one shared counter per chunk, so the parent can show overall progress.
_COUNTERS = None


def _init_worker(counters) -> None:
    global _COUNTERS
    _COUNTERS = counters


def _pictures(job: Job) -> list[Picture | LayerSlide]:
    pics: list[Picture | LayerSlide] = [
        LayerSlide(job.shot_paths[job.state_index[n][0]], s.layers, s.layer_times, s.start, s.camera_end)
        if s.layers else
        Picture([job.shot_paths[i] for i in job.state_index[n]], s.state_times, s.start, s.camera_end, s.camera_dir, s.cuts,
                [(t, b) for k, t in s.focus_cards if (b := s.focus_boxes.get(k))])
        for n, s in enumerate(job.tl.slides)
    ]
    for picture, slide in zip(pics, job.tl.slides):
        picture.animation, picture.focusX, picture.focusY = slide.animation, slide.focusX, slide.focusY
        picture.push, picture.shake, picture.easing = slide.push / 100, slide.shake / 100, slide.ease
    pics.append(Picture([job.shot_paths[job.outro_state]], [job.tl.outro_start], job.tl.outro_start, job.tl.total, 0))
    return pics


def render_frame(t: float, pictures: list, tl: Timeline, painter: CaptionPainter | None, white: Image.Image) -> Image.Image:
    """Everything that makes up the frame at time t. Depends only on t, so any frame can be drawn on its own."""
    idx = max(i for i, p in enumerate(pictures) if p.start <= t)
    # Keep the slide at a constant scale through pauses so subtitles never cover the lesson.
    size = (W * (H - CAPTION_BAND) // H, H - CAPTION_BAND) if painter else (W, H)
    img = pictures[idx].frame(t, size)
    if idx > 0 and t - pictures[idx].start < FADE:  # crossfade from the previous slide
        img = Image.blend(pictures[idx - 1].frame(t, size), img, ease((t - pictures[idx].start) / FADE))
    if painter:
        # Extend the stage behind word captions instead of surrounding dark footage with white.
        def backdrop(i):
            motion = getattr(pictures[i], "animation", None)
            if i == len(pictures)-1 and i > 0 and getattr(tl, "walkthrough_end", False):
                motion = pictures[i-1].animation
            return (13, 21, 32) if motion and motion.kind == "walkthrough" else (255, 255, 255)
        color = backdrop(idx)
        if idx > 0 and t - pictures[idx].start < FADE:
            alpha = ease((t - pictures[idx].start) / FADE)
            color = tuple(round(a+(b-a)*alpha) for a,b in zip(backdrop(idx-1),color))
        canvas = Image.new("RGB", (W,H), color)
        canvas.paste(img, ((W - img.width) // 2, 0))
        img = canvas
    # A timed recording trace, kept clear of both the lesson and the subtitles.
    wave = getattr(tl.slides[idx], "waveform", None) if idx < len(getattr(tl,"slides",())) else None
    if wave:
        slide = tl.slides[idx]
        pos = min(1., max(0., (t-slide.voice_start)/max(.01, slide.end-PAUSE-slide.voice_start)))
        draw = ImageDraw.Draw(img)
        y = round(size[1]*.951)
        for j, peak in enumerate(wave):
            x = round(W/2 + size[0]*.9*(j/len(wave)-.5))
            amp = max(1, round(peak**.5 * 1.8))
            draw.line((x,y-amp,x,y+amp), (105,243,206) if j/len(wave)<=pos else (58,86,99), width=3)
        x = round(W/2 + size[0]*.9*(pos-.5))
        draw.line((x,y-19,x,y+19), "white", width=3)
    if idx < len(getattr(tl, "slides", ())) and getattr(tl.slides[idx], "presenter", False):
        # Reserve a side column before drawing captions. Never cover a
        # screenshot, title or other slide content with the presenter.
        canvas = Image.new("RGB", (W, H), "white")
        stage = img.crop((0, 0, W, size[1])).resize((W - 352, round(size[1] * (W - 352) / W)))
        canvas.paste(stage, (0, (size[1] - stage.height) // 2))
        img = canvas
    if t < 0.6:
        img = Image.blend(white, img, ease(t / 0.6))
    if t > tl.total - 0.8:
        img = Image.blend(img, white, ease((t - (tl.total - 0.8)) / 0.8))
    if painter:
        cap = next((c for c in tl.captions if c.start <= t < c.end), None)
        if cap:
            cur = max([j for j, w in enumerate(cap.words) if cap.base + w["t"] <= t] or [0])
            ci = painter.image(cap.words, cur, bool(wave))
            img.paste(ci, ((W - ci.width) // 2, H - ci.height - 20), ci)
    return img


def render_range(job: Job) -> str:
    """Draws one chunk and encodes it to job.seg_path. Runs in a worker process (or in-process when there is just one chunk)."""
    pictures = _pictures(job)
    painter = CaptionPainter() if job.captions_on else None
    white = Image.new("RGB", (W, H), (255, 255, 255))
    enc = subprocess.Popen(
        [FFMPEG, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
         "-c:v", "libx264", "-preset", "medium", "-threads", "2", "-crf", str(CRF), "-pix_fmt", "yuv420p", job.seg_path],
        stdin=subprocess.PIPE,
    )
    last_idx = -1
    try:
        for n, f in enumerate(range(job.start, job.end)):
            t = f / FPS
            idx = max(i for i, p in enumerate(pictures) if p.start <= t)
            if idx != last_idx:  # moved on: free the pictures we won't need again (keeps memory flat)
                for old in pictures[: max(0, idx - 1)]:
                    old.release()
                last_idx = idx
            enc.stdin.write(render_frame(t, pictures, job.tl, painter, white).tobytes())  # type: ignore[union-attr]
            if _COUNTERS is not None and n % 5 == 0:
                _COUNTERS[job.index] = n + 1
    finally:
        if enc.stdin:
            enc.stdin.close()
        code = enc.wait()
    if code != 0:
        raise RuntimeError(f"ffmpeg failed while drawing part {job.index + 1} of the video (exit {code})")
    if _COUNTERS is not None:
        _COUNTERS[job.index] = job.end - job.start
    return job.seg_path


def join_segments(segments: list[str], out_path: str) -> None:
    """Joins the encoded chunks end to end without re-encoding them (lossless, and nearly instant).

    Each chunk starts on a keyframe, so they can be joined cleanly; and they were encoded with identical settings, which
    the join requires."""
    listing = out_path + ".parts.txt"
    with open(listing, "w", encoding="utf-8") as f:
        for s in segments:
            # Absolute paths: ffmpeg reads each entry relative to the list file's own folder, so a relative path gets doubled.
            f.write("file '" + os.path.abspath(s).replace("\\", "/").replace("'", "'\\''") + "'\n")
    try:
        subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listing,
                        "-c", "copy", "-movflags", "+faststart", out_path], check=True)
    finally:
        os.remove(listing)


def draw_video(
    shot_paths: list[str],
    state_index: list[list[int]],
    outro_state: int,
    tl: Timeline,
    out_path: str,
    captions_on: bool,
    on_progress: Progress | None = None,
    workers: int | None = None,
) -> int:
    """Writes the picture-only video (no sound yet) to out_path. Returns how many chunks were drawn at once."""
    frames = int(tl.total * FPS)
    parts = workers if workers is not None else default_workers()
    parts = max(1, min(parts, frames // FPS))  # no point in chunks shorter than a second
    ranges = split_ranges(frames, parts)
    seg_dir = out_path + ".parts"
    os.makedirs(seg_dir, exist_ok=True)
    jobs = [
        Job(i, a, b, shot_paths, state_index, outro_state, tl, os.path.join(seg_dir, f"part{i}.mp4"), captions_on)
        for i, (a, b) in enumerate(ranges)
    ]
    try:
        if len(jobs) == 1:
            render_range(jobs[0])
        else:
            ctx = multiprocessing.get_context("spawn")  # Windows has no fork; each worker starts fresh and loads only what it needs
            counters = ctx.Array("i", len(jobs), lock=False)
            with ProcessPoolExecutor(max_workers=len(jobs), mp_context=ctx, initializer=_init_worker, initargs=(counters,)) as pool:
                futures = [pool.submit(render_range, j) for j in jobs]
                while not all(f.done() for f in futures):
                    wait(futures, timeout=0.5)
                    if on_progress:
                        done = sum(counters)
                        on_progress("video", done / frames, f"Drawing the video: {int(done / FPS)} of {int(tl.total)} seconds ({len(jobs)} parts at once)")
                    if any(f.done() and f.exception() for f in futures):
                        for f in futures:
                            f.cancel()
                        break
                for f in futures:
                    f.result()  # re-raises the first failure, with its real message
        if on_progress:
            on_progress("video", 1.0, "Joining the parts of the video")
        join_segments([j.seg_path for j in jobs], out_path)
    finally:
        shutil.rmtree(seg_dir, ignore_errors=True)
    return len(jobs)


def _decoded_seconds(path: str) -> float:
    """Count decoded samples, ignoring any misleading container duration."""
    result = subprocess.run(
        [FFMPEG, "-nostdin", "-loglevel", "error", "-xerror", "-i", path, "-map", "0:a:0",
         "-af", "asetpts=N/SR/TB", "-progress", "pipe:1", "-f", "null", "-"],
        check=True, capture_output=True, text=True,
    )
    for line in reversed(result.stdout.splitlines()):
        if line.startswith("out_time_us="):
            return int(line.split("=", 1)[1]) / 1_000_000
    raise RuntimeError("Could not measure the exported audio duration")


def mix_audio(video_only: str, recordings: list[str], voice_starts: list[float], total: float, out_dir: str, out_path: str, tempo: float = 1.0,
              cues: list[tuple[float, str]] | None = None, cameras: dict[int, tuple[bytes, float]] | None = None,
              *, music_volume: float = 0.0) -> None:
    """Mix narration, cues, optional music and any presenter video for the new copy."""
    # A successful encoder exit can still leave only the opening silence. Do not replace a good export until the new audio decodes.
    expected = int(total * FPS) / FPS
    with tempfile.TemporaryDirectory(dir=os.path.dirname(os.path.abspath(out_path))) as scratch:
        candidate = os.path.join(scratch, "lesson.mp4")
        for _ in range(2):
            _mix_once(video_only, recordings, voice_starts, total, out_dir, candidate,
                      tempo, cues, cameras, music_volume)
            actual = _decoded_seconds(candidate)
            if abs(actual - expected) <= .05:
                os.replace(candidate, out_path)
                return
    raise RuntimeError(f"Exported audio duration {actual:.3f}s does not match {expected:.3f}s of video")


def _mix_once(video_only, recordings, voice_starts, total, out_dir, out_path, tempo, cues, cameras, music_volume):
    # Match draw_video's complete frames. With stream-copy and -shortest,
    # AAC packet boundaries can drop the final reordered video packets.
    picture_duration = int(total * FPS) / FPS
    voices = os.path.join(out_dir, "voices.wav")
    inputs: list[str] = []
    chains: list[str] = []
    adjust = f"atempo={tempo}," if tempo != 1 else ""
    for i, (recording, vs) in enumerate(zip(recordings, voice_starts)):
        inputs += ["-i", recording]
        ms = int(vs * 1000)
        chains.append(f"[{i}:a]{adjust}adelay={ms}|{ms}[v{i}]")
    mix = "".join(f"[v{i}]" for i in range(len(recordings)))
    for j, (when, cue) in enumerate(cues or []):
        hz, length = (1250, 0.06) if cue == "click" else (880, 0.45)
        chains.append(f"sine=f={hz}:d={length},afade=t=out:d={length},adelay={int(when*1000)}:all=1[c{j}]")
        mix += f"[c{j}]"
    subprocess.run(
        [FFMPEG, "-nostdin", "-y", "-loglevel", "error", *inputs, "-filter_complex",
         ";".join(chains) + f";{mix}amix=inputs={len(recordings)+len(cues or [])}:normalize=0,apad=whole_dur={picture_duration:.8f},atrim=duration={picture_duration:.8f}[a]",
         "-map", "[a]", "-ac", "2", "-ar", "48000", voices],
        check=True,
    )
    args = [FFMPEG, "-nostdin", "-y", "-loglevel", "error", "-i", video_only, "-i", voices]
    video = "0:v"
    filters = []
    for j, (i, (raw, original_length)) in enumerate((cameras or {}).items(), 2):
        # The camera and mic share one take. Scale the video to the processed
        # narration (including pace edits), never extend a face to the next slide.
        with wave.open(recordings[i]) as wav:
            length = wav.getnframes() / wav.getframerate()
        start = voice_starts[i]
        path = os.path.join(os.path.dirname(out_path), f"camera{i}")
        with open(path, "wb") as f:
            f.write(raw)
        args.extend(["-i", path])
        filters.append(
            f"[{j}:v]scale=288:216:force_original_aspect_ratio=increase,crop=288:216,setsar=1,"
            f"setpts=PTS*{length / original_length:.9f}+{start:.9f}/TB[cam{j}];"
            f"[{video}][cam{j}]overlay=W-w-32:32:eof_action=pass:repeatlast=0:"
            f"enable='gte(t,{start})*lt(t,{start + length})'[v{j}]"
        )
        video = f"v{j}"
    audio = "1:a"
    if music_volume:
        from .music import write_wav
        # Append after the camera inputs so their stream indexes never change.
        track = os.path.join(os.path.dirname(out_path), "music.wav")
        write_wav(picture_duration, track)
        args += ["-i", track]
        filters.append(
            f"[{2 + len(cameras or {})}:a]volume={music_volume}[music];"
            "[1:a]asplit[narration][side];"
            "[music][side]sidechaincompress=threshold=0.03:ratio=4:attack=30:release=500[quiet];"
            "[narration][quiet]amix=inputs=2:duration=first:normalize=0[mixed]"
        )
        audio = "[mixed]"
    if filters:
        args += ["-filter_complex", ";".join(filters)]
    if cameras:
        args += ["-map", f"[{video}]", "-c:v", "libx264", "-crf", str(CRF)]
    else:
        args += ["-map", video, "-c:v", "copy"]
    subprocess.run([*args, "-map", audio, "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out_path],
                   check=True)

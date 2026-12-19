# Lesson Studio renderer

Follow the [local setup](../README.md) to launch both processes. For separate services, start `python -m render.worker` from this directory with the same absolute STUDIO_DATA_DIR and private RENDER_TOKEN as the web server. APP_URL points at the local web server. Use --once to claim one available job, optionally setting VIDEO_JOB_ID. The worker needs Python 3.12 with modern SQLite, Chrome or Playwright Chromium, and a bold TrueType font. Set CAPTION_FONT to override font detection.

The worker claims a job in SQLite, checks ownership, embeds private screenshots and captures the editor's slide component in Chromium. Kokoro Heart is the default. Qwen3-TTS presets run locally on CPU when selected. Kokoro generates 24 kHz PCM audio locally and the worker maps predicted phoneme durations to the written words. Repeating a render reuses recordings for unchanged slides with matching voice, speed and engine. If the selected voice fails, the job stops.

Run `python -m render.qwen --personal` to stage the pinned CustomVoice, forced aligner and optional Base weights. Set STUDIO_MODELS to override the Qwen model root (default ~/.lesson-studio/models). Install qwen-asr==0.0.6 in a separate Python environment because its Transformers version conflicts with qwen-tts. Set QWEN_ALIGN_PYTHON to that interpreter when running the worker directly. An explicitly configured aligner failure stops the render. Without it, estimated times use sentence pauses and word lengths. Alignment follows the written English script and cannot verify whether the speaker read it correctly.

Use STUDIO_PYTHON to point the web server at the worker environment for audio previews. Use the same models and recordings on both processes. The preview runs a single bounded subprocess and uses the scene filters before music and final duration fitting. Qwen 0.6B has no instruction control in qwen-tts 0.1.1. Pitch shifts in semitones and pitch-preserving tempo changes use FFmpeg. Camera movement and cue markers use the final slide clock.

Run `python -m render.model` as the worker user before going offline. The first uncached narration also provisions missing files. The graph and voice bundle live in `~/.lesson-studio/models/kokoro-v1.1`. To stage them on another host, copy the directory and set KOKORO_MODEL_DIR to its absolute path. Both files must pass the SHA-256 checks in [model.py](render/model.py). Run `python -m render.previews` to regenerate the web samples after a voice or speed change.

For normal pace, a measured overrun above 5% can speed up the narration by at most 8%. Word timings use the same factor. Explicit slower and faster choices keep their selected pace.

Pillow draws reveals, transitions and captions. NumPy synthesizes the music. FFmpeg encodes H.264 and mixes AAC audio. The database records a video only after the private MP4 is on disk. A successful job includes the output duration and the elapsed times for photography, narration, drawing and mixing. The job and published selection are separate so a new render keeps the previously approved video.

Run `python -m pytest -q` here. For a production browser test, build web first, then run `python tests/editor_smoke.py` with Chrome installed and the speech models provisioned. The test starts with no saved voice and checks that Heart is selected and rendered. Add `--qwen` to test an explicit Ryan selection instead. Add `--fresh` for the closing card, reduced motion, media and approved package checks. The test prints its isolated temporary output directory. A standalone sample render needs a separately started web app with matching RENDER_TOKEN. Run `python -m render samples/sample-lesson.json --out out/sample` with APP_URL set.

## Frame rendering

Install the accelerator with `python -m pip install ./fastframes` from this directory. It needs a C compiler and Python development headers at build time. Confirm the build with `python -c "import lesson_frames"`. If the module is absent, the worker uses Pillow. Reinstall after changing the C source and restart the worker.

For standard 4K captures the renderer classifies tiles once. It skips filtering only where every contributing pixel has one color. Dense photographs, nonstandard inputs and machines without the extension use the original resize path. [Implementation notes and measurements](../docs/research/faster-video-frames.md) explain the tradeoffs.

### Reproduce a comparison

Start a web server with a shared RENDER_TOKEN and set APP_URL and RENDER_TOKEN for the worker. Use a new work folder. Capture once, then replay the same screenshots, narration timing, frame count and encoding settings on each revision. The replay writes a picture-only MP4. Add `--no-captions` to compare full-height slides.

```sh
KEEP_WORK=1 python -m render samples/sample-lesson.json --out out/bench
python benchmark_frames.py samples/sample-lesson.json out/bench out/fast.mp4
```

To benchmark the previous worker from the same checkout, export it and copy only the timing script. Run both commands in the same Python environment. The older code always uses Pillow. Compare SHA-256 values across runs on the same machine. Compare decoded frames separately if container metadata differs.

```sh
git -C .. archive HEAD^ worker | tar -x -C out/bench
cp benchmark_frames.py out/bench/worker/
python out/bench/worker/benchmark_frames.py samples/sample-lesson.json out/bench out/reference.mp4
```

Keep the benchmark directory private. It includes the source images and recordings.

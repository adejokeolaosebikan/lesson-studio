# Lesson Studio video worker

Turns an approved lesson into a narrated 1080p video: slides, narration, optional webcam takes and captions.

## How it works, in order

1. **Pictures.** The web app has a hidden page (`/render/slide`) that draws any slide. `render/shots.py` opens it in Chrome and
   photographs each slide state at 4K. Cards that appear one at a time get one photo per step.
   *Why this way:* the video then looks exactly like the slides the user approved, because it is the same drawing code.
2. **Voice.** `render/voice.py` uses the selected voice or the slide recording and keeps the time of every word.
   *Why word times:* they decide when a card appears (just before the voice says it) and which word is highlighted in the captions.
3. **Timeline.** `render/timeline.py` does the arithmetic: when each slide starts and ends, when each card appears, the captions.
   It has no I/O, so it is easy to test.
4. **Frames.** `render/video.py` draws 30 frames a second (slow camera push, crossfades, captions) and streams them to ffmpeg.
5. **Sound.** The export includes narration and explicit sound cues. Webcam takes occupy a reserved column during their own slide.

## Set up (once)

The Python packages live in a folder **outside OneDrive** so OneDrive doesn't try to sync ten thousand small files:

```powershell
python -m venv C:\Users\adejo\.lesson-studio\venv
C:\Users\adejo\.lesson-studio\venv\Scripts\python.exe -m pip install -r requirements.txt
```

Use an installed Chrome or run `playwright install chromium`. For Google Neural2, enable Cloud Text-to-Speech and billing for the worker project and supply Application Default Credentials to the render and audition workers. In Cloud Run use the attached service identity. For local development run `gcloud auth application-default login`. See [provider setup and timing](../docs/research/slide-narration-providers.md).

Install [Kokoro](requirements-kokoro.txt) and its language model as in the [container](Dockerfile) for local synthesis and fallback. When Google fails, the worker retries the entire Google speaker group with Heart. With neither engine available the render fails. Older Microsoft selections still use `edge-tts`.

## Make a test video

The web app must be running (`npm run dev` in `web/`). Then, from this folder:

```powershell
C:\Users\adejo\.lesson-studio\venv\Scripts\python.exe -m render samples/sample-lesson.json --out out/sample --app-url http://localhost:3000
```

The app address defaults to `http://localhost:3000`. The shared secret (`RENDER_TOKEN`) is read from `web/.env.local`.

## Run the tests

```powershell
C:\Users\adejo\.lesson-studio\venv\Scripts\python.exe -m pytest
```

`tests/test_parity.py` fails if the timing numbers here drift from `web/lib/timing.ts`. They must match: the app uses them to
predict the video's length.

## Speed (measured on this PC, 95-second video)

| Setup | Total time |
|---|---|
| One frame at a time, files in OneDrive (first version) | ~596 s |
| Six parts drawn at once, files in OneDrive | ~384 s |
| Six parts at once, files **outside** OneDrive | ~280 s |

- **Parts at once.** `render/video.py` cuts the video into time ranges and draws them in separate processes. Each encodes its
  own piece and the pieces are joined without re-encoding. Drawing alone scaled about 3x with six parts (the PC's other work
  was using most of the rest of the CPU). The result matches the one-at-a-time video: 0 of 2,869 frames differ visibly.
- **Keep working files out of OneDrive.** A video's working files are ~100 MB (4K pictures, audio mixes, video pieces).
  Inside a synced folder, OneDrive and Robocopy used about 5 of 8 cores syncing them. The app's worker already works in
  `C:\Users\<you>\.lesson-studio\work`; when you run `python -m render` by hand, pass an `--out` folder outside OneDrive too.
- **Where the rest of the time goes** (the last run): photographing 38 s (the app compiles the slide page the first time in
  development mode; a production build is much faster), drawing 225 s, sound 16 s. Drawing is limited by CPU, so a quieter PC
  or more cores shortens it directly.

## Known limits

- **edge-tts is an unofficial service.** Good for private testing, not for a public launch. Swapping in Azure Speech means
  changing `_speak` in `voice.py` only.
- **Captions use a Windows system font** (Segoe UI). For hosting elsewhere, set `CAPTION_FONT` to a bundled `.ttf` file.
- **Development-mode first photo is slow** (Next.js compiles the page the first time). A production build is much faster.

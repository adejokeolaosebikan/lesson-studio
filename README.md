# Lesson Studio

Turn a skill, plugin or brief into an editable lesson, then make a narrated MP4. The Next.js app and Python renderer run on the same computer. Both use SQLite directly.

## Quick start

Use Node 24, Python 3.12 with SQLite 3.38+ and Chrome. From the repository root on macOS or Linux run the following.

```sh
python3 -m venv "$HOME/.lesson-studio/qwen-venv"
"$HOME/.lesson-studio/qwen-venv/bin/python" -m pip install -r worker/requirements.txt ./worker/fastframes
(cd worker && "$HOME/.lesson-studio/qwen-venv/bin/python" -m render.model)
(cd worker && "$HOME/.lesson-studio/qwen-venv/bin/python" -m render.qwen --personal)
python3 -m venv "$HOME/.lesson-studio/align-venv"
"$HOME/.lesson-studio/align-venv/bin/python" -m pip install qwen-asr==0.0.6
cd web
npm ci
npm run build
npm run studio
```

The optional [frame accelerator](worker/README.md#frame-rendering) builds with a C compiler. Without it, the renderer uses Pillow.

On Windows, create the virtual environments under %USERPROFILE%\.lesson-studio in qwen-venv and align-venv and use Scripts\python.exe. If Chrome is unavailable, run the environment's Python with `-m playwright install chromium`. Set STUDIO_PYTHON to select another virtual environment.

Open [Lesson Studio](http://127.0.0.1:3100/signup) and create an account. The launcher starts both processes on the same machine and creates a fresh shared render token on each launch. Stop both with Ctrl+C. Use `npm run dev:local` for live editing. PORT changes the loopback port.

### Local voices

New lessons use **Kokoro Heart**. The Video step compares eight Kokoro voices and nine [Qwen3-TTS presets](docs/research/microsoft-voice-alternatives.md#6-qwen3-tts-customvoice) on the same English passage. Existing voice selections stay in effect. In Slides you can record or upload narration for any slide. It takes priority over generated speech. Keep the script in sync for captions.

The Qwen setup downloads several GB once. Omit `--personal` if you only want presets and direct recordings. The optional Base checkpoint synthesizes from your own voice sample. Studio keeps audio in the lesson on this computer. The launcher finds qwen-venv and align-venv automatically. With no aligner interpreter, Qwen and recorded speech use estimated word times. See [worker setup](worker/README.md) for overrides.

### Live providers

Set the following in web/.env.local and supply OPENROUTER_API_KEY in the environment. Restart after changes. With no writing provider selected, sample text is used.

```dotenv
AI_PROVIDER=openrouter
AI_MODEL=deepseek/deepseek-v4.1-flash
IMAGE_PROVIDER=openrouter
IMAGE_MODEL=anthropic/claude-haiku-5.5
```

This setup sends text and references to DeepSeek and screenshots to Claude. OpenRouter routes the writing and image requests. See [model selection](web/README.md#writing-model-selection) for per-author overrides.

## Storage and hosting

STUDIO_DATA_DIR defaults to ~/.lesson-studio/data. The studio.sqlite database holds accounts, hashed passwords, session digests, lessons, history, images, templates and the render queue. MP4s live in videos/ and cached speech in work/. Keep the whole directory private and outside the checkout. New accounts have three video requests per UTC day. Failed attempts do not count.

For a team, use a [persistent host](deploy/README.md), HTTPS and REQUIRE_APPROVAL=true. Existing accounts and lessons from an earlier backend are not transferred automatically.

## Video jobs and rendering

The [Python worker](worker/README.md) captures slides in Chrome, animates them with Pillow and adds word-timed narration and generated music. FFmpeg produces a 1920×1080 H.264/AAC file at 30 fps. Video approval is private to your account.

### The lesson workflow

A good lesson depends on decisions about what to teach, what to show, and what to say. Lesson Studio gives you a chance to review each of those decisions before a video is made.

| Step | What you do |
| --- | --- |
| **Idea** | Describe the topic and choose a direction. You can add pasted source material, Markdown or text files, and supported skill or plugin ZIPs as references. |
| **Outline & script** | Set the target length and speaking pace. You can add screenshots before writing the outline and confirm any descriptions the app suggests. Review the script and its source-check notes before building slides. |
| **Slides** | Edit the text, layout, and voiceover. Add pictures or capture a shared tab in a supported browser. Use a [template](#slide-templates) for the visual style, or open **Export** to save a PDF. |
| **Video** | Preview and choose a voice and decide whether captions appear on screen. Request a render once the slides are approved. |
| **Review** | Watch and compare renders, or choose **Edit video** on one version. Videos stay in the library until you delete them. Choose one to approve. |
| **Published** | Open or download the approved video. Published is the lesson's approval state. The video stays private in the account until you share the downloaded file. |

The lesson's progress shows which steps it has reached. You can revisit reached steps, and the approved idea stays fixed. Changing slides or narration after rendering can mark earlier videos as out of date. They remain available in **Review**.

### Slide templates

For a series of lessons with a consistent look, create a template under **Templates** and apply it in **Slides**. A template sets the colors, fonts, wordmark or logo, and footer. Importing a PowerPoint file extracts its theme into Lesson Studio's slide designs. The video worker draws slides with the same slide component the editor uses.

### Writing models

You can try the authoring flow with the built-in mock provider, which produces sample text without an external writing service. For live writing, the server has a default provider. A saved choice under **Profile → Writing model** takes precedence when that user next asks for ideas, an outline, or a slide revision. The model receives the text needed for that action, including reference text when used in the prompt.

The server default provider handles the separate check against lesson sources. The [video worker](#video-jobs-and-rendering) generates narration audio when it renders.

### Server default writing provider

These are server-side settings for [writing models](#writing-models). See the [writing model setup](web/README.md#writing-model-selection) for credentials read by the per-user catalog.

#### `AI_PROVIDER`

Selects the default writer. Accepts `mock`, `anthropic`, `groq`, `gemini`, `openrouter`, `ollama`, or `openai-compatible`. Defaults to `mock`. See [Writing models](#writing-models).

| Setting | Accepted value and default |
| --- | --- |
| `AI_MODEL` | Model ID for the OpenAI-compatible defaults. Groq defaults to `openai/gpt-oss-120b`. Set a model ID for the other compatible defaults. |
| `AI_BASE_URL` | OpenAI-compatible API base URL. Preset providers supply one. Set it for `openai-compatible`. |
| `OPENROUTER_API_KEY` | Used by the OpenRouter catalog and its default endpoint. The example uses `deepseek/deepseek-v4.1-flash`. |
| `IMAGE_PROVIDER` | Set to `openrouter` with IMAGE_MODEL or `anthropic` for separate screenshot analysis. Otherwise uses the default provider. |
| `AI_API_KEY` | Server default API key for an OpenAI-compatible provider. Optional for local Ollama. |
| `ANTHROPIC_API_KEY` | Server credential required by the Anthropic adapter. |
| `ANTHROPIC_BASE_URL` | Optional base URL override for the Anthropic SDK. Omit it to use the SDK default. |
| `ANTHROPIC_MODEL` | Model ID for the Anthropic adapter. Defaults to `claude-haiku-5-5`. |
| `ANTHROPIC_EFFORT` | `low`, `medium`, or `high`. Defaults to `medium`. |

The defaults live in the [provider selector](web/lib/ai/provider.ts) and [Anthropic adapter](web/lib/ai/anthropic.ts).

## Checks

Run `npm run lint`, `npx next typegen`, `npx tsc --noEmit`, `npm test` and `npm run build` in web/. Run `python -m pytest -q` in worker/ using its virtual environment.

### Editing and reviewing a draft video

After generation, open **Review → Edit video** on the version to change. The player, waveform and timed words refer to the original MP4. Drag over a spoken passage within one scene or click a word, edit the words or adjust their pitch and level, then choose **Replace passage**. Passage adjustments use word times, so check the result by ear. Editing the full narration resets these adjustments. You can type directly or ask your writing provider for a suggestion. After changing the text, export to get new word timings. The editor keeps a separate draft for each video. **Save draft** keeps it across visits. **Export new video** saves and queues a separate MP4 against your daily limit. It leaves the original video, approval and lesson plan intact. The approved package uses the exported narration.

* **Voice** previews the edited scene audio. Choose a speaker or read the displayed script, stop, listen and retake before accepting. For a recording, text edits change captions only. Reduce noise or adjust pitch, pace and level. To synthesize new lines in your own voice, accept a clean 3–90 second take and confirm ownership under **Use my voice with Qwen**. The reference stays local.
* **Tweaks** changes the title, camera push, easing, shake and opening sound. **Mix** sets defaults, captions and music level. **Theme** changes colors across the cut. **Media** adds and positions pictures. Show the draft slide to check layout. Play the exported video to verify final animation, captions and sound.
* Earlier videos without saved scene data are editable only if the original lesson revision still matches. For these, Studio uses the current template and available chapter data. Previously generated files stay playable.

Open **Review → Edit or make another video** to change the current lesson narration. Select a slide or seek in the matching render, change the words or speaker, and save. Older videos without chapter times use estimated slide times. The default voice applies to slides without an override. You can reset all overrides together, change the pace or turn off background music. **Make the video** creates a separate render and counts toward the normal daily limit.

To get feedback, open **Share draft** on one unapproved video. Enter an existing active Studio account on this installation. That account can play and save the video and leave timed comments under **Home → Shared with you for review**. Studio sends no email. The reviewer cannot see lesson files or other versions. Ending review, deleting the render or approving it deletes the review thread and stops further access. Copies already saved by the reviewer remain outside Studio. Use trusted accounts on a shared installation. A loopback-only server is accessible only on its host.

### Skill Swap files and handoff

**New → Add a skill or file** accepts a local Skill Swap skill-detail JSON response containing the skill and its versions. Studio reads the current approved, unwithdrawn version’s name, description and instructions. Only a single untrimmed Skill Swap reference carries its release identifiers into the handoff. These identifiers come from the selected file. Studio does not authenticate the export or check for later revocations.

Download the how-to guide from **Slides → Export**. After approving a render of the current script, **Published → Download lesson package** saves a ZIP with the guide, MP4 and a JSON manifest containing the video SHA-256 and available source identifiers. This is a local transfer file. No Skill Swap account is connected and no remote publication occurs.

### Narration-driven animation

Generate a lesson normally, then open **Review → Edit video → Tweaks**. Choose from 22 scene styles. Automatic can turn steps into a process, comparable quantities into bars, years into milestones and Question and Answer into a reveal. It also handles branches, Before and After revisions and marked screenshots. The writer can suggest the layout. For walkthroughs, capture the relevant tab or add a screenshot in the existing workflow, then confirm the target. The worker never operates your live account.

- Switch **Scene style** to **Original slide** to retain the standard reveals. Custom styling, unsuitable layouts and missing targets also use the original. A named control with missing or ambiguous word timing keeps its static mark.
- Adjust travel time, cue offset, row position or pointer entry, easing, camera focus and sounds. The draft preview uses the original soundtrack and last known timings. Export a new version to hear changes, regenerate cues and check captions. The previous video remains available.
- Check the narration and the correctness of each target. A geometrically valid marker can still identify the wrong button. The editor reports when the last export fell back or used even timing.

#### Animated walkthroughs

In **Media**, add screenshots of the steps you took, including the result. In **Tweaks → Scene style → Animated walkthrough**, choose a picture for each of up to eight steps per scene. Reuse a picture to move the camera or point to another control. Click a target or drag across the preview to mark a selection, arrow path or single line of text on a solid background. **Type** reveals existing text in that rectangle. Match **Field color** to its background. Check the framing at the chosen zoom. The walkthrough uses the selected pictures and step labels in place of the slide layout.

For example, show a blank form, reveal the completed field, click **Save**, then show the confirmation. Give each step a unique spoken phrase in narration order, or leave its cue blank to share the time between nearby cues. The draft estimates timing until export. If export flags a cue, make it more specific, move the steps apart or clear the cue. Use uncropped pictures without blur masks and remove private content before uploading.

**Automatic** can sequence plain screenshot collections or focus on a confirmed arrow target in a simple screenshot lesson. It keeps the original layout if the animation cannot fit or the voice cue cannot be located. Studio animates supplied captures and never clicks through the live product for you.

See [the 20 scene styles and sample lessons](docs/research/motion-library.md) for input formats, examples, checks and limits.

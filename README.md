# Lesson Studio

Lesson Studio turns a teaching idea into an editable script, a slide deck, and a narrated MP4. Use it to make a short lesson from a prompt, your own notes, or a training document. The browser app handles authoring and review. A separate Python worker makes the video.

**Quick starts** · [Draft a lesson in the browser](#draft-a-lesson-in-the-browser) · [Render a lesson from JSON](#render-a-lesson-from-json)

[Learn](#learn) · [Guides](#guides) · [Reference](#reference)

## Quick starts

### Draft a lesson in the browser

You'll create an account and reach the Slides step with an editable draft. You'll need Node.js 24 with npm and a Supabase project with Auth and Storage available. The [mock writing provider](#writing-models) lets you try the flow without a model API key.

1. Apply the [SQL migrations](web/supabase/migrations) to the Supabase project. On a fresh project, run each file once in filename order in the Supabase SQL Editor. On an existing project, apply the missing migrations in order.
2. Add the app's [Supabase URL](#next_public_supabase_url) and [publishable key](#next_public_supabase_publishable_key) to `web/.env.local`. Replace the example values and use [mock writing](#ai_provider) for the first run.

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   AI_PROVIDER=mock
   ```

3. From the repository root, install the locked dependencies and start the app.

   ```sh
   cd web
   npm ci
   npm run dev -- --port 3100
   ```

4. Open [Lesson Studio](http://localhost:3100) and create an account with your email and password. If Supabase requires email confirmation, allow `http://localhost:3100/auth/callback` as a redirect URL in the project's Auth settings and follow the confirmation link. See [Accounts and storage](#accounts-and-storage) for sign-in and approval options.
5. Open **New** and enter a topic, such as “How new team leads can give feedback that actually lands.” Select **Suggest ideas**, choose one, and select **Approve this idea**.
6. Set the length and speaking pace. Select **Write outline and script**, review the draft, then select **Approve and build slides**. The visual editor opens with the draft slides.

To inspect the first-visit screen before configuring a database, start the same development server and open the [first-visit preview](http://localhost:3100/dev-preview/first-visit). To render the draft from the browser, [start the video worker](#make-a-video-from-the-web-app).

### Render a lesson from JSON

Use the [sample lesson plan](worker/samples/sample-lesson.json) to exercise the [renderer](#video-jobs-and-rendering) directly. You'll need the web app, Python 3.12, Chrome or Playwright Chromium, and internet access for narration. The input comes from the sample file and the output stays on disk, so you can run this mode without Supabase credentials.

You can open the [pre-rendered sample](web/public/samples/sample-lesson.mp4) for a preview.

1. Set a [render token](#render_token) in `web/.env.local`. Generate one with `openssl rand -hex 32` and save it as `RENDER_TOKEN`. From `web/`, run `npm ci` and `npm run dev -- --port 3100`.
2. From the repository root, set up the worker on macOS or Linux. On Windows, use the [worker's PowerShell setup](worker/README.md#set-up-once).

   ```sh
   cd worker
   python3.12 -m venv "$HOME/.lesson-studio/venv"
   source "$HOME/.lesson-studio/venv/bin/activate"
   python -m pip install -r requirements.txt
   python -m render.model
   ```

   If Chrome is unavailable, install the bundled browser with `python -m playwright install chromium`. On macOS, point [CAPTION_FONT](#caption_font) to a local font before rendering.

   ```sh
   export CAPTION_FONT='/System/Library/Fonts/Supplemental/Arial Bold.ttf'
   ```

3. From `worker/`, run the [renderer command](#render-command) and open `out/sample/lesson.mp4` when it finishes. The output directory also contains the caption file and timing data.

   ```sh
   python -m render samples/sample-lesson.json --out out/sample --app-url http://localhost:3100
   ```

## Learn

### The lesson workflow

A good lesson depends on decisions about what to teach, what to show, and what to say. Lesson Studio gives you a chance to review each of those decisions before a video is made.

| Step | What you do |
| --- | --- |
| **Idea** | Describe the topic and choose a direction. You can add pasted source material, Markdown or text files, and supported skill or plugin ZIPs as references. |
| **Outline & script** | Set the target length and speaking pace. You can add screenshots before writing the outline and confirm any descriptions the app suggests. Review the script and its source-check notes before building slides. |
| **Slides** | Edit the text, layout, and voiceover. Add pictures or capture a shared tab in a supported browser. Use a [template](#slide-templates) for the visual style, or open **Export** to save a PDF. |
| **Video** | Choose a voice and whether captions appear on screen. Request a render once the slides are approved. |
| **Review** | Watch and compare the renders for this lesson. Videos stay in the library until you delete them. Choose one to approve. |
| **Published** | Open or download the approved video. Published is the lesson's approval state. The video stays private in the account until you share the downloaded file. |

The lesson's progress shows which steps it has reached. You can revisit reached steps, and the approved idea stays fixed. Changing slides or narration after rendering can mark earlier videos as out of date. They remain available in **Review**.

### Slide templates

For a series of lessons with a consistent look, create a template under **Templates** and apply it in **Slides**. A template sets the colors, fonts, wordmark or logo, and footer. Importing a PowerPoint file extracts its theme into Lesson Studio's slide designs. The video worker draws slides with the same slide component the editor uses.

### Writing models

You can try the authoring flow with the built-in mock provider, which produces sample text without an external writing service. For live writing, the server has a default provider. A saved choice under **Profile → Writing model** takes precedence when that user next asks for ideas, an outline, or a slide revision. The model receives the text needed for that action, including reference text when used in the prompt.

The server default provider handles the separate check against lesson sources. The [video worker](#video-jobs-and-rendering) generates narration audio when it renders.

### Accounts and storage

Supabase Auth handles email and password sign-in. **Continue with Google** uses the Google provider configured in Supabase. Both the Google flow and the email confirmation flow use the app's `/auth/callback` route. Allow that route for every app origin you use.

The [schema migrations](web/supabase/migrations) add the profile signup trigger, lesson data, templates, activity and jobs, and private storage for videos and slide images. Row-level security scopes access by account. In an [approval-gated setup](#require_approval), the owner sets the user's `approved` field in `public.profiles` after sign-up.

### Video jobs and rendering

Rendering can take several minutes, so the app sends requests to the Supabase job queue. The worker claims a job and uses Playwright to capture slide states from the app's token-protected `/render/slide` page. Kokoro generates narration locally on the worker. Authors can preview eight voices and adjust pace, pitch and level. Heart is the default. A slide’s own audio or webcam take overrides generated speech. The worker times each animation against narration. Those timings drive slide reveals and captions. FFmpeg encodes the 1080p MP4. The worker uploads the file to private storage and updates the job so the video appears in **Review**.

The [worker notes](worker/README.md) cover the render stages, timing tests, and local voice installation.

## Guides

### Make a video from the web app

Start the [web app](#draft-a-lesson-in-the-browser), configure the [shared token](#render_token), and install the [worker dependencies](#render-a-lesson-from-json). You'll run the queue worker in a second terminal and download a video from **Published**.

1. In the worker user's home directory, create `~/.lesson-studio/worker.env` and set [SUPABASE_SERVICE_ROLE_KEY](#supabase_service_role_key) to the server secret for the same Supabase project as the web app. Keep this file outside the checkout. The worker reads the URL and token from `web/.env.local` by default.
2. Set [APP_URL](#app_url) to the address the worker can use to reach the web app. Use `APP_URL=http://localhost:3100` in the worker configuration if you used the browser quick start. Set [CAPTION_FONT](#caption_font) in the worker shell if needed.
3. From `worker/` with the virtual environment active, start the process and leave it running. Windows users can use [start-worker.bat](worker/start-worker.bat) with the virtual environment installed in the documented location.

   ```sh
   python -m render.worker
   ```

4. In a lesson with approved slides, open **Video**, set the voice and captions, and choose **Make the video**.
5. In **Review**, play the finished video and choose **Approve this one**. Open **Published** and select **Download**.

### Choose a writing model

Open **Profile → Writing model**, select a provider and model, and choose **Use selected model**. Use **Use server default** to clear your saved choice. See the [writing model setup](web/README.md#writing-model-selection) for catalog credentials and the [server default settings](#server-default-writing-provider) for deployment configuration.

### Run the project checks

From `web/`, with the dependencies installed:

```sh
npm test
npm run lint
npm run build
```

From `worker/`, with its virtual environment active:

```sh
python -m pytest
```

The web suite checks writing, lesson state, and editor behavior. The worker suite covers the queue, rendering logic, and [timing parity](worker/tests/test_parity.py) with the web app. For a check that exercises Chrome, speech synthesis, and the encoder together, use the [sample render](#render-a-lesson-from-json).

### Troubleshoot video rendering

| Symptom | What to check |
| --- | --- |
| The lesson stays queued | Confirm [the queue worker is running](#make-a-video-from-the-web-app) and is connected to the same Supabase project as the web app. |
| The slide renderer returns 404 | Check the worker's [APP_URL](#app_url) and compare the [RENDER_TOKEN](#render_token) used by the app and worker. Restart the app after changing its environment. |
| **The slide fonts didn't load** | Check that the worker can download the bundled slide fonts from the same web app. Use a current worker that recognizes Chrome's `openSans` family name. [See the font check.](worker/render/shots.py) |
| The caption font is missing | Set [CAPTION_FONT](#caption_font) to an existing TrueType font on the worker machine. |
| Local Kokoro narration failed | Check the selected voice, installed model and worker log. Run `python -m render.model` from `worker/` to verify the bundle. |

## Reference

### Web environment

Set these values in `web/.env.local` for development or in the web server's environment when deploying.

#### `NEXT_PUBLIC_SUPABASE_URL`

The Supabase project's HTTP(S) API URL. Required to connect [Auth and Storage](#accounts-and-storage).

#### `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

The project's publishable key, used by the web app for [user sessions and storage](#accounts-and-storage). Use the project's matching API URL.

#### `NEXT_PUBLIC_SUPABASE_ANON_KEY`

The legacy project's anon key. The web app reads it as a fallback when the [publishable key](#next_public_supabase_publishable_key) is unset. See [Accounts and storage](#accounts-and-storage).

#### `REQUIRE_APPROVAL`

Set to `true` to require [account approval](#accounts-and-storage) before a signed-in user can enter the app. Defaults to off.

#### `RENDER_TOKEN`

The shared secret for [slide rendering](#video-jobs-and-rendering). The web app requires at least 16 characters. Generate a random, URL-safe value and give the worker the same value. The rendering route returns 404 when the token is absent or invalid.

### Server default writing provider

These are server-side settings for [writing models](#writing-models). See the [writing model setup](web/README.md#writing-model-selection) for credentials read by the per-user catalog.

#### `AI_PROVIDER`

Selects the default writer. Accepts `mock`, `anthropic`, `groq`, `gemini`, `openrouter`, `ollama`, or `openai-compatible`. Defaults to `mock`. See [Writing models](#writing-models).

| Setting | Accepted value and default |
| --- | --- |
| `AI_MODEL` | Model ID for the OpenAI-compatible defaults. Groq defaults to `openai/gpt-oss-120b`. Set a model ID for the other compatible defaults. |
| `AI_BASE_URL` | OpenAI-compatible API base URL. Preset providers supply one. Set it for `openai-compatible`. |
| `AI_API_KEY` | Server default API key for an OpenAI-compatible provider. Optional for local Ollama. |
| `ANTHROPIC_API_KEY` | Server credential required by the Anthropic adapter. |
| `ANTHROPIC_BASE_URL` | Optional base URL override for the Anthropic SDK. Omit it to use the SDK default. |
| `ANTHROPIC_MODEL` | Model ID for the Anthropic adapter. Defaults to `claude-haiku-5-5`. |
| `ANTHROPIC_EFFORT` | `low`, `medium`, or `high`. Defaults to `medium`. |

The defaults live in the [provider selector](web/lib/ai/provider.ts) and [Anthropic adapter](web/lib/ai/anthropic.ts).

### Worker environment

The [queue worker](#video-jobs-and-rendering) loads shared values from `web/.env.local`, then optional overrides from [worker/.env](worker/.env.example). Values in the home-directory `~/.lesson-studio/worker.env` take precedence over those files. The process environment takes precedence for the queue worker's supported settings.

#### `APP_URL`

Base URL the worker uses to reach the [slide renderer](#video-jobs-and-rendering). Both the queue worker and the [one-off renderer](#render-command) default to `http://localhost:3000`. The one-off renderer also accepts an explicit URL.

#### `SUPABASE_SERVICE_ROLE_KEY`

Required by the [queue worker](#video-jobs-and-rendering). Accepts a Supabase server secret key or legacy `service_role` key. Set it in the worker's home-directory configuration or private process environment.

#### `CAPTION_FONT`

Path to a TrueType font in the worker's process environment. The [renderer](#video-jobs-and-rendering) checks standard Windows fonts and the usual Linux DejaVu Sans Bold path when this is unset.

| Setting | Accepted value and default |
| --- | --- |
| `SUPABASE_URL` | API URL for the [job queue and video storage](#video-jobs-and-rendering). Falls back to the app's [Supabase URL](#next_public_supabase_url). |
| `WORK_DIR` | Directory where the queue worker stores [rendering](#video-jobs-and-rendering) working files. Defaults to `~/.lesson-studio/work`. |
| `KEEP_WORK` | Set to `1` in the rendering process environment to keep intermediate [render files](#video-jobs-and-rendering) for debugging. By default, the worker removes the bulky intermediates after success. |

### Render command

Run `python -m render` from `worker/` to [render a local lesson file](#render-a-lesson-from-json). The source and complete argument list are in the [CLI entry point](worker/render/__main__.py).

| Argument | Meaning |
| --- | --- |
| `plan` | Required path to a JSON lesson plan. Use the [sample plan](worker/samples/sample-lesson.json) for the shape. The renderer requires at least two sections with narration. |
| `--out` | Required output directory for the MP4 and render files. |
| `--app-url` | Overrides [APP_URL](#app_url). |
| `--token` | Overrides [RENDER_TOKEN](#render_token). Set the token in the environment or `web/.env.local` for routine use. |
| `--voice` | Overrides the plan's narration voice, for example `kokoro:af_heart`. |
| `--speed` | Overrides speaking pace with `slower`, `normal`, or `faster`. |
| `--no-captions` | Turns off on-screen captions for the render. |
| `-h`, `--help` | Prints the usage and exits. |

The renderer reads [APP_URL](#app_url) and [RENDER_TOKEN](#render_token) from explicit flags first, then from the process environment, then from `web/.env.local`.

### Repository map

| Path | What lives there |
| --- | --- |
| [web/app](web/app) | Next.js routes, server actions, the lesson editor pages, and the token-protected slide renderer. |
| [web/components](web/components) | Authoring UI, slide editor, and shared slide drawing components. |
| [web/lib](web/lib) | Writing providers, lesson and video state, timing, templates, and Supabase clients. |
| [web/supabase/migrations](web/supabase/migrations) | The database schema, access rules, job queue, and storage policies. |
| [web/package.json](web/package.json) | Web development, build, lint, test, and writing evaluation commands. |
| [worker/render](worker/render) | Python queue worker, command-line renderer, and media pipeline. |
| [worker/tests](worker/tests) | Worker, rendering, and cross-language timing tests. |
| [deploy](deploy) | Ubuntu and Firebase App Hosting configuration and setup notes. |

## Editing and sharing a rendered lesson

Firebase App Hosting continues to serve the website. Supabase Auth, Postgres and private Storage keep accounts, lessons and media in place. The existing `request_video` function queues each video and the web app starts the [Cloud Run job](deploy/CLOUD-RUN-JOB.md). The worker uses temporary space during rendering. No shared drive or data import is needed.

- **Outline** shows one source or screenshot check at a time. If another tab saves a newer version, copy your edits and refresh before retrying.
- **Review → Edit or make another video** lets you change the script or speaker on individual slides. A personal recording takes priority. Change it in Slides when you change the words. New renders include chapter times in the job result. Earlier renders still play and use estimated slide times.
- **Slides → Export** downloads a guide. After you approve a video matching the current slides, **Published** can package the guide, MP4 and checksum in your browser. A single approved Skill Swap JSON reference can supply release identifiers. Studio does not verify the export or publish anything to Skill Swap.
- **Share draft** is optional. The author can invite one verified Studio account to watch an unapproved video and add timed comments under **Home → Shared with you for review**. No invitation email is sent. Ending review deletes the comments. Existing signed links and downloaded copies can outlive the review.

### Rolling out the changes

1. Keep the existing Firebase and Supabase settings, secrets and migrations 0001–0011. Rebuild the existing [Cloud Run worker](deploy/CLOUD-RUN-JOB.md) and verify the [local Kokoro model](worker/README.md) before releasing the new recording controls. Older jobs and lesson plans still work with the updated worker.
2. Release the web app through the usual [Firebase workflow](deploy/FIREBASE.md). Test sign-in, an existing lesson, a new render and private playback. Retired selections open as Heart for future renders. Existing videos keep their audio. Background music stays disabled unless [explicitly enabled](deploy/FIREBASE.md#local-narration-and-optional-music) and added to a lesson.
3. To enable shared drafts, review and run [0012_draft_reviews.sql](web/supabase/migrations/0012_draft_reviews.sql) separately in Supabase after 0011. It adds isolated review tables, permissions and approval guards. Without it, shared review controls stay hidden. The existing account, lesson and file data stays in place.
4. To let a lesson's owner share it with teammates (editors who can change the script and slides and make videos on their own daily limit, viewers, approval requests and the notification bell), run [0013_lesson_members.sql](web/supabase/migrations/0013_lesson_members.sql) in the Supabase SQL Editor **before** releasing the web app that uses it. It changes who can read and write lessons; with no invitations every lesson behaves as before. Test it on an empty disposable Postgres with `web/supabase/tests/sharing.sql` (`psql -v ON_ERROR_STOP=1 -f web/supabase/tests/sharing.sql`).
5. After [0014_video_edits.sql](web/supabase/migrations/0014_video_edits.sql), apply [0015_webcam.sql](web/supabase/migrations/0015_webcam.sql) before releasing webcam recording. It adds WebM and MP4 video MIME types to the existing private 8 MiB bucket. Retain the bucket and recorded media during rollback. Older clients cannot use webcam takes. Apply [0016_kokoro_default.sql](web/supabase/migrations/0016_kokoro_default.sql) to set Heart for new database rows.
6. Before rolling back to a version without review controls, end open reviews while the current UI is available. Restore the prior web and worker releases together. Keep the added tables in place. The SQL test fixture in `web/supabase/tests` is for an empty disposable database only.

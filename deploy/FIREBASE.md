# Putting the website on Firebase App Hosting (free address, no server to run)

This replaces steps 1 to 5 of README.md for the WEBSITE. The video maker stays on your PC for the test (see the end).
Written 2026-12-08. Not run yet. Facts below come from Firebase's docs as found by search; the Next.js 16 support is unconfirmed.

## What you get
- A free https address like `backend-id--project-id.region.hosted.app` (Firebase's docs give this pattern). No domain to buy.
- Google runs the site on Cloud Run: it starts when someone visits and stops when nobody does, so idle time costs nothing.
- `web/apphosting.yaml` already caps it at 2 copies, 1 CPU and 1 GB each, so a flood can't run up a big bill.
- Every push to `main` on GitHub builds and releases a new version by itself.

## What it needs
- Firebase's pay-as-you-go "Blaze" plan (a card). Eligible new users may get $300 of credit on upgrade. Free allowances (Cloud Run: 180,000
  vCPU-seconds, 2 million requests a month; 10 GiB of outgoing data) are published on Firebase's App Hosting costs page.
- A budget alert in Google Cloud Billing, set BEFORE the first build.
- A fresh Supabase project with migrations 0001 to 0014 applied (so the two public values can go in `apphosting.yaml`).

## Steps (you, with Claude)
1. Supabase: new project, run `web/supabase/migrations/0001` to `0010` in the SQL editor, copy the project URL and publishable key.
2. Google Cloud console: create/choose a project, upgrade Firebase to Blaze, set a budget alert ($20, alerts at 50% and 90%).
3. Install the Firebase tools on your PC and sign in: `npm install -g firebase-tools`, then `firebase login`.
4. Create the three secrets (the tool asks you to paste each value; nothing goes in chat):
   `firebase apphosting:secrets:set supabase-service-role-key`, `anthropic-api-key`, `render-token`.
5. Firebase console, Hosting & Serverless, App Hosting, Get started: pick a region, connect the GitHub repository, set the app's root
   directory to `web`, live branch `main`, name the backend. It builds and gives you the address.
6. Tell Claude the address. Claude adds it to Supabase (Site URL and redirect URLs) and Google sign-in, and sets `APP_URL` for the video maker.

## The video maker (on your PC)
Set in `C:\Users\adejo\.lesson-studio\worker.env` (or the environment): `APP_URL=<the new address>`, `RENDER_TOKEN=<the same value as the secret>`,
`SUPABASE_URL` and the service key of the NEW Supabase project. Then start `worker\start-worker.bat`. Videos are made only while your PC is on.

## Things that could go wrong
- Firebase's adapter may not support Next.js 16 / Cache Components yet. A build failure shows in the Firebase console's build log; paste it to Claude.
- Cloud Run only gives the site CPU while it is answering a request. The code has no after-response background work (checked), so this should be fine.
- The first visit after idle is slower (a cold start of a few seconds).

## Editing generated videos

Use the same Firebase App Hosting backend, Supabase project and Cloud Run job as the rest of Studio. The editor opens from **Review → Edit video** for an owner or editor. They can save a private draft, adjust a passage on the waveform, compare the draft with the original and export a new video. Export shares the result with the lesson and uses the requesting person's render allowance. Approval stays a separate owner action.

1. Apply migrations through `0013_lesson_members.sql`, then `0014_video_edits.sql` to the same Supabase project. The latter adds an edit table, a nullable job column and restricted functions. It leaves existing media in place. Older videos need a matching plan revision to open. Their chapter times can be estimates.
2. Build the worker from this revision. Drain running jobs and pause worker starts during the switch. Release the web app and activate the rebuilt Cloud Run job together. An old worker could render the current script in place of a queued edit. A new worker needs the new slide endpoint, which accepts its token in a header. Keep the existing `RENDER_TOKEN` identical on both services. It also authenticates queued edits.
3. Try a shared test lesson as owner, editor and commenter. Check that each editor sees only their own draft. Export a copy and check its sound, captions, script and approval state. The original should still play. If rolling back, pause starts and drain edited jobs on the matching versions first. Restore the previous Firebase and worker revisions together. Leave the additive schema and saved data intact.

### Local narration and optional music

Build both the job and the preview service from the worker Dockerfile. The build downloads and verifies the Kokoro model and eight presets. Heart is the default. Apply migrations 0015 and 0016 after 0014 for webcam media and the new lesson default. Old videos retain their original audio. Pause starts during upgrades and check a new render before resuming.

- Music is hidden by default. To enable it, set `BACKGROUND_MUSIC=1` on the render worker and rebuild the web app with `NEXT_PUBLIC_BACKGROUND_MUSIC=1`. Enable the worker first. Only lessons that explicitly add a Studio track get music. To disable, turn off the worker flag first and rebuild without the public flag. Previously mixed videos keep their audio.
- Uploaded recordings play directly. For more precise word times on recordings, optionally install the local aligner with `python -m render.qwen` in an environment with `huggingface_hub` and set `QWEN_ALIGN_PYTHON` to a separate interpreter with `qwen-asr`. Set `STUDIO_MODELS` consistently. Without alignment, the worker labels recording timings as estimates. This step does not generate speech.
- For scene audio previews, run a separate service with `python -m render.audition` on a private network reachable by the web backend. Set `PORT`, the same speech settings, `RENDER_TOKEN`, `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` on that service. Set the server-only `AUDITION_URL` to its HTTPS root. The route accepts short-lived signed requests and returns WAV audio. Keep the service private and limit concurrency to one request per instance. The standard job continues to handle exports.

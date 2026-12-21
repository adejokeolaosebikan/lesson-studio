# Moving Lesson Studio to a rented server

One small Linux server (Hetzner CX23: 2 CPUs, 4 GB, about €4 to €7 a month) runs the website and the video maker. Supabase (free plan)
keeps the database, sign-in and files. Written 2026-12-08. Nothing here has been done yet.

## What I found in the code (checked, not guessed)
- The video maker already copes with Linux in most places: settings come from environment variables, `ffmpeg` ships inside a Python
  package, it falls back to Playwright's own Chromium, and the caption font list ends with DejaVu Sans Bold (`worker/render/config.py`).
- Still Windows-shaped: `worker/start-worker.bat`, the README commands, and the `C:\Users\...\.lesson-studio` folders in its defaults
  (`WORK_DIR` and the secret file can be overridden by environment variables).
- The website needs: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RENDER_TOKEN`,
  `AI_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `ANTHROPIC_EFFORT` (see `web/.env.example`).
- Nine database migrations: `web/supabase/migrations/0001` to `0009`.
- The worker can reach the website at `http://127.0.0.1:3000` on the same server, so the video maker needs no public address.

## Steps
### 0. Before touching a server (me, on this PC)
1. You say "commit"; I commit everything and push to a private GitHub repository (you create the empty repo).
2. I run `npm run build`, the web tests and the worker tests. A failing build stops everything, so this comes first.
3. I fix the "Sign in again to add pictures" upload problem or make it recoverable; testers will hit it.

### 1. Decisions and accounts (you)
- Hetzner account, a server in an EU region.
- A domain (about $10 a year) and a subdomain, for example `lessons.yourdomain.com`. Google sign-in and https need a stable address.
- Supabase: use a FRESH project for the test (run migrations 0001 to 0009 in the SQL editor), so test lessons from development
  don't leak in. The free plan allows two projects.
- Google sign-in: if Found42 uses Google Workspace, set the consent screen to "Internal" so no review is needed. Otherwise use
  "Testing" mode and list each tester's email.
- Anthropic Console: set a monthly spend limit there too, as a second wall behind the app's own caps.

### 2. Prepare the server (me writing the commands, you pasting them over SSH)
- Ubuntu 24.04, a non-root user, firewall open on 22, 80 and 443 only, a 2 GB swap file (video work can spike memory).
- Install Node (current LTS), Python 3 with venv, Caddy, and `playwright install --with-deps chromium`.
- Fonts: install Montserrat and Open Sans (the slides), keep DejaVu for captions or bundle one `.ttf` and set `CAPTION_FONT`.

### 3. Run the two programs (me writing, you installing)
- `lesson-web.service`: `npm ci && npm run build`, then `npm run start` on port 3000.
- `lesson-worker.service`: `python -m render.worker` with `APP_URL=http://127.0.0.1:3000`, `WORK_DIR=/var/lib/lesson-studio/work`.
- Both restart themselves after a crash or reboot (systemd).
- Caddy: gets the https certificate for the domain by itself and forwards to port 3000.
- Secrets live in root-only files under `/etc/lesson-studio/`, never in git.

### 4. Connect sign-in
- Supabase, Authentication, URL configuration: set the Site URL and add the redirect URL for the new domain.
- Google Cloud: add the domain as an authorised origin, keep Supabase's callback as the redirect URI.

### 5. Prove it works (me, with you watching)
1. Sign in from a phone, not your laptop.
2. Write an outline with real screenshots; check the fact-check notes appear.
3. Make a video; time it; open it; download it; check fonts, captions and the voice.
4. Export PPTX and PDF from the live site.
5. Kill the worker on purpose; check it restarts and a queued job still finishes.

### 6. Invite the team
- Add them (Google test users or Workspace Internal), send the link, and tell them to expect a video to take a few minutes.
- Check the usage page after day one against the Anthropic Console, so the caps are known to work.

### 7. Changing things after it's live
- A `deploy.sh` on the server: `git pull`, `npm ci`, `npm run build`, restart both services (about two minutes, one short outage).
- Database changes are new migration files, run in the Supabase SQL editor first, then deploy.
- Rollback: `git checkout` the previous version and run `deploy.sh` again.

## Risks I can't remove from here
- **Voice service.** The worker uses `edge-tts`, an unofficial Microsoft service (the worker README itself says it is for private testing).
  It may refuse requests from a datacenter server. Plan B is Azure Speech, which has a free monthly allowance (verify the current
  size); that means changing only `_speak` in `worker/render/voice.py`.
- **Video speed.** Two small CPUs will be slower than your PC (95 seconds of video took about 280 s on 8 cores). Untested: could be
  8 to 15 minutes. If so, the next size up costs more.
- **No automatic backups** on the Supabase free plan. For a test, export anything you care about.
- **Supabase pauses** a free project after about a week without activity.
- **Storage** is 1 GB on the free plan: delete old test videos.
- **One server** means a deploy or a crash stops everything for a minute.

## What it costs
Server about €4 to €7 a month, domain about $10 a year, Supabase free, Claude and voice per use (capped). Check live prices before buying.

## Rough effort
Step 0: about half a day (mine). Steps 2 to 4: about half a day with you, mostly waiting for installs. Step 5: a few hours, plus fixes for
whatever Linux surprises us. Plan for one to two sessions, not one hour.

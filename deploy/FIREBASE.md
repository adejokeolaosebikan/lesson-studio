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
- A fresh Supabase project with migrations 0001 to 0010 applied (so the two public values can go in `apphosting.yaml`).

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

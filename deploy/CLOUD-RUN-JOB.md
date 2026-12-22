# The video maker on Google Cloud (a Cloud Run Job)

The video maker (`worker/`) used to run on one person's computer. This is how it runs in Google Cloud instead,
**only when a video is requested**. It starts, makes every waiting video, and stops, so you pay for the minutes it
runs and nothing while it is idle.

What was measured on the first real run (Dec 2026, Iowa `us-central1`, 4 CPUs, 8 GiB):

| | |
|---|---|
| Cold start (before work begins) | about 1 minute |
| Making an 88-second, 5-slide video | about 165 seconds |
| Rough cost of one video | about 2 cents (estimated from Google's published rates; check your billing report) |

Prices change; the live numbers are at <https://cloud.google.com/run/pricing>. Jobs are billed for at least one minute
per run. The monthly free allowance may cover a hundred or so videos, but do not rely on that.

> The job reads the queue in Supabase. Nothing here changes the website. Until the website starts the job itself, run it by
> hand (see "Run it" below) or keep the laptop worker running.

## One-time setup

Do these in **Cloud Shell** (the terminal that opens from the Google Cloud console, running on Google's machines). Open it
in a normal Chrome window, signed in as the project owner: `https://shell.cloud.google.com/?project=lesson-studio-found42`.
If a box says **Authorize Cloud Shell**, click Authorize.

**1. Charge gcloud's requests to your own project.** Without this, gcloud uses a quota shared with everyone and can fail with
`429 Quota exceeded ... Mutate requests per minute`.

```bash
gcloud config set billing/quota_project lesson-studio-found42
```

**2. Turn on the services.**

```bash
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
```

**3. Download the code.** The repository is public.

```bash
git clone --depth 1 https://github.com/adejokeolaosebikan/lesson-studio.git
```

**4. Let the job read two secrets.** The website already keeps them in Secret Manager. The job runs as the project's default
service account, which needs permission to read exactly these two.

```bash
PN=$(gcloud projects describe lesson-studio-found42 --format='value(projectNumber)'); SA="$PN-compute@developer.gserviceaccount.com"
for s in supabase-service-role-key render-token; do
  gcloud secrets add-iam-policy-binding $s --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor --quiet >/dev/null && echo "$s: job can read it"
done
```

**5. Build the image and create the job.** This builds `worker/Dockerfile` in Google's cloud (10 to 15 minutes the first time) and
creates the job. It is also how you **update** the job after the worker code changes (run `git pull` in the downloaded folder
first). Secrets are attached by name, so their values never appear in the command.

```bash
gcloud run jobs deploy lesson-worker --source lesson-studio/worker --region us-central1 \
  --cpu 4 --memory 8Gi --task-timeout 30m --max-retries 0 \
  --set-env-vars "APP_URL=https://lesson-studio--lesson-studio-found42.us-east4.hosted.app,SUPABASE_URL=https://cijouahslgbeojbtmndd.supabase.co,RENDER_WORKERS=4" \
  --set-secrets "SUPABASE_SERVICE_ROLE_KEY=supabase-service-role-key:latest,RENDER_TOKEN=render-token:latest" \
  --quiet
```

**Optional: the premium Google voice (Fola).** A lesson set to Fola needs a Google AI Studio key in the job. Without it the job
still makes the video, with Heart instead. Store the key from a file or pipe (never type it into a command line), let the job read it
as in step 4, and attach it by adding `GEMINI_API_KEY=gemini-api-key:latest` to the `--set-secrets` list above:

```bash
... | gcloud secrets create gemini-api-key --data-file=-
gcloud secrets add-iam-policy-binding gemini-api-key --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor --quiet
```

Google limits a Tier 1 key to 100 requests a day for this voice. A lesson uses about one request per sentence, so roughly three to
five lessons a day; when the limit is hit the job switches the whole video to Heart.

The image also carries the free Kokoro voice (Heart, the backup for Fola, which is the default): PyTorch and the voice model, about 1.5 GB more than before, so the first
build takes longer. The model is downloaded during the build, never during a video. If it can't run, videos use the Microsoft backup voice.

Why these numbers: 4 CPUs because frame drawing is CPU-bound and `RENDER_WORKERS=4` uses them all; 8 GiB because Chromium plus
four drawing processes need room (the real peak has not been measured, so it can probably be lowered); 30 minutes as a safety
stop; no retries because a failed video is recorded on the lesson and the person can ask again.

## Run it

Queue a video on the website ("Make the video"), then:

```bash
gcloud run jobs execute lesson-worker --region us-central1 --wait
```

It prints `Execution [...] has successfully completed` when the queue is empty. The lesson page shows the progress while it works.

Read what the job printed (read-only; the worker never prints secrets):

```bash
gcloud logging read 'resource.type="cloud_run_job" AND resource.labels.job_name="lesson-worker"' --freshness=30m --limit=60 --order=asc --format='value(textPayload)'
```

## Checking a secret without printing it

Compare sizes. A Supabase secret key is 41 characters.

```bash
gcloud secrets versions access latest --secret=supabase-service-role-key | wc -c      # bytes (a trailing newline adds one)
v=$(gcloud secrets versions access latest --secret=supabase-service-role-key); echo "chars: ${#v}  starts with: ${v:0:3}"
```

To store a secret from a file or pipe, never type it into a command line:
`... | gcloud secrets versions add <name> --data-file=-`. After a secret changes, the job uses it on its next run
(`:latest`); the website needs a new rollout to pick it up.

## When something goes wrong

| What you see | What it means | Fix |
|---|---|---|
| `You do not currently have an active account selected` in Cloud Shell | Cloud Shell was not authorized (common in an embedded browser pane) | Use Cloud Shell in a normal Chrome window and click Authorize |
| `429 ... Mutate requests per minute` for a project number that is not yours | gcloud is using the shared quota | Step 1 above |
| Job log: `Supabase said 401 ... Invalid API key`, exit code 1 | The Supabase secret is wrong. The first one was the key pasted twice (82 characters instead of 41) | Check its size; add a corrected version |
| Job log: `Missing: SUPABASE_URL, ...` | A setting did not reach the job | Re-run step 5 |
| Build fails with a permission error about a service account | A new project's build account lacks a role | Read the exact message; add the role it names |
| Job finished but the video is still "Waiting" | The job ran before the video was queued | Run the job again |

A job that is killed part-way leaves its video marked "working" until the next run starts; that run marks it failed
(after 2 minutes with no heartbeat) so the person can ask again.

## Spending

A budget alert (`lesson-studio-test`, $20 a month, emails at 50%, 90% and 100%) already exists on the billing account.
It only emails; it does not stop spending. Look at **Billing > Reports** after the first week to see the real cost per video.

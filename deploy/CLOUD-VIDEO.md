# Hosted video release

Merging to main starts a Firebase release. Prepare the database, secrets, approved accounts and job before merging. Rehearse with a staging database and backend first. The commands use the production names from `web/apphosting.yaml`. Substitute the staging names and change `VIDEO_JOB` for the rehearsal.

## Before cutover

1. Stop the desktop poller after its current render finishes. Avoid running both workers on the same queue.
2. Apply missing migrations in order in the Supabase SQL Editor through `0011_video_dispatch.sql`. The new function serializes each author's quota check and releases expired claims.
3. Confirm intended testers have `profiles.approved = true` and appropriate `daily_render_limit` values. The hosted configuration enables approval. Other users will see the pending page.
4. Configure the web secrets `openrouter-api-key`, `anthropic-api-key` and `render-token` in Firebase App Hosting. Grant the backend access. Check provider budgets and model access. DeepSeek through OpenRouter handles writing and source checks. Saved writing choices still override the default writer. Screenshot analysis uses Anthropic.
5. Enable Cloud Run, Cloud Build, Artifact Registry and Secret Manager. Give a dedicated job service account Secret Manager Secret Accessor on `render-token`, `azure-speech-key` and `supabase-service-role-key` individually. Keep the service key out of the web runtime. Use the same Supabase project and render token as the web backend.

## Deploy from the repository root

Set the shell variables to the worker and web runtime service account emails, canonical HTTPS backend origin, Supabase project URL and Azure Speech region. Check the upload list for unexpected files before building.

```sh
(cd worker && gcloud meta list-files-for-upload)
gcloud run jobs deploy lesson-video --source worker \
  --project lesson-studio-found42 --region us-east4 \
  --service-account "$WORKER_ACCOUNT" --tasks 1 --parallelism 1 \
  --max-retries 0 --task-timeout 15m --cpu 4 --memory 8Gi \
  --set-env-vars "APP_URL=$APP_URL,SUPABASE_URL=$SUPABASE_URL,AZURE_SPEECH_REGION=$AZURE_SPEECH_REGION" \
  --set-secrets "SUPABASE_SERVICE_ROLE_KEY=supabase-service-role-key:latest,RENDER_TOKEN=render-token:latest,AZURE_SPEECH_KEY=azure-speech-key:latest"

gcloud run jobs add-iam-policy-binding lesson-video \
  --project lesson-studio-found42 --region us-east4 \
  --member "serviceAccount:$WEB_ACCOUNT" --role roles/run.jobsExecutorWithOverrides
```

The [job execution API](https://docs.cloud.google.com/run/docs/reference/rest/v2/projects.locations.jobs/run) requires [execution with overrides](https://docs.cloud.google.com/run/docs/reference/iam/roles). Scope the grant to this job. Each request overrides only `VIDEO_JOB_ID`. A task claims that queued ID once, renders the lesson, uploads its private MP4 and exits. One task per execution does not cap concurrent executions. Set spending alerts.

## Verify and recover

With an approved tester, write from a sample skill, check a screenshot, confirm slide order, then make and approve a captioned video. Compare cold and warm runs of the same representative lesson. Check image visibility, word timing, MP4 download and elapsed time. Verify a second request while active is blocked.

A failed launch releases only an unclaimed job. Retrying or editing checks for queued jobs older than five minutes and working jobs silent over twenty minutes. Keep that grace period longer than the execution timeout. Inspect Cloud Run execution logs and job state on failure.

For rollback, pause requests, drain jobs, and restore the previous Firebase revision and secrets. Resume the desktop poller only after cloud jobs finish. To keep the new app with a desktop worker, remove `VIDEO_JOB` and redeploy. For the previous writer, set `AI_PROVIDER=anthropic` and remove `AI_MODEL`. Migration 0011 remains compatible with the older app. Restore `request_video` from 0007 if the previous timeout behavior is needed. Retain lessons and completed videos. Rollback cannot retract data already processed by providers.

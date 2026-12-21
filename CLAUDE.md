# Lesson Studio: how to work in this repository

Turns Claude skills and plugins into how-to lesson videos and slides. `web/` is the Next.js app (hosted on Firebase App Hosting, data in
Supabase). `worker/` is the Python video maker (runs on the owner's PC). `deploy/` holds hosting notes. Read `web/AGENTS.md` before writing
Next.js code: this Next.js version differs from what you may remember.

## Pull request descriptions

- Use the [pull request template](.github/pull_request_template.md) for every PR you create or update, including drafts. Use the `pr` skill when installed. Follow the template and these rules even if your client skips the template or the skill is unavailable.
- Confirm the target repository and base branch. Read the issue or spec, `git log <base>..HEAD --oneline` and the full `git diff <base>...HEAD`. Resolve scope mismatches before claiming the description is complete.
- Preserve the template headings, required fields and existing author context. Replace the guidance with observed results. Include comparable before and after evidence, verification gaps, merge risks and recovery steps.
- For visible changes, inspect and embed real screenshots or rendered output. Keep commands, logs, code and document excerpts as text. Refresh affected evidence whenever the head changes.
- After saving or revising a PR, open the actual GitHub page at desktop and narrow widths. Confirm the base and head, read the full description and check that every image loads and matches its caption. Report the URL, revision, widths and result. If evidence or inspection is blocked, mark verification **incomplete** and record the blocker and next step.

## Branches and pull requests (always)
- **Never commit or push to `main`.** Every change is made on a feature branch cut from an up-to-date `main`:
  `git checkout main && git pull --ff-only && git checkout -b feature/<short-name>` (use `fix/`, `chore/` or `docs/` where it fits).
- Commit and push only when the user asks. Push the branch, then open a pull request into `main` (`gh pr create` if `gh` is installed,
  otherwise give the user the compare link `https://github.com/adejokeolaosebikan/lesson-studio/compare/<branch>`). Never merge it yourself.
- Before opening the PR run, in `web/`: `npm run lint`, `npx tsc --noEmit`, `npm test`. Say plainly if any step could not be run.
- Merging a PR deploys: Firebase App Hosting rebuilds the live site from `main` automatically. Treat a merge as a release.
- **After the user says the PR is merged:** `git checkout main && git pull --ff-only`, delete the branch locally (`git branch -d <branch>`) and on
  GitHub (`git push origin --delete <branch>`, skip if GitHub already removed it), then `git fetch --prune`. Finish on an up-to-date `main`.
- Never force-push, never rewrite `main`, never skip hooks.

## Database changes are not deployed by merging
- A schema change is a new numbered file in `web/supabase/migrations/` (never edit an applied one). Merging does **not** run it on the live
  Supabase project. Say in the PR description that it must be run in the live SQL Editor, and that it should run **before** the code that needs it.
- `deploy/all-migrations.sql` is the same files joined for a fresh project; regenerate it when a migration is added.

## Secrets and settings
- Never commit or print keys. Secrets live in Google Secret Manager (`firebase apphosting:secrets:set <name> --project lesson-studio-found42`,
  then a new rollout), in `web/.env.local` (local, git-ignored) and `~/.lesson-studio/worker.env` (the Supabase service key, outside the repo).
  Check a secret file with a length or prefix test, never by printing it.
- `web/apphosting.yaml` holds only public values and secret *names*.

## Working with the owner
- The owner is learning: explain why each step is done, in plain language, and say what is verified and what is not.
- Test real flows in Chrome, not the built-in browser pane (it froze on this site).

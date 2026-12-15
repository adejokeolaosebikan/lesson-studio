# Lesson Studio fork workflow

`development` is the cumulative working branch for `nicolas-found42/lesson-studio`.
Keep the primary checkout on it between tasks. It includes the six-part stabilization
stack from upstream PR #6, the script review changes from #11 and the narration
changes from #12. The individual PR branches are separate review copies.

## Continue work on the fork

1. Check `git status -sb`, `git remote -v` and `git worktree list`. Preserve uncommitted
   work. Identify remotes by repository owner because names can differ across clones.
   Here `fork` is `nicolas-found42/lesson-studio` and `origin` is
   `adejokeolaosebikan/lesson-studio`.
2. Fetch the fork, switch to `development` and run `git pull --ff-only fork development`.
   Inspect any divergence before integrating it. Never discard local commits or
   force-push the cumulative branch.
3. For everyday work, commit focused changes on `development`. If a task needs
   isolation, start a short, descriptive branch from `development`. Bring the
   verified commits back with `git cherry-pick -x <commit>` in dependency order.
   Check for equivalent patches first, especially for changes already in the stack.
4. Review the diff, run the relevant checks below and push with
   `git push fork development`. Confirm that `git rev-parse HEAD` matches
   `git ls-remote fork refs/heads/development` and report the branch and commit.
   Routine fork work ends here.

## Keep upstream contributions separate

- Only open or update an upstream PR when requested. Never push directly to
  upstream, merge upstream PRs or deploy without explicit instructions.
- For a contribution, fetch `origin/main` and branch from it in a separate checkout.
  Port only the requested change. For a stack, base each subsequent review branch
  on its predecessor and list the review order. Push review branches to the fork.
  Check the full diff against each intended base before opening a draft PR.
- Keep the fork's SQLite store, local authentication and media, Kokoro speech
  and accelerated renderer working together. Keep Docker and Supabase out of
  the fork's runtime. Adapt hosted changes at the storage boundary, as with
  script autosave and approval. Avoid merging the hosted branch wholesale.
- If a fix lands on a review branch first, port it back to `development`, test it
  there and push it to the fork. Leave unrelated review branches unchanged.

## Verify the combined app

Follow [README.md](README.md) for setup and [web/AGENTS.md](web/AGENTS.md)
for Next.js guidance. Run the web checks from `web/` and worker tests from
`worker/` with the project Python environment active.

```sh
(cd web && npm run lint && npx next typegen && npx tsc --noEmit && npm test && npm run build)
(cd worker && python -m pytest -q)
```

For UI changes, inspect desktop and phone layouts. For narration or renderer
changes, listen to or watch a generated lesson and check timing and captions.
Use a temporary `STUDIO_DATA_DIR` for test accounts and media. Keep credentials,
databases and generated videos out of Git. Report which checks used real
providers and any checks that could not run.

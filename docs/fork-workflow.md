# Reviewing the Lesson Studio fork

This guide applies to contributions from [nicolas-found42/lesson-studio](https://github.com/nicolas-found42/lesson-studio).
The fork keeps a single working copy on `development` and publishes the changes
as separate branches for review in [adejokeolaosebikan/lesson-studio](https://github.com/adejokeolaosebikan/lesson-studio).
The upstream default branch remains `main`.

## Review order

Each upstream PR targets `main` and includes its predecessor. To see only
one layer, open its fork PR or compare its head with the preceding head.
The fork PRs use the same commits as the corresponding upstream PRs.

| Upstream | Fork | Changes introduced |
| --- | --- | --- |
| [#6](https://github.com/adejokeolaosebikan/lesson-studio/pull/6) | [#8](https://github.com/nicolas-found42/lesson-studio/pull/8) | Local authoring, SQLite, Kokoro and faster rendering |
| [#11](https://github.com/adejokeolaosebikan/lesson-studio/pull/11) | [#7](https://github.com/nicolas-found42/lesson-studio/pull/7) | Script review and saved checks |
| [#12](https://github.com/adejokeolaosebikan/lesson-studio/pull/12) | [#9](https://github.com/nicolas-found42/lesson-studio/pull/9) | Narration length and validation |
| [#13](https://github.com/adejokeolaosebikan/lesson-studio/pull/13) | [#10](https://github.com/nicolas-found42/lesson-studio/pull/10) | Draft editing, review access and exports |

The [original six fork PRs](https://github.com/nicolas-found42/lesson-studio/pull/6)
split the first layer into smaller reviews. Their combined source tree is
already part of upstream #6. Applying them again would duplicate the work.

## Working on the fork

The [fork instructions](https://github.com/nicolas-found42/lesson-studio/blob/4dba5e4db9076867a6f5f2e46813bfc02dbb848b/AGENTS.md)
describe the checkout and publication workflow. These commands assume `fork`
points to Nicolas's repository and `origin` points to Adejoke's. Check each
remote by owner before using the commands.

1. Run `git status -sb`, `git remote -v` and `git worktree list`. Preserve
   local changes before switching branches.
2. Fetch the fork, switch the primary checkout to `development` and run
   `git pull --ff-only fork development`. Investigate any divergence. Do not
   discard local commits or force-push the cumulative branch.
3. Make focused changes on `development` or use a short-lived branch based
   on it. Check for equivalent patches before bringing isolated fixes back
   in dependency order with `git cherry-pick -x <commit>`.
4. For an upstream contribution, fetch `origin/main` and use a separate
   checkout. Start the first layer there and each later layer on the
   preceding review head. Keep local authentication, SQLite, media, Kokoro
   and the accelerated renderer together. Adapt hosted changes at the storage
   boundary so the fork can still run without Docker or Supabase.
5. Review each incremental diff and the full diff against upstream. Verify the
   combined application. Push review branches to the fork and open upstream
   drafts only for requested contributions. Include the review order. Push
   no changes directly to upstream. Merging and deployment are separate decisions.
6. Bring fixes made on review branches back to `development`, test them there
   and run `git push fork development`. Compare `git rev-parse HEAD` with
   `git ls-remote fork refs/heads/development` and report the verified commit.

## Verify the combined application

Follow the [setup guide](../README.md) and [web guidance](../web/AGENTS.md).
Activate the worker's Python environment. Use a temporary `STUDIO_DATA_DIR`
for test accounts and media, keeping credentials, databases and generated
videos outside Git. From the repository root, run

```sh
(cd web && npm run lint && npx next typegen && npx tsc --noEmit && npm test && npm run build)
(cd worker && python -m pytest -q)
```

Inspect UI changes on desktop and phone. For narration or rendering changes,
play a generated lesson and check timing and captions. Record which checks
used real providers and which could not run.

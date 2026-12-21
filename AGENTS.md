# Lesson Studio agent instructions

## Pull request descriptions

- Use the [pull request template](.github/pull_request_template.md) for every PR you create or update, including drafts. Use the `pr` skill when installed. Follow the template and these rules even if your client skips the template or the skill is unavailable.
- Confirm the target repository and base branch. Read the issue or spec, `git log <base>..HEAD --oneline` and the full `git diff <base>...HEAD`. Resolve scope mismatches before claiming the description is complete.
- Preserve the template headings, required fields and existing author context. Replace the guidance with observed results. Include comparable before and after evidence, verification gaps, merge risks and recovery steps.
- For visible changes, inspect and embed real screenshots or rendered output. Keep commands, logs, code and document excerpts as text. Refresh affected evidence whenever the head changes.
- After saving or revising a PR, open the actual GitHub page at desktop and narrow widths. Confirm the base and head, read the full description and check that every image loads and matches its caption. Report the URL, revision, widths and result. If evidence or inspection is blocked, mark verification **incomplete** and record the blocker and next step.

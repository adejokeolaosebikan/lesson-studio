## Summary

<!-- In one or two sentences, describe the problem, what triggers it, what changes and why.
Link the issue or spec if available. Mention any tradeoff or behavior that must stay the same.
Add a small diff, file tree or flow diagram that helps explain the change. -->

## Evidence

**Visible app change** <!-- Yes or no. Name the affected screen, slide, video or export, or explain why nothing visible changes. -->

<!-- Compare the same lesson, inputs and settings on both revisions. Repeat the pair for separate scenarios.
For visual changes, embed real captures at the same viewport or output size under each result.
For video, identify the timestamp. Give each image descriptive alt text and a short caption.
For other changes, use searchable output, measurements or relevant text excerpts. Mixed changes need both.
Keep credentials, private lesson content and signed URLs out of the PR. -->

### Before

<!-- Identify the baseline commit, setup, exact steps or command and observed result.
For a new feature, show what the author could do before it existed. -->

### After

<!-- Identify the head commit and repeat the steps. State what changed or stayed equivalent.
Explain any difference in setup. Include the matching evidence here. -->

**Verification** <!-- List exact commands or manual checks, results and CI links. Distinguish real providers from mocks.
For UI changes, check desktop and phone. For narration or rendering, play a generated lesson and check timing and captions. -->

**Gaps** <!-- List failed or skipped checks and missing proof. Explain why, what you tried and the next step. Write “None” if complete. -->

## Merge Danger

**Door** <!-- One-way or two-way? Explain what can be reversed and when any irreversible effect occurs. -->

**Blast Radius** <!-- Who or what could be affected? Describe one plausible failure involving authors, reviewers, lessons, media or jobs. -->

**Recovery** <!-- Give the rollback steps and their limits. For hosted changes, cover automatic Firebase rollout,
Supabase migrations and existing data, and any Cloud Run worker rebuild or deployment order that applies. -->

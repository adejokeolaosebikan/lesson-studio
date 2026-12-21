# Collaborative editing of scripts and slides: design and plan

Status: proposal for the owner to decide on. Nothing here is built. Written 2026-12-21 from the code on `main` (after PRs 15, 16, 17 and 14).

## 1. The goal

Today one person owns a lesson and is the only one who can read or change it. The goal is that a lesson's owner can invite teammates to work on the **script and slides** together, and to comment on them, without anyone losing work and without anyone being able to see lessons they were not invited to.

Draft sharing (migration 0012, PR 14) is **not** this. It lets one named person watch one rendered video and leave timed comments. The reviewer cannot touch the script or slides.

## 2. What already exists that we can build on

| Piece | Where | Why it matters |
|---|---|---|
| Revision-checked saves | `lessons.plan_rev` (bumped by a trigger when `plan` changes), checked in `slide-actions.ts` (`saveSlides`, `askForChange`, `resolveChange`, `restoreVersion`) and `actions.ts` | Two people saving the same lesson cannot silently overwrite each other: the second gets "changed script, refresh". This is the core of safe co-editing and is already there. |
| Version history | table `lesson_versions` (snapshot of sections, restore action) | Anyone can undo a bad edit. |
| Slide comments | table `slide_comments` (lesson, slide, range, status open/applied/dismissed, optional AI `patch`) | Comments already point at a slide and a text range. Today they are owner-only and mostly drive the "ask the AI to change this" flow. |
| Draft review invite | function `share_draft` (exact email lookup, security definer) | A tested pattern for inviting by email without exposing a list of accounts. |
| Own-folder files | storage buckets `slide-images`, `slide-voice` with path `<user id>/<lesson id>/<file>` | Pictures and recordings are tied to the folder owner. Collaborators need access to them. |

## 3. What is in the way

1. **Everything is "owner only".** The lesson access rule (`lessons_owner` in migration 0001) is `owner_id = auth.uid()`. The same rule is repeated for `lesson_versions`, `slide_comments`, `jobs`, `videos`, brand kits, and for files in storage by folder name. The app code also filters by `owner_id` in 11 places (`lessons.ts`, `lesson-view.ts`, `templates/actions.ts`, `handout` route, `review-plan.ts`, drafts).
2. **Files live under the uploader's folder.** If a collaborator uploads a picture or recording, it would land in their folder and the owner (and the video maker) would not find it by the lesson's path.
3. **Who pays and who is limited.** Rendering goes through one database function, `request_video` (migration 0007). It requires `lessons.owner_id = auth.uid()`, counts today's video jobs where `jobs.owner_id` is the caller against `profiles.daily_render_limit` (default 3), and refuses a second render while one is queued or working for that lesson. That is exactly the "your own credit" rule we want; only the "must own the lesson" check has to change.
4. **The video maker uses the service key** and reads the lesson by id, so it is not affected by who is signed in. It must keep working unchanged.

## 4. Roles (proposal)

| Role | Read lesson | Edit script and slides | Comment | Ask the AI for changes | Upload pictures / recordings | Make a video | Delete a video they made | **Ask the owner to approve** | Approve or reject, delete lesson, invite, delete others' videos |
|---|---|---|---|---|---|---|---|---|---|
| Owner | yes | yes | yes | yes | yes | yes (own daily limit) | yes | n/a (approves directly) | yes |
| Editor | yes | yes | yes | yes | yes | **yes (their own daily limit)** | yes | **yes** | no |
| Commenter | yes | no | yes | no | no | no | no | no | no |

Keep it to these three. **Decision from the owner (2026-12-21): an Editor can make a video, and it counts against the Editor's own daily video limit, not the owner's.** Reason: the point of a lesson is its video, so an editor who can change the script and slides but cannot render the result has no way to see their work. **Decision (2026-12-21): only the owner approves a video as the lesson's final one, and an Editor asks for approval. The owner is notified and can approve or reject** (section 5a). Deleting the lesson and inviting people also stay with the owner.

## 5. Data model

New migration (next free number, e.g. `0013_lesson_members.sql`):

```sql
create table public.lesson_members (
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  user_id   uuid not null references public.profiles(id) on delete cascade,
  role      text not null check (role in ('editor','commenter')),
  invited_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  primary key (lesson_id, user_id)
);
```

Two small helper functions (security definer, `search_path = ''`, so they cannot be hijacked and avoid RLS recursion):

- `can_view_lesson(lesson uuid)`: owner or any member, and the user is not suspended.
- `can_edit_lesson(lesson uuid)`: owner or an `editor` member, and not suspended.

Change the access rules:

- `lessons`: select for `can_view_lesson(id)`; update for `can_edit_lesson(id)`; **insert and delete stay owner only**. Keep `owner_id` immutable (a trigger or a column grant) so an editor cannot hand the lesson to themselves.
- `lesson_versions`: select for viewers; insert for editors.
- `slide_comments`: select for viewers; insert for commenters and up; update/delete of one's own comment, plus the owner can resolve any. Add `author_id uuid default auth.uid()` and show the author's name.
- **`request_video`**: replace the owner check with `can_edit_lesson(p_lesson)`. Keep everything else: the job is created with `owner_id = the person who asked` (so it counts against **their** daily limit), the "one render at a time per lesson" rule, and the suspended check. Nothing changes in the video maker: it already stores the video under the job's owner (`<user id>/<lesson id>/<job id>.mp4`) and writes `videos.owner_id` from the job.
- `jobs`: a person sees their own jobs, and anyone who can view the lesson sees that lesson's job progress (so a teammate sees "a render is running").
- `videos`: anyone who can view the lesson may **see** and play its videos (select), whoever rendered them. Deleting a video: the person who made it, or the lesson owner. The existing restrictive rule that protects the approved video and videos under an open draft review stays.
- Storage `videos` bucket: add a read policy for people who can view the lesson (the file sits in the renderer's folder, so the policy looks the video up by path), alongside the existing read for the folder owner and the draft reviewer.
- Storage (`slide-images`, `slide-voice`): add a read policy for members using the lesson id in the path, and keep writes going through our upload routes (see 6).

Invites: a function `invite_to_lesson(lesson, email, role)` modelled on `share_draft`: owner only, exact confirmed email, not suspended, cannot invite self. For someone who has not signed up yet, store a pending invite row (email, role) that turns into a membership when they first sign in with that email.

### 5a. Approval by request (owner decides)

Today "approve" simply sets `lessons.final_video_id` (action `approveVideoById`, with a check that the previous approval has not changed) and moves the lesson to the "published" stage. We keep that, but only the owner can do it. An Editor **requests** approval.

New table (same migration or the next one):

```sql
create table public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  video_id  uuid not null references public.videos(id) on delete cascade,
  requested_by uuid not null default auth.uid() references public.profiles(id),
  message text check (length(message) <= 1000),          -- "why this one is ready"
  state text not null default 'pending' check (state in ('pending','approved','rejected','withdrawn')),
  decided_by uuid references public.profiles(id),
  decision_note text check (length(decision_note) <= 1000),  -- required when rejecting
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
-- at most one open request per lesson
create unique index one_pending_per_lesson on public.approval_requests(lesson_id) where state = 'pending';
```

The flow:

1. **Editor requests.** On a video they (or anyone) made, the Editor presses "Ask the owner to approve" and may add a note. A function `request_approval(video, message)` checks `can_edit_lesson`, that the video belongs to the lesson, that no request is already pending, and records it. The video is then protected from deletion while the request is pending (like the existing protection for videos under draft review).
2. **Owner is notified** (section 5b).
3. **Owner reviews.** The owner opens the request, watches the video, and sees: who asked, their note, how long ago, and a warning if the script or slides **changed after that video was rendered** (the video's `plan_rev` is already stored and compared to the lesson's current `plan_rev`).
4. **Owner decides.** A function `decide_approval(request, approve, note)`, owner only:
   - **Approve:** sets `final_video_id`, moves the lesson to published, marks the request approved. Uses the same "previous approval unchanged" safety check as today.
   - **Reject:** a written reason is required. The request is marked rejected, nothing else changes, and the Editor can fix things and request again.
5. **The Editor is notified** of the decision and sees the owner's note.
6. An Editor can **withdraw** their own pending request. If the owner makes a new approval directly, any pending request is closed automatically.

Safety rule: Editors must **not** be able to change `final_video_id`, `owner_id` or the published stage by updating the lesson directly. The "editors can update lessons" rule is therefore limited by a guard trigger that rejects changes to those columns unless the caller is the owner. A SQL test proves it.

### 5b. Notifications

The app has no notification system today (nothing in the code sends mail or alerts), so this is new. Proposal in two steps:

- **In-app (stage 1, no cost, no new service).** A `notifications` table (recipient, kind, lesson, request, text, read flag), a bell with an unread count in the page header, and a "Needs your review" list on the home page. Events: approval requested, approved, rejected, someone invited you, someone commented (stage 2). Rows are created by the same database functions that do the action, so a notification can never be missed or faked by a client.
- **Email (optional, later).** The owner is told by email as well. This needs an email service (for example Resend), a new secret in Google Secret Manager, a verified sending domain, and a small monthly cost at higher volumes; it is not part of Supabase's built-in login emails. We should decide separately whether the team wants it; the in-app bell is enough to start.

## 6. Application changes

1. **One place that decides access.** Replace the scattered `.eq("owner_id", user.id)` lookups with a single helper (for example `loadLesson(id, need: "view" | "edit" | "own")`) so a role check cannot be forgotten in one action. Actions that need `own` (approve, delete the lesson, invite, delete others' videos) call it with `own`; making a video needs `edit`.
2. **Upload routes** (`/api/slide-image`, `/api/slide-voice`) check `can_edit_lesson` instead of owner, and always write under the **lesson owner's** folder. Then the worker and the signed paths in the plan keep working unchanged.
3. **Lesson list.** Add a "Shared with me" section. Show a small "Editing with: names" line on a lesson.
4. **Editing awareness (kept simple).** Use the existing revision check as the safety net, and add: "Last edited by NAME, 3 minutes ago" and, when a save is refused, a clear message that names who changed it plus a one-click "load their version, keep my text for copying". No live cursors, no typing-together like Google Docs (see section 9).
5. **Comments.** Reuse `slide_comments`. Split comments into two kinds: a plain **note** (anyone with comment rights) and an **AI suggestion** (editors; the existing flow). Show author and time. Owner/editors can mark a note resolved.
6. **Quotas.** AI writing calls and renders are attributed to the person who clicked, against their own limits. The Make video button shows "You have N of your M renders left today" for the signed-in person, and, if someone else's render is already running on the lesson, "NAME is making a video, wait for it to finish". The renderer's cloud cost is still paid by the project, so the per-person limit is the cost control; the owner or an admin can lower a person's `daily_render_limit`.
7. **Draft review (0012) stays as is**, and is then merged in the UI as just another "who can see this" option later.

## 7. Security risks and how the plan answers them

- **Privilege escalation through the access rules.** Mitigation: helper functions are security definer with a fixed `search_path`, owner change is blocked, and a SQL test file (like `web/supabase/tests/hosted.sql`) proves: a stranger sees nothing, a commenter cannot write the plan, an editor cannot delete or make videos, a suspended user loses access, an editor cannot read another user's other lessons.
- **Leaking other lessons or accounts.** Invites match an exact confirmed email and never list accounts.
- **Files.** Members get read access only through the lesson id in the path; writes only via routes that re-check the role.
- **Faked approvals.** Only the owner's server call can set the approved video; editors cannot write that column, and a pending request alone changes nothing about what is published.
- **Cost abuse.** Editors can start renders, so each editor's own daily limit (default 3) is the cap, plus the existing "one render at a time per lesson" rule. An owner who invites many editors multiplies the possible daily renders: the invite screen says so, and admins can lower a person's limit.
- **Deleting an owner.** A lesson cascades with its owner today. Keep that, and warn the owner on account deletion.

## 8. Plan in stages (each stage can ship alone)

**Stage 0: decisions (no code).** Answer the questions in section 10.

**Stage 1: share a lesson for editing and rendering.** Migration 0013 (members table, helper functions, new access rules, invite and accept, `request_video` allowing editors with the editor's own limit, video and storage read rules), the single access helper, upload routes, "Shared with me", an invite box for the owner, and the Make video button showing whose credit is used. Tests: SQL access tests (including: an editor's render counts against the editor and not the owner; at the editor's limit it is refused while the owner can still render; a commenter cannot render; a stranger cannot; two editors cannot render at once) plus unit tests for the helper and routes. This is the biggest and riskiest stage because it changes who can read and write lessons.
Release order: run migration, then merge (same rule as 0011). Because the old code still works with the new rules for owners, the migration is safe to run first.

**Stage 2: comments and approval requests.** The approval-request flow in 5a and in-app notifications in 5b ship here or in stage 1 if you want editors to be able to finish a lesson from the start (recommended, since without it an editor cannot get a video approved). Comments as follows: Author on comments, notes vs AI suggestions, resolve, commenter role, comment counts on slides.

**Stage 3: edit awareness.** "Last edited by", friendlier conflict message, optional soft lock on a slide while someone is editing it.

**Stage 3: email notifications.** After the in-app bell works. Needs the owner's decisions first: which email service (for example Resend), the sending domain and its DNS records, and the monthly cost; the API key goes in Google Secret Manager, never in the repo. Emails are sent from the server after the same database event that creates the in-app notification, and each email has an unsubscribe/mute setting.

**Stage 4 (optional): unify with draft review** so one invite dialog covers "edit", "comment" and "watch the video".

Rough size: stage 1 is one focused build session plus careful testing in two browsers with two real accounts; stages 2 and 3 are smaller.

## 9. Deliberately not included

- **Live, character-by-character co-editing** (shared cursors like Google Docs). It needs a real-time engine (CRDT or similar) and a new service. The revision check plus clear conflict messages covers the real need at a fraction of the cost and risk. Revisit only if teams report that conflicts are frequent.
- **Teams and workspaces.** Per-lesson invites first; teams later if needed.
- **Co-ownership.** One owner per lesson.

## 10. Questions the owner needs to answer

1. **Decided:** Editors make videos on their own credit. Editors cannot approve: they request approval, and the owner approves or rejects (a reason is required for a rejection). **Decided (owner unsure, so the safe default):** only the owner approves. Handing approval to a chosen Editor is not built; revisit after the team has used it.
2. Can anyone with an account be invited, or only people from the same company domain (found42.com)?
3. If an editor asks the AI to rewrite a slide, whose daily limit should it count against (suggested: theirs)?
4. When a save conflicts, is "refresh and re-apply my text" acceptable, or do you need automatic merging? (Automatic merging is much larger.)
5. **Decided:** members see all of the lesson's videos.
6. **Decided: yes, email the owner too** (and the Editor on a decision). In-app notifications ship first; email is its own stage (stage 3) because it needs the owner to choose and set up an email service, add a secret, and verify a sending domain, which are the owner's steps and may cost money.
7. **Decided: warn only.** If the script or slides changed after the video was rendered, the owner sees a warning but can still approve or reject.

## 11. What is verified and what is not

Verified by reading the code: the access rules in migrations 0001, 0009, 0011 and 0012; the revision-check functions in `slide-actions.ts` and `actions.ts`; the 11 `owner_id` call sites; the draft review limits.
Not verified: the live database's current policies (this is based on the migration files, not the live project); nothing has been prototyped or run.

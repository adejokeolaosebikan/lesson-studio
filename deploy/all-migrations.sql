-- ===== 0001_init.sql =====
-- Lesson Studio: first database setup (phase 1).
-- Run once: Supabase dashboard > SQL Editor > New query > paste this whole file > Run.
-- Safe to read first: it creates tables, row-level security (each user sees only their own data),
-- a signup trigger, and two private storage buckets. It does not delete anything.

create extension if not exists pgcrypto;

-- ---------- profiles ----------
-- One row per signed-up user. New users start NOT approved: you approve them (invite-only).
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text,
  is_admin boolean not null default false,
  approved boolean not null default false,
  suspended boolean not null default false,
  daily_render_limit int not null default 3,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- lessons ----------
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null default 'Untitled lesson',
  stage text not null default 'idea' check (stage in ('idea','outline','slides','video','review','published')),
  settings jsonb not null default '{"durationSec":90,"voice":"kokoro:af_heart","speed":"normal","captions":true}',
  design jsonb,
  idea jsonb not null default '{}',
  plan jsonb,
  slides jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists lessons_owner_updated on public.lessons (owner_id, updated_at desc);

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists lessons_touch on public.lessons;
create trigger lessons_touch before update on public.lessons
  for each row execute function public.touch_updated_at();

create table if not exists public.lesson_versions (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.slide_comments (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  slide_index int not null,
  range jsonb,
  body text not null,
  status text not null default 'open' check (status in ('open','applied','dismissed')),
  patch jsonb,
  created_at timestamptz not null default now()
);

-- ---------- jobs, videos, usage ----------
-- Written by the server and the render worker (service role). Users can only read their own.
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid references public.lessons (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  state text not null default 'queued' check (state in ('queued','working','done','error','cancelled')),
  message text,
  attempts int not null default 0,
  cost_cents numeric not null default 0,
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  storage_path text not null,
  seconds numeric,
  voice text,
  captions boolean,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '90 days')
);

-- The quota ledger: one row per render that finished (counted = true) or failed (counted = false).
create table if not exists public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  video_id uuid references public.videos (id) on delete set null,
  counted boolean not null default true,
  cost_cents numeric not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists usage_user_time on public.usage_events (user_id, created_at desc);

create table if not exists public.brand_kits (
  owner_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  logo_path text,
  colors jsonb not null default '{}',
  font text
);

-- One row of app-wide settings (the monthly spending limit lives here).
create table if not exists public.app_settings (
  id int primary key default 1 check (id = 1),
  monthly_budget_cents int not null default 2500
);
insert into public.app_settings (id) values (1) on conflict (id) do nothing;

-- ---------- row-level security ----------
alter table public.profiles enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_versions enable row level security;
alter table public.slide_comments enable row level security;
alter table public.jobs enable row level security;
alter table public.videos enable row level security;
alter table public.usage_events enable row level security;
alter table public.brand_kits enable row level security;
alter table public.app_settings enable row level security;

-- profiles: read your own (admin reads all). Users may change only their display name.
-- Approval, admin and limits are changed by the server with the service-role key.
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from anon, authenticated;
grant update (display_name) on public.profiles to authenticated;

-- lessons: owner has full control; admin can read.
create policy lessons_owner on public.lessons for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy lessons_admin_read on public.lessons for select to authenticated
  using (public.is_admin());

-- children of a lesson follow the lesson's owner.
create policy versions_owner on public.lesson_versions for all to authenticated
  using (exists (select 1 from public.lessons l where l.id = lesson_id and l.owner_id = auth.uid()))
  with check (exists (select 1 from public.lessons l where l.id = lesson_id and l.owner_id = auth.uid()));
create policy comments_owner on public.slide_comments for all to authenticated
  using (exists (select 1 from public.lessons l where l.id = lesson_id and l.owner_id = auth.uid()))
  with check (exists (select 1 from public.lessons l where l.id = lesson_id and l.owner_id = auth.uid()));

-- read-only for owners (the server writes these)
create policy jobs_select on public.jobs for select to authenticated
  using (owner_id = auth.uid() or public.is_admin());
create policy videos_select on public.videos for select to authenticated
  using (owner_id = auth.uid() or public.is_admin());
create policy videos_delete on public.videos for delete to authenticated
  using (owner_id = auth.uid());
create policy usage_select on public.usage_events for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy brand_owner on public.brand_kits for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy settings_admin_read on public.app_settings for select to authenticated
  using (public.is_admin());

-- ---------- realtime (live job progress in the app) ----------
alter publication supabase_realtime add table public.jobs;
alter publication supabase_realtime add table public.lessons;

-- ---------- private storage buckets ----------
-- Files live under a folder named after the owner's user id: videos/<user id>/<file>.
insert into storage.buckets (id, name, public)
values ('videos', 'videos', false), ('logos', 'logos', false)
on conflict (id) do nothing;

create policy storage_read_own on storage.objects for select to authenticated
  using (bucket_id in ('videos','logos') and (storage.foldername(name))[1] = auth.uid()::text);
create policy storage_write_logo on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy storage_update_logo on storage.objects for update to authenticated
  using (bucket_id = 'logos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy storage_delete_own on storage.objects for delete to authenticated
  using (bucket_id in ('videos','logos') and (storage.foldername(name))[1] = auth.uid()::text);

-- ===== 0002_grants.sql =====
-- Lesson Studio: table permissions (fixes "permission denied for table profiles").
-- New Supabase projects don't give the app's roles access to new tables automatically.
-- Run once: SQL Editor > New query > paste this whole file > Run.
-- Row-level security (from 0001) still limits every signed-in user to their own rows.

grant usage on schema public to anon, authenticated, service_role;

-- Signed-in users: can use the tables, but only see/change rows the policies allow.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- The server (service role) can do everything. Signed-out visitors (anon) get nothing.
grant all on all tables in schema public to service_role;
grant all on all functions in schema public to service_role;

-- Keep the profile rules from 0001: users may only change their display name.
-- (The grant above gave them update on the whole table, so take it back, then re-grant the one column.)
revoke update on public.profiles from anon, authenticated;
grant update (display_name) on public.profiles to authenticated;
-- Users can't create or delete profile rows themselves: the signup trigger does that.
revoke insert, delete on public.profiles from authenticated;

-- Jobs and usage rows are written by the server only; users can just read them.
revoke insert, update, delete on public.jobs from authenticated;
revoke insert, update, delete on public.usage_events from authenticated;
revoke insert, update, delete on public.videos from authenticated;
grant delete on public.videos to authenticated; -- users may delete their own videos (policy limits it to theirs)
revoke insert, update, delete on public.app_settings from authenticated;

-- Tables added later get the same defaults.
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;

-- ===== 0003_events.sql =====
-- Lesson Studio: activity log (what is running or has run on a lesson, so the page can show it).
-- Run once: SQL Editor > New query > paste this whole file > Run. It only adds a table.

create table if not exists public.lesson_events (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  step text not null,
  label text not null,
  state text not null default 'working' check (state in ('working', 'done', 'error')),
  message text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists lesson_events_lesson_time on public.lesson_events (lesson_id, created_at desc);

alter table public.lesson_events enable row level security;

-- Only the lesson's owner can see or write its log.
create policy events_owner on public.lesson_events for all to authenticated
  using (exists (select 1 from public.lessons l where l.id = lesson_id and l.owner_id = auth.uid()))
  with check (exists (select 1 from public.lessons l where l.id = lesson_id and l.owner_id = auth.uid()));

grant select, insert, update on public.lesson_events to authenticated;
grant all on public.lesson_events to service_role;

-- Supabase (and the default privileges set in 0002) give signed-in users more than the line above. Take back what the
-- app never uses: users shouldn't erase the record of what happened, and TRUNCATE would bypass the row rules above.
revoke delete, truncate, trigger, references on public.lesson_events from authenticated, anon;

-- ===== 0004_video_jobs.sql =====
-- Lesson Studio: the video job queue.
-- Run once: SQL Editor > New query > paste this whole file > Run. It adds one column and one function.

-- How far along a job is (0 to 1), so the lesson page can show a progress bar.
alter table public.jobs add column if not exists progress real not null default 0;

-- Users can't insert into `jobs` directly (see 0002). Instead they call this function, which applies the rules inside the
-- database where they can't be skipped. "security definer" means it runs with the owner's rights, so it can write the job
-- row, but it only ever does so for the signed-in user's own lesson.
create or replace function public.request_video(p_lesson uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  lesson public.lessons%rowtype;
  prof public.profiles%rowtype;
  used int;
  job_id uuid;
begin
  if uid is null then raise exception 'not_signed_in'; end if;

  select * into prof from public.profiles where id = uid;
  if not found or prof.suspended then raise exception 'suspended'; end if;

  select * into lesson from public.lessons where id = p_lesson and owner_id = uid;
  if not found then raise exception 'not_found'; end if;
  if lesson.stage <> 'video' or lesson.plan is null then raise exception 'not_ready'; end if;

  -- One at a time per lesson.
  if exists (select 1 from public.jobs where lesson_id = p_lesson and kind = 'video' and state in ('queued', 'working')) then
    raise exception 'already_running';
  end if;

  -- The daily limit. Failed jobs don't count, so a failure never costs you a video. Days are in UTC.
  select count(*) into used from public.jobs
   where owner_id = uid and kind = 'video' and state in ('queued', 'working', 'done')
     and created_at >= date_trunc('day', now());
  if used >= prof.daily_render_limit then raise exception 'daily_limit:%', prof.daily_render_limit; end if;

  insert into public.jobs (lesson_id, owner_id, kind, state, message)
  values (p_lesson, uid, 'video', 'queued', 'Waiting for the video maker')
  returning id into job_id;
  return job_id;
end $$;

-- Only signed-in users may call it. (By default every role can run a new function; that is taken away first.)
revoke all on function public.request_video(uuid) from public, anon;
grant execute on function public.request_video(uuid) to authenticated;

-- ===== 0005_templates.sql =====
-- Lesson Studio: slide templates (brand kits).
-- Run once: SQL Editor > New query > paste this whole file > Run. It adds one table and nothing else.
--
-- A template is a saved look for slides: colours, fonts, a wordmark or logo and a footer line. Each person's templates are
-- theirs alone (row-level security below), and a lesson remembers which one it uses in its settings (settings.templateId).
-- The video maker reads the template with its own key when it draws a lesson's slides.

create table if not exists public.templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  theme jsonb not null,
  source text not null default 'form' check (source in ('form', 'pptx')),
  created_at timestamptz not null default now()
);

create index if not exists templates_owner on public.templates (owner_id, created_at desc);

alter table public.templates enable row level security;

drop policy if exists templates_owner on public.templates;
create policy templates_owner on public.templates for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

grant select, insert, update, delete on public.templates to authenticated;
grant all on public.templates to service_role;

-- ===== 0006_default_template.sql =====
-- Lesson Studio: a default slide template for new lessons.
-- Run once: SQL Editor > New query > paste this whole file > Run. It adds one column and one index to `templates`.
--
-- A person can mark one of their templates as the default; new lessons start with it. At most one per person
-- (the index below enforces that inside the database, so two clicks at once can't make two defaults).
-- If no template is marked, new lessons use the built-in Found42 look.

alter table public.templates add column if not exists is_default boolean not null default false;

create unique index if not exists templates_one_default_per_owner on public.templates (owner_id) where is_default;

-- ===== 0007_video_library.sql =====
-- Lesson Studio: a library of videos per lesson, with one approved, and "made from earlier slides" labels.
-- Run once: SQL Editor > New query > paste this whole file > Run. It adds three columns, two small rules, one permission, and updates one function.
-- Nothing is deleted or changed in your existing data.

-- 1. Count changes to a lesson's script and slides. Each video remembers the count it was made from, so the app can say
--    "made from earlier slides" when the slides have changed since.
alter table public.lessons add column if not exists plan_rev integer not null default 0;
alter table public.videos add column if not exists plan_rev integer;

create or replace function public.bump_plan_rev()
returns trigger language plpgsql as $$
begin
  if new.plan is distinct from old.plan then
    new.plan_rev := old.plan_rev + 1;
  end if;
  return new;
end $$;

drop trigger if exists lessons_plan_rev on public.lessons;
create trigger lessons_plan_rev before update on public.lessons
  for each row execute function public.bump_plan_rev();

-- 2. The approved video of a lesson (none until you approve one). Approving a different video just swaps it.
--    If the approved video is ever deleted, the lesson simply has no approved video again.
alter table public.lessons add column if not exists final_video_id uuid references public.videos (id) on delete set null;

-- The approved video must belong to the same lesson. The app checks this too; this makes it impossible to get wrong.
create or replace function public.check_final_video()
returns trigger language plpgsql as $$
begin
  if new.final_video_id is not null
     and not exists (select 1 from public.videos v where v.id = new.final_video_id and v.lesson_id = new.id) then
    raise exception 'video_not_in_lesson';
  end if;
  return new;
end $$;

drop trigger if exists lessons_check_final_video on public.lessons;
create trigger lessons_check_final_video before insert or update on public.lessons
  for each row execute function public.check_final_video();

-- 3. Let people delete their own video files (the video row could already be deleted; its file could not).
drop policy if exists storage_delete_own_video on storage.objects;
create policy storage_delete_own_video on storage.objects for delete to authenticated
  using (bucket_id = 'videos' and (storage.foldername(name))[1] = auth.uid()::text);

-- 4. "Make a video" works from the Review and Published steps too (before, only from the Video step), so a lesson can make
--    another video at any time. Same rules as before: your own lesson, one at a time, and the daily limit.
create or replace function public.request_video(p_lesson uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  lesson public.lessons%rowtype;
  prof public.profiles%rowtype;
  used int;
  job_id uuid;
begin
  if uid is null then raise exception 'not_signed_in'; end if;

  select * into prof from public.profiles where id = uid;
  if not found or prof.suspended then raise exception 'suspended'; end if;

  select * into lesson from public.lessons where id = p_lesson and owner_id = uid;
  if not found then raise exception 'not_found'; end if;
  if lesson.stage not in ('video', 'review', 'published') or lesson.plan is null then raise exception 'not_ready'; end if;

  if exists (select 1 from public.jobs where lesson_id = p_lesson and kind = 'video' and state in ('queued', 'working')) then
    raise exception 'already_running';
  end if;

  select count(*) into used from public.jobs
   where owner_id = uid and kind = 'video' and state in ('queued', 'working', 'done')
     and created_at >= date_trunc('day', now());
  if used >= prof.daily_render_limit then raise exception 'daily_limit:%', prof.daily_render_limit; end if;

  insert into public.jobs (lesson_id, owner_id, kind, state, message)
  values (p_lesson, uid, 'video', 'queued', 'Waiting for the video maker')
  returning id into job_id;
  return job_id;
end $$;

revoke all on function public.request_video(uuid) from public, anon;
grant execute on function public.request_video(uuid) to authenticated;

notify pgrst, 'reload schema';

-- ===== 0008_signup_name.sql =====
-- Lesson Studio: save the name a person gives at sign-up.
-- Run once: SQL Editor > New query > paste this whole file > Run. It replaces one function and changes no data.
--
-- The sign-up form now asks "What should we call you?" and sends it along with the new account. When the account is
-- created, this copies that name onto the person's profile, so they are greeted by name from the start.
-- "Continue with Google" sends the person's Google name (full_name or name), which is used the same way.
-- (If no name was sent, the profile is made without one, exactly as before.)

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  given text := left(regexp_replace(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')), '\s+', ' ', 'g'), 40);
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, nullif(given, ''))
  on conflict (id) do nothing;
  return new;
end $$;

-- ===== 0009_slide_images.sql =====
-- Pictures people add to their slides (screenshots, mostly).
-- A private bucket, with each person limited to their own folder (the first part of every file path is their user id).
-- Safe to run more than once. It does not change or delete anything that exists.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('slide-images', 'slide-images', false, 3145728, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = 3145728, allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

drop policy if exists slide_images_read_own on storage.objects;
create policy slide_images_read_own on storage.objects for select to authenticated
  using (bucket_id = 'slide-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists slide_images_write_own on storage.objects;
create policy slide_images_write_own on storage.objects for insert to authenticated
  with check (bucket_id = 'slide-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists slide_images_delete_own on storage.objects;
create policy slide_images_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'slide-images' and (storage.foldername(name))[1] = auth.uid()::text);

-- ===== 0010_writing_model.sql =====
-- The choice belongs to the signed-in writer. Provider keys stay in the server environment.
alter table public.profiles add column if not exists writing_model jsonb
  check (writing_model is null or (
    jsonb_typeof(writing_model) = 'object' and writing_model ?& array['provider','model']
    and jsonb_typeof(writing_model->'provider') = 'string'
    and jsonb_typeof(writing_model->'model') = 'string'
    and length(writing_model::text) < 1024
  ));
grant update (writing_model) on public.profiles to authenticated;


-- ===== 0011_slide_voice.sql =====
-- People's own voiceover recordings for their slides (instead of the AI voice).
-- A private bucket, with each person limited to their own folder (the first part of every file path is their user id).
-- The video maker reads these with the service key, like the slide pictures.
-- Safe to run more than once. It does not change or delete anything that exists.
-- Run this in the live SQL Editor BEFORE the code that records voiceovers is deployed.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('slide-voice', 'slide-voice', false, 8388608, array['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav'])
on conflict (id) do update
  set public = false, file_size_limit = 8388608, allowed_mime_types = array['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav'];

drop policy if exists slide_voice_read_own on storage.objects;
create policy slide_voice_read_own on storage.objects for select to authenticated
  using (bucket_id = 'slide-voice' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists slide_voice_write_own on storage.objects;
create policy slide_voice_write_own on storage.objects for insert to authenticated
  with check (bucket_id = 'slide-voice' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists slide_voice_delete_own on storage.objects;
create policy slide_voice_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'slide-voice' and (storage.foldername(name))[1] = auth.uid()::text);

-- ===== 0013_lesson_members.sql =====
-- Lesson Studio: share a lesson with teammates (stage 1 of docs/collaborative-editing-design.md).
--
-- RUN THIS IN THE LIVE SUPABASE SQL EDITOR *BEFORE* MERGING THE CODE THAT USES IT.
-- It changes WHO CAN READ AND WRITE LESSONS. Until now every lesson was visible to its owner only. After this, a lesson is
-- visible to its owner and to the people the owner invited, and nobody else. Existing lessons, videos and files are not
-- copied, moved or rewritten; with no invitations, every lesson behaves exactly as before. Safe to run more than once.
--
-- What it adds:
--   1. lesson_members / lesson_invites: who was invited, and as what ("editor" or "commenter").
--   2. Helper functions can_view_lesson / can_edit_lesson that every access rule below uses (one place to get right).
--   3. New access rules for lessons, versions, slide comments, the activity log, jobs, videos, templates and the three
--      storage buckets (videos, slide-images, slide-voice).
--   4. invite_to_lesson, remove_lesson_member: how the owner invites people (by exact email) and removes them.
--   5. request_video: an editor may make a video; it counts against THE EDITOR's own daily limit.
--   6. A guard so only the owner can change who owns a lesson, its approved video, or the published step.
--   7. Approval requests (an editor asks, the owner approves or rejects with a reason) and in-app notifications.
begin;

-- =====================================================================================================================
-- 1. Who is on a lesson
-- =====================================================================================================================
create table if not exists public.lesson_members (
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('editor', 'commenter')),
  invited_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (lesson_id, user_id)
);
create index if not exists lesson_members_user on public.lesson_members (user_id);

-- An invitation to someone who has no account yet. It turns into a membership the first time that email address is
-- confirmed on an account (see the trigger at the end of section 4).
create table if not exists public.lesson_invites (
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  email text not null check (email = lower(email) and length(email) <= 254),
  role text not null check (role in ('editor', 'commenter')),
  invited_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (lesson_id, email)
);
create index if not exists lesson_invites_email on public.lesson_invites (email);

alter table public.lesson_members enable row level security;
alter table public.lesson_invites enable row level security;

-- =====================================================================================================================
-- 2. The helper functions every rule uses
-- =====================================================================================================================
-- "security definer" = they run with the rights of the person who created them, so they can look at lessons and members
-- even though the signed-in person cannot (this also avoids a rule that has to read its own table, which loops).
-- "set search_path = ''" = they only use fully named objects, so nobody can trick them into using a look-alike.

-- 'owner', 'editor', 'commenter', or null (no access). A suspended account has no access to anything.
create or replace function public.lesson_role(p_lesson uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null then null
    when not exists (select 1 from public.profiles p where p.id = auth.uid() and not p.suspended) then null
    when exists (select 1 from public.lessons l where l.id = p_lesson and l.owner_id = auth.uid()) then 'owner'
    else (select m.role from public.lesson_members m where m.lesson_id = p_lesson and m.user_id = auth.uid())
  end
$$;

-- Is the signed-in person a real, not-suspended account?
create or replace function public.is_active()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and not p.suspended)
$$;

create or replace function public.can_view_lesson(p_lesson uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.lesson_role(p_lesson) is not null, false)
$$;

create or replace function public.can_edit_lesson(p_lesson uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.lesson_role(p_lesson) in ('owner', 'editor'), false)
$$;

-- Files in the slide-images / slide-voice / videos buckets live at <person id>/<lesson id>/<file>. These read the lesson id
-- out of the path without ever failing on an odd path (a bad path simply gives "no").
create or replace function public.lesson_file_lesson(p_name text)
returns uuid language sql immutable set search_path = '' as $$
  select case
    when (string_to_array(p_name, '/'))[3] is not null
     and (string_to_array(p_name, '/'))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then ((string_to_array(p_name, '/'))[2])::uuid
  end
$$;

-- Pictures and recordings are always stored under the LESSON OWNER's folder, whoever uploaded them. So the folder must
-- be the owner's id, not just any id.
create or replace function public.can_view_lesson_file(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    exists (select 1 from public.lessons l
             where l.id = public.lesson_file_lesson(p_name) and l.owner_id::text = (string_to_array(p_name, '/'))[1])
    and public.can_view_lesson(public.lesson_file_lesson(p_name)), false)
$$;

create or replace function public.can_edit_lesson_file(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    exists (select 1 from public.lessons l
             where l.id = public.lesson_file_lesson(p_name) and l.owner_id::text = (string_to_array(p_name, '/'))[1])
    and public.can_edit_lesson(public.lesson_file_lesson(p_name)), false)
$$;

-- The lesson's owner may remove any file that belongs to the lesson (for example a video an editor made).
create or replace function public.can_own_lesson_file(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.lesson_role(public.lesson_file_lesson(p_name)) = 'owner', false)
$$;

-- A short display name (the chosen name, else the part of the email before the @). Internal: not callable by clients.
create or replace function public.person_name(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(btrim(p.display_name), ''), split_part(p.email, '@', 1)) from public.profiles p where p.id = p_user
$$;

revoke all on function public.is_active(), public.lesson_role(uuid), public.can_view_lesson(uuid), public.can_edit_lesson(uuid),
  public.lesson_file_lesson(text), public.can_view_lesson_file(text), public.can_edit_lesson_file(text),
  public.can_own_lesson_file(text), public.person_name(uuid) from public, anon;
grant execute on function public.is_active(), public.lesson_role(uuid), public.can_view_lesson(uuid), public.can_edit_lesson(uuid),
  public.lesson_file_lesson(text), public.can_view_lesson_file(text), public.can_edit_lesson_file(text),
  public.can_own_lesson_file(text) to authenticated, service_role;
revoke execute on function public.person_name(uuid) from authenticated;

-- Membership tables: you see your own memberships; the owner sees everyone on, and invited to, their lesson.
-- Nobody writes them directly: only the functions in section 4 do.
drop policy if exists members_select on public.lesson_members;
create policy members_select on public.lesson_members for select to authenticated
  using (user_id = auth.uid() or public.lesson_role(lesson_id) = 'owner');
drop policy if exists invites_select on public.lesson_invites;
create policy invites_select on public.lesson_invites for select to authenticated
  using (public.lesson_role(lesson_id) = 'owner');
revoke insert, update, delete, truncate on public.lesson_members, public.lesson_invites from authenticated, anon;

-- =====================================================================================================================
-- 3. New access rules
-- =====================================================================================================================
-- lessons: the owner and members read; the owner and editors change; only the owner creates and deletes.
-- (`owner_id = auth.uid() or ...` comes first on purpose: a brand-new row must be readable by its creator in the same
--  statement, before the helper function can see it.)
drop policy if exists lessons_owner on public.lessons;
drop policy if exists lessons_select on public.lessons;
drop policy if exists lessons_insert on public.lessons;
drop policy if exists lessons_update on public.lessons;
drop policy if exists lessons_delete on public.lessons;
create policy lessons_select on public.lessons for select to authenticated
  using ((owner_id = auth.uid() and public.is_active()) or public.can_view_lesson(id));
create policy lessons_insert on public.lessons for insert to authenticated
  with check (owner_id = auth.uid() and public.is_active());
create policy lessons_update on public.lessons for update to authenticated
  using ((owner_id = auth.uid() and public.is_active()) or public.can_edit_lesson(id))
  with check ((owner_id = auth.uid() and public.is_active()) or public.can_edit_lesson(id));
create policy lessons_delete on public.lessons for delete to authenticated
  using (owner_id = auth.uid() and public.is_active());
-- (lessons_admin_read from 0001 stays: an admin can still read, never write.)

-- Editors may not change who owns the lesson, its approved video, or the published step. (A change made with the server's
-- key or in the SQL Editor has no signed-in person, and is let through, as before.)
create or replace function public.guard_lesson_owner_columns()
returns trigger language plpgsql set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return new; end if;
  if new.owner_id is distinct from old.owner_id then raise exception 'owner_only'; end if;
  if uid <> old.owner_id and (
       new.final_video_id is distinct from old.final_video_id
       or (new.stage is distinct from old.stage and (new.stage = 'published' or old.stage = 'published'))
     ) then
    raise exception 'owner_only';
  end if;
  return new;
end $$;
drop trigger if exists lessons_guard_owner_columns on public.lessons;
create trigger lessons_guard_owner_columns before update on public.lessons
  for each row execute function public.guard_lesson_owner_columns();

-- version history: viewers read; editors add and tidy.
drop policy if exists versions_owner on public.lesson_versions;
drop policy if exists versions_select on public.lesson_versions;
drop policy if exists versions_write on public.lesson_versions;
create policy versions_select on public.lesson_versions for select to authenticated
  using (public.can_view_lesson(lesson_id));
create policy versions_write on public.lesson_versions for all to authenticated
  using (public.can_edit_lesson(lesson_id)) with check (public.can_edit_lesson(lesson_id));

-- slide comments (today: the "ask the AI to change this" suggestions): viewers read; editors write.
-- Plain notes from commenters arrive with stage 2.
drop policy if exists comments_owner on public.slide_comments;
drop policy if exists comments_select on public.slide_comments;
drop policy if exists comments_write on public.slide_comments;
create policy comments_select on public.slide_comments for select to authenticated
  using (public.can_view_lesson(lesson_id));
create policy comments_write on public.slide_comments for all to authenticated
  using (public.can_edit_lesson(lesson_id)) with check (public.can_edit_lesson(lesson_id));

-- the activity log: viewers read; editors add.
drop policy if exists events_owner on public.lesson_events;
drop policy if exists events_select on public.lesson_events;
drop policy if exists events_write on public.lesson_events;
create policy events_select on public.lesson_events for select to authenticated
  using (public.can_view_lesson(lesson_id));
create policy events_write on public.lesson_events for insert to authenticated
  with check (public.can_edit_lesson(lesson_id));
drop policy if exists events_update on public.lesson_events;
create policy events_update on public.lesson_events for update to authenticated
  using (public.can_edit_lesson(lesson_id)) with check (public.can_edit_lesson(lesson_id));

-- jobs: you see the ones you started, and everyone who can view a lesson sees that lesson's jobs
-- (so a teammate can see "a video is being made").
drop policy if exists jobs_select on public.jobs;
create policy jobs_select on public.jobs for select to authenticated
  using (public.can_view_lesson(lesson_id) or public.is_admin());

-- videos: everyone who can view the lesson sees all of its videos, whoever made them. Delete: the person who made it
-- (while they can still edit the lesson), or the lesson's owner. The restrictive rules (approved video, open draft review,
-- pending approval request) still apply on top.
drop policy if exists videos_select on public.videos;
create policy videos_select on public.videos for select to authenticated
  using (public.can_view_lesson(lesson_id) or public.is_admin());
drop policy if exists videos_delete on public.videos;
create policy videos_delete on public.videos for delete to authenticated
  using ((owner_id = auth.uid() and public.can_edit_lesson(lesson_id)) or public.lesson_role(lesson_id) = 'owner');

-- templates: a member can read the template the lesson uses (so the slides look the same for them). Nothing else of the
-- owner's templates.
drop policy if exists templates_lesson_members on public.templates;
create policy templates_lesson_members on public.templates for select to authenticated
  using (exists (select 1 from public.lessons l
                  where l.settings ->> 'templateId' = templates.id::text and public.can_view_lesson(l.id)));

-- ---------- files ----------
-- Read: people who can view the lesson. The video's file sits in the folder of whoever made it, so it is found through the
-- videos table; pictures and recordings sit in the owner's folder.
create index if not exists videos_storage_path on public.videos (storage_path);

drop policy if exists videos_read_members on storage.objects;
create policy videos_read_members on storage.objects for select to authenticated
  using (bucket_id = 'videos' and exists (
    select 1 from public.videos v where v.storage_path = storage.objects.name and public.can_view_lesson(v.lesson_id)));

drop policy if exists slide_images_read_members on storage.objects;
create policy slide_images_read_members on storage.objects for select to authenticated
  using (bucket_id = 'slide-images' and public.can_view_lesson_file(name));
drop policy if exists slide_voice_read_members on storage.objects;
create policy slide_voice_read_members on storage.objects for select to authenticated
  using (bucket_id = 'slide-voice' and public.can_view_lesson_file(name));

-- Write: editors add and remove pictures and recordings, always inside the lesson OWNER's folder (so the video maker and the
-- slides find them at the one place). The app's upload routes choose that path; these rules make sure it cannot be anywhere else.
drop policy if exists slide_images_write_editors on storage.objects;
create policy slide_images_write_editors on storage.objects for insert to authenticated
  with check (bucket_id = 'slide-images' and public.can_edit_lesson_file(name));
drop policy if exists slide_images_delete_editors on storage.objects;
create policy slide_images_delete_editors on storage.objects for delete to authenticated
  using (bucket_id = 'slide-images' and public.can_edit_lesson_file(name));
drop policy if exists slide_voice_write_editors on storage.objects;
create policy slide_voice_write_editors on storage.objects for insert to authenticated
  with check (bucket_id = 'slide-voice' and public.can_edit_lesson_file(name));
drop policy if exists slide_voice_delete_editors on storage.objects;
create policy slide_voice_delete_editors on storage.objects for delete to authenticated
  using (bucket_id = 'slide-voice' and public.can_edit_lesson_file(name));

-- The owner may delete a video file an editor made (the file sits in the editor's folder). The owner must also be able to
-- SEE the file by its path, because the app deletes the video's row first and then its file, and by then the row is gone.
drop policy if exists videos_read_lesson_owner on storage.objects;
create policy videos_read_lesson_owner on storage.objects for select to authenticated
  using (bucket_id = 'videos' and public.can_own_lesson_file(name));
drop policy if exists videos_delete_lesson_owner on storage.objects;
create policy videos_delete_lesson_owner on storage.objects for delete to authenticated
  using (bucket_id = 'videos' and public.can_own_lesson_file(name));

-- =====================================================================================================================
-- 4. Inviting people
-- =====================================================================================================================
-- (Notifications and approval requests are created further down; the functions here write to them, so create them first.)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  lesson_id uuid references public.lessons (id) on delete cascade,
  request_id uuid,
  message text not null check (length(message) <= 500),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_inbox on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread on public.notifications (user_id) where read_at is null;
alter table public.notifications enable row level security;
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- Rows are created only by the database functions below (so one can never be faked). A person can only mark their own as read.
revoke insert, update, delete, truncate on public.notifications from authenticated, anon;
grant update (read_at) on public.notifications to authenticated;

-- Invite by exact email, as an "editor" or a "commenter". Owner only. It never lists accounts and answers the same whether
-- or not the address has an account: someone without one is remembered and joins the first time they confirm that address.
create or replace function public.invite_to_lesson(p_lesson uuid, p_email text, p_role text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  l public.lessons%rowtype;
  em text := lower(btrim(coalesce(p_email, '')));
  target uuid;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid and not suspended) then
    raise exception 'not_allowed';
  end if;
  if p_role is null or p_role not in ('editor', 'commenter') then raise exception 'bad_role'; end if;
  if em !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or length(em) > 254 then raise exception 'bad_email'; end if;
  select * into l from public.lessons where id = p_lesson and owner_id = uid;
  if not found then raise exception 'not_found'; end if;
  if em = lower((select email from public.profiles where id = uid)) then raise exception 'cannot_invite_self'; end if;
  if (select count(*) from public.lesson_members where lesson_id = l.id)
     + (select count(*) from public.lesson_invites where lesson_id = l.id) >= 25 then
    raise exception 'too_many_people';
  end if;

  select u.id into target from auth.users u join public.profiles p on p.id = u.id
   where lower(u.email) = em and u.email_confirmed_at is not null and not p.suspended and u.id <> uid;

  if target is not null then
    insert into public.lesson_members (lesson_id, user_id, role, invited_by) values (l.id, target, p_role, uid)
      on conflict (lesson_id, user_id) do nothing;
    if found then
      insert into public.notifications (user_id, kind, lesson_id, message)
        values (target, 'invited', l.id, left(public.person_name(uid) || ' invited you to ' ||
          case p_role when 'editor' then 'edit' else 'view' end || ' "' || l.title || '"', 500));
    else
      update public.lesson_members set role = p_role where lesson_id = l.id and user_id = target;
    end if;
  else
    insert into public.lesson_invites (lesson_id, email, role, invited_by) values (l.id, em, p_role, uid)
      on conflict (lesson_id, email) do update set role = excluded.role;
  end if;
  return 'invited';
end $$;

-- Owner removes anyone from the lesson (or cancels a pending invite by email); anyone else may remove only themselves.
create or replace function public.remove_lesson_member(p_lesson uuid, p_user uuid default null, p_email text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); done boolean := false;
begin
  if uid is null then return false; end if;
  if p_user is not null then
    if public.lesson_role(p_lesson) = 'owner' or p_user = uid then
      delete from public.lesson_members where lesson_id = p_lesson and user_id = p_user;
      done := found;
    end if;
  elsif p_email is not null and public.lesson_role(p_lesson) = 'owner' then
    delete from public.lesson_invites where lesson_id = p_lesson and email = lower(btrim(p_email));
    done := found;
  end if;
  return done;
end $$;

-- Who is on a lesson, for everyone who can view it. Names are shown to all; email addresses only to the owner.
create or replace function public.lesson_people(p_lesson uuid)
returns table (user_id uuid, name text, role text, email text)
language sql stable security definer set search_path = '' as $$
  select l.owner_id, public.person_name(l.owner_id), 'owner'::text,
         case when public.lesson_role(l.id) = 'owner' then p.email end
    from public.lessons l join public.profiles p on p.id = l.owner_id
   where l.id = p_lesson and public.can_view_lesson(l.id)
  union all
  select m.user_id, public.person_name(m.user_id), m.role,
         case when public.lesson_role(m.lesson_id) = 'owner' then p.email end
    from public.lesson_members m join public.profiles p on p.id = m.user_id
   where m.lesson_id = p_lesson and public.can_view_lesson(m.lesson_id)
$$;

-- A pending invitation becomes a membership when that email address is first confirmed on an account.
create or replace function public.claim_lesson_invites()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email is null or new.email_confirmed_at is null then return new; end if;
  if not exists (select 1 from public.profiles where id = new.id) then return new; end if;
  with c as (
    delete from public.lesson_invites i where i.email = lower(new.email) returning i.lesson_id, i.role, i.invited_by
  ), m as (
    insert into public.lesson_members (lesson_id, user_id, role, invited_by)
      select c.lesson_id, new.id, c.role, c.invited_by from c
       where exists (select 1 from public.lessons l where l.id = c.lesson_id and l.owner_id <> new.id)
      on conflict (lesson_id, user_id) do nothing
      returning lesson_id, invited_by, role
  )
  insert into public.notifications (user_id, kind, lesson_id, message)
    select new.id, 'invited', m.lesson_id, left(public.person_name(m.invited_by) || ' invited you to ' ||
           case m.role when 'editor' then 'edit' else 'view' end || ' "' || (select title from public.lessons where id = m.lesson_id) || '"', 500)
      from m;
  return new;
end $$;
-- "zz_" so it runs after the trigger that creates the person's profile (triggers on one event run in name order).
drop trigger if exists zz_claim_lesson_invites on auth.users;
create trigger zz_claim_lesson_invites after insert or update of email_confirmed_at on auth.users
  for each row execute function public.claim_lesson_invites();

-- =====================================================================================================================
-- 5. Making a video
-- =====================================================================================================================
-- Same rules as 0007 (lesson is ready, one render at a time, daily limit) with one change: the person must be able to EDIT the
-- lesson, not own it. The job is written with owner_id = the person who asked, so the render counts against THEIR daily limit
-- and the finished video is stored under their folder. The advisory lock makes "one at a time" hold even if two people press
-- the button in the same instant.
create or replace function public.request_video(p_lesson uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  lesson public.lessons%rowtype;
  prof public.profiles%rowtype;
  who text;
  used int;
  job_id uuid;
begin
  if uid is null then raise exception 'not_signed_in'; end if;

  select * into prof from public.profiles where id = uid;
  if not found or prof.suspended then raise exception 'suspended'; end if;

  select * into lesson from public.lessons where id = p_lesson;
  who := public.lesson_role(p_lesson);
  if not found or who is null then raise exception 'not_found'; end if;
  if who not in ('owner', 'editor') then raise exception 'not_allowed'; end if;
  if lesson.stage not in ('video', 'review', 'published') or lesson.plan is null then raise exception 'not_ready'; end if;

  perform pg_advisory_xact_lock(hashtextextended('request_video:' || p_lesson::text, 0));

  if exists (select 1 from public.jobs where lesson_id = p_lesson and kind = 'video' and state in ('queued', 'working')) then
    raise exception 'already_running';
  end if;

  -- The daily limit is the asking person's own. Failed jobs don't count. Days are in UTC.
  select count(*) into used from public.jobs
   where owner_id = uid and kind = 'video' and state in ('queued', 'working', 'done')
     and created_at >= date_trunc('day', now());
  if used >= prof.daily_render_limit then raise exception 'daily_limit:%', prof.daily_render_limit; end if;

  insert into public.jobs (lesson_id, owner_id, kind, state, message)
  values (p_lesson, uid, 'video', 'queued', 'Waiting for the video maker')
  returning id into job_id;
  return job_id;
end $$;
revoke all on function public.request_video(uuid) from public, anon;
grant execute on function public.request_video(uuid) to authenticated;

-- =====================================================================================================================
-- 6. Approval by request: an editor asks, the owner decides
-- =====================================================================================================================
create table if not exists public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  video_id uuid not null references public.videos (id) on delete cascade,
  requested_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  message text check (length(message) <= 1000),
  state text not null default 'pending' check (state in ('pending', 'approved', 'rejected', 'withdrawn')),
  decided_by uuid references public.profiles (id) on delete set null,
  decision_note text check (length(decision_note) <= 1000),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
-- At most one open request per lesson.
create unique index if not exists one_pending_per_lesson on public.approval_requests (lesson_id) where state = 'pending';
create index if not exists approval_requests_video on public.approval_requests (video_id);
alter table public.approval_requests enable row level security;
drop policy if exists approvals_select on public.approval_requests;
create policy approvals_select on public.approval_requests for select to authenticated
  using (public.can_view_lesson(lesson_id));
revoke insert, update, delete, truncate on public.approval_requests from authenticated, anon;

-- A video with a pending request cannot be deleted (same idea as the protection for the approved video).
drop policy if exists protect_pending_approval on public.videos;
create policy protect_pending_approval on public.videos as restrictive for delete to authenticated
  using (not exists (select 1 from public.approval_requests r where r.video_id = videos.id and r.state = 'pending'));

create or replace function public.request_approval(p_video uuid, p_message text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v public.videos%rowtype;
  l public.lessons%rowtype;
  who text;
  msg text := nullif(btrim(coalesce(p_message, '')), '');
  rid uuid;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  select * into v from public.videos where id = p_video;
  if not found then raise exception 'not_found'; end if;
  who := public.lesson_role(v.lesson_id);
  if who is null then raise exception 'not_found'; end if;
  if who = 'owner' then raise exception 'owner_approves_directly'; end if;
  if who <> 'editor' then raise exception 'not_allowed'; end if;
  if msg is not null and length(msg) > 1000 then raise exception 'message_too_long'; end if;
  select * into l from public.lessons where id = v.lesson_id for update;
  if l.final_video_id = v.id then raise exception 'already_approved'; end if;
  if exists (select 1 from public.approval_requests where lesson_id = l.id and state = 'pending') then
    raise exception 'already_pending';
  end if;
  insert into public.approval_requests (lesson_id, video_id, requested_by, message)
    values (l.id, v.id, uid, msg) returning id into rid;
  insert into public.notifications (user_id, kind, lesson_id, request_id, message)
    values (l.owner_id, 'approval_requested', l.id, rid,
            left(public.person_name(uid) || ' asked you to approve a video for "' || l.title || '"', 500));
  return rid;
end $$;

create or replace function public.withdraw_approval(p_request uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.approval_requests set state = 'withdrawn', decided_at = now()
   where id = p_request and requested_by = auth.uid() and state = 'pending';
  return found;
end $$;

-- Owner only. Approving makes the video the lesson's approved one and the lesson published; rejecting needs a written
-- reason. p_prev_final is the approved video the owner was looking at (null = none): if it changed meanwhile, nothing happens
-- (the same safety check the owner's own "Approve" button has). Whether the script changed after the video was made is
-- shown to the owner as a warning; it never blocks the decision.
create or replace function public.decide_approval(p_request uuid, p_approve boolean, p_note text default null, p_prev_final uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  r public.approval_requests%rowtype;
  l public.lessons%rowtype;
  note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  select * into r from public.approval_requests where id = p_request for update;
  if not found then raise exception 'not_found'; end if;
  select * into l from public.lessons where id = r.lesson_id and owner_id = uid for update;
  if not found or public.lesson_role(l.id) is distinct from 'owner' then raise exception 'not_allowed'; end if;
  if r.state <> 'pending' then raise exception 'not_pending'; end if;
  if note is not null and length(note) > 1000 then raise exception 'message_too_long'; end if;

  if p_approve then
    if l.final_video_id is distinct from p_prev_final then raise exception 'approval_changed'; end if;
    update public.approval_requests set state = 'approved', decided_by = uid, decided_at = now(), decision_note = note where id = r.id;
    update public.lessons set final_video_id = r.video_id, stage = 'published' where id = l.id;
  else
    if note is null then raise exception 'reason_required'; end if;
    update public.approval_requests set state = 'rejected', decided_by = uid, decided_at = now(), decision_note = note where id = r.id;
  end if;

  insert into public.notifications (user_id, kind, lesson_id, request_id, message)
    values (r.requested_by, case when p_approve then 'approval_approved' else 'approval_rejected' end, l.id, r.id,
            left('"' || l.title || '": ' || case when p_approve then 'your video was approved' else 'your request was not approved' end
                 || case when note is not null then '. ' || note else '' end, 500));
end $$;

-- If the owner approves a video directly (the Approve button), any open request for the lesson is closed, and its
-- author is told.
create or replace function public.close_pending_approvals()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.final_video_id is not null and new.final_video_id is distinct from old.final_video_id then
    with c as (
      update public.approval_requests r
         set state = case when r.video_id = new.final_video_id then 'approved' else 'withdrawn' end,
             decided_by = auth.uid(), decided_at = now(),
             decision_note = case when r.video_id = new.final_video_id then null else 'The owner approved a different video.' end
       where r.lesson_id = new.id and r.state = 'pending'
      returning r.id, r.requested_by, r.state
    )
    insert into public.notifications (user_id, kind, lesson_id, request_id, message)
      select c.requested_by, 'approval_closed', new.id, c.id,
             left('"' || new.title || '": the owner approved ' || case when c.state = 'approved' then 'your video' else 'a different video' end, 500)
        from c where c.requested_by is distinct from auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists lessons_close_pending_approvals on public.lessons;
create trigger lessons_close_pending_approvals after update of final_video_id on public.lessons
  for each row execute function public.close_pending_approvals();

-- ---------- who may call what ----------
revoke all on function public.invite_to_lesson(uuid, text, text), public.remove_lesson_member(uuid, uuid, text),
  public.lesson_people(uuid), public.claim_lesson_invites(), public.request_approval(uuid, text),
  public.withdraw_approval(uuid), public.decide_approval(uuid, boolean, text, uuid) from public, anon;
grant execute on function public.invite_to_lesson(uuid, text, text), public.remove_lesson_member(uuid, uuid, text),
  public.lesson_people(uuid), public.request_approval(uuid, text), public.withdraw_approval(uuid),
  public.decide_approval(uuid, boolean, text, uuid) to authenticated;
revoke execute on function public.claim_lesson_invites() from authenticated;

notify pgrst, 'reload schema';
commit;

-- ===== 0014_video_edits.sql =====
-- Personal edits stay private until their author requests a new lesson video.
begin;
alter table public.jobs add column if not exists edit_request jsonb;
create table if not exists public.video_edits (
  video_id uuid references public.videos(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete cascade,
  revision integer not null check (revision > 0),
  body jsonb not null check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 1000000),
  primary key (video_id, author_id)
);
alter table public.video_edits enable row level security;
revoke all on public.video_edits from public, anon, authenticated;
grant select on public.video_edits to authenticated;
drop policy if exists edit_read on public.video_edits;
create policy edit_read on public.video_edits for select to authenticated using (
  author_id = auth.uid() and exists (
    select from public.videos v where v.id = video_id and public.can_edit_lesson(v.lesson_id)
  )
);

create or replace function public.save_video_edit(p_video uuid, p_revision int, p_body jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare saved int;
begin
  if not exists (select from public.videos where id = p_video and public.can_edit_lesson(lesson_id))
    then raise exception 'not_allowed'; end if;
  if p_revision = 0 then
    insert into public.video_edits values (p_video, auth.uid(), 1, p_body)
    on conflict do nothing returning revision into saved;
  else
    update public.video_edits set body = p_body, revision = revision + 1
    where video_id = p_video and author_id = auth.uid() and revision = p_revision
    returning revision into saved;
  end if;
  return saved;
end $$;

-- The worker also verifies the server signature. A direct RPC caller cannot supply
-- unvalidated media or render controls to a privileged worker.
create or replace function public.request_video_edit(p_video uuid, p_revision int, p_request jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  lesson uuid;
  draft jsonb;
  payload jsonb;
  job uuid;
begin
  select v.lesson_id, d.body into lesson, draft from public.video_edits d
  join public.videos v on v.id = d.video_id
  where d.video_id = p_video and d.author_id = auth.uid() and d.revision = p_revision
    and public.can_edit_lesson(v.lesson_id) for update of d;
  if not found then raise exception 'changed_edit'; end if;
  if octet_length(p_request::text) > 2100000 then raise exception 'invalid_edit'; end if;
  payload := (p_request->>'payload')::jsonb;
  if payload is distinct from jsonb_build_object('lesson',lesson,'video',p_video,'author',auth.uid(),
      'revision',p_revision,'cut',draft) then raise exception 'invalid_edit'; end if;
  job := public.request_video(lesson);
  update public.jobs set edit_request = p_request where id = job;
  return job;
end $$;

-- A shared lesson can contain other people's recordings. Only their uploader
-- may offer one as a personal voice reference.
create or replace function public.owns_voice_upload(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from storage.objects where bucket_id = 'slide-voice'
    and name = p_path and owner_id = auth.uid()::text and public.can_edit_lesson_file(p_path))
$$;
revoke all on function public.save_video_edit(uuid,int,jsonb), public.request_video_edit(uuid,int,jsonb),
  public.owns_voice_upload(text) from public, anon;
grant execute on function public.save_video_edit(uuid,int,jsonb), public.request_video_edit(uuid,int,jsonb),
  public.owns_voice_upload(text) to authenticated;
notify pgrst, 'reload schema';
commit;

-- ===== 0015_webcam.sql =====
-- Keep the existing size cap and lesson membership policies for presenter takes.
update storage.buckets
set allowed_mime_types = array['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav', 'video/webm', 'video/mp4']
where id = 'slide-voice';

-- ===== 0016_kokoro_default.sql =====
-- Existing lessons and published audio remain untouched.
alter table public.lessons alter column settings
  set default '{"durationSec":90,"voice":"kokoro:af_heart","speed":"normal","captions":true}'::jsonb;

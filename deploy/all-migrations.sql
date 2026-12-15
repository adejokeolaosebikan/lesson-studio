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
  settings jsonb not null default '{"durationSec":90,"voice":"en-US-JennyNeural","speed":"normal","captions":true}',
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

-- ===== 0011_video_dispatch.sql =====
-- Return whether a job still holds the edit lock after clearing any expired claim.
create or replace function public.video_in_progress(p_lesson uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  -- Cloud tasks have a 15 minute execution limit. Never release a live claim on a brief reporting gap.
  update public.jobs set state = 'error', updated_at = now(), message = 'The video maker timed out.'
   where owner_id = uid and kind = 'video' and
     ((state = 'queued' and created_at < now() - interval '5 minutes') or
      (state = 'working' and updated_at < now() - interval '20 minutes'));

  return exists (select 1 from public.jobs where owner_id = uid and lesson_id = p_lesson
    and kind = 'video' and state in ('queued', 'working'));
end $$;

revoke all on function public.video_in_progress(uuid) from public, anon;
grant execute on function public.video_in_progress(uuid) to authenticated;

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

  -- Serialize the daily limit check and queue insert for each author.
  select * into prof from public.profiles where id = uid for update;
  if not found or prof.suspended then raise exception 'suspended'; end if;

  select * into lesson from public.lessons where id = p_lesson and owner_id = uid;
  if not found then raise exception 'not_found'; end if;
  if lesson.stage not in ('video', 'review', 'published') or lesson.plan is null then raise exception 'not_ready'; end if;

  if public.video_in_progress(p_lesson) then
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

-- A timed-out dispatch can race a successful claim. Only release an unclaimed job.
create or replace function public.release_queued_video(p_job uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.jobs set state = 'error', updated_at = now(), message = 'The video maker could not start.'
    where id = p_job and owner_id = auth.uid() and kind = 'video' and state = 'queued';
  return found;
end $$;

revoke all on function public.release_queued_video(uuid) from public, anon;
grant execute on function public.release_queued_video(uuid) to authenticated;

notify pgrst, 'reload schema';

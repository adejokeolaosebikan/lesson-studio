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

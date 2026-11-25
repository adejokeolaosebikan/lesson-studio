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

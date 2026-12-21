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

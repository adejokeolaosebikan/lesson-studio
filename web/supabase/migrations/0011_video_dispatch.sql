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

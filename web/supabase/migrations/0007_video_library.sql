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

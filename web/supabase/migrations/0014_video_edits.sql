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

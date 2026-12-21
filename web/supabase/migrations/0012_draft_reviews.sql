-- Optional. Run after 0011 to enable private review of a single render.
-- No account, lesson, job, video or storage object is copied or rewritten.
begin;
create table if not exists public.draft_reviews (
  id uuid primary key default gen_random_uuid(),
  video_id uuid unique not null references public.videos(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  reviewer_email text not null,
  title text not null,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  storage_path text not null,
  seconds numeric not null check (seconds > 0),
  check (owner_id <> reviewer_id)
);
create index if not exists draft_inbox on public.draft_reviews(reviewer_id);
create table if not exists public.draft_notes (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.draft_reviews(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  seconds integer not null check (seconds >= 0),
  note text not null check (length(btrim(note)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists draft_thread on public.draft_notes(review_id, created_at);

alter table public.draft_reviews enable row level security;
alter table public.draft_notes enable row level security;
revoke all on public.draft_reviews, public.draft_notes from public, anon, authenticated;
grant select, delete on public.draft_reviews to authenticated;
grant select, insert(review_id, seconds, note) on public.draft_notes to authenticated;

drop policy if exists read_draft on public.draft_reviews;
create policy read_draft on public.draft_reviews for select to authenticated using (
  auth.uid() in (owner_id, reviewer_id)
  and exists (select 1 from public.profiles where id = auth.uid() and not suspended)
);
drop policy if exists end_draft on public.draft_reviews;
create policy end_draft on public.draft_reviews for delete to authenticated using (owner_id = auth.uid());
drop policy if exists read_notes on public.draft_notes;
create policy read_notes on public.draft_notes for select to authenticated using (
  exists (select 1 from public.draft_reviews d where d.id = review_id)
);
drop policy if exists comment_on_draft on public.draft_notes;
create policy comment_on_draft on public.draft_notes for insert to authenticated with check (
  author_id = auth.uid() and exists (
    select 1 from public.draft_reviews d where d.id = review_id and draft_notes.seconds <= d.seconds
  )
);
-- The existing owner policies stay in place. A reviewer can read just the invited MP4.
drop policy if exists read_shared_render on storage.objects;
create policy read_shared_render on storage.objects for select to authenticated using (
  bucket_id = 'videos' and exists (
    select 1 from public.draft_reviews d where d.reviewer_id = auth.uid() and d.storage_path = storage.objects.name
  )
);

-- Resolve an exact email without granting clients access to a directory of accounts.
-- Only server-owned video rows supply media paths, duration and ownership.
create or replace function public.share_draft(p_video uuid, p_email text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v public.videos%rowtype;
  l public.lessons%rowtype;
  recipient uuid;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles where id = auth.uid() and not suspended
  ) then return false; end if;
  select * into v from public.videos where id = p_video and owner_id = auth.uid() for update;
  if not found or v.seconds is null or v.seconds <= 0 then return false; end if;
  select * into l from public.lessons where id = v.lesson_id and owner_id = auth.uid() for update;
  if not found or l.final_video_id = v.id then return false; end if;
  select u.id into recipient from auth.users u join public.profiles p on p.id = u.id
    where lower(u.email) = lower(btrim(p_email)) and u.email_confirmed_at is not null
      and not p.suspended and u.id <> auth.uid();
  if recipient is null then return false; end if;
  insert into public.draft_reviews(video_id, owner_id, reviewer_id, reviewer_email, title, lesson_id, storage_path, seconds)
    values(v.id, v.owner_id, recipient, btrim(p_email), l.title, l.id, v.storage_path, v.seconds)
    on conflict(video_id) do nothing;
  return found;
end $$;
revoke all on function public.share_draft(uuid,text) from public, anon;
grant execute on function public.share_draft(uuid,text) to authenticated;

-- Old tabs cannot silently discard an active review or delete an approved render.
create or replace function public.guard_draft_approval()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.draft_reviews where video_id = new.final_video_id) then
    raise exception 'close_review_first';
  end if;
  return new;
end $$;
drop trigger if exists guard_draft_approval on public.lessons;
create trigger guard_draft_approval before update of final_video_id on public.lessons
  for each row when (new.final_video_id is not null) execute function public.guard_draft_approval();
drop policy if exists protect_draft_video on public.videos;
create policy protect_draft_video on public.videos as restrictive for delete to authenticated using (
  not exists (select 1 from public.lessons l where l.final_video_id = videos.id)
  and not exists (select 1 from public.draft_reviews d where d.video_id = videos.id)
);
notify pgrst, 'reload schema';
commit;

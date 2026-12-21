-- Run with psql in a disposable, empty Postgres database only. Minimal stand-ins for Supabase-managed schemas.
\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create schema storage;
create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb, email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as
  $$ select current_setting('request.jwt.claim.sub', true)::uuid $$;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1, '/') $$;
grant usage on schema auth, storage to authenticated;
grant select on storage.objects to authenticated;
create publication supabase_realtime;
\ir ../migrations/0001_init.sql
\ir ../migrations/0002_grants.sql
\ir ../migrations/0003_events.sql
\ir ../migrations/0004_video_jobs.sql
\ir ../migrations/0005_templates.sql
\ir ../migrations/0006_default_template.sql
\ir ../migrations/0007_video_library.sql
\ir ../migrations/0008_signup_name.sql
\ir ../migrations/0009_slide_images.sql
\ir ../migrations/0010_writing_model.sql
\ir ../migrations/0011_slide_voice.sql

-- Existing accounts, lesson, private media and request_video before the optional review migration.
insert into auth.users values
 ('11111111-1111-1111-1111-111111111111','owner@example.test','{}',now()),
 ('22222222-2222-2222-2222-222222222222','reader@example.test','{}',now()),
 ('33333333-3333-3333-3333-333333333333','other@example.test','{}',now());
insert into public.lessons(id,owner_id,title,stage,plan) values
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','11111111-1111-1111-1111-111111111111','Meeting recap','video','{"sections":[]}');
insert into public.videos(id,lesson_id,owner_id,storage_path,seconds) values
 ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','11111111-1111-1111-1111-111111111111',
  '11111111-1111-1111-1111-111111111111/recap.mp4',12);
insert into storage.objects values
 ('videos','11111111-1111-1111-1111-111111111111/recap.mp4'),
 ('videos','11111111-1111-1111-1111-111111111111/other.mp4'),
 ('slide-voice','11111111-1111-1111-1111-111111111111/audio.wav');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select public.request_video('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
reset role;
update public.jobs set state='done';
\ir ../migrations/0012_draft_reviews.sql
\ir ../migrations/0012_draft_reviews.sql
set role authenticated;
do $$
begin
  assert (select count(*) from public.jobs) = 1;
  assert (select count(*) from storage.objects) = 3;
  update public.lessons set plan='{"title":"new"}' where plan_rev=0;
  assert (select plan_rev from public.lessons) = 1;
  update public.lessons set plan='{}' where plan_rev=0;
  assert not found;
  assert public.share_draft('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','reader@example.test');
  assert not public.share_draft('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','other@example.test');
  delete from public.videos;
  assert not found;
  begin
    update public.lessons set final_video_id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    raise exception 'approval must wait for review to end';
  exception when raise_exception then
    assert sqlerrm = 'close_review_first';
  end;
end $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$
begin
  assert (select count(*) from public.lessons) = 0;
  assert (select count(*) from public.videos) = 0;
  assert (select count(*) from storage.objects) = 1;
  assert (select name from storage.objects) like '%/recap.mp4';
  insert into public.draft_notes(review_id,seconds,note) select id,5,'Add the date' from public.draft_reviews;
  assert (select count(*) from public.draft_notes) = 1;
  delete from public.draft_reviews;
  assert not found;
  begin
    insert into public.draft_notes(review_id,seconds,note) select id,15,'Late' from public.draft_reviews;
    raise exception 'invalid timestamp accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$
begin
  assert (select count(*) from public.draft_reviews) = 0;
  assert (select count(*) from public.draft_notes) = 0;
  assert (select count(*) from storage.objects) = 0;
  assert not public.share_draft('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','reader@example.test');
end $$;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$
begin
  assert (select note from public.draft_notes) = 'Add the date';
  delete from public.draft_reviews;
  assert found;
  update public.lessons set final_video_id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  assert found;
  delete from public.videos;
  assert not found;
  assert not public.share_draft('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','reader@example.test');
  perform public.request_video('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
  assert (select count(*) from public.jobs) = 2;
end $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$
begin
  assert (select count(*) from storage.objects) = 0;
  assert (select count(*) from public.draft_notes) = 0;
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.draft_notes) = 0;
  assert (select count(*) from public.profiles) = 3;
  assert (select count(*) from storage.objects) = 3;
end $$;

alter table storage.objects add column owner_id text;
\ir ../migrations/0013_lesson_members.sql
\ir ../migrations/0014_video_edits.sql
\ir ../migrations/0015_webcam.sql
\ir ../migrations/0016_kokoro_default.sql
\ir ../migrations/0014_video_edits.sql
\ir ../migrations/0015_webcam.sql
\ir ../migrations/0016_kokoro_default.sql
update public.jobs set state='done';
insert into public.lesson_members(lesson_id,user_id,role,invited_by) values
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','22222222-2222-2222-2222-222222222222','editor','11111111-1111-1111-1111-111111111111'),
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','33333333-3333-3333-3333-333333333333','commenter','11111111-1111-1111-1111-111111111111');
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$
declare
  v uuid := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  l uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  j uuid;
  r jsonb := jsonb_build_object('payload',jsonb_build_object('lesson',l,'author',auth.uid(),
    'video',v,'revision',1,'cut','{"a":1}'::jsonb)::text);
begin
  assert public.save_video_edit(v,0,'{"a":1}') = 1;
  assert public.save_video_edit(v,0,'{}') is null;
  assert public.save_video_edit(v,2,'{}') is null;
  assert (select count(*) from public.video_edits) = 1;
  j := public.request_video_edit(v,1,r);
  assert public.save_video_edit(v,1,'{}') = 2;
  assert (select owner_id = auth.uid() and edit_request = r from public.jobs where id=j);
  begin
    perform public.request_video_edit(v,1,r);
    raise exception 'stale edit queued';
  exception when raise_exception then assert sqlerrm = 'changed_edit'; end;
end $$;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin assert (select count(*) from public.video_edits) = 0; end $$;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin
  assert (select count(*) from public.video_edits) = 0;
  perform public.save_video_edit('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',0,'{}');
  raise exception 'commenter saved';
exception when raise_exception then assert sqlerrm = 'not_allowed'; end $$;
reset role;
do $$ begin
  assert (select not public and file_size_limit = 8388608
    and allowed_mime_types @> array['video/webm', 'video/mp4', 'audio/webm']
    from storage.buckets where id='slide-voice');
end $$;

do $$ begin
  assert (select column_default like '%kokoro:af_heart%' from information_schema.columns
    where table_schema = 'public' and table_name = 'lessons' and column_name = 'settings');
end $$;

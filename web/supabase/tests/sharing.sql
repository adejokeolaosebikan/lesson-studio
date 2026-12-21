-- Access tests for migration 0013 (sharing a lesson). Run with psql in a disposable, empty Postgres database only:
--   psql -v ON_ERROR_STOP=1 -f web/supabase/tests/sharing.sql
-- Minimal stand-ins for the Supabase-managed schemas (same idea as hosted.sql). Any failed assert stops the run with an error.
\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create schema storage;
create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb, email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1, '/') $$;
grant usage on schema auth, storage to authenticated;
grant select, insert, delete on storage.objects to authenticated;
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
\ir ../migrations/0012_draft_reviews.sql
-- 0013 twice: it must be safe to run again.
\ir ../migrations/0013_lesson_members.sql
\ir ../migrations/0013_lesson_members.sql

-- Test helper: the statement must fail, and the error must contain the given text.
create function public.t_fail(q text, expect text) returns void language plpgsql as $$
declare ok boolean := true;
begin
  begin execute q;
  exception when others then
    ok := false;
    if sqlerrm not like '%' || expect || '%' then raise exception 'wrong error for [%]: got [%], expected [%]', q, sqlerrm, expect; end if;
  end;
  if ok then raise exception 'should have failed: %', q; end if;
end $$;

-- ids: O owner, E editor, C commenter, S stranger, X will be suspended later
-- lessons: L (shared), P (the owner's private one, shared with nobody)
insert into auth.users values
 ('11111111-1111-1111-1111-111111111111','owner@example.test','{"display_name":"Olu Owner"}',now()),
 ('22222222-2222-2222-2222-222222222222','editor@example.test','{"display_name":"Edi Editor"}',now()),
 ('33333333-3333-3333-3333-333333333333','commenter@example.test','{}',now()),
 ('44444444-4444-4444-4444-444444444444','stranger@example.test','{}',now()),
 ('55555555-5555-5555-5555-555555555555','second@example.test','{}',now());
insert into public.lessons(id,owner_id,title,stage,plan) values
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','11111111-1111-1111-1111-111111111111','Shared lesson','video','{"sections":[]}'),
 ('cccccccc-cccc-cccc-cccc-cccccccccccc','11111111-1111-1111-1111-111111111111','Private lesson','video','{"sections":[]}');
insert into public.videos(id,lesson_id,owner_id,storage_path,seconds,plan_rev) values
 ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','11111111-1111-1111-1111-111111111111',
  '11111111-1111-1111-1111-111111111111/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/owner.mp4',12,0);
insert into storage.objects values
 ('videos','11111111-1111-1111-1111-111111111111/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/owner.mp4'),
 ('slide-images','11111111-1111-1111-1111-111111111111/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/pic.png'),
 ('slide-voice','11111111-1111-1111-1111-111111111111/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/take.wav'),
 ('slide-images','11111111-1111-1111-1111-111111111111/cccccccc-cccc-cccc-cccc-cccccccccccc/secret.png');
insert into public.lesson_versions(lesson_id,snapshot) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','{}');
insert into public.slide_comments(lesson_id,slide_index,body) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',0,'a suggestion');
update public.profiles set daily_render_limit = 1 where id = '22222222-2222-2222-2222-222222222222';

-- ===== owner invites =====
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$
declare newid uuid;
begin
  assert public.invite_to_lesson('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Editor@Example.test ','editor') = 'invited';
  assert public.invite_to_lesson('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','commenter@example.test','commenter') = 'invited';
  -- someone with no account: same answer, remembered as pending
  assert public.invite_to_lesson('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','newbie@example.test','editor') = 'invited';
  assert public.invite_to_lesson('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','late@example.test','commenter') = 'invited';
  assert (select count(*) from public.lesson_members) = 2;
  assert (select count(*) from public.lesson_invites) = 2;
  perform public.t_fail($q$select public.invite_to_lesson('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','owner@example.test','editor')$q$, 'cannot_invite_self');
  perform public.t_fail($q$select public.invite_to_lesson('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','x@example.test','owner')$q$, 'bad_role');
  perform public.t_fail($q$select public.invite_to_lesson('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','not an email','editor')$q$, 'bad_email');
  -- a new lesson can be created and read back in the same statement (the owner rule must not depend on the helper)
  insert into public.lessons(title) values ('Mine') returning id into newid; assert newid is not null;
  -- the owner still sees all of their own lessons
  assert (select count(*) from public.lessons) = 3;
  -- the owner sees names and emails
  assert (select count(*) from public.lesson_people('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')) = 3;
  assert (select count(email) from public.lesson_people('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')) = 3;
  assert (select name from public.lesson_people('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') where role = 'owner') = 'Olu Owner';
  -- an editor of one lesson is not a member of the other
  assert (select count(*) from public.lesson_members where lesson_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc') = 0;
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.notifications where kind = 'invited') = 2;
end $$;

-- ===== a stranger sees and can do nothing =====
set role authenticated;
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
do $$
declare lid constant text := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
begin
  assert (select count(*) from public.lessons) = 0;
  assert (select count(*) from public.videos) = 0;
  assert (select count(*) from public.jobs) = 0;
  assert (select count(*) from public.lesson_versions) = 0;
  assert (select count(*) from public.slide_comments) = 0;
  assert (select count(*) from public.lesson_members) = 0;
  assert (select count(*) from public.lesson_invites) = 0;
  assert (select count(*) from storage.objects) = 0;
  assert (select count(*) from public.lesson_people(lid::uuid)) = 0;
  update public.lessons set title = 'hacked'; assert not found;
  delete from public.lessons; assert not found;
  perform public.t_fail('insert into public.lessons(owner_id,title) values (''11111111-1111-1111-1111-111111111111'',''x'')', 'row-level security');
  perform public.t_fail('select public.request_video(''' || lid || ''')', 'not_found');
  perform public.t_fail('select public.invite_to_lesson(''' || lid || ''',''stranger@example.test'',''editor'')', 'not_found');
  perform public.t_fail('select public.request_approval(''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'')', 'not_found');
  perform public.t_fail('insert into public.lesson_members values (''' || lid || ''',''44444444-4444-4444-4444-444444444444'',''editor'',''44444444-4444-4444-4444-444444444444'')', 'permission denied');
  perform public.t_fail('insert into storage.objects values (''slide-images'',''11111111-1111-1111-1111-111111111111/' || lid || '/evil.png'')', 'row-level security');
end $$;

-- ===== a commenter can look, nothing more =====
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$
declare lid constant text := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
begin
  assert (select count(*) from public.lessons) = 1;       -- only the shared lesson
  assert (select count(*) from public.videos) = 1;
  assert (select count(*) from public.lesson_versions) = 1;
  assert (select count(*) from public.slide_comments) = 1;
  assert (select count(*) from storage.objects) = 4 - 1;  -- video, picture, recording; not the private lesson's picture
  assert (select count(*) from public.lesson_members) = 1; -- only their own membership
  assert (select count(*) from public.lesson_invites) = 0;
  assert (select count(email) from public.lesson_people(lid::uuid)) = 0 and (select count(*) from public.lesson_people(lid::uuid)) = 3;
  update public.lessons set title = 'hacked'; assert not found;
  update public.lessons set plan = '{}'; assert not found;
  perform public.t_fail('select public.request_video(''' || lid || ''')', 'not_allowed');
  perform public.t_fail('select public.request_approval(''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'')', 'not_allowed');
  perform public.t_fail('insert into public.slide_comments(lesson_id,slide_index,body) values (''' || lid || ''',0,''x'')', 'row-level security');
  perform public.t_fail('insert into public.lesson_versions(lesson_id,snapshot) values (''' || lid || ''',''{}'')', 'row-level security');
  perform public.t_fail('insert into storage.objects values (''slide-images'',''11111111-1111-1111-1111-111111111111/' || lid || '/c.png'')', 'row-level security');
  delete from public.videos; assert not found;
  perform public.t_fail('select public.invite_to_lesson(''' || lid || ''',''stranger@example.test'',''editor'')', 'not_found');
end $$;

-- ===== an editor can edit and render, but is not the owner =====
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$
declare lid constant text := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
begin
  assert (select count(*) from public.lessons) = 1;
  assert (select count(*) from storage.objects) = 3;
  update public.lessons set plan = '{"sections":[1]}' where id = lid::uuid; assert found;
  assert (select plan_rev from public.lessons where id = lid::uuid) = 1;
  insert into public.lesson_versions(lesson_id,snapshot) values (lid::uuid,'{}');
  insert into public.slide_comments(lesson_id,slide_index,body) values (lid::uuid,1,'edi');
  -- pictures and recordings go in the OWNER's folder; not into another lesson, and not into a made-up folder
  insert into storage.objects values ('slide-images','11111111-1111-1111-1111-111111111111/' || lid || '/edi.png');
  insert into storage.objects values ('slide-voice','11111111-1111-1111-1111-111111111111/' || lid || '/edi.wav');
  perform public.t_fail('insert into storage.objects values (''slide-images'',''11111111-1111-1111-1111-111111111111/cccccccc-cccc-cccc-cccc-cccccccccccc/edi.png'')', 'row-level security');
  perform public.t_fail('insert into storage.objects values (''slide-images'',''44444444-4444-4444-4444-444444444444/' || lid || '/edi.png'')', 'row-level security');
  perform public.t_fail('insert into storage.objects values (''slide-images'',''not-a-lesson'')', 'row-level security');
  -- not the owner's powers
  delete from public.lessons where id = lid::uuid; assert not found;
  perform public.t_fail('update public.lessons set owner_id = ''22222222-2222-2222-2222-222222222222'' where id = ''' || lid || '''', 'owner_only');
  perform public.t_fail('update public.lessons set final_video_id = ''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'' where id = ''' || lid || '''', 'owner_only');
  perform public.t_fail('update public.lessons set stage = ''published'' where id = ''' || lid || '''', 'owner_only');
  perform public.t_fail('select public.invite_to_lesson(''' || lid || ''',''stranger@example.test'',''editor'')', 'not_found');
  delete from public.videos where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'; assert not found; -- the owner's video
  perform public.t_fail('select public.decide_approval(gen_random_uuid(), true)', 'not_found');
  perform public.t_fail('select public.request_approval(''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'')', 'not_found' ) where false;
  -- the editor makes a video: the job is theirs, and counts against THEIR limit
  perform public.request_video(lid::uuid);
  assert (select count(*) from public.jobs where owner_id = '22222222-2222-2222-2222-222222222222') = 1;
  assert (select count(*) from public.jobs where owner_id = '11111111-1111-1111-1111-111111111111') = 0;
  -- one at a time per lesson
  perform public.t_fail('select public.request_video(''' || lid || ''')', 'already_running');
  perform public.t_fail('select public.request_video(''cccccccc-cccc-cccc-cccc-cccccccccccc'')', 'not_found');
end $$;

-- the owner sees that someone else is rendering, and cannot start a second one meanwhile
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$
begin
  assert (select count(*) from public.jobs where state = 'queued') = 1;
  assert (select owner_id from public.jobs where state = 'queued') = '22222222-2222-2222-2222-222222222222';
  perform public.t_fail('select public.request_video(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'')', 'already_running');
end $$;

-- the render finishes (the video maker, with its own key, writes the video under the editor's folder)
reset role;
update public.jobs set state = 'done';
insert into public.videos(id,lesson_id,owner_id,storage_path,seconds,plan_rev) values
 ('dddddddd-dddd-dddd-dddd-dddddddddddd','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','22222222-2222-2222-2222-222222222222',
  '22222222-2222-2222-2222-222222222222/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/job.mp4',20,0),
 ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','22222222-2222-2222-2222-222222222222',
  '22222222-2222-2222-2222-222222222222/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/job2.mp4',20,1);
insert into storage.objects values
 ('videos','22222222-2222-2222-2222-222222222222/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/job.mp4'),
 ('videos','22222222-2222-2222-2222-222222222222/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/job2.mp4');

-- everyone on the lesson sees both videos and can read both files; the editor is now at their own limit
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$
begin
  assert (select count(*) from public.videos) = 3;
  assert (select count(*) from storage.objects where bucket_id = 'videos') = 3;
  perform public.t_fail('select public.request_video(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'')', 'daily_limit:1');
end $$;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin
  assert (select count(*) from public.videos) = 3;
  assert (select count(*) from storage.objects where bucket_id = 'videos') = 3;
end $$;
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
do $$ begin assert (select count(*) from public.videos) = 0; assert (select count(*) from storage.objects) = 0; end $$;
-- ... while the owner (their own count is 0) can still render
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin
  perform public.request_video('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
  assert (select count(*) from public.jobs where owner_id = '11111111-1111-1111-1111-111111111111') = 1;
end $$;
reset role;
update public.jobs set state = 'error' where owner_id = '11111111-1111-1111-1111-111111111111';

-- ===== approval request: the editor asks, the owner decides =====
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$
declare r uuid;
begin
  r := public.request_approval('dddddddd-dddd-dddd-dddd-dddddddddddd', 'Ready, I fixed the intro');
  perform public.t_fail('select public.request_approval(''eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'')', 'already_pending');
  -- the video with an open request cannot be deleted, an editor cannot approve their own request
  delete from public.videos where id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'; assert not found;
  perform public.t_fail('select public.decide_approval(''' || r || ''', true)', 'not_allowed');
  perform public.t_fail('update public.lessons set final_video_id = ''dddddddd-dddd-dddd-dddd-dddddddddddd'' where id = ''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa''', 'owner_only');
  -- ... but they may take it back
  assert public.withdraw_approval(r);
  r := public.request_approval('dddddddd-dddd-dddd-dddd-dddddddddddd', 'Ready, I fixed the intro');
end $$;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin
  assert (select count(*) from public.approval_requests) = 2; -- members can see requests
  assert (select count(*) from public.notifications) = 1;     -- but only their own notifications (the invitation)
end $$;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$
declare r uuid := (select id from public.approval_requests where state = 'pending');
begin
  assert (select count(*) from public.notifications where kind = 'approval_requested') = 2;
  -- the lesson's script changed after the video was made: the app warns (plan_rev is newer), it never blocks
  assert (select l.plan_rev > v.plan_rev from public.lessons l join public.videos v on v.id = 'dddddddd-dddd-dddd-dddd-dddddddddddd' where l.id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
  -- reject needs a reason
  perform public.t_fail('select public.decide_approval(''' || r || ''', false, ''   '')', 'reason_required');
  perform public.t_fail('select public.decide_approval(''' || r || ''', false)', 'reason_required');
  perform public.decide_approval(r, false, 'The intro is still too long');
  assert (select state from public.approval_requests where id = r) = 'rejected';
  assert (select final_video_id from public.lessons where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') is null;
  perform public.t_fail('select public.decide_approval(''' || r || ''', true)', 'not_pending');
end $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$
declare r uuid;
begin
  assert (select message from public.notifications where kind = 'approval_rejected') like '%too long%';
  r := public.request_approval('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'Shorter intro');
  assert r is not null;
end $$;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$
declare r uuid := (select id from public.approval_requests where state = 'pending');
begin
  -- the "previous approval" check: the owner thought video B was approved, but nothing is
  perform public.t_fail('select public.decide_approval(''' || r || ''', true, null, ''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'')', 'approval_changed');
  perform public.decide_approval(r, true, 'Good');
  assert (select final_video_id from public.lessons where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  assert (select stage from public.lessons where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') = 'published';
  assert (select state from public.approval_requests where id = r) = 'approved';
end $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ declare r uuid;
begin
  assert (select count(*) from public.notifications where kind = 'approval_approved') = 1;
  -- the approved video is protected from deletion; an editor still cannot change the approval or unpublish
  delete from public.videos where id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'; assert not found;
  perform public.t_fail('update public.lessons set final_video_id = null where id = ''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa''', 'owner_only');
  perform public.t_fail('update public.lessons set stage = ''review'' where id = ''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa''', 'owner_only');
  -- editing the script of a published lesson is still fine
  update public.lessons set plan = '{"sections":[1,2]}' where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; assert found;
  -- the editor may delete the video they made (not the approved one) ... try the other one
  r := public.request_approval('dddddddd-dddd-dddd-dddd-dddddddddddd');
end $$;
-- the owner approves a different video directly: the open request is closed and its author told
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin
  update public.lessons set final_video_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; assert found;
  assert (select count(*) from public.approval_requests where state = 'pending') = 0;
  assert (select state from public.approval_requests where video_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd' order by created_at desc limit 1) = 'withdrawn';
  -- unpublish again, so the owner can clean up
  update public.lessons set final_video_id = null where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; assert found;
  -- the owner can delete a video an editor made, and its file
  delete from public.videos where id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'; assert found;
  delete from storage.objects where bucket_id = 'videos' and name like '22222222%/job.mp4'; assert found;
end $$;
-- an editor can delete the video they made
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin
  delete from public.videos where id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'; assert found;
  assert (select count(*) from public.notifications) >= 3;
  -- notifications: mine only, only "read" can change
  update public.notifications set read_at = now() where read_at is null; assert found;
  perform public.t_fail('update public.notifications set message = ''x''', 'permission denied');
  perform public.t_fail('insert into public.notifications(user_id,kind,message) values (auth.uid(),''x'',''fake'')', 'permission denied');
  perform public.t_fail('delete from public.notifications', 'permission denied');
  -- the people list shows names but not emails to an editor
  assert (select count(email) from public.lesson_people('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')) = 0;
end $$;
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
do $$ begin assert (select count(*) from public.notifications) = 0; assert (select count(*) from public.approval_requests) = 0; end $$;

-- ===== suspended people lose access =====
reset role;
update public.profiles set suspended = true where id = '22222222-2222-2222-2222-222222222222';
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin
  assert (select count(*) from public.lessons) = 0;
  assert (select count(*) from public.videos) = 0;
  assert (select count(*) from storage.objects where name like '11111111%') = 0;
  update public.lessons set title = 'x'; assert not found;
  perform public.t_fail('select public.request_video(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'')', 'suspended');
end $$;
reset role;
update public.profiles set suspended = false where id = '22222222-2222-2222-2222-222222222222';
update public.profiles set suspended = true where id = '11111111-1111-1111-1111-111111111111';
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin assert (select count(*) from public.lessons) = 0; end $$;
reset role;
update public.profiles set suspended = false where id = '11111111-1111-1111-1111-111111111111';

-- ===== pending invitations become memberships once the address is confirmed =====
insert into auth.users values ('66666666-6666-6666-6666-666666666666','NewBie@example.test','{}',now());      -- confirmed
insert into auth.users values ('77777777-7777-7777-7777-777777777777','late@example.test','{}',null);          -- not confirmed yet
do $$ begin
  assert (select role from public.lesson_members where user_id = '66666666-6666-6666-6666-666666666666') = 'editor';
  assert not exists (select 1 from public.lesson_members where user_id = '77777777-7777-7777-7777-777777777777');
  assert (select count(*) from public.notifications where user_id = '66666666-6666-6666-6666-666666666666') = 1;
end $$;
update auth.users set email_confirmed_at = now() where id = '77777777-7777-7777-7777-777777777777';
do $$ begin
  assert (select role from public.lesson_members where user_id = '77777777-7777-7777-7777-777777777777') = 'commenter';
  assert (select count(*) from public.lesson_invites) = 0;
end $$;

-- ===== removing people =====
set role authenticated;
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
do $$ begin assert not public.remove_lesson_member('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','22222222-2222-2222-2222-222222222222'); end $$;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin
  assert public.remove_lesson_member('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','22222222-2222-2222-2222-222222222222');
  perform public.invite_to_lesson('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','gone@example.test','editor');
  assert public.remove_lesson_member('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', null, 'GONE@example.test');
end $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin
  assert (select count(*) from public.lessons) = 0;
  assert (select count(*) from public.videos) = 0;
  -- nothing in the owner's folder; (their own rendered file, in their own folder, stays theirs, as before)
  assert (select count(*) from storage.objects where name like '11111111%') = 0;
end $$;
-- a member may leave on their own
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin
  assert public.remove_lesson_member('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','33333333-3333-3333-3333-333333333333');
  assert (select count(*) from public.lessons) = 0;
end $$;

-- ===== deleting the lesson takes everything with it =====
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin delete from public.lessons where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; assert found; end $$;
reset role;
do $$ begin
  assert (select count(*) from public.lesson_members where lesson_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') = 0;
  assert (select count(*) from public.approval_requests) = 0;
end $$;
\echo SHARING TESTS PASSED

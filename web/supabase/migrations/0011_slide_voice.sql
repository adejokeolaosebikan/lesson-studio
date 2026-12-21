-- People's own voiceover recordings for their slides (instead of the AI voice).
-- A private bucket, with each person limited to their own folder (the first part of every file path is their user id).
-- The video maker reads these with the service key, like the slide pictures.
-- Safe to run more than once. It does not change or delete anything that exists.
-- Run this in the live SQL Editor BEFORE the code that records voiceovers is deployed.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('slide-voice', 'slide-voice', false, 8388608, array['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav'])
on conflict (id) do update
  set public = false, file_size_limit = 8388608, allowed_mime_types = array['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav'];

drop policy if exists slide_voice_read_own on storage.objects;
create policy slide_voice_read_own on storage.objects for select to authenticated
  using (bucket_id = 'slide-voice' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists slide_voice_write_own on storage.objects;
create policy slide_voice_write_own on storage.objects for insert to authenticated
  with check (bucket_id = 'slide-voice' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists slide_voice_delete_own on storage.objects;
create policy slide_voice_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'slide-voice' and (storage.foldername(name))[1] = auth.uid()::text);

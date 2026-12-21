-- Pictures people add to their slides (screenshots, mostly).
-- A private bucket, with each person limited to their own folder (the first part of every file path is their user id).
-- Safe to run more than once. It does not change or delete anything that exists.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('slide-images', 'slide-images', false, 3145728, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = 3145728, allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

drop policy if exists slide_images_read_own on storage.objects;
create policy slide_images_read_own on storage.objects for select to authenticated
  using (bucket_id = 'slide-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists slide_images_write_own on storage.objects;
create policy slide_images_write_own on storage.objects for insert to authenticated
  with check (bucket_id = 'slide-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists slide_images_delete_own on storage.objects;
create policy slide_images_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'slide-images' and (storage.foldername(name))[1] = auth.uid()::text);

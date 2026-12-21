-- Keep the existing size cap and lesson membership policies for presenter takes.
update storage.buckets
set allowed_mime_types = array['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav', 'video/webm', 'video/mp4']
where id = 'slide-voice';

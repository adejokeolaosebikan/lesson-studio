-- Existing lessons and published audio remain untouched.
alter table public.lessons alter column settings
  set default '{"durationSec":90,"voice":"kokoro:af_heart","speed":"normal","captions":true}'::jsonb;

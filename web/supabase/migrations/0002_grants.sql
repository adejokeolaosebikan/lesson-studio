-- Lesson Studio: table permissions (fixes "permission denied for table profiles").
-- New Supabase projects don't give the app's roles access to new tables automatically.
-- Run once: SQL Editor > New query > paste this whole file > Run.
-- Row-level security (from 0001) still limits every signed-in user to their own rows.

grant usage on schema public to anon, authenticated, service_role;

-- Signed-in users: can use the tables, but only see/change rows the policies allow.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- The server (service role) can do everything. Signed-out visitors (anon) get nothing.
grant all on all tables in schema public to service_role;
grant all on all functions in schema public to service_role;

-- Keep the profile rules from 0001: users may only change their display name.
-- (The grant above gave them update on the whole table, so take it back, then re-grant the one column.)
revoke update on public.profiles from anon, authenticated;
grant update (display_name) on public.profiles to authenticated;
-- Users can't create or delete profile rows themselves: the signup trigger does that.
revoke insert, delete on public.profiles from authenticated;

-- Jobs and usage rows are written by the server only; users can just read them.
revoke insert, update, delete on public.jobs from authenticated;
revoke insert, update, delete on public.usage_events from authenticated;
revoke insert, update, delete on public.videos from authenticated;
grant delete on public.videos to authenticated; -- users may delete their own videos (policy limits it to theirs)
revoke insert, update, delete on public.app_settings from authenticated;

-- Tables added later get the same defaults.
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;

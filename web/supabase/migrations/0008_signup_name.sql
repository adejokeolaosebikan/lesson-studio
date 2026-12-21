-- Lesson Studio: save the name a person gives at sign-up.
-- Run once: SQL Editor > New query > paste this whole file > Run. It replaces one function and changes no data.
--
-- The sign-up form now asks "What should we call you?" and sends it along with the new account. When the account is
-- created, this copies that name onto the person's profile, so they are greeted by name from the start.
-- "Continue with Google" sends the person's Google name (full_name or name), which is used the same way.
-- (If no name was sent, the profile is made without one, exactly as before.)

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  given text := left(regexp_replace(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')), '\s+', ' ', 'g'), 40);
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, nullif(given, ''))
  on conflict (id) do nothing;
  return new;
end $$;

-- Lesson Studio: a default slide template for new lessons.
-- Run once: SQL Editor > New query > paste this whole file > Run. It adds one column and one index to `templates`.
--
-- A person can mark one of their templates as the default; new lessons start with it. At most one per person
-- (the index below enforces that inside the database, so two clicks at once can't make two defaults).
-- If no template is marked, new lessons use the built-in Found42 look.

alter table public.templates add column if not exists is_default boolean not null default false;

create unique index if not exists templates_one_default_per_owner on public.templates (owner_id) where is_default;

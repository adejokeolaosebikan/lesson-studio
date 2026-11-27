-- Lesson Studio: slide templates (brand kits).
-- Run once: SQL Editor > New query > paste this whole file > Run. It adds one table and nothing else.
--
-- A template is a saved look for slides: colours, fonts, a wordmark or logo and a footer line. Each person's templates are
-- theirs alone (row-level security below), and a lesson remembers which one it uses in its settings (settings.templateId).
-- The video maker reads the template with its own key when it draws a lesson's slides.

create table if not exists public.templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  theme jsonb not null,
  source text not null default 'form' check (source in ('form', 'pptx')),
  created_at timestamptz not null default now()
);

create index if not exists templates_owner on public.templates (owner_id, created_at desc);

alter table public.templates enable row level security;

drop policy if exists templates_owner on public.templates;
create policy templates_owner on public.templates for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

grant select, insert, update, delete on public.templates to authenticated;
grant all on public.templates to service_role;

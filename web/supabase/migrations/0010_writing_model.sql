-- The choice belongs to the signed-in writer. Provider keys stay in the server environment.
alter table public.profiles add column if not exists writing_model jsonb
  check (writing_model is null or (
    jsonb_typeof(writing_model) = 'object' and writing_model ?& array['provider','model']
    and jsonb_typeof(writing_model->'provider') = 'string'
    and jsonb_typeof(writing_model->'model') = 'string'
    and length(writing_model::text) < 1024
  ));
grant update (writing_model) on public.profiles to authenticated;

alter table public.documents
  add column if not exists generated_from uuid references public.documents(id) on delete set null,
  add column if not exists generated_provider text,
  add column if not exists generated_model text;

create index if not exists documents_generated_from_idx
  on public.documents(generated_from)
  where generated_from is not null;

alter table public.documents
  drop constraint if exists documents_generated_provider_length;
alter table public.documents
  add constraint documents_generated_provider_length
  check (generated_provider is null or length(generated_provider) between 1 and 50);

alter table public.documents
  drop constraint if exists documents_generated_model_length;
alter table public.documents
  add constraint documents_generated_model_length
  check (generated_model is null or length(generated_model) between 1 and 200);

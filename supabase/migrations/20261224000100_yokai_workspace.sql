create extension if not exists pgcrypto;

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  filename text not null check (length(filename) between 1 and 255),
  storage_path text not null unique check (storage_path like user_id::text || '/%'),
  extracted_text text not null default '' check (length(extracted_text) <= 1000000),
  byte_size bigint not null check (byte_size > 0 and byte_size <= 52428800),
  created_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  document_id uuid references public.documents(id) on delete set null,
  title text not null check (length(title) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.conversations add column if not exists document_id uuid references public.documents(id) on delete set null;

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (length(content) between 1 and 20000),
  provider text,
  model text,
  created_at timestamptz not null default now()
);

create table if not exists public.saved_prompts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(title) between 1 and 100),
  instruction text not null check (length(instruction) between 1 and 12000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.document_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(title) between 1 and 100),
  instruction text not null check (length(instruction) between 1 and 12000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists documents_user_created_idx on public.documents(user_id, created_at desc);
create index if not exists conversations_user_updated_idx on public.conversations(user_id, updated_at desc);
create index if not exists chat_messages_conversation_created_idx on public.chat_messages(conversation_id, created_at);
create index if not exists saved_prompts_user_updated_idx on public.saved_prompts(user_id, updated_at desc);
create index if not exists document_templates_user_updated_idx on public.document_templates(user_id, updated_at desc);

alter table public.documents enable row level security;
alter table public.conversations enable row level security;
alter table public.chat_messages enable row level security;
alter table public.saved_prompts enable row level security;
alter table public.document_templates enable row level security;
grant select, insert, update, delete on public.documents, public.conversations, public.saved_prompts, public.document_templates to authenticated;
grant select, insert on public.chat_messages to authenticated;

drop policy if exists "Users manage their documents" on public.documents;
create policy "Users manage their documents" on public.documents
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage their saved prompts" on public.saved_prompts;
create policy "Users manage their saved prompts" on public.saved_prompts
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users manage their document templates" on public.document_templates;
create policy "Users manage their document templates" on public.document_templates
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage their conversations" on public.conversations;
create policy "Users manage their conversations" on public.conversations
  for all to authenticated using (auth.uid() = user_id) with check (
    auth.uid() = user_id and (document_id is null or exists (
      select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid()
    ))
  );

drop policy if exists "Users read their messages" on public.chat_messages;
create policy "Users read their messages" on public.chat_messages
  for select to authenticated using (
    auth.uid() = user_id and exists (
      select 1 from public.conversations c where c.id = conversation_id and c.user_id = auth.uid()
    )
  );
drop policy if exists "Users add messages to their conversations" on public.chat_messages;
create policy "Users add messages to their conversations" on public.chat_messages
  for insert to authenticated with check (
    auth.uid() = user_id and exists (
      select 1 from public.conversations c where c.id = conversation_id and c.user_id = auth.uid()
    )
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 52428800, array['application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set public = false, file_size_limit = 52428800,
  allowed_mime_types = array['application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

drop policy if exists "Users manage files in their document folder" on storage.objects;
create policy "Users manage files in their document folder" on storage.objects
  for all to authenticated using (
    bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text
  ) with check (
    bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text
  );

create table if not exists public.chat_rate_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count >= 1)
);
alter table public.chat_rate_limits enable row level security;
revoke all on public.chat_rate_limits from anon, authenticated;

create or replace function public.consume_chat_rate_limit(
  p_user_id uuid,
  p_limit integer default 12,
  p_window_seconds integer default 60
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    raise exception 'not authorized';
  end if;
  if p_limit < 1 or p_limit > 100 or p_window_seconds < 1 or p_window_seconds > 3600 then
    raise exception 'invalid rate limit parameters';
  end if;

  insert into public.chat_rate_limits as limits (user_id, window_started_at, request_count)
  values (p_user_id, now(), 1)
  on conflict (user_id) do update set
    window_started_at = case
      when limits.window_started_at <= now() - make_interval(secs => p_window_seconds) then now()
      else limits.window_started_at
    end,
    request_count = case
      when limits.window_started_at <= now() - make_interval(secs => p_window_seconds) then 1
      else limits.request_count + 1
    end
  returning request_count into v_count;
  return v_count <= p_limit;
end;
$$;
revoke all on function public.consume_chat_rate_limit(uuid, integer, integer) from public, anon;
grant execute on function public.consume_chat_rate_limit(uuid, integer, integer) to authenticated;

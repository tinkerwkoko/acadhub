-- =============================================================================
-- 0015_pod_messaging_attachments_edit_delete.sql
-- Module 4: Complete Course Pod Group Messaging Experience
--   1. Extends public.chat_messages with image kind support, edited_at,
--      deleted_at (soft-delete tombstone preserving quoted-reply context),
--      client_mutation_id (concurrency-safe duplicate prevention), pagination
--      index, immutable-column guard trigger, and owner-only UPDATE RLS/grant.
--   2. Adds public.chat_message_attachments for private R2 pod-scoped image
--      and voice-note attachments with strict pod-membership RLS and immutable
--      ownership/pod-isolation guards.
--   3. Safe and idempotent for existing staging data; staging/dev only.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Extend public.chat_messages (kind, edit/delete metadata, deduplication)
-- -----------------------------------------------------------------------------
do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.chat_messages'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%kind%'
  loop
    execute format('alter table public.chat_messages drop constraint %I', c_name);
  end loop;
end $$;

alter table public.chat_messages
  add constraint chat_messages_kind_check
    check (kind in ('text', 'voice_note', 'image'));

alter table public.chat_messages
  add column if not exists edited_at timestamptz,
  add column if not exists deleted_at timestamptz,
  add column if not exists client_mutation_id text;

alter table public.chat_messages
  drop constraint if exists chat_messages_client_mutation_id_len_check;
alter table public.chat_messages
  add constraint chat_messages_client_mutation_id_len_check
    check (
      client_mutation_id is null
      or (char_length(client_mutation_id) between 8 and 128)
    );

create unique index if not exists uq_chat_messages_thread_sender_client_mutation
  on public.chat_messages (thread_id, sender_id, client_mutation_id)
  where client_mutation_id is not null;

create index if not exists idx_chat_messages_thread_created_id
  on public.chat_messages (thread_id, created_at desc, id desc);

-- Guard immutable columns on chat_messages UPDATE so senders can only edit body
-- or soft-delete their own message without altering sender/thread/reply/timestamps.
create or replace function private.guard_chat_messages_immutable_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'Cannot change chat_messages.id';
  end if;
  if new.thread_id is distinct from old.thread_id then
    raise exception 'Cannot move a chat message to another thread';
  end if;
  if new.sender_id is distinct from old.sender_id then
    raise exception 'Cannot reassign chat_messages.sender_id';
  end if;
  if new.reply_to_message_id is distinct from old.reply_to_message_id then
    raise exception 'Cannot alter reply_to_message_id on an existing message';
  end if;
  if new.created_at is distinct from old.created_at then
    raise exception 'Cannot alter chat_messages.created_at';
  end if;
  if old.deleted_at is not null then
    raise exception 'Deleted messages cannot be modified';
  end if;
  return new;
end;
$$;
alter function private.guard_chat_messages_immutable_columns() owner to postgres;
revoke all on function private.guard_chat_messages_immutable_columns() from public, anon, authenticated;
grant execute on function private.guard_chat_messages_immutable_columns() to service_role;

drop trigger if exists trg_guard_chat_messages_immutable on public.chat_messages;
create trigger trg_guard_chat_messages_immutable
  before update on public.chat_messages
  for each row execute function private.guard_chat_messages_immutable_columns();

grant update on public.chat_messages to authenticated;

drop policy if exists "chat_messages_update_own" on public.chat_messages;
create policy "chat_messages_update_own" on public.chat_messages
  for update to authenticated
  using (
    (auth.uid() = sender_id and private.can_access_chat_thread(thread_id))
    or private.is_platform_owner()
  )
  with check (
    (
      auth.uid() = sender_id
      and private.can_access_chat_thread(thread_id)
      and private.can_reply_in_thread(reply_to_message_id, thread_id)
    )
    or private.is_platform_owner()
  );

drop policy if exists "chat_messages_delete" on public.chat_messages;
create policy "chat_messages_delete" on public.chat_messages
  for delete to authenticated
  using (
    (auth.uid() = sender_id and private.can_access_chat_thread(thread_id))
    or private.is_platform_owner()
  );

-- -----------------------------------------------------------------------------
-- 2. Private Pod Message Attachments (Images & Voice Notes in Private R2)
-- -----------------------------------------------------------------------------
create table if not exists public.chat_message_attachments (
  id uuid primary key default gen_random_uuid(),
  pod_id uuid not null references public.course_pods(id) on delete cascade,
  thread_id uuid not null references public.chat_threads(id) on delete cascade,
  message_id uuid references public.chat_messages(id) on delete cascade,
  uploader_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('image', 'voice_note')),
  storage_object_key text not null unique,
  original_filename text not null check (char_length(trim(original_filename)) between 1 and 180),
  mime_type text not null check (
    mime_type in (
      'image/png',
      'image/jpeg',
      'image/webp',
      'audio/webm',
      'audio/ogg',
      'audio/mp4',
      'audio/mpeg',
      'audio/wav'
    )
  ),
  file_size_bytes integer not null check (file_size_bytes > 0 and file_size_bytes <= 10485760),
  sha256_hex text not null check (char_length(sha256_hex) = 64),
  duration_sec integer check (duration_sec is null or (duration_sec between 1 and 300)),
  width integer check (width is null or (width between 1 and 10000)),
  height integer check (height is null or (height between 1 and 10000)),
  sort_order integer not null default 0 check (sort_order >= 0 and sort_order < 20),
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_msg_attachments_message
  on public.chat_message_attachments (message_id, sort_order asc, created_at asc)
  where message_id is not null;

create index if not exists idx_chat_msg_attachments_pod_uploader
  on public.chat_message_attachments (pod_id, uploader_id, created_at desc);

-- Prevent cross-pod, cross-thread, cross-uploader, or re-attachment tampering
create or replace function private.guard_chat_message_attachments_immutable()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.pod_id is distinct from old.pod_id then
    raise exception 'Cannot move chat attachment to another pod';
  end if;
  if new.thread_id is distinct from old.thread_id then
    raise exception 'Cannot move chat attachment to another thread';
  end if;
  if new.uploader_id is distinct from old.uploader_id then
    raise exception 'Cannot reassign chat attachment uploader';
  end if;
  if new.storage_object_key is distinct from old.storage_object_key then
    raise exception 'Cannot alter chat attachment storage key';
  end if;
  if old.message_id is not null and new.message_id is distinct from old.message_id then
    raise exception 'Chat attachment is already bound to a message';
  end if;
  return new;
end;
$$;
alter function private.guard_chat_message_attachments_immutable() owner to postgres;
revoke all on function private.guard_chat_message_attachments_immutable() from public, anon, authenticated;
grant execute on function private.guard_chat_message_attachments_immutable() to service_role;

drop trigger if exists trg_guard_chat_message_attachments_immutable on public.chat_message_attachments;
create trigger trg_guard_chat_message_attachments_immutable
  before update on public.chat_message_attachments
  for each row execute function private.guard_chat_message_attachments_immutable();

alter table public.chat_message_attachments enable row level security;

drop policy if exists "chat_msg_attachments_select_members" on public.chat_message_attachments;
create policy "chat_msg_attachments_select_members" on public.chat_message_attachments
  for select to authenticated
  using (
    private.is_platform_owner()
    or (
      private.is_pod_member(pod_id)
      and (message_id is not null or uploader_id = auth.uid())
    )
  );

drop policy if exists "chat_msg_attachments_insert_members" on public.chat_message_attachments;
create policy "chat_msg_attachments_insert_members" on public.chat_message_attachments
  for insert to authenticated
  with check (
    auth.uid() = uploader_id
    and private.is_pod_member(pod_id)
    and private.is_active_pod(pod_id)
    and private.can_send_to_chat_thread(thread_id)
  );

drop policy if exists "chat_msg_attachments_update_uploader" on public.chat_message_attachments;
create policy "chat_msg_attachments_update_uploader" on public.chat_message_attachments
  for update to authenticated
  using (
    auth.uid() = uploader_id
    and private.is_pod_member(pod_id)
    and private.is_active_pod(pod_id)
  )
  with check (
    auth.uid() = uploader_id
    and private.is_pod_member(pod_id)
    and private.is_active_pod(pod_id)
    and private.can_send_to_chat_thread(thread_id)
  );

drop policy if exists "chat_msg_attachments_delete_uploader" on public.chat_message_attachments;
create policy "chat_msg_attachments_delete_uploader" on public.chat_message_attachments
  for delete to authenticated
  using (
    (auth.uid() = uploader_id and private.is_pod_member(pod_id))
    or private.is_platform_owner()
  );

revoke all on table public.chat_message_attachments from public, anon;
grant select, insert, update, delete on table public.chat_message_attachments to authenticated;
grant all on table public.chat_message_attachments to service_role;

commit;

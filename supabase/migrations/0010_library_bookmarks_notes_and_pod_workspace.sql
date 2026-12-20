-- =============================================================================
-- 0010_library_bookmarks_notes_and_pod_workspace.sql
-- Student Library (Topic Bookmarks + Private Topic Notes) and Full Course Pod
-- Workspace (Shared Materials, Shared Links, Shared Notes, Auto Pod Chat Threads,
-- Paginated Pod Messaging Index, and Safe Member-Scoped Author Directory Helper).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Student Topic Bookmarks (Private per Authenticated Student)
-- -----------------------------------------------------------------------------
create table if not exists public.student_topic_bookmarks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  topic_id uuid not null references public.course_topics(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);

create index if not exists idx_student_topic_bookmarks_user_created
  on public.student_topic_bookmarks (user_id, created_at desc);

alter table public.student_topic_bookmarks enable row level security;

drop policy if exists "student_topic_bookmarks_select_own" on public.student_topic_bookmarks;
create policy "student_topic_bookmarks_select_own" on public.student_topic_bookmarks
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "student_topic_bookmarks_insert_own" on public.student_topic_bookmarks;
create policy "student_topic_bookmarks_insert_own" on public.student_topic_bookmarks
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "student_topic_bookmarks_delete_own" on public.student_topic_bookmarks;
create policy "student_topic_bookmarks_delete_own" on public.student_topic_bookmarks
  for delete to authenticated
  using (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 2. Private Personal Topic Notes (Strictly Owner-Only; Never Shared by Default)
-- -----------------------------------------------------------------------------
create table if not exists public.student_topic_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  topic_id uuid not null references public.course_topics(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 140),
  content text not null check (char_length(btrim(content)) between 1 and 8000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_student_topic_notes_user_updated
  on public.student_topic_notes (user_id, updated_at desc);

create index if not exists idx_student_topic_notes_user_topic
  on public.student_topic_notes (user_id, topic_id, updated_at desc);

alter table public.student_topic_notes enable row level security;

drop policy if exists "student_topic_notes_select_own" on public.student_topic_notes;
create policy "student_topic_notes_select_own" on public.student_topic_notes
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "student_topic_notes_insert_own" on public.student_topic_notes;
create policy "student_topic_notes_insert_own" on public.student_topic_notes
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "student_topic_notes_update_own" on public.student_topic_notes;
create policy "student_topic_notes_update_own" on public.student_topic_notes
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "student_topic_notes_delete_own" on public.student_topic_notes;
create policy "student_topic_notes_delete_own" on public.student_topic_notes
  for delete to authenticated
  using (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 3. Course Pod Shared Links (Member-Scoped, Validated HTTP/HTTPS URLs)
-- -----------------------------------------------------------------------------
create table if not exists public.pod_shared_links (
  id uuid primary key default gen_random_uuid(),
  pod_id uuid not null references public.course_pods(id) on delete cascade,
  shared_by uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 140),
  url text not null check (char_length(btrim(url)) between 8 and 2048 and url ~* '^https?://'),
  description text check (description is null or char_length(description) <= 400),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_pod_shared_links_pod_created
  on public.pod_shared_links (pod_id, created_at desc);

alter table public.pod_shared_links enable row level security;

drop policy if exists "pod_shared_links_select_members" on public.pod_shared_links;
create policy "pod_shared_links_select_members" on public.pod_shared_links
  for select to authenticated
  using (
    private.is_pod_member(pod_id)
    or private.is_platform_owner()
  );

drop policy if exists "pod_shared_links_insert_members" on public.pod_shared_links;
create policy "pod_shared_links_insert_members" on public.pod_shared_links
  for insert to authenticated
  with check (
    auth.uid() = shared_by
    and private.is_pod_member(pod_id)
    and private.is_active_pod(pod_id)
  );

drop policy if exists "pod_shared_links_update_author_or_creator" on public.pod_shared_links;
create policy "pod_shared_links_update_author_or_creator" on public.pod_shared_links
  for update to authenticated
  using (
    private.is_pod_member(pod_id)
    and private.is_active_pod(pod_id)
    and (auth.uid() = shared_by or private.is_pod_creator(pod_id))
  )
  with check (
    private.is_pod_member(pod_id)
    and private.is_active_pod(pod_id)
    and (auth.uid() = shared_by or private.is_pod_creator(pod_id))
  );

drop policy if exists "pod_shared_links_delete_author_or_creator" on public.pod_shared_links;
create policy "pod_shared_links_delete_author_or_creator" on public.pod_shared_links
  for delete to authenticated
  using (
    (auth.uid() = shared_by and private.is_pod_member(pod_id))
    or private.is_pod_creator(pod_id)
    or private.is_platform_owner()
  );

-- -----------------------------------------------------------------------------
-- 4. Course Pod Shared Notes (Explicitly Shared to a Pod; Separate from Library)
-- -----------------------------------------------------------------------------
create table if not exists public.pod_shared_notes (
  id uuid primary key default gen_random_uuid(),
  pod_id uuid not null references public.course_pods(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 140),
  content text not null check (char_length(btrim(content)) between 1 and 8000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_pod_shared_notes_pod_updated
  on public.pod_shared_notes (pod_id, updated_at desc);

alter table public.pod_shared_notes enable row level security;

drop policy if exists "pod_shared_notes_select_members" on public.pod_shared_notes;
create policy "pod_shared_notes_select_members" on public.pod_shared_notes
  for select to authenticated
  using (
    private.is_pod_member(pod_id)
    or private.is_platform_owner()
  );

drop policy if exists "pod_shared_notes_insert_members" on public.pod_shared_notes;
create policy "pod_shared_notes_insert_members" on public.pod_shared_notes
  for insert to authenticated
  with check (
    auth.uid() = author_id
    and private.is_pod_member(pod_id)
    and private.is_active_pod(pod_id)
  );

drop policy if exists "pod_shared_notes_update_author_or_creator" on public.pod_shared_notes;
create policy "pod_shared_notes_update_author_or_creator" on public.pod_shared_notes
  for update to authenticated
  using (
    private.is_pod_member(pod_id)
    and private.is_active_pod(pod_id)
    and (auth.uid() = author_id or private.is_pod_creator(pod_id))
  )
  with check (
    private.is_pod_member(pod_id)
    and private.is_active_pod(pod_id)
    and (auth.uid() = author_id or private.is_pod_creator(pod_id))
  );

drop policy if exists "pod_shared_notes_delete_author_or_creator" on public.pod_shared_notes;
create policy "pod_shared_notes_delete_author_or_creator" on public.pod_shared_notes
  for delete to authenticated
  using (
    (auth.uid() = author_id and private.is_pod_member(pod_id))
    or private.is_pod_creator(pod_id)
    or private.is_platform_owner()
  );

-- -----------------------------------------------------------------------------
-- 5. Course Pod Shared Materials (References Only Authorized course_materials)
-- -----------------------------------------------------------------------------
create table if not exists public.pod_shared_materials (
  id uuid primary key default gen_random_uuid(),
  pod_id uuid not null references public.course_pods(id) on delete cascade,
  material_id uuid not null references public.course_materials(id) on delete cascade,
  topic_id uuid references public.course_topics(id) on delete set null,
  shared_by uuid not null references public.profiles(id) on delete cascade,
  note text check (note is null or char_length(note) <= 400),
  created_at timestamptz not null default now(),
  unique (pod_id, material_id)
);

create index if not exists idx_pod_shared_materials_pod_created
  on public.pod_shared_materials (pod_id, created_at desc);

alter table public.pod_shared_materials enable row level security;

drop policy if exists "pod_shared_materials_select_members" on public.pod_shared_materials;
create policy "pod_shared_materials_select_members" on public.pod_shared_materials
  for select to authenticated
  using (
    (private.is_pod_member(pod_id) or private.is_platform_owner())
    and exists (
      select 1
      from public.course_materials cm
      where cm.id = material_id
        and cm.is_published = true
    )
  );

drop policy if exists "pod_shared_materials_insert_members" on public.pod_shared_materials;
create policy "pod_shared_materials_insert_members" on public.pod_shared_materials
  for insert to authenticated
  with check (
    auth.uid() = shared_by
    and private.is_pod_member(pod_id)
    and private.is_active_pod(pod_id)
    and exists (
      select 1
      from public.course_materials cm
      where cm.id = material_id
        and cm.is_published = true
    )
  );

drop policy if exists "pod_shared_materials_delete_author_or_creator" on public.pod_shared_materials;
create policy "pod_shared_materials_delete_author_or_creator" on public.pod_shared_materials
  for delete to authenticated
  using (
    (auth.uid() = shared_by and private.is_pod_member(pod_id))
    or private.is_pod_creator(pod_id)
    or private.is_platform_owner()
  );

-- -----------------------------------------------------------------------------
-- 6. Immutable Ownership Guards on Pod Shared Links & Shared Notes
-- -----------------------------------------------------------------------------
create or replace function private.guard_pod_resource_immutable_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.pod_id is distinct from old.pod_id then
    raise exception 'Cannot move a shared pod resource to a different pod';
  end if;

  if tg_table_name = 'pod_shared_links' and new.shared_by is distinct from old.shared_by then
    raise exception 'Cannot reassign shared_by on pod_shared_links';
  end if;

  if tg_table_name = 'pod_shared_notes' and new.author_id is distinct from old.author_id then
    raise exception 'Cannot reassign author_id on pod_shared_notes';
  end if;

  return new;
end;
$$;
alter function private.guard_pod_resource_immutable_columns() owner to postgres;
revoke all on function private.guard_pod_resource_immutable_columns() from public, anon, authenticated;
grant execute on function private.guard_pod_resource_immutable_columns() to service_role;

drop trigger if exists trg_guard_pod_shared_links_immutable on public.pod_shared_links;
create trigger trg_guard_pod_shared_links_immutable
  before update on public.pod_shared_links
  for each row execute function private.guard_pod_resource_immutable_columns();

drop trigger if exists trg_guard_pod_shared_notes_immutable on public.pod_shared_notes;
create trigger trg_guard_pod_shared_notes_immutable
  before update on public.pod_shared_notes
  for each row execute function private.guard_pod_resource_immutable_columns();

-- -----------------------------------------------------------------------------
-- 7. Automatic Pod Chat Threads, Backfill, Activity Touch & Pagination Index
-- -----------------------------------------------------------------------------
create or replace function private.ensure_pod_chat_thread()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.chat_threads (kind, pod_id)
  values ('pod', new.id)
  on conflict (pod_id) do nothing;
  return new;
end;
$$;
alter function private.ensure_pod_chat_thread() owner to postgres;
revoke all on function private.ensure_pod_chat_thread() from public, anon, authenticated;
grant execute on function private.ensure_pod_chat_thread() to service_role;

drop trigger if exists trg_ensure_pod_chat_thread on public.course_pods;
create trigger trg_ensure_pod_chat_thread
  after insert on public.course_pods
  for each row execute function private.ensure_pod_chat_thread();

-- Backfill pod chat threads for any existing Course Pods that do not yet have one
insert into public.chat_threads (kind, pod_id)
select 'pod', cp.id
from public.course_pods cp
left join public.chat_threads ct on ct.pod_id = cp.id
where ct.id is null
on conflict (pod_id) do nothing;

-- Keep course_pods.last_activity_at fresh when members post in the pod conversation
create or replace function private.touch_pod_activity_from_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.course_pods cp
  set last_activity_at = now()
  from public.chat_threads ct
  where ct.id = new.thread_id
    and ct.kind = 'pod'
    and ct.pod_id = cp.id;
  return new;
end;
$$;
alter function private.touch_pod_activity_from_message() owner to postgres;
revoke all on function private.touch_pod_activity_from_message() from public, anon, authenticated;
grant execute on function private.touch_pod_activity_from_message() to service_role;

drop trigger if exists trg_touch_pod_activity_from_message on public.chat_messages;
create trigger trg_touch_pod_activity_from_message
  after insert on public.chat_messages
  for each row execute function private.touch_pod_activity_from_message();

create index if not exists idx_chat_messages_thread_desc
  on public.chat_messages (thread_id, created_at desc, id desc);

-- -----------------------------------------------------------------------------
-- 8. Least-Privilege Safe Author Profile Directory for Pod Members
--    Exposes ONLY safe display fields (full_name, first_name, study_tier)
--    strictly to current members of p_pod_id (never email or private profile data).
-- -----------------------------------------------------------------------------
create or replace function public.get_pod_author_profiles(p_pod_id uuid, p_user_ids uuid[])
returns table (
  user_id uuid,
  full_name text,
  first_name text,
  study_tier public.study_tier
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id as user_id,
    p.full_name,
    p.first_name,
    p.study_tier
  from public.profiles p
  where auth.uid() is not null
    and p_pod_id is not null
    and (
      private.is_pod_member(p_pod_id)
      or private.is_platform_owner()
    )
    and p.id = any(coalesce(p_user_ids, array[]::uuid[]));
$$;
alter function public.get_pod_author_profiles(uuid, uuid[]) owner to postgres;
revoke all on function public.get_pod_author_profiles(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.get_pod_author_profiles(uuid, uuid[]) to authenticated, service_role;

commit;


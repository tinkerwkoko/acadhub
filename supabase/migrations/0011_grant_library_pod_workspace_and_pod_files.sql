-- =============================================================================
-- 0011_grant_library_pod_workspace_and_pod_files.sql
-- 1. Fixes root cause of HTTP 500 (PostgreSQL 42501 permission denied) on all
--    migration 0010 tables under `set local role authenticated` by adding
--    explicit least-privilege table grants to `authenticated` (while keeping
--    `anon` explicitly revoked).
-- 2. Adds `public.pod_shared_files` for pod-restricted private file uploads
--    stored in private Cloudflare R2 (`pods/<pod_id>/<uuid>.<ext>`), strictly
--    accessible only to current pod members via RLS + short-lived signed URLs.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Explicit Least-Privilege Grants for Migration 0010 Tables
--    Migration 0005 revoked default public table grants from anon/authenticated,
--    so newly created tables require explicit grants for `authenticated` to
--    operate under RLS (`set local role authenticated`).
-- -----------------------------------------------------------------------------
revoke all on table public.student_topic_bookmarks from public, anon;
grant select, insert, delete on table public.student_topic_bookmarks to authenticated;
grant all on table public.student_topic_bookmarks to service_role;

revoke all on table public.student_topic_notes from public, anon;
grant select, insert, update, delete on table public.student_topic_notes to authenticated;
grant all on table public.student_topic_notes to service_role;

revoke all on table public.pod_shared_links from public, anon;
grant select, insert, update, delete on table public.pod_shared_links to authenticated;
grant all on table public.pod_shared_links to service_role;

revoke all on table public.pod_shared_notes from public, anon;
grant select, insert, update, delete on table public.pod_shared_notes to authenticated;
grant all on table public.pod_shared_notes to service_role;

revoke all on table public.pod_shared_materials from public, anon;
grant select, insert, delete on table public.pod_shared_materials to authenticated;
grant all on table public.pod_shared_materials to service_role;

-- -----------------------------------------------------------------------------
-- 2. Course Pod Shared Files (Pod-Only Private Uploads Stored in Private R2)
--    Strictly distinct from general Library `course_materials` and
--    `pod_shared_materials`. Accessible ONLY to current members of `pod_id`.
-- -----------------------------------------------------------------------------
create table if not exists public.pod_shared_files (
  id uuid primary key default gen_random_uuid(),
  pod_id uuid not null references public.course_pods(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 140),
  original_filename text not null check (char_length(btrim(original_filename)) between 1 and 180),
  storage_object_key text not null unique check (storage_object_key ~ '^pods/[0-9a-f-]+/[0-9a-f-]+\.(pdf|png|jpg|webp|txt)$'),
  mime_type text not null check (
    mime_type in (
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
      'text/plain'
    )
  ),
  file_size_bytes integer not null check (file_size_bytes > 0 and file_size_bytes <= 10485760),
  sha256_hex text not null check (sha256_hex ~ '^[a-f0-9]{64}$'),
  description text check (description is null or char_length(description) <= 400),
  created_at timestamptz not null default now()
);

create index if not exists idx_pod_shared_files_pod_created
  on public.pod_shared_files (pod_id, created_at desc);

create index if not exists idx_pod_shared_files_uploader
  on public.pod_shared_files (uploaded_by, created_at desc);

alter table public.pod_shared_files enable row level security;

drop policy if exists "pod_shared_files_select_members" on public.pod_shared_files;
create policy "pod_shared_files_select_members" on public.pod_shared_files
  for select to authenticated
  using (
    private.is_pod_member(pod_id)
    or private.is_platform_owner()
  );

drop policy if exists "pod_shared_files_insert_members" on public.pod_shared_files;
create policy "pod_shared_files_insert_members" on public.pod_shared_files
  for insert to authenticated
  with check (
    auth.uid() = uploaded_by
    and private.is_pod_member(pod_id)
    and private.is_active_pod(pod_id)
  );

drop policy if exists "pod_shared_files_delete_uploader_or_creator" on public.pod_shared_files;
create policy "pod_shared_files_delete_uploader_or_creator" on public.pod_shared_files
  for delete to authenticated
  using (
    (auth.uid() = uploaded_by and private.is_pod_member(pod_id))
    or private.is_pod_creator(pod_id)
    or private.is_platform_owner()
  );

revoke all on table public.pod_shared_files from public, anon;
grant select, insert, delete on table public.pod_shared_files to authenticated;
grant all on table public.pod_shared_files to service_role;

commit;

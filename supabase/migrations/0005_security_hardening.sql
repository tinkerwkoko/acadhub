-- =============================================================================
-- 0005_security_hardening.sql (Final Review 4)
-- Phase 0 P0 Security Hardening:
--   - Non-destructive pre-flight assertions (halts with diagnostics; never deletes data).
--   - Isolated non-exposed private schema with explicit least-privilege grants & defaults.
--   - 10 non-recursive SECURITY DEFINER RLS helpers owned by postgres (search_path = '').
--   - Hardens all 3 existing trigger functions in place (0 duplicate triggers).
--   - Auto-creates public.profiles on auth.users insert + idempotent backfill.
--   - Fail-closed profile privilege-escalation & partner-request transition guards.
--   - Precision single-column status CHECK update preserving all unrelated constraints.
--   - Complete table, sequence, schema, function & default privilege hardening.
--   - Enables RLS and recreates clean, least-privilege policies on ALL 28 public tables.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Non-Destructive Pre-Flight Assertions (Halt on Invalid Data or Role Setup)
-- -----------------------------------------------------------------------------
do $$
declare
  has_bypass boolean;
  self_block_count bigint;
  bad_status_count bigint;
  bad_thread_count bigint;
begin
  select (rolsuper or rolbypassrls) into has_bypass
  from pg_catalog.pg_roles
  where rolname = 'postgres';

  if not coalesce(has_bypass, false) then
    raise exception 'Migration halted: role postgres lacks SUPERUSER/BYPASSRLS; SECURITY DEFINER helpers would recurse or fail.';
  end if;

  select count(*) into self_block_count
  from public.user_blocks
  where blocker_id = blocked_id;

  if self_block_count > 0 then
    raise exception 'Migration halted: found % self-block row(s) in public.user_blocks (blocker_id = blocked_id). Remediate manually before applying chk_user_blocks_no_self.', self_block_count;
  end if;

  select count(*) into bad_status_count
  from public.partner_match_requests
  where status not in ('pending', 'accepted', 'declined', 'cancelled', 'expired', 'unmatched');

  if bad_status_count > 0 then
    raise exception 'Migration halted: found % row(s) in public.partner_match_requests with invalid status values. Inspect manually before updating chk_partner_match_requests_status.', bad_status_count;
  end if;

  select count(*) into bad_thread_count
  from public.chat_threads
  where not (
    (kind = 'pod' and pod_id is not null and match_request_id is null)
    or (kind = 'partner_dm' and match_request_id is not null and pod_id is null)
  );

  if bad_thread_count > 0 then
    raise exception 'Migration halted: found % malformed row(s) in public.chat_threads violating kind/target invariants. Inspect manually before applying chk_chat_threads_kind_target.', bad_thread_count;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1. Global & Private Schema Default Privilege Hardening
--    (Schema-specific REVOKE cannot override global default grants in PostgreSQL,
--     so global FOR ROLE postgres defaults are revoked first.)
-- -----------------------------------------------------------------------------
alter default privileges for role postgres
  revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres
  revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres
  revoke all on functions from public, anon, authenticated, service_role;

create schema if not exists private;
alter schema private owner to postgres;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated, service_role;

alter default privileges for role postgres in schema private
  revoke all on functions from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema private
  revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema private
  revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema private
  grant all on tables to service_role;
alter default privileges for role postgres in schema private
  grant all on sequences to service_role;

-- Harden public schema privileges (prevent untrusted DDL)
revoke create on schema public from public, anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Minimal, Non-Recursive SECURITY DEFINER Helpers (Owner: postgres, search_path='')
-- -----------------------------------------------------------------------------
create or replace function private.is_platform_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'owner'::public.user_role
  );
$$;
alter function private.is_platform_owner() owner to postgres;

create or replace function private.is_active_course_rep(p_offering_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_offering_id is not null and exists (
    select 1
    from public.role_assignments ra
    where ra.user_id = auth.uid()
      and ra.course_offering_id = p_offering_id
      and ra.is_active = true
      and ra.starts_at <= pg_catalog.now()
      and (ra.ends_at is null or ra.ends_at > pg_catalog.now())
  );
$$;
alter function private.is_active_course_rep(uuid) owner to postgres;

create or replace function private.is_pod_member(p_pod_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.course_pod_members cpm
    where cpm.pod_id = p_pod_id
      and cpm.user_id = auth.uid()
  );
$$;
alter function private.is_pod_member(uuid) owner to postgres;

create or replace function private.is_pod_creator(p_pod_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.course_pods cp
    where cp.id = p_pod_id
      and cp.created_by = auth.uid()
  );
$$;
alter function private.is_pod_creator(uuid) owner to postgres;

create or replace function private.is_active_pod(p_pod_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.course_pods cp
    where cp.id = p_pod_id
      and cp.status = 'active'
  );
$$;
alter function private.is_active_pod(uuid) owner to postgres;

create or replace function private.is_open_active_pod(p_pod_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.course_pods cp
    where cp.id = p_pod_id
      and cp.status = 'active'
      and cp.join_policy = 'open'
  );
$$;
alter function private.is_open_active_pod(uuid) owner to postgres;

-- Bidirectional block detection bound strictly to auth.uid()
create or replace function private.is_blocked_between(p_other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and p_other_user_id is not null
    and p_other_user_id <> auth.uid()
    and exists (
      select 1
      from public.user_blocks ub
      where (ub.blocker_id = auth.uid() and ub.blocked_id = p_other_user_id)
         or (ub.blocker_id = p_other_user_id and ub.blocked_id = auth.uid())
    );
$$;
alter function private.is_blocked_between(uuid) owner to postgres;

-- Read access to chat_threads & chat_messages:
-- Existing pod history (even if inactive) and existing DM history (even after a block) remain readable.
create or replace function private.can_access_chat_thread(p_thread_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.chat_threads ct
    left join public.course_pod_members cpm
      on ct.kind = 'pod'
      and cpm.pod_id = ct.pod_id
      and cpm.user_id = auth.uid()
    left join public.partner_match_requests pmr
      on ct.kind = 'partner_dm'
      and pmr.id = ct.match_request_id
      and pmr.status = 'accepted'
      and (pmr.requester_id = auth.uid() or pmr.recipient_id = auth.uid())
    where ct.id = p_thread_id
      and (cpm.user_id is not null or pmr.id is not null)
  );
$$;
alter function private.can_access_chat_thread(uuid) owner to postgres;

-- Send access to chat_messages:
-- Pod sends require active pod membership; DM sends require accepted match AND no block in either direction.
create or replace function private.can_send_to_chat_thread(p_thread_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.chat_threads ct
    left join public.course_pods cp
      on ct.kind = 'pod'
      and cp.id = ct.pod_id
      and cp.status = 'active'
    left join public.course_pod_members cpm
      on cp.id is not null
      and cpm.pod_id = cp.id
      and cpm.user_id = auth.uid()
    left join public.partner_match_requests pmr
      on ct.kind = 'partner_dm'
      and pmr.id = ct.match_request_id
      and pmr.status = 'accepted'
      and (pmr.requester_id = auth.uid() or pmr.recipient_id = auth.uid())
      and not exists (
        select 1
        from public.user_blocks ub
        where (ub.blocker_id = pmr.requester_id and ub.blocked_id = pmr.recipient_id)
           or (ub.blocker_id = pmr.recipient_id and ub.blocked_id = pmr.requester_id)
      )
    where ct.id = p_thread_id
      and (cpm.user_id is not null or pmr.id is not null)
  );
$$;
alter function private.can_send_to_chat_thread(uuid) owner to postgres;

-- Prevents cross-thread reply_to_message_id spoofing without leaking message existence to non-senders
create or replace function private.can_reply_in_thread(p_reply_id uuid, p_thread_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_reply_id is null
    or (
      private.can_send_to_chat_thread(p_thread_id)
      and exists (
        select 1
        from public.chat_messages m
        where m.id = p_reply_id
          and m.thread_id = p_thread_id
      )
    );
$$;
alter function private.can_reply_in_thread(uuid, uuid) owner to postgres;

-- Explicit least-privilege EXECUTE grants (never PUBLIC or anon)
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_platform_owner() to authenticated, service_role;
grant execute on function private.is_active_course_rep(uuid) to authenticated, service_role;
grant execute on function private.is_pod_member(uuid) to authenticated, service_role;
grant execute on function private.is_pod_creator(uuid) to authenticated, service_role;
grant execute on function private.is_active_pod(uuid) to authenticated, service_role;
grant execute on function private.is_open_active_pod(uuid) to authenticated, service_role;
grant execute on function private.is_blocked_between(uuid) to authenticated, service_role;
grant execute on function private.can_access_chat_thread(uuid) to authenticated, service_role;
grant execute on function private.can_send_to_chat_thread(uuid) to authenticated, service_role;
grant execute on function private.can_reply_in_thread(uuid, uuid) to authenticated, service_role;

drop function if exists public.is_platform_owner();

-- -----------------------------------------------------------------------------
-- 3. Harden Existing Trigger Functions In Place (Zero Duplicate Triggers)
-- -----------------------------------------------------------------------------
create or replace function public.handle_quiz_flag_autohide()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  flag_count integer;
begin
  select count(*) into flag_count
  from public.quiz_question_flags
  where question_id = new.question_id;

  if flag_count >= 3 then
    update public.shared_quiz_questions
    set is_hidden = true
    where id = new.question_id;
  end if;
  return new;
end;
$$;
alter function public.handle_quiz_flag_autohide() owner to postgres;
revoke all on function public.handle_quiz_flag_autohide() from public, anon, authenticated;
grant execute on function public.handle_quiz_flag_autohide() to service_role;

create or replace function public.enforce_max_five_course_timers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  timer_count integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('course_timers:' || new.user_id::text));

  select count(*) into timer_count
  from public.course_timers
  where user_id = new.user_id;

  if timer_count >= 5 then
    raise exception 'Maximum of 5 allocated course timers per student';
  end if;
  return new;
end;
$$;
alter function public.enforce_max_five_course_timers() owner to postgres;
revoke all on function public.enforce_max_five_course_timers() from public, anon, authenticated;
grant execute on function public.enforce_max_five_course_timers() to service_role;

-- SECURITY DEFINER owned by postgres so non-members cannot bypass the 5-member cap
-- under member-only course_pod_members RLS and FOR UPDATE serializes concurrent joins.
create or replace function public.enforce_pod_member_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  curr_count integer;
  pod_cap integer;
begin
  select max_members into pod_cap
  from public.course_pods
  where id = new.pod_id
  for update;

  if pod_cap is null then
    raise exception 'Course Pod not found';
  end if;

  select count(*) into curr_count
  from public.course_pod_members
  where pod_id = new.pod_id;

  if curr_count >= pod_cap then
    raise exception 'Course Pod has reached its maximum capacity of % members', pod_cap;
  end if;
  return new;
end;
$$;
alter function public.enforce_pod_member_cap() owner to postgres;
revoke all on function public.enforce_pod_member_cap() from public, anon, authenticated;
grant execute on function public.enforce_pod_member_cap() to service_role;

-- -----------------------------------------------------------------------------
-- 4. Auto-Create public.profiles on auth.users Signup (Email/OTP & Google GIS)
-- -----------------------------------------------------------------------------
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  derived_name text;
begin
  derived_name := coalesce(
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(pg_catalog.split_part(coalesce(new.email, ''), '@', 1), ''),
    'Student'
  );

  insert into public.profiles (id, full_name, role)
  values (new.id, derived_name, 'student'::public.user_role)
  on conflict (id) do nothing;

  return new;
end;
$$;
alter function private.handle_new_auth_user() owner to postgres;
revoke all on function private.handle_new_auth_user() from public, anon, authenticated;
grant execute on function private.handle_new_auth_user() to service_role;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

drop function if exists public.handle_new_auth_user();

-- Idempotent backfill for existing auth.users lacking a profiles row
insert into public.profiles (id, full_name, role)
select
  u.id,
  coalesce(
    nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'full_name'), ''),
    nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'name'), ''),
    nullif(pg_catalog.split_part(coalesce(u.email, ''), '@', 1), ''),
    'Student'
  ),
  'student'::public.user_role
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- 5. Fail-Closed Profile Privilege-Escalation Guard
-- -----------------------------------------------------------------------------
create or replace function private.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  is_trusted_db_role boolean;
begin
  is_trusted_db_role := current_user in (
    'postgres',
    'supabase_admin',
    'supabase_auth_admin',
    'service_role'
  );

  if not is_trusted_db_role and not private.is_platform_owner() then
    if new.id is distinct from old.id then
      raise exception 'Profile id cannot be modified' using errcode = '42501';
    end if;
    if new.role is distinct from old.role then
      raise exception 'Cannot modify profile role directly' using errcode = '42501';
    end if;
    if new.study_tier is distinct from old.study_tier then
      raise exception 'Cannot modify study_tier directly' using errcode = '42501';
    end if;
    if new.created_at is distinct from old.created_at then
      raise exception 'Cannot modify created_at directly' using errcode = '42501';
    end if;
  end if;

  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
alter function private.prevent_profile_privilege_escalation() owner to postgres;
revoke all on function private.prevent_profile_privilege_escalation() from public, anon, authenticated;
grant execute on function private.prevent_profile_privilege_escalation() to service_role;

drop trigger if exists trg_prevent_profile_privilege_escalation on public.profiles;
create trigger trg_prevent_profile_privilege_escalation
  before update on public.profiles
  for each row execute function private.prevent_profile_privilege_escalation();

drop function if exists public.prevent_profile_privilege_escalation();

-- -----------------------------------------------------------------------------
-- 6. Safe Constraint & Default Updates (Zero Data Deletion)
-- -----------------------------------------------------------------------------
alter table public.user_blocks
  drop constraint if exists chk_user_blocks_no_self;
alter table public.user_blocks
  add constraint chk_user_blocks_no_self check (blocker_id <> blocked_id);

alter table public.chat_threads
  drop constraint if exists chk_chat_threads_kind_target;
alter table public.chat_threads
  add constraint chk_chat_threads_kind_target check (
    (kind = 'pod' and pod_id is not null and match_request_id is null)
    or (kind = 'partner_dm' and match_request_id is not null and pod_id is null)
  );

-- Drop ONLY single-column CHECK constraints bound strictly to partner_match_requests.status
-- (Preserves char_length(intro_note) <= 140 and requester_id <> recipient_id intact)
do $$
declare
  con_name text;
begin
  for con_name in
    select c.conname
    from pg_catalog.pg_constraint c
    join pg_catalog.pg_class t on t.oid = c.conrelid
    join pg_catalog.pg_namespace n on n.oid = t.relnamespace
    join pg_catalog.pg_attribute a on a.attrelid = t.oid and c.conkey = array[a.attnum]
    where n.nspname = 'public'
      and t.relname = 'partner_match_requests'
      and c.contype = 'c'
      and a.attname = 'status'
  loop
    execute format('alter table public.partner_match_requests drop constraint %I', con_name);
  end loop;
end $$;

alter table public.partner_match_requests
  add constraint chk_partner_match_requests_status
  check (status in ('pending', 'accepted', 'declined', 'cancelled', 'expired', 'unmatched'));

alter table public.analytics_events
  alter column event_id set default pg_catalog.gen_random_uuid();

-- -----------------------------------------------------------------------------
-- 7. Strict Partner Match Request Transition & Column-Immutability Trigger
-- -----------------------------------------------------------------------------
create or replace function private.enforce_partner_request_transitions()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  is_trusted_db_role boolean;
begin
  is_trusted_db_role := current_user in (
    'postgres',
    'supabase_admin',
    'supabase_auth_admin',
    'service_role'
  );

  if not is_trusted_db_role and not private.is_platform_owner() then
    -- Protect all 7 non-status columns of public.partner_match_requests
    if new.id is distinct from old.id
       or new.requester_id is distinct from old.requester_id
       or new.recipient_id is distinct from old.recipient_id
       or new.course_offering_id is distinct from old.course_offering_id
       or new.intro_note is distinct from old.intro_note
       or new.expires_at is distinct from old.expires_at
       or new.created_at is distinct from old.created_at then
      raise exception 'Cannot modify protected partner request fields' using errcode = '42501';
    end if;

    if new.status is not distinct from old.status then
      raise exception 'No permitted status transition supplied' using errcode = '42501';
    end if;

    if auth.uid() = old.requester_id then
      if not (
        (old.status = 'pending' and new.status = 'cancelled')
        or (old.status = 'accepted' and new.status = 'unmatched')
      ) then
        raise exception 'Requester cannot transition status from % to %', old.status, new.status
          using errcode = '42501';
      end if;
    elsif auth.uid() = old.recipient_id then
      if old.status = 'pending' and new.status = 'accepted' then
        if old.expires_at <= pg_catalog.now() then
          raise exception 'Cannot accept an expired partner request' using errcode = '42501';
        end if;
        if private.is_blocked_between(old.requester_id) then
          raise exception 'Cannot accept a request when a user block exists' using errcode = '42501';
        end if;
      elsif not (
        (old.status = 'pending' and new.status = 'declined')
        or (old.status = 'accepted' and new.status = 'unmatched')
      ) then
        raise exception 'Recipient cannot transition status from % to %', old.status, new.status
          using errcode = '42501';
      end if;
    else
      raise exception 'Unauthorized partner request update' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;
alter function private.enforce_partner_request_transitions() owner to postgres;
revoke all on function private.enforce_partner_request_transitions() from public, anon, authenticated;
grant execute on function private.enforce_partner_request_transitions() to service_role;

drop trigger if exists trg_enforce_partner_request_transitions on public.partner_match_requests;
create trigger trg_enforce_partner_request_transitions
  before update on public.partner_match_requests
  for each row execute function private.enforce_partner_request_transitions();

drop function if exists public.enforce_partner_request_transitions();

-- -----------------------------------------------------------------------------
-- 8. Complete Table, Sequence, Function & Default Privilege Hardening
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;

-- Explicitly grant service_role full access on existing & future public objects
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated;

alter default privileges for role postgres in schema public
  revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on functions from public, anon, authenticated, service_role;

alter default privileges for role postgres in schema public
  grant all on tables to service_role;
alter default privileges for role postgres in schema public
  grant all on sequences to service_role;
alter default privileges for role postgres in schema public
  grant usage, select on sequences to authenticated;

-- Public read-only academic catalog & feature flags
grant select on public.institutions,
                public.departments,
                public.programmes,
                public.canonical_courses,
                public.course_offerings,
                public.course_topics,
                public.feature_flags
  to anon, authenticated;

-- Authenticated least-privilege table grants
grant select, update on public.profiles to authenticated;

grant select, insert, update, delete on public.student_courses,
                                        public.student_topic_progress,
                                        public.exam_timetable_entries,
                                        public.course_timers,
                                        public.study_sessions
  to authenticated;

grant select on public.role_assignments,
                public.audit_logs,
                public.shared_topic_notes,
                public.shared_quiz_questions,
                public.subscriptions
  to authenticated;

grant select, insert, update on public.course_materials,
                                public.material_reports,
                                public.course_pods
  to authenticated;

-- Column-scoped least privilege on partner_match_requests (paired with RLS + transition trigger):
-- Prevents authenticated callers from supplying id/status/expires_at/created_at on INSERT
-- or modifying any non-status column on UPDATE.
grant select on public.partner_match_requests to authenticated;
grant insert (requester_id, recipient_id, course_offering_id, intro_note)
  on public.partner_match_requests to authenticated;
grant update (status)
  on public.partner_match_requests to authenticated;

grant select, insert on public.quiz_question_flags,
                        public.chat_threads,
                        public.analytics_events
  to authenticated;

grant select, insert, delete on public.course_pod_members,
                                public.user_blocks,
                                public.chat_messages
  to authenticated;

-- -----------------------------------------------------------------------------
-- 9. Enable RLS on ALL 28 Public Tables & Drop All Legacy Policies Cleanly
-- -----------------------------------------------------------------------------
do $$
declare
  tbl text;
  pol record;
begin
  foreach tbl in array array[
    'institutions', 'departments', 'programmes', 'canonical_courses',
    'course_offerings', 'course_topics', 'profiles', 'student_courses',
    'student_topic_progress', 'role_assignments', 'audit_logs',
    'course_materials', 'material_reports', 'shared_topic_notes',
    'shared_quiz_questions', 'quiz_question_flags', 'exam_timetable_entries',
    'course_timers', 'study_sessions', 'course_pods', 'course_pod_members',
    'partner_match_requests', 'user_blocks', 'chat_threads', 'chat_messages',
    'subscriptions', 'feature_flags', 'analytics_events'
  ]
  loop
    execute format('alter table public.%I enable row level security', tbl);
    for pol in
      select policyname
      from pg_catalog.pg_policies
      where schemaname = 'public' and tablename = tbl
    loop
      execute format('drop policy if exists %I on public.%I', pol.policyname, tbl);
    end loop;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 10. Recreate Complete, Non-Recursive, Least-Privilege RLS Policies
-- -----------------------------------------------------------------------------

-- Academic catalog & feature flags (public read; service_role writes)
create policy "institutions_read" on public.institutions for select to anon, authenticated using (true);
create policy "departments_read" on public.departments for select to anon, authenticated using (true);
create policy "programmes_read" on public.programmes for select to anon, authenticated using (true);
create policy "canonical_courses_read" on public.canonical_courses for select to anon, authenticated using (true);
create policy "course_offerings_read" on public.course_offerings for select to anon, authenticated using (true);
create policy "course_topics_read" on public.course_topics for select to anon, authenticated using (true);
create policy "feature_flags_read" on public.feature_flags for select to anon, authenticated using (true);

-- Profiles
create policy "profiles_select" on public.profiles
  for select to authenticated
  using (auth.uid() = id or private.is_platform_owner());

create policy "profiles_update" on public.profiles
  for update to authenticated
  using (auth.uid() = id or private.is_platform_owner())
  with check (auth.uid() = id or private.is_platform_owner());

-- Strictly user-owned study records
create policy "student_courses_own" on public.student_courses
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "topic_progress_own" on public.student_topic_progress
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "exam_timetable_own" on public.exam_timetable_entries
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "course_timers_own" on public.course_timers
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "study_sessions_own" on public.study_sessions
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Subscriptions, role_assignments, audit_logs
create policy "subscriptions_select" on public.subscriptions
  for select to authenticated
  using (auth.uid() = user_id or private.is_platform_owner());

create policy "role_assignments_select" on public.role_assignments
  for select to authenticated
  using (auth.uid() = user_id or private.is_platform_owner());

create policy "audit_logs_owner_select" on public.audit_logs
  for select to authenticated
  using (private.is_platform_owner());

-- Course materials (scoped Course Rep bound to offering + canonical course + uploaded_by)
create policy "materials_select" on public.course_materials
  for select to authenticated
  using (
    is_published = true
    or private.is_platform_owner()
    or private.is_active_course_rep(course_offering_id)
  );

create policy "materials_insert_scoped_rep" on public.course_materials
  for insert to authenticated
  with check (
    private.is_platform_owner()
    or (
      uploaded_by = auth.uid()
      and private.is_active_course_rep(course_offering_id)
      and exists (
        select 1
        from public.course_offerings co
        where co.id = course_materials.course_offering_id
          and co.canonical_course_id = course_materials.canonical_course_id
      )
    )
  );

create policy "materials_owner_update" on public.course_materials
  for update to authenticated
  using (private.is_platform_owner())
  with check (private.is_platform_owner());

-- Material reports
create policy "material_reports_select" on public.material_reports
  for select to authenticated
  using (auth.uid() = reporter_id or private.is_platform_owner());

create policy "material_reports_insert" on public.material_reports
  for insert to authenticated
  with check (
    auth.uid() = reporter_id
    and status = 'received'::public.report_status
    and resolved_at is null
  );

create policy "material_reports_owner_update" on public.material_reports
  for update to authenticated
  using (private.is_platform_owner())
  with check (private.is_platform_owner());

-- Shared AI bank & quiz flags
create policy "shared_topic_notes_select" on public.shared_topic_notes
  for select to authenticated
  using (is_hidden = false or private.is_platform_owner());

create policy "shared_quiz_questions_select" on public.shared_quiz_questions
  for select to authenticated
  using (is_hidden = false or private.is_platform_owner());

create policy "quiz_flags_select" on public.quiz_question_flags
  for select to authenticated
  using (auth.uid() = user_id or private.is_platform_owner());

create policy "quiz_flags_insert" on public.quiz_question_flags
  for insert to authenticated
  with check (auth.uid() = user_id);

-- User blocks (strictly blocker-owned)
create policy "user_blocks_select_own" on public.user_blocks
  for select to authenticated using (auth.uid() = blocker_id);

create policy "user_blocks_insert_own" on public.user_blocks
  for insert to authenticated with check (auth.uid() = blocker_id and blocker_id <> blocked_id);

create policy "user_blocks_delete_own" on public.user_blocks
  for delete to authenticated using (auth.uid() = blocker_id);

-- Course pods (discovery of active pods; members/creator/owner see inactive pods too)
create policy "course_pods_select" on public.course_pods
  for select to authenticated
  using (
    status = 'active'
    or created_by = auth.uid()
    or private.is_pod_member(id)
    or private.is_platform_owner()
  );

create policy "course_pods_insert" on public.course_pods
  for insert to authenticated
  with check (auth.uid() = created_by and status = 'active');

create policy "course_pods_update" on public.course_pods
  for update to authenticated
  using (auth.uid() = created_by or private.is_platform_owner())
  with check (auth.uid() = created_by or private.is_platform_owner());

-- Course pod members (STRICT LEAST PRIVILEGE: members, creator, or owner ONLY)
create policy "pod_members_select" on public.course_pod_members
  for select to authenticated
  using (
    auth.uid() = user_id
    or private.is_pod_member(pod_id)
    or private.is_pod_creator(pod_id)
    or private.is_platform_owner()
  );

create policy "pod_members_insert" on public.course_pod_members
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and (
      (role = 'leader' and private.is_pod_creator(pod_id) and private.is_active_pod(pod_id))
      or (role = 'member' and private.is_open_active_pod(pod_id))
    )
  );

create policy "pod_members_delete" on public.course_pod_members
  for delete to authenticated
  using (
    auth.uid() = user_id
    or private.is_pod_creator(pod_id)
    or private.is_platform_owner()
  );

-- Partner match requests
create policy "partner_requests_select" on public.partner_match_requests
  for select to authenticated
  using (
    auth.uid() = requester_id
    or auth.uid() = recipient_id
    or private.is_platform_owner()
  );

create policy "partner_requests_insert" on public.partner_match_requests
  for insert to authenticated
  with check (
    auth.uid() = requester_id
    and status = 'pending'
    and expires_at > pg_catalog.now()
    and expires_at <= pg_catalog.now() + interval '8 days'
    and not private.is_blocked_between(recipient_id)
  );

create policy "partner_requests_update" on public.partner_match_requests
  for update to authenticated
  using (
    auth.uid() = requester_id
    or auth.uid() = recipient_id
    or private.is_platform_owner()
  )
  with check (
    auth.uid() = requester_id
    or auth.uid() = recipient_id
    or private.is_platform_owner()
  );

-- Chat threads (inactive pod creators CANNOT create new threads)
create policy "chat_threads_select" on public.chat_threads
  for select to authenticated
  using (
    private.is_platform_owner()
    or private.can_access_chat_thread(id)
  );

create policy "chat_threads_insert_pod" on public.chat_threads
  for insert to authenticated
  with check (
    kind = 'pod'
    and pod_id is not null
    and match_request_id is null
    and private.is_pod_creator(pod_id)
    and private.is_active_pod(pod_id)
  );

-- Chat messages (history readable; sends require active pod OR unblocked accepted DM; reply stays in same thread)
create policy "chat_messages_select" on public.chat_messages
  for select to authenticated
  using (
    private.is_platform_owner()
    or private.can_access_chat_thread(thread_id)
  );

create policy "chat_messages_insert" on public.chat_messages
  for insert to authenticated
  with check (
    auth.uid() = sender_id
    and private.can_send_to_chat_thread(thread_id)
    and private.can_reply_in_thread(reply_to_message_id, thread_id)
  );

create policy "chat_messages_delete" on public.chat_messages
  for delete to authenticated
  using (auth.uid() = sender_id or private.is_platform_owner());

-- Analytics events
create policy "analytics_events_owner_select" on public.analytics_events
  for select to authenticated
  using (private.is_platform_owner());

create policy "analytics_events_insert" on public.analytics_events
  for insert to authenticated
  with check (user_id is null or user_id = auth.uid());

commit;

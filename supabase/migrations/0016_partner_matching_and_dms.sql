-- =============================================================================
-- 0016_partner_matching_and_dms.sql
-- Module 5: 1-to-1 Study Partner Matching & Partner Direct Messaging
--   1. Adds matching preference columns on public.profiles
--      (`matching_cross_institution`, `matching_preferred_courses`) plus pool index.
--   2. Hardens public.partner_match_requests with `responded_at`, `updated_at`,
--      concurrency-safe active-pair uniqueness (`uq_partner_match_active_pair`),
--      lookup indexes, and updated transition trigger (including lazy expiry).
--   3. Tightens private.can_access_chat_thread & private.is_accepted_match_participant
--      so unmatching OR blocking immediately revokes Partner DM read & write access
--      while preserving historical rows safely in PostgreSQL.
--   4. Adds least-privilege SECURITY DEFINER helpers (owner: postgres, search_path='')
--      for safe candidate discovery (zero pre-match PII), relationship-scoped profile
--      summaries, request target validation, atomic accept + partner_dm thread creation,
--      and atomic user blocking with partnership revocation.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Matching Preference Columns & Pool Index on public.profiles
-- -----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists matching_cross_institution boolean not null default true,
  add column if not exists matching_preferred_courses text[] not null default '{}'::text[];

alter table public.profiles
  drop constraint if exists chk_profiles_matching_preferred_courses_cap;
alter table public.profiles
  add constraint chk_profiles_matching_preferred_courses_cap
    check (coalesce(array_length(matching_preferred_courses, 1), 0) <= 10);

create index if not exists idx_profiles_matching_pool
  on public.profiles (institution_id, department_id, programme_id)
  where opt_in_matching = true and onboarding_completed_steps >= 6;

-- -----------------------------------------------------------------------------
-- 2. Harden public.partner_match_requests (Timestamps, Concurrency Uniqueness, Indexes)
-- -----------------------------------------------------------------------------
alter table public.partner_match_requests
  add column if not exists responded_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

-- Prevent duplicate active pending/accepted partnerships in EITHER direction
-- even under concurrent request creation.
create unique index if not exists uq_partner_match_active_pair
  on public.partner_match_requests (
    least(requester_id, recipient_id),
    greatest(requester_id, recipient_id)
  )
  where status in ('pending', 'accepted');

create index if not exists idx_partner_match_requests_recipient_status
  on public.partner_match_requests (recipient_id, status, created_at desc);

create index if not exists idx_partner_match_requests_requester_status
  on public.partner_match_requests (requester_id, status, created_at desc);

-- Update transition guard to maintain updated_at/responded_at and permit lazy pending->expired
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

    -- Either participant may lazily mark an overdue pending request as expired
    if old.status = 'pending' and new.status = 'expired'
       and (auth.uid() = old.requester_id or auth.uid() = old.recipient_id) then
      if old.expires_at > pg_catalog.now() then
        raise exception 'Cannot expire a partner request before its expiry timestamp' using errcode = '42501';
      end if;
    elsif auth.uid() = old.requester_id then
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

  if new.status is distinct from old.status then
    new.responded_at := pg_catalog.now();
  end if;
  new.updated_at := pg_catalog.now();

  return new;
end;
$$;
alter function private.enforce_partner_request_transitions() owner to postgres;
revoke all on function private.enforce_partner_request_transitions() from public, anon, authenticated;
grant execute on function private.enforce_partner_request_transitions() to service_role;

-- -----------------------------------------------------------------------------
-- 3. Strict Partner DM Access Revocation on Unmatch OR Block
--    (Preserves Pod history access unchanged; revokes partner_dm access when
--     partnership is unmatched or either participant has blocked the other.)
-- -----------------------------------------------------------------------------
create or replace function private.is_accepted_match_participant(p_match_request_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_match_request_id is not null and exists (
    select 1
    from public.partner_match_requests pmr
    where pmr.id = p_match_request_id
      and pmr.status = 'accepted'
      and (pmr.requester_id = auth.uid() or pmr.recipient_id = auth.uid())
      and not exists (
        select 1
        from public.user_blocks ub
        where (ub.blocker_id = pmr.requester_id and ub.blocked_id = pmr.recipient_id)
           or (ub.blocker_id = pmr.recipient_id and ub.blocked_id = pmr.requester_id)
      )
  );
$$;
alter function private.is_accepted_match_participant(uuid) owner to postgres;
revoke all on function private.is_accepted_match_participant(uuid) from public, anon, authenticated;
grant execute on function private.is_accepted_match_participant(uuid) to authenticated, service_role;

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
alter function private.can_access_chat_thread(uuid) owner to postgres;
revoke all on function private.can_access_chat_thread(uuid) from public, anon, authenticated;
grant execute on function private.can_access_chat_thread(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Least-Privilege SECURITY DEFINER Helpers for Matching & Partner Lifecycle
-- -----------------------------------------------------------------------------

-- 4a. Safe Candidate Discovery (zero pre-match PII: no email, no contact_handle, no full surname)
create or replace function public.get_partner_matching_candidates()
returns table (
  user_id uuid,
  first_name text,
  display_alias text,
  initials text,
  institution_id uuid,
  institution_name text,
  institution_short_name text,
  department_id uuid,
  department_name text,
  programme_id uuid,
  programme_name text,
  programme_type public.programme_type,
  academic_level text,
  active_semester public.academic_semester,
  study_style public.study_style,
  preferred_slot text,
  study_tier public.study_tier,
  matching_cross_institution boolean,
  matching_preferred_courses text[],
  enrolled_canonical_codes text[],
  enrolled_course_titles text[],
  enrolled_offering_ids uuid[]
)
language sql
stable
security definer
set search_path = ''
as $$
  with caller as (
    select p.id, p.opt_in_matching, p.onboarding_completed_steps
    from public.profiles p
    where p.id = auth.uid()
      and p.opt_in_matching = true
      and p.onboarding_completed_steps >= 6
  )
  select
    p.id as user_id,
    p.first_name,
    case
      when pg_catalog.split_part(pg_catalog.btrim(p.full_name), ' ', 2) <> '' then
        p.first_name || ' ' || pg_catalog.upper(pg_catalog.left(pg_catalog.split_part(pg_catalog.btrim(p.full_name), ' ', 2), 1)) || '.'
      else
        p.first_name
    end as display_alias,
    pg_catalog.upper(
      pg_catalog.left(coalesce(nullif(p.first_name, ''), 'S'), 1) ||
      coalesce(nullif(pg_catalog.left(pg_catalog.split_part(pg_catalog.btrim(p.full_name), ' ', 2), 1), ''), '')
    ) as initials,
    p.institution_id,
    i.name as institution_name,
    i.short_name as institution_short_name,
    p.department_id,
    d.name as department_name,
    p.programme_id,
    pr.name as programme_name,
    pr.programme_type,
    p.academic_level,
    p.active_semester,
    p.study_style,
    p.preferred_slot,
    p.study_tier,
    p.matching_cross_institution,
    p.matching_preferred_courses,
    coalesce(enr.canonical_codes, array[]::text[]) as enrolled_canonical_codes,
    coalesce(enr.course_titles, array[]::text[]) as enrolled_course_titles,
    coalesce(enr.offering_ids, array[]::uuid[]) as enrolled_offering_ids
  from caller c
  join public.profiles p
    on p.id <> c.id
   and p.opt_in_matching = true
   and p.onboarding_completed_steps >= 6
  left join public.institutions i on i.id = p.institution_id
  left join public.departments d on d.id = p.department_id
  left join public.programmes pr on pr.id = p.programme_id
  left join lateral (
    select
      array_agg(distinct cc.code order by cc.code) as canonical_codes,
      array_agg(distinct co.title order by co.title) as course_titles,
      array_agg(distinct sc.course_offering_id) as offering_ids
    from public.student_courses sc
    join public.course_offerings co on co.id = sc.course_offering_id
    join public.canonical_courses cc on cc.id = co.canonical_course_id
    where sc.user_id = p.id
  ) enr on true
  where not exists (
    select 1
    from public.user_blocks ub
    where (ub.blocker_id = c.id and ub.blocked_id = p.id)
       or (ub.blocker_id = p.id and ub.blocked_id = c.id)
  )
  and not exists (
    select 1
    from public.partner_match_requests pmr
    where (
      (pmr.requester_id = c.id and pmr.recipient_id = p.id)
      or (pmr.requester_id = p.id and pmr.recipient_id = c.id)
    )
    and (
      pmr.status = 'accepted'
      or (pmr.status = 'pending' and pmr.expires_at > pg_catalog.now())
    )
  )
  limit 250;
$$;
alter function public.get_partner_matching_candidates() owner to postgres;
revoke all on function public.get_partner_matching_candidates() from public, anon, authenticated;
grant execute on function public.get_partner_matching_candidates() to authenticated, service_role;

-- 4b. Relationship-Scoped Partner Directory (only users sharing a request or block with auth.uid())
--     Reveals full_name and contact_handle ONLY when an accepted unblocked partnership exists.
create or replace function public.get_partner_directory_profiles(p_user_ids uuid[])
returns table (
  user_id uuid,
  display_name text,
  first_name text,
  initials text,
  institution_short_name text,
  department_name text,
  programme_type public.programme_type,
  academic_level text,
  study_style public.study_style,
  preferred_slot text,
  study_tier public.study_tier,
  contact_handle text,
  is_accepted_partner boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with rel as (
    select
      p.id as uid,
      exists (
        select 1
        from public.partner_match_requests pmr
        where pmr.status = 'accepted'
          and (
            (pmr.requester_id = auth.uid() and pmr.recipient_id = p.id)
            or (pmr.requester_id = p.id and pmr.recipient_id = auth.uid())
          )
          and not exists (
            select 1
            from public.user_blocks ub
            where (ub.blocker_id = auth.uid() and ub.blocked_id = p.id)
               or (ub.blocker_id = p.id and ub.blocked_id = auth.uid())
          )
      ) as accepted_unblocked,
      exists (
        select 1
        from public.partner_match_requests pmr
        where (pmr.requester_id = auth.uid() and pmr.recipient_id = p.id)
           or (pmr.requester_id = p.id and pmr.recipient_id = auth.uid())
      ) or exists (
        select 1
        from public.user_blocks ub
        where ub.blocker_id = auth.uid() and ub.blocked_id = p.id
      ) as has_relationship
    from public.profiles p
    where auth.uid() is not null
      and p.id = any(coalesce(p_user_ids, array[]::uuid[]))
  )
  select
    p.id as user_id,
    case
      when r.accepted_unblocked then p.full_name
      when pg_catalog.split_part(pg_catalog.btrim(p.full_name), ' ', 2) <> '' then
        p.first_name || ' ' || pg_catalog.upper(pg_catalog.left(pg_catalog.split_part(pg_catalog.btrim(p.full_name), ' ', 2), 1)) || '.'
      else
        p.first_name
    end as display_name,
    p.first_name,
    pg_catalog.upper(
      pg_catalog.left(coalesce(nullif(p.first_name, ''), 'S'), 1) ||
      coalesce(nullif(pg_catalog.left(pg_catalog.split_part(pg_catalog.btrim(p.full_name), ' ', 2), 1), ''), '')
    ) as initials,
    i.short_name as institution_short_name,
    d.name as department_name,
    pr.programme_type,
    p.academic_level,
    p.study_style,
    p.preferred_slot,
    p.study_tier,
    case when r.accepted_unblocked then p.contact_handle else null end as contact_handle,
    r.accepted_unblocked as is_accepted_partner
  from rel r
  join public.profiles p on p.id = r.uid
  left join public.institutions i on i.id = p.institution_id
  left join public.departments d on d.id = p.department_id
  left join public.programmes pr on pr.id = p.programme_id
  where r.has_relationship = true;
$$;
alter function public.get_partner_directory_profiles(uuid[]) owner to postgres;
revoke all on function public.get_partner_directory_profiles(uuid[]) from public, anon, authenticated;
grant execute on function public.get_partner_directory_profiles(uuid[]) to authenticated, service_role;

-- 4c. Target Eligibility Check (returns 4 booleans only; never leaks target profile details)
create or replace function public.validate_partner_request_target(p_recipient_id uuid)
returns table (
  target_exists boolean,
  is_onboarded boolean,
  is_opted_in boolean,
  is_blocked boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (select 1 from public.profiles p where p.id = p_recipient_id) as target_exists,
    exists (
      select 1 from public.profiles p
      where p.id = p_recipient_id and p.onboarding_completed_steps >= 6
    ) as is_onboarded,
    exists (
      select 1 from public.profiles p
      where p.id = p_recipient_id and p.opt_in_matching = true
    ) as is_opted_in,
    private.is_blocked_between(p_recipient_id) as is_blocked
  where auth.uid() is not null;
$$;
alter function public.validate_partner_request_target(uuid) owner to postgres;
revoke all on function public.validate_partner_request_target(uuid) from public, anon, authenticated;
grant execute on function public.validate_partner_request_target(uuid) to authenticated, service_role;

-- 4d. Atomic Request Acceptance + Partner DM Thread Creation
create or replace function public.accept_partner_match_request(p_request_id uuid)
returns table (
  request_id uuid,
  thread_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.partner_match_requests%rowtype;
  v_thread_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select *
  into v_req
  from public.partner_match_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'PARTNER_REQUEST_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_req.recipient_id <> auth.uid() then
    raise exception 'PARTNER_REQUEST_FORBIDDEN' using errcode = '42501';
  end if;

  if v_req.status <> 'pending' then
    raise exception 'PARTNER_REQUEST_NOT_PENDING:%', v_req.status using errcode = '23505';
  end if;

  if v_req.expires_at <= pg_catalog.now() then
    update public.partner_match_requests
    set status = 'expired',
        responded_at = pg_catalog.now(),
        updated_at = pg_catalog.now()
    where id = v_req.id;
    raise exception 'PARTNER_REQUEST_EXPIRED' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.user_blocks ub
    where (ub.blocker_id = v_req.requester_id and ub.blocked_id = v_req.recipient_id)
       or (ub.blocker_id = v_req.recipient_id and ub.blocked_id = v_req.requester_id)
  ) then
    raise exception 'PARTNER_USER_BLOCKED' using errcode = '42501';
  end if;

  update public.partner_match_requests
  set status = 'accepted',
      responded_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  where id = v_req.id;

  insert into public.chat_threads (kind, match_request_id)
  values ('partner_dm', v_req.id)
  on conflict (match_request_id) do nothing;

  select ct.id
  into v_thread_id
  from public.chat_threads ct
  where ct.kind = 'partner_dm'
    and ct.match_request_id = v_req.id;

  return query select v_req.id, v_thread_id;
end;
$$;
alter function public.accept_partner_match_request(uuid) owner to postgres;
revoke all on function public.accept_partner_match_request(uuid) from public, anon, authenticated;
grant execute on function public.accept_partner_match_request(uuid) to authenticated, service_role;

-- 4e. Atomic User Blocking + Immediate Partnership/Request Revocation
create or replace function public.block_partner_user(p_blocked_user_id uuid)
returns table (
  blocked_user_id uuid,
  revoked_requests integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_revoked integer := 0;
  v_count integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_blocked_user_id is null or p_blocked_user_id = auth.uid() then
    raise exception 'Cannot block yourself' using errcode = '22023';
  end if;

  if not exists (select 1 from public.profiles p where p.id = p_blocked_user_id) then
    raise exception 'TARGET_USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  insert into public.user_blocks (blocker_id, blocked_id)
  values (auth.uid(), p_blocked_user_id)
  on conflict (blocker_id, blocked_id) do nothing;

  -- Immediately end any accepted partnership between the two users
  update public.partner_match_requests
  set status = 'unmatched',
      responded_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  where status = 'accepted'
    and (
      (requester_id = auth.uid() and recipient_id = p_blocked_user_id)
      or (requester_id = p_blocked_user_id and recipient_id = auth.uid())
    );
  get diagnostics v_count = row_count;
  v_revoked := v_revoked + v_count;

  -- Cancel any outgoing pending request from blocker
  update public.partner_match_requests
  set status = 'cancelled',
      responded_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  where status = 'pending'
    and requester_id = auth.uid()
    and recipient_id = p_blocked_user_id;
  get diagnostics v_count = row_count;
  v_revoked := v_revoked + v_count;

  -- Decline any incoming pending request from blocked user
  update public.partner_match_requests
  set status = 'declined',
      responded_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  where status = 'pending'
    and requester_id = p_blocked_user_id
    and recipient_id = auth.uid();
  get diagnostics v_count = row_count;
  v_revoked := v_revoked + v_count;

  return query select p_blocked_user_id, v_revoked;
end;
$$;
alter function public.block_partner_user(uuid) owner to postgres;
revoke all on function public.block_partner_user(uuid) from public, anon, authenticated;
grant execute on function public.block_partner_user(uuid) to authenticated, service_role;

commit;

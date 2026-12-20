-- =============================================================================
-- 0008_course_pods_rls_and_helpers.sql
-- Module 2 (Study Groups / Course Pods):
-- 1. Enrollment-checked RLS policies for course_pods and course_pod_members.
-- 2. Immutable pod ownership/course trigger and max_members floor guard.
-- 3. Least-privilege SECURITY DEFINER directory helpers that expose ONLY safe
--    display fields (full_name, first_name, study_tier) and aggregate counts
--    without weakening strict owner-only public.profiles RLS.
-- 4. Performance indexes for pod discovery and membership lookups.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Private Enrollment Helpers
-- -----------------------------------------------------------------------------
create or replace function private.is_enrolled_in_course(p_course_offering_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and p_course_offering_id is not null
    and exists (
      select 1
      from public.student_courses sc
      where sc.user_id = auth.uid()
        and sc.course_offering_id = p_course_offering_id
    );
$$;
alter function private.is_enrolled_in_course(uuid) owner to postgres;
revoke all on function private.is_enrolled_in_course(uuid) from public, anon, authenticated;
grant execute on function private.is_enrolled_in_course(uuid) to authenticated, service_role;

create or replace function private.is_enrolled_in_pod_course(p_pod_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and p_pod_id is not null
    and exists (
      select 1
      from public.course_pods cp
      join public.student_courses sc
        on sc.course_offering_id = cp.course_offering_id
      where cp.id = p_pod_id
        and sc.user_id = auth.uid()
    );
$$;
alter function private.is_enrolled_in_pod_course(uuid) owner to postgres;
revoke all on function private.is_enrolled_in_pod_course(uuid) from public, anon, authenticated;
grant execute on function private.is_enrolled_in_pod_course(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Course Pod Update Integrity Trigger
--    Prevents mutating course_offering_id or created_by after creation and
--    prevents reducing max_members below the current number of pod members.
-- -----------------------------------------------------------------------------
create or replace function private.validate_course_pod_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  curr_count integer;
begin
  if new.course_offering_id is distinct from old.course_offering_id then
    raise exception 'Cannot change the course offering of an existing Course Pod';
  end if;

  if new.created_by is distinct from old.created_by then
    raise exception 'Cannot transfer Course Pod creator ownership';
  end if;

  if new.max_members < old.max_members then
    select count(*) into curr_count
    from public.course_pod_members
    where pod_id = old.id;

    if new.max_members < curr_count then
      raise exception 'Course Pod max_members (%) cannot be less than current member count (%)',
        new.max_members, curr_count;
    end if;
  end if;

  return new;
end;
$$;
alter function private.validate_course_pod_update() owner to postgres;
revoke all on function private.validate_course_pod_update() from public, anon, authenticated;
grant execute on function private.validate_course_pod_update() to service_role;

drop trigger if exists trg_validate_course_pod_update on public.course_pods;
create trigger trg_validate_course_pod_update
  before update on public.course_pods
  for each row execute function private.validate_course_pod_update();

-- -----------------------------------------------------------------------------
-- 3. Tighten Course Pod & Membership RLS Policies
-- -----------------------------------------------------------------------------
drop policy if exists "course_pods_insert" on public.course_pods;
create policy "course_pods_insert" on public.course_pods
  for insert to authenticated
  with check (
    auth.uid() = created_by
    and status = 'active'
    and private.is_enrolled_in_course(course_offering_id)
  );

drop policy if exists "pod_members_insert" on public.course_pod_members;
create policy "pod_members_insert" on public.course_pod_members
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and private.is_enrolled_in_pod_course(pod_id)
    and (
      (role = 'leader' and private.is_pod_creator(pod_id) and private.is_active_pod(pod_id))
      or (role = 'member' and private.is_open_active_pod(pod_id))
    )
  );

drop policy if exists "pod_members_delete" on public.course_pod_members;
create policy "pod_members_delete" on public.course_pod_members
  for delete to authenticated
  using (
    (auth.uid() = user_id and not private.is_pod_creator(pod_id))
    or (private.is_pod_creator(pod_id) and user_id <> auth.uid())
    or private.is_platform_owner()
  );

-- -----------------------------------------------------------------------------
-- 4. Least-Privilege Safe Read Helpers for Course Pod Counts, Creators & Members
--    Preserves strict owner-only public.profiles RLS (never exposes email,
--    contact_handle, quiet_hours, ndpa_analytics_consent, or platform role).
-- -----------------------------------------------------------------------------
create or replace function public.get_course_pod_member_counts(p_pod_ids uuid[])
returns table (
  pod_id uuid,
  member_count integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    cp.id as pod_id,
    count(cpm.user_id)::integer as member_count
  from public.course_pods cp
  left join public.course_pod_members cpm
    on cpm.pod_id = cp.id
  where auth.uid() is not null
    and cp.id = any(coalesce(p_pod_ids, array[]::uuid[]))
    and (
      cp.status = 'active'
      or cp.created_by = auth.uid()
      or private.is_pod_member(cp.id)
      or private.is_platform_owner()
    )
  group by cp.id;
$$;
alter function public.get_course_pod_member_counts(uuid[]) owner to postgres;
revoke all on function public.get_course_pod_member_counts(uuid[]) from public, anon, authenticated;
grant execute on function public.get_course_pod_member_counts(uuid[]) to authenticated, service_role;

create or replace function public.get_course_pod_creators(p_pod_ids uuid[])
returns table (
  pod_id uuid,
  creator_id uuid,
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
    cp.id as pod_id,
    p.id as creator_id,
    p.full_name,
    p.first_name,
    p.study_tier
  from public.course_pods cp
  join public.profiles p
    on p.id = cp.created_by
  where auth.uid() is not null
    and cp.id = any(coalesce(p_pod_ids, array[]::uuid[]))
    and (
      cp.status = 'active'
      or cp.created_by = auth.uid()
      or private.is_pod_member(cp.id)
      or private.is_platform_owner()
    );
$$;
alter function public.get_course_pod_creators(uuid[]) owner to postgres;
revoke all on function public.get_course_pod_creators(uuid[]) from public, anon, authenticated;
grant execute on function public.get_course_pod_creators(uuid[]) to authenticated, service_role;

create or replace function public.get_course_pod_members_directory(p_pod_id uuid)
returns table (
  user_id uuid,
  full_name text,
  first_name text,
  study_tier public.study_tier,
  role text,
  joined_at timestamptz,
  is_creator boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    cpm.user_id,
    p.full_name,
    p.first_name,
    p.study_tier,
    cpm.role,
    cpm.joined_at,
    (cp.created_by = cpm.user_id) as is_creator
  from public.course_pods cp
  join public.course_pod_members cpm
    on cpm.pod_id = cp.id
  join public.profiles p
    on p.id = cpm.user_id
  where auth.uid() is not null
    and cp.id = p_pod_id
    and (
      private.is_pod_member(cp.id)
      or private.is_pod_creator(cp.id)
      or (cp.status = 'active' and private.is_enrolled_in_course(cp.course_offering_id))
      or private.is_platform_owner()
    )
  order by (cpm.role = 'leader') desc, cpm.joined_at asc;
$$;
alter function public.get_course_pod_members_directory(uuid) owner to postgres;
revoke all on function public.get_course_pod_members_directory(uuid) from public, anon, authenticated;
grant execute on function public.get_course_pod_members_directory(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. Indexes for Course Pod Discovery & Membership Queries
-- -----------------------------------------------------------------------------
create index if not exists idx_course_pods_offering_status
  on public.course_pods (course_offering_id, status, last_activity_at desc);

create index if not exists idx_course_pods_created_by
  on public.course_pods (created_by);

create index if not exists idx_course_pod_members_user_id
  on public.course_pod_members (user_id);

-- =============================================================================
-- 0009_enforce_single_active_pod_per_course.sql
-- Database-level enforcement of "at most one active Course Pod membership per
-- student per course offering", safe under concurrent inserts and pod status
-- transitions.
--
-- Preserves:
-- - Existing RLS policies, enrollment checks, and creator/leader protections
-- - Existing pod capacity trigger (trg_enforce_pod_member_cap)
-- - Legitimate multi-course memberships (different course_offering_id)
-- - Joining another pod after leaving or archiving the previous pod
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Enforce single active pod per (user_id, course_offering_id) on member INSERT
--    Uses a transaction-scoped advisory lock keyed on (user_id, course_offering_id)
--    so concurrent inserts into different active pods for the same course
--    serialize atomically without race conditions.
-- -----------------------------------------------------------------------------
create or replace function private.enforce_single_active_pod_per_course_on_member_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_course_offering_id uuid;
  v_status text;
begin
  select cp.course_offering_id, cp.status
    into v_course_offering_id, v_status
  from public.course_pods cp
  where cp.id = new.pod_id
  for share;

  if v_course_offering_id is null then
    raise exception 'Course Pod not found';
  end if;

  if v_status = 'active' then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(
        'acadhub_active_pod:' || new.user_id::text || ':' || v_course_offering_id::text,
        0
      )
    );

    if exists (
      select 1
      from public.course_pod_members cpm
      join public.course_pods cp
        on cp.id = cpm.pod_id
      where cpm.user_id = new.user_id
        and cp.course_offering_id = v_course_offering_id
        and cp.status = 'active'
        and cpm.pod_id <> new.pod_id
    ) then
      raise exception 'Student is already a member of an active Course Pod for this course'
        using errcode = 'P0001',
              hint = 'ACADHUB_ACTIVE_POD_PER_COURSE_CONFLICT';
    end if;
  end if;

  return new;
end;
$$;
alter function private.enforce_single_active_pod_per_course_on_member_insert() owner to postgres;
revoke all on function private.enforce_single_active_pod_per_course_on_member_insert() from public, anon, authenticated;
grant execute on function private.enforce_single_active_pod_per_course_on_member_insert() to service_role;

drop trigger if exists trg_enforce_single_active_pod_per_course_insert on public.course_pod_members;
create trigger trg_enforce_single_active_pod_per_course_insert
  before insert on public.course_pod_members
  for each row execute function private.enforce_single_active_pod_per_course_on_member_insert();

-- -----------------------------------------------------------------------------
-- 2. Enforce single active pod per course when reactivating an archived pod
--    Locks all current members' (user_id, course_offering_id) advisory keys in
--    deterministic user_id order to prevent deadlocks and race conditions.
-- -----------------------------------------------------------------------------
create or replace function private.enforce_single_active_pod_per_course_on_pod_reactivate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member record;
begin
  if old.status is distinct from new.status and new.status = 'active' then
    for v_member in
      select cpm.user_id
      from public.course_pod_members cpm
      where cpm.pod_id = new.id
      order by cpm.user_id asc
    loop
      perform pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
          'acadhub_active_pod:' || v_member.user_id::text || ':' || new.course_offering_id::text,
          0
        )
      );

      if exists (
        select 1
        from public.course_pod_members cpm
        join public.course_pods cp
          on cp.id = cpm.pod_id
        where cpm.user_id = v_member.user_id
          and cp.course_offering_id = new.course_offering_id
          and cp.status = 'active'
          and cp.id <> new.id
      ) then
        raise exception 'A member of this Course Pod is already in another active Course Pod for this course'
          using errcode = 'P0001',
                hint = 'ACADHUB_ACTIVE_POD_PER_COURSE_CONFLICT';
      end if;
    end loop;
  end if;

  return new;
end;
$$;
alter function private.enforce_single_active_pod_per_course_on_pod_reactivate() owner to postgres;
revoke all on function private.enforce_single_active_pod_per_course_on_pod_reactivate() from public, anon, authenticated;
grant execute on function private.enforce_single_active_pod_per_course_on_pod_reactivate() to service_role;

drop trigger if exists trg_enforce_single_active_pod_per_course_reactivate on public.course_pods;
create trigger trg_enforce_single_active_pod_per_course_reactivate
  before update of status on public.course_pods
  for each row execute function private.enforce_single_active_pod_per_course_on_pod_reactivate();

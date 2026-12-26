-- =============================================================================
-- AcadHub Migration 0022: Admin RBAC, Immutable Audit Logs, Central Analytics
--                         Engine, Daily Rollups & Operational Telemetry
--
-- Staging-first forward-only migration:
--   1. Adds account lifecycle & test-account classification fields to profiles
--      and hardens private.prevent_profile_privilege_escalation().
--   2. Adds public.admin_role_assignments with granular permission support and
--      least-privilege SECURITY DEFINER helpers (private.has_admin_permission,
--      private.is_any_admin, public.get_my_admin_access).
--   3. Extends public.audit_logs with correlation/before-after/reason/outcome
--      fields and enforces immutability via BEFORE UPDATE OR DELETE trigger.
--   4. Extends public.analytics_events with full structured taxonomy columns,
--      composite indexes, and public.analytics_daily_rollups pre-aggregation.
--   5. Adds public.operational_telemetry_events strictly separated from
--      user-facing product analytics.
--   6. Adds strictly permission-gated SECURITY DEFINER admin read/write helpers
--      without relaxing any student RLS policies on private tables.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Profile Account Lifecycle & Test-Account Classification
-- -----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists account_status text not null default 'active',
  add column if not exists suspended_at timestamptz,
  add column if not exists suspended_reason text,
  add column if not exists is_test_account boolean not null default false;

alter table public.profiles
  drop constraint if exists chk_profiles_account_status;
alter table public.profiles
  add constraint chk_profiles_account_status
    check (account_status in ('active', 'suspended', 'pending_deletion', 'deleted'));

-- Tag existing staging fixture accounts so real-student analytics exclude them by default
update public.profiles p
set is_test_account = true
from auth.users u
where u.id = p.id
  and (
    lower(coalesce(u.email, '')) like '%@staging.acadhub.test'
    or lower(coalesce(u.email, '')) like 'fixture.%'
  )
  and p.is_test_account = false;

-- -----------------------------------------------------------------------------
-- 2. Granular Administrative Role & Permission Assignments
-- -----------------------------------------------------------------------------
create table if not exists public.admin_role_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  role_key text not null check (role_key in ('course_rep', 'moderator', 'admin', 'super_admin')),
  permissions text[] not null default '{}'::text[],
  scope_institution_id uuid references public.institutions(id) on delete set null,
  scope_department_id uuid references public.departments(id) on delete set null,
  scope_programme_id uuid references public.programmes(id) on delete set null,
  is_active boolean not null default true,
  granted_by uuid references public.profiles(id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_by uuid references public.profiles(id) on delete set null,
  revoked_at timestamptz,
  revoke_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_admin_role_assignments_active_user_role
  on public.admin_role_assignments (user_id, role_key)
  where is_active = true;

create index if not exists idx_admin_role_assignments_user_active
  on public.admin_role_assignments (user_id)
  where is_active = true;

-- Permission-aware SECURITY DEFINER helpers (Owner: postgres, search_path='')
create or replace function private.is_any_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'owner'::public.user_role
        and p.account_status = 'active'
    )
    or exists (
      select 1 from public.admin_role_assignments ara
      join public.profiles p on p.id = ara.user_id
      where ara.user_id = auth.uid()
        and ara.is_active = true
        and ara.role_key in ('course_rep', 'moderator', 'admin', 'super_admin')
        and p.account_status = 'active'
    )
  );
$$;
alter function private.is_any_admin() owner to postgres;
revoke all on function private.is_any_admin() from public, anon, authenticated;
grant execute on function private.is_any_admin() to authenticated, service_role;

create or replace function private.has_admin_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and p_permission is not null
    and (
      exists (
        select 1 from public.profiles p
        where p.id = auth.uid()
          and p.role = 'owner'::public.user_role
          and p.account_status = 'active'
      )
      or exists (
        select 1
        from public.admin_role_assignments ara
        join public.profiles p on p.id = ara.user_id
        where ara.user_id = auth.uid()
          and ara.is_active = true
          and p.account_status = 'active'
          and (
            ara.role_key = 'super_admin'
            or p_permission = any(ara.permissions)
          )
      )
    );
$$;
alter function private.has_admin_permission(text) owner to postgres;
revoke all on function private.has_admin_permission(text) from public, anon, authenticated;
grant execute on function private.has_admin_permission(text) to authenticated, service_role;

-- Harden profile privilege-escalation guard so students cannot tamper with lifecycle/test flags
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

  if not is_trusted_db_role
     and not private.is_platform_owner()
     and not private.has_admin_permission('accounts.manage')
  then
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
    if new.account_status is distinct from old.account_status
       or new.suspended_at is distinct from old.suspended_at
       or new.suspended_reason is distinct from old.suspended_reason
       or new.is_test_account is distinct from old.is_test_account
    then
      raise exception 'Cannot modify account lifecycle fields directly' using errcode = '42501';
    end if;
  end if;

  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
alter function private.prevent_profile_privilege_escalation() owner to postgres;

-- RLS on admin_role_assignments (zero student self-assignment)
alter table public.admin_role_assignments enable row level security;
revoke all on table public.admin_role_assignments from public, anon, authenticated;
grant select, insert, update on table public.admin_role_assignments to authenticated;

drop policy if exists "admin_roles_select" on public.admin_role_assignments;
create policy "admin_roles_select" on public.admin_role_assignments
  for select to authenticated
  using (
    auth.uid() = user_id
    or private.has_admin_permission('roles.manage')
    or private.is_platform_owner()
  );

drop policy if exists "admin_roles_insert" on public.admin_role_assignments;
create policy "admin_roles_insert" on public.admin_role_assignments
  for insert to authenticated
  with check (
    private.has_admin_permission('roles.manage')
    or private.is_platform_owner()
  );

drop policy if exists "admin_roles_update" on public.admin_role_assignments;
create policy "admin_roles_update" on public.admin_role_assignments
  for update to authenticated
  using (
    private.has_admin_permission('roles.manage')
    or private.is_platform_owner()
  )
  with check (
    private.has_admin_permission('roles.manage')
    or private.is_platform_owner()
  );

-- RPC returning the caller's verified administrative roles & effective permissions
create or replace function public.get_my_admin_access()
returns table (
  user_id uuid,
  full_name text,
  profile_role text,
  account_status text,
  is_platform_owner boolean,
  roles text[],
  permissions text[],
  scope_institution_ids uuid[],
  scope_department_ids uuid[],
  scope_programme_ids uuid[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_is_owner boolean;
  v_roles text[];
  v_perms text[];
  v_insts uuid[];
  v_depts uuid[];
  v_progs uuid[];
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_profile from public.profiles p where p.id = v_uid limit 1;
  if not found then
    return;
  end if;

  v_is_owner := (v_profile.role = 'owner'::public.user_role and v_profile.account_status = 'active');

  select
    coalesce(array_agg(distinct ara.role_key), '{}'::text[]),
    coalesce(
      (select array_agg(distinct perm)
       from public.admin_role_assignments a2,
            lateral unnest(a2.permissions) as perm
       where a2.user_id = v_uid and a2.is_active = true),
      '{}'::text[]
    ),
    coalesce(array_agg(distinct ara.scope_institution_id) filter (where ara.scope_institution_id is not null), '{}'::uuid[]),
    coalesce(array_agg(distinct ara.scope_department_id) filter (where ara.scope_department_id is not null), '{}'::uuid[]),
    coalesce(array_agg(distinct ara.scope_programme_id) filter (where ara.scope_programme_id is not null), '{}'::uuid[])
  into v_roles, v_perms, v_insts, v_depts, v_progs
  from public.admin_role_assignments ara
  where ara.user_id = v_uid
    and ara.is_active = true
    and v_profile.account_status = 'active';

  if v_is_owner and not ('super_admin' = any(v_roles)) then
    v_roles := array_append(v_roles, 'super_admin');
  end if;

  return query select
    v_profile.id,
    v_profile.full_name,
    v_profile.role::text,
    v_profile.account_status,
    v_is_owner,
    v_roles,
    v_perms,
    v_insts,
    v_depts,
    v_progs;
end;
$$;
alter function public.get_my_admin_access() owner to postgres;
revoke all on function public.get_my_admin_access() from public, anon, authenticated;
grant execute on function public.get_my_admin_access() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Immutable Administrative Audit Logs (extending public.audit_logs)
-- -----------------------------------------------------------------------------
alter table public.audit_logs
  add column if not exists actor_role text,
  add column if not exists environment text not null default 'staging',
  add column if not exists before_metadata jsonb,
  add column if not exists after_metadata jsonb,
  add column if not exists reason text,
  add column if not exists outcome text not null default 'success',
  add column if not exists correlation_id text;

alter table public.audit_logs
  drop constraint if exists chk_audit_logs_outcome;
alter table public.audit_logs
  add constraint chk_audit_logs_outcome check (outcome in ('success', 'denied', 'failed'));

create index if not exists idx_audit_logs_created on public.audit_logs (created_at desc);
create index if not exists idx_audit_logs_action on public.audit_logs (action, created_at desc);
create index if not exists idx_audit_logs_target on public.audit_logs (target_table, target_id);

-- Enforce strict immutability: nobody (not even admins) can UPDATE or DELETE audit_logs
create or replace function private.prevent_audit_log_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Administrative audit logs are immutable and cannot be modified or deleted'
    using errcode = '42501';
end;
$$;
alter function private.prevent_audit_log_mutation() owner to postgres;

drop trigger if exists trg_audit_logs_immutable on public.audit_logs;
create trigger trg_audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function private.prevent_audit_log_mutation();

drop policy if exists "audit_logs_select_admin" on public.audit_logs;
create policy "audit_logs_select_admin" on public.audit_logs
  for select to authenticated
  using (
    private.has_admin_permission('audit.read')
    or private.is_platform_owner()
  );

-- Controlled SECURITY DEFINER helper for writing immutable audit records
create or replace function public.write_admin_audit_log(
  p_action text,
  p_target_table text,
  p_target_id text default null,
  p_actor_role text default null,
  p_environment text default 'staging',
  p_before_metadata jsonb default null,
  p_after_metadata jsonb default null,
  p_reason text default null,
  p_outcome text default 'success',
  p_correlation_id text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not private.is_any_admin() and p_action not in ('admin_access_denied', 'account_self_deletion_requested') then
    raise exception 'Administrative privileges required to write audit log' using errcode = '42501';
  end if;

  insert into public.audit_logs (
    actor_id,
    actor_role,
    action,
    target_table,
    target_id,
    environment,
    before_metadata,
    after_metadata,
    reason,
    outcome,
    correlation_id,
    metadata
  )
  values (
    v_uid,
    p_actor_role,
    p_action,
    p_target_table,
    p_target_id,
    coalesce(nullif(pg_catalog.btrim(p_environment), ''), 'staging'),
    p_before_metadata,
    p_after_metadata,
    p_reason,
    coalesce(nullif(pg_catalog.btrim(p_outcome), ''), 'success'),
    p_correlation_id,
    coalesce(p_metadata, '{}'::jsonb)
  )
  returning id into v_id;

  return v_id;
end;
$$;
alter function public.write_admin_audit_log(text, text, text, text, text, jsonb, jsonb, text, text, text, jsonb) owner to postgres;
revoke all on function public.write_admin_audit_log(text, text, text, text, text, jsonb, jsonb, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.write_admin_audit_log(text, text, text, text, text, jsonb, jsonb, text, text, text, jsonb) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Central First-Party Product Analytics Events & Daily Rollups
-- -----------------------------------------------------------------------------
alter table public.analytics_events
  add column if not exists schema_version integer not null default 1,
  add column if not exists session_id text,
  add column if not exists environment text not null default 'staging',
  add column if not exists app_name text not null default 'web',
  add column if not exists source text not null default 'server',
  add column if not exists feature_area text not null default 'navigation',
  add column if not exists traffic_class text not null default 'real_student',
  add column if not exists institution_id uuid references public.institutions(id) on delete set null,
  add column if not exists department_id uuid references public.departments(id) on delete set null,
  add column if not exists programme_id uuid references public.programmes(id) on delete set null,
  add column if not exists academic_level text,
  add column if not exists semester text,
  add column if not exists correlation_id text;

alter table public.analytics_events
  drop constraint if exists chk_analytics_events_env;
alter table public.analytics_events
  add constraint chk_analytics_events_env
    check (environment in ('local', 'staging', 'production'));

alter table public.analytics_events
  drop constraint if exists chk_analytics_events_app;
alter table public.analytics_events
  add constraint chk_analytics_events_app
    check (app_name in ('web', 'admin', 'api'));

alter table public.analytics_events
  drop constraint if exists chk_analytics_events_source;
alter table public.analytics_events
  add constraint chk_analytics_events_source
    check (source in ('client', 'server'));

alter table public.analytics_events
  drop constraint if exists chk_analytics_events_traffic_class;
alter table public.analytics_events
  add constraint chk_analytics_events_traffic_class
    check (traffic_class in ('real_student', 'staging_fixture', 'admin', 'internal_test'));

create index if not exists idx_analytics_events_env_traffic_time
  on public.analytics_events (environment, traffic_class, created_at desc);

create index if not exists idx_analytics_events_env_event_time
  on public.analytics_events (environment, traffic_class, event_name, created_at desc);

create index if not exists idx_analytics_events_user_time
  on public.analytics_events (user_id, created_at desc)
  where user_id is not null;

create index if not exists idx_analytics_events_feature_time
  on public.analytics_events (environment, traffic_class, feature_area, created_at desc);

-- Allow admins with analytics.read to inspect analytics_events under RLS
drop policy if exists "analytics_events_admin_select" on public.analytics_events;
create policy "analytics_events_admin_select" on public.analytics_events
  for select to authenticated
  using (
    private.has_admin_permission('analytics.read')
    or private.is_platform_owner()
  );

-- Controlled idempotent ingestion RPC supporting both authenticated and anonymous pre-auth events
create or replace function public.ingest_analytics_event(
  p_event_id uuid,
  p_event_name text,
  p_schema_version integer default 1,
  p_anonymous_id text default null,
  p_session_id text default null,
  p_environment text default 'staging',
  p_app_name text default 'web',
  p_source text default 'client',
  p_feature_area text default 'navigation',
  p_properties jsonb default '{}'::jsonb,
  p_correlation_id text default null,
  p_created_at timestamptz default now()
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_traffic_class text := 'real_student';
  v_inst_id uuid := null;
  v_dept_id uuid := null;
  v_prog_id uuid := null;
  v_level text := null;
  v_sem text := null;
  v_is_admin boolean := false;
begin
  if p_event_id is null or coalesce(pg_catalog.btrim(p_event_name), '') = '' then
    return false;
  end if;

  if v_uid is not null then
    select * into v_profile from public.profiles p where p.id = v_uid limit 1;
    if found then
      -- Respect NDPA analytics consent for client-side behavioural events
      if p_source = 'client' and v_profile.ndpa_analytics_consent = false then
        return false;
      end if;

      v_inst_id := v_profile.institution_id;
      v_dept_id := v_profile.department_id;
      v_prog_id := v_profile.programme_id;
      v_level := v_profile.academic_level;
      v_sem := v_profile.active_semester::text;

      select exists (
        select 1 from public.admin_role_assignments ara
        where ara.user_id = v_uid and ara.is_active = true
      ) into v_is_admin;

      if v_profile.role = 'owner'::public.user_role or v_is_admin or p_app_name = 'admin' then
        v_traffic_class := 'admin';
      elsif v_profile.is_test_account = true then
        v_traffic_class := 'staging_fixture';
      else
        v_traffic_class := 'real_student';
      end if;
    end if;
  elsif p_app_name = 'admin' then
    v_traffic_class := 'admin';
  end if;

  insert into public.analytics_events (
    event_id,
    user_id,
    anonymous_id,
    session_id,
    event_name,
    schema_version,
    environment,
    app_name,
    source,
    feature_area,
    traffic_class,
    institution_id,
    department_id,
    programme_id,
    academic_level,
    semester,
    correlation_id,
    properties,
    created_at
  )
  values (
    p_event_id,
    v_uid,
    case when v_uid is null then nullif(pg_catalog.btrim(coalesce(p_anonymous_id, '')), '') else nullif(pg_catalog.btrim(coalesce(p_anonymous_id, '')), '') end,
    nullif(pg_catalog.btrim(coalesce(p_session_id, '')), ''),
    pg_catalog.btrim(p_event_name),
    coalesce(p_schema_version, 1),
    case when p_environment in ('local', 'staging', 'production') then p_environment else 'staging' end,
    case when p_app_name in ('web', 'admin', 'api') then p_app_name else 'web' end,
    case when p_source in ('client', 'server') then p_source else 'client' end,
    coalesce(nullif(pg_catalog.btrim(p_feature_area), ''), 'navigation'),
    v_traffic_class,
    v_inst_id,
    v_dept_id,
    v_prog_id,
    v_level,
    v_sem,
    nullif(pg_catalog.btrim(coalesce(p_correlation_id, '')), ''),
    coalesce(p_properties, '{}'::jsonb),
    coalesce(p_created_at, pg_catalog.now())
  )
  on conflict (event_id) do nothing;

  return true;
end;
$$;
alter function public.ingest_analytics_event(uuid, text, integer, text, text, text, text, text, text, jsonb, text, timestamptz) owner to postgres;
revoke all on function public.ingest_analytics_event(uuid, text, integer, text, text, text, text, text, text, jsonb, text, timestamptz) from public, anon, authenticated;
grant execute on function public.ingest_analytics_event(uuid, text, integer, text, text, text, text, text, text, jsonb, text, timestamptz) to anon, authenticated, service_role;

-- Pre-aggregated daily analytics rollups (zero PII, fast dashboard/trend queries)
create table if not exists public.analytics_daily_rollups (
  rollup_date_wat date not null,
  environment text not null check (environment in ('local', 'staging', 'production')),
  traffic_class text not null check (traffic_class in ('real_student', 'staging_fixture', 'admin', 'internal_test')),
  event_name text not null,
  feature_area text not null,
  event_count integer not null default 0,
  unique_actors integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (rollup_date_wat, environment, traffic_class, event_name)
);

create index if not exists idx_analytics_daily_rollups_env_date
  on public.analytics_daily_rollups (environment, traffic_class, rollup_date_wat desc);

alter table public.analytics_daily_rollups enable row level security;
revoke all on table public.analytics_daily_rollups from public, anon, authenticated;
grant select on table public.analytics_daily_rollups to authenticated;

drop policy if exists "analytics_daily_rollups_admin_select" on public.analytics_daily_rollups;
create policy "analytics_daily_rollups_admin_select" on public.analytics_daily_rollups
  for select to authenticated
  using (
    private.has_admin_permission('analytics.read')
    or private.is_platform_owner()
  );

create or replace function public.refresh_analytics_daily_rollups(
  p_since_date date default ((now() at time zone 'Africa/Lagos')::date - 7)
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows integer := 0;
begin
  if current_user not in ('postgres', 'supabase_admin', 'service_role')
     and not private.has_admin_permission('analytics.read')
     and not private.is_platform_owner()
  then
    raise exception 'Analytics permission required' using errcode = '42501';
  end if;

  insert into public.analytics_daily_rollups (
    rollup_date_wat,
    environment,
    traffic_class,
    event_name,
    feature_area,
    event_count,
    unique_actors,
    updated_at
  )
  select
    (ae.created_at at time zone 'Africa/Lagos')::date as rollup_date_wat,
    ae.environment,
    ae.traffic_class,
    ae.event_name,
    max(ae.feature_area) as feature_area,
    count(*)::integer as event_count,
    count(distinct coalesce(ae.user_id::text, ae.anonymous_id))::integer as unique_actors,
    pg_catalog.now()
  from public.analytics_events ae
  where (ae.created_at at time zone 'Africa/Lagos')::date >= p_since_date
  group by 1, 2, 3, 4
  on conflict (rollup_date_wat, environment, traffic_class, event_name)
  do update set
    feature_area = excluded.feature_area,
    event_count = excluded.event_count,
    unique_actors = excluded.unique_actors,
    updated_at = excluded.updated_at;

  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;
alter function public.refresh_analytics_daily_rollups(date) owner to postgres;
revoke all on function public.refresh_analytics_daily_rollups(date) from public, anon, authenticated;
grant execute on function public.refresh_analytics_daily_rollups(date) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. Operational Telemetry Table (Strictly Separate from Product Analytics)
-- -----------------------------------------------------------------------------
create table if not exists public.operational_telemetry_events (
  id uuid primary key default gen_random_uuid(),
  environment text not null default 'staging' check (environment in ('local', 'staging', 'production')),
  app_name text not null default 'api' check (app_name in ('web', 'admin', 'api')),
  event_kind text not null check (event_kind in (
    'api_request',
    'api_error',
    'frontend_error',
    'auth_failure',
    'db_error',
    'storage_error',
    'rate_limit',
    'upload_failure',
    'offline_save_failure',
    'quiz_failure',
    'matching_failure'
  )),
  route_pattern text,
  http_method text,
  status_code integer,
  error_code text,
  feature_area text,
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  app_version text,
  deployment_version text,
  correlation_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_ops_telemetry_env_time
  on public.operational_telemetry_events (environment, created_at desc);

create index if not exists idx_ops_telemetry_env_kind_time
  on public.operational_telemetry_events (environment, event_kind, created_at desc);

create index if not exists idx_ops_telemetry_correlation
  on public.operational_telemetry_events (correlation_id)
  where correlation_id is not null;

alter table public.operational_telemetry_events enable row level security;
revoke all on table public.operational_telemetry_events from public, anon, authenticated;
grant select on table public.operational_telemetry_events to authenticated;

drop policy if exists "ops_telemetry_admin_select" on public.operational_telemetry_events;
create policy "ops_telemetry_admin_select" on public.operational_telemetry_events
  for select to authenticated
  using (
    private.has_admin_permission('operations.read')
    or private.is_platform_owner()
  );

create or replace function public.ingest_operational_telemetry(
  p_environment text default 'staging',
  p_app_name text default 'api',
  p_event_kind text default 'api_error',
  p_route_pattern text default null,
  p_http_method text default null,
  p_status_code integer default null,
  p_error_code text default null,
  p_feature_area text default null,
  p_duration_ms integer default null,
  p_app_version text default null,
  p_deployment_version text default null,
  p_correlation_id text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.operational_telemetry_events (
    environment,
    app_name,
    event_kind,
    route_pattern,
    http_method,
    status_code,
    error_code,
    feature_area,
    duration_ms,
    app_version,
    deployment_version,
    correlation_id,
    metadata
  )
  values (
    case when p_environment in ('local', 'staging', 'production') then p_environment else 'staging' end,
    case when p_app_name in ('web', 'admin', 'api') then p_app_name else 'api' end,
    p_event_kind,
    nullif(pg_catalog.btrim(coalesce(p_route_pattern, '')), ''),
    nullif(pg_catalog.btrim(coalesce(p_http_method, '')), ''),
    p_status_code,
    nullif(pg_catalog.btrim(coalesce(p_error_code, '')), ''),
    nullif(pg_catalog.btrim(coalesce(p_feature_area, '')), ''),
    case when p_duration_ms is not null and p_duration_ms >= 0 then p_duration_ms else null end,
    nullif(pg_catalog.btrim(coalesce(p_app_version, '')), ''),
    nullif(pg_catalog.btrim(coalesce(p_deployment_version, '')), ''),
    nullif(pg_catalog.btrim(coalesce(p_correlation_id, '')), ''),
    coalesce(p_metadata, '{}'::jsonb)
  )
  returning id into v_id;

  return v_id;
end;
$$;
alter function public.ingest_operational_telemetry(text, text, text, text, text, integer, text, text, integer, text, text, text, jsonb) owner to postgres;
revoke all on function public.ingest_operational_telemetry(text, text, text, text, text, integer, text, text, integer, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_operational_telemetry(text, text, text, text, text, integer, text, text, integer, text, text, text, jsonb) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6. Strictly Permission-Gated Admin Aggregate Read RPCs (Zero Private Content)
-- -----------------------------------------------------------------------------
create or replace function public.admin_get_platform_snapshot(
  p_days integer default 30,
  p_include_fixtures boolean default false,
  p_environment text default 'staging'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer := greatest(1, least(coalesce(p_days, 30), 365));
  v_since timestamptz := pg_catalog.now() - make_interval(days => v_days);
  v_env text := case when p_environment in ('local', 'staging', 'production') then p_environment else 'staging' end;
  v_total_accounts bigint;
  v_new_registrations bigint;
  v_completed_onboarding bigint;
  v_incomplete_onboarding bigint;
  v_skipped_courses bigint;
  v_confirmed_courses_users bigint;
  v_suspended_accounts bigint;
  v_dau bigint;
  v_wau bigint;
  v_mau bigint;
  v_returning_users bigint;
  v_course_confirmations bigint;
  v_study_sessions_count bigint;
  v_study_hours numeric;
  v_quiz_attempts_count bigint;
  v_material_views_count bigint;
  v_active_pods_count bigint;
  v_pod_members_count bigint;
  v_partner_requests_count bigint;
  v_partner_matches_count bigint;
  v_messages_sent_count bigint;
  v_pending_proposals bigint;
  v_open_discrepancies bigint;
  v_open_material_reports bigint;
  v_flagged_quiz_questions bigint;
  v_failed_requests_24h bigint;
  v_rate_limits_24h bigint;
  v_frontend_errors_24h bigint;
begin
  if not private.has_admin_permission('analytics.read') and not private.is_platform_owner() then
    raise exception 'ANALYTICS_PERMISSION_REQUIRED' using errcode = '42501';
  end if;

  -- Student account funnel & onboarding counts (excludes admins; excludes fixtures unless toggled)
  select
    count(*),
    count(*) filter (where p.created_at >= v_since),
    count(*) filter (where p.onboarding_completed_steps >= greatest(p.onboarding_total_steps, 6)),
    count(*) filter (where p.onboarding_completed_steps < greatest(p.onboarding_total_steps, 6)),
    count(*) filter (where p.course_selection_status = 'skipped'),
    count(*) filter (where p.course_selection_status = 'confirmed'),
    count(*) filter (where p.account_status = 'suspended')
  into
    v_total_accounts,
    v_new_registrations,
    v_completed_onboarding,
    v_incomplete_onboarding,
    v_skipped_courses,
    v_confirmed_courses_users,
    v_suspended_accounts
  from public.profiles p
  where p.role <> 'owner'::public.user_role
    and (p_include_fixtures or p.is_test_account = false);

  -- Meaningful active users (DAU/WAU/MAU) across analytics_events + core domain tables
  with meaningful_actors as (
    select ae.user_id, ae.created_at
    from public.analytics_events ae
    where ae.user_id is not null
      and ae.environment = v_env
      and (p_include_fixtures and ae.traffic_class in ('real_student', 'staging_fixture')
           or (not p_include_fixtures and ae.traffic_class = 'real_student'))
      and ae.created_at >= pg_catalog.now() - interval '30 days'
    union all
    select ss.user_id, ss.created_at
    from public.study_sessions ss
    join public.profiles p on p.id = ss.user_id
    where ss.created_at >= pg_catalog.now() - interval '30 days'
      and p.role <> 'owner'::public.user_role
      and (p_include_fixtures or p.is_test_account = false)
    union all
    select qa.user_id, qa.started_at as created_at
    from public.quiz_attempts qa
    join public.profiles p on p.id = qa.user_id
    where qa.started_at >= pg_catalog.now() - interval '30 days'
      and p.role <> 'owner'::public.user_role
      and (p_include_fixtures or p.is_test_account = false)
    union all
    select cm.sender_id as user_id, cm.created_at
    from public.chat_messages cm
    join public.profiles p on p.id = cm.sender_id
    where cm.created_at >= pg_catalog.now() - interval '30 days'
      and p.role <> 'owner'::public.user_role
      and (p_include_fixtures or p.is_test_account = false)
  )
  select
    count(distinct ma.user_id) filter (where ma.created_at >= pg_catalog.now() - interval '1 day'),
    count(distinct ma.user_id) filter (where ma.created_at >= pg_catalog.now() - interval '7 days'),
    count(distinct ma.user_id),
    count(distinct ma.user_id) filter (
      where ma.created_at >= v_since
        and exists (
          select 1 from public.profiles p
          where p.id = ma.user_id
            and p.created_at < v_since
        )
    )
  into v_dau, v_wau, v_mau, v_returning_users
  from meaningful_actors ma;

  -- Domain activity counts (strictly aggregate counts; zero message or note bodies)
  select count(*) into v_course_confirmations
  from public.course_offering_confirmations coc
  join public.profiles p on p.id = coc.user_id
  where coc.confirmed_at >= v_since
    and p.role <> 'owner'::public.user_role
    and (p_include_fixtures or p.is_test_account = false);

  select count(*), coalesce(round(sum(ss.duration_seconds)::numeric / 3600.0, 2), 0)
  into v_study_sessions_count, v_study_hours
  from public.study_sessions ss
  join public.profiles p on p.id = ss.user_id
  where ss.created_at >= v_since
    and p.role <> 'owner'::public.user_role
    and (p_include_fixtures or p.is_test_account = false);

  select count(*) into v_quiz_attempts_count
  from public.quiz_attempts qa
  join public.profiles p on p.id = qa.user_id
  where qa.started_at >= v_since
    and p.role <> 'owner'::public.user_role
    and (p_include_fixtures or p.is_test_account = false);

  select count(*) into v_material_views_count
  from public.analytics_events ae
  where ae.environment = v_env
    and ae.created_at >= v_since
    and ae.event_name in ('material_detail_opened', 'material_reading_started', 'material_reading_milestone')
    and (p_include_fixtures and ae.traffic_class in ('real_student', 'staging_fixture')
         or (not p_include_fixtures and ae.traffic_class = 'real_student'));

  select count(*) into v_active_pods_count from public.course_pods where status = 'active';
  select count(*) into v_pod_members_count
  from public.course_pod_members cpm
  join public.profiles p on p.id = cpm.user_id
  where p.role <> 'owner'::public.user_role
    and (p_include_fixtures or p.is_test_account = false);

  select
    count(*),
    count(*) filter (where pmr.status = 'accepted')
  into v_partner_requests_count, v_partner_matches_count
  from public.partner_match_requests pmr
  join public.profiles p on p.id = pmr.requester_id
  where pmr.created_at >= v_since
    and p.role <> 'owner'::public.user_role
    and (p_include_fixtures or p.is_test_account = false);

  select count(*) into v_messages_sent_count
  from public.chat_messages cm
  join public.profiles p on p.id = cm.sender_id
  where cm.created_at >= v_since
    and p.role <> 'owner'::public.user_role
    and (p_include_fixtures or p.is_test_account = false);

  -- Operational & moderation queues
  select count(*) into v_pending_proposals
  from public.course_offerings co
  where co.verification_status = 'student_proposed';

  select count(*) into v_open_discrepancies
  from public.course_change_signals ccs
  where ccs.status = 'open';

  select count(*) into v_open_material_reports
  from public.material_reports mr
  where mr.status in ('received', 'in_review');

  select count(distinct qqf.question_id) into v_flagged_quiz_questions
  from public.quiz_question_flags qqf;

  select
    count(*) filter (where ote.event_kind in ('api_error', 'db_error', 'storage_error', 'auth_failure')),
    count(*) filter (where ote.event_kind = 'rate_limit'),
    count(*) filter (where ote.event_kind = 'frontend_error')
  into v_failed_requests_24h, v_rate_limits_24h, v_frontend_errors_24h
  from public.operational_telemetry_events ote
  where ote.environment = v_env
    and ote.created_at >= pg_catalog.now() - interval '24 hours';

  return jsonb_build_object(
    'windowDays', v_days,
    'environment', v_env,
    'includeFixtures', p_include_fixtures,
    'platform', jsonb_build_object(
      'totalAccounts', v_total_accounts,
      'newRegistrations', v_new_registrations,
      'completedOnboarding', v_completed_onboarding,
      'incompleteOnboarding', v_incomplete_onboarding,
      'skippedCourseSelection', v_skipped_courses,
      'confirmedCourseSelection', v_confirmed_courses_users,
      'suspendedAccounts', v_suspended_accounts,
      'dau', v_dau,
      'wau', v_wau,
      'mau', v_mau,
      'returningUsers', v_returning_users,
      'newUsersInWindow', v_new_registrations
    ),
    'activity', jsonb_build_object(
      'courseConfirmations', v_course_confirmations,
      'studySessions', v_study_sessions_count,
      'studyHours', v_study_hours,
      'quizAttempts', v_quiz_attempts_count,
      'materialViews', v_material_views_count,
      'activePods', v_active_pods_count,
      'podMemberships', v_pod_members_count,
      'partnerRequests', v_partner_requests_count,
      'partnerMatches', v_partner_matches_count,
      'messagesSentCount', v_messages_sent_count
    ),
    'operations', jsonb_build_object(
      'pendingCourseProposals', v_pending_proposals,
      'openCourseDiscrepancies', v_open_discrepancies,
      'openMaterialReports', v_open_material_reports,
      'flaggedQuizQuestions', v_flagged_quiz_questions,
      'failedRequests24h', v_failed_requests_24h,
      'rateLimitEvents24h', v_rate_limits_24h,
      'frontendErrors24h', v_frontend_errors_24h,
      'suspendedAccounts', v_suspended_accounts
    )
  );
end;
$$;
alter function public.admin_get_platform_snapshot(integer, boolean, text) owner to postgres;
revoke all on function public.admin_get_platform_snapshot(integer, boolean, text) from public, anon, authenticated;
grant execute on function public.admin_get_platform_snapshot(integer, boolean, text) to authenticated, service_role;

-- Admin roles list RPC (requires roles.manage; returns email & role details safely)
create or replace function public.admin_list_role_assignments()
returns table (
  id uuid,
  user_id uuid,
  full_name text,
  email text,
  role_key text,
  permissions text[],
  is_active boolean,
  granted_by uuid,
  granted_at timestamptz,
  revoked_at timestamptz,
  revoke_reason text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_admin_permission('roles.manage') and not private.is_platform_owner() then
    raise exception 'ROLES_MANAGE_PERMISSION_REQUIRED' using errcode = '42501';
  end if;

  return query
  select
    ara.id,
    ara.user_id,
    p.full_name,
    u.email::text,
    ara.role_key,
    ara.permissions,
    ara.is_active,
    ara.granted_by,
    ara.granted_at,
    ara.revoked_at,
    ara.revoke_reason
  from public.admin_role_assignments ara
  join public.profiles p on p.id = ara.user_id
  left join auth.users u on u.id = ara.user_id
  order by ara.is_active desc, ara.granted_at desc;
end;
$$;
alter function public.admin_list_role_assignments() owner to postgres;
revoke all on function public.admin_list_role_assignments() from public, anon, authenticated;
grant execute on function public.admin_list_role_assignments() to authenticated, service_role;

-- Admin role grant RPC (by target email or user_id; blocks self-escalation & writes immutable audit log)
create or replace function public.admin_grant_role(
  p_target_email text,
  p_role_key text,
  p_permissions text[],
  p_reason text,
  p_environment text default 'staging',
  p_correlation_id text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_target_uid uuid;
  v_assignment_id uuid;
begin
  if not private.has_admin_permission('roles.manage') and not private.is_platform_owner() then
    raise exception 'ROLES_MANAGE_PERMISSION_REQUIRED' using errcode = '42501';
  end if;

  if p_role_key not in ('course_rep', 'moderator', 'admin', 'super_admin') then
    raise exception 'INVALID_ROLE_KEY' using errcode = '22023';
  end if;

  if p_role_key = 'super_admin' and not private.is_platform_owner() then
    raise exception 'ONLY_OWNER_CAN_GRANT_SUPER_ADMIN' using errcode = '42501';
  end if;

  if pg_catalog.char_length(pg_catalog.btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;

  select u.id into v_target_uid
  from auth.users u
  where lower(u.email) = lower(pg_catalog.btrim(p_target_email))
  limit 1;

  if v_target_uid is null then
    raise exception 'TARGET_USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_target_uid = v_actor and not private.is_platform_owner() then
    raise exception 'CANNOT_SELF_ASSIGN_ROLE' using errcode = '42501';
  end if;

  insert into public.admin_role_assignments (
    user_id,
    role_key,
    permissions,
    is_active,
    granted_by
  )
  values (
    v_target_uid,
    p_role_key,
    coalesce(p_permissions, '{}'::text[]),
    true,
    v_actor
  )
  on conflict (user_id, role_key) where is_active = true
  do update set
    permissions = excluded.permissions,
    updated_at = pg_catalog.now()
  returning id into v_assignment_id;

  perform public.write_admin_audit_log(
    'admin_role_granted',
    'admin_role_assignments',
    v_assignment_id::text,
    case when private.is_platform_owner() then 'owner' else 'super_admin' end,
    p_environment,
    null,
    jsonb_build_object('targetUserId', v_target_uid, 'roleKey', p_role_key, 'permissions', p_permissions),
    pg_catalog.btrim(p_reason),
    'success',
    p_correlation_id,
    '{}'::jsonb
  );

  return v_assignment_id;
end;
$$;
alter function public.admin_grant_role(text, text, text[], text, text, text) owner to postgres;
revoke all on function public.admin_grant_role(text, text, text[], text, text, text) from public, anon, authenticated;
grant execute on function public.admin_grant_role(text, text, text[], text, text, text) to authenticated, service_role;

-- Admin role revocation RPC (writes immutable audit log)
create or replace function public.admin_revoke_role(
  p_assignment_id uuid,
  p_reason text,
  p_environment text default 'staging',
  p_correlation_id text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_row public.admin_role_assignments%rowtype;
begin
  if not private.has_admin_permission('roles.manage') and not private.is_platform_owner() then
    raise exception 'ROLES_MANAGE_PERMISSION_REQUIRED' using errcode = '42501';
  end if;

  if pg_catalog.char_length(pg_catalog.btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;

  select * into v_row from public.admin_role_assignments where id = p_assignment_id limit 1;
  if not found then
    raise exception 'ROLE_ASSIGNMENT_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_row.role_key = 'super_admin' and not private.is_platform_owner() then
    raise exception 'ONLY_OWNER_CAN_REVOKE_SUPER_ADMIN' using errcode = '42501';
  end if;

  update public.admin_role_assignments
  set
    is_active = false,
    revoked_by = v_actor,
    revoked_at = pg_catalog.now(),
    revoke_reason = pg_catalog.btrim(p_reason),
    updated_at = pg_catalog.now()
  where id = p_assignment_id;

  perform public.write_admin_audit_log(
    'admin_role_revoked',
    'admin_role_assignments',
    p_assignment_id::text,
    case when private.is_platform_owner() then 'owner' else 'super_admin' end,
    p_environment,
    jsonb_build_object('targetUserId', v_row.user_id, 'roleKey', v_row.role_key, 'isActive', true),
    jsonb_build_object('targetUserId', v_row.user_id, 'roleKey', v_row.role_key, 'isActive', false),
    pg_catalog.btrim(p_reason),
    'success',
    p_correlation_id,
    '{}'::jsonb
  );

  return true;
end;
$$;
alter function public.admin_revoke_role(uuid, text, text, text) owner to postgres;
revoke all on function public.admin_revoke_role(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_revoke_role(uuid, text, text, text) to authenticated, service_role;

commit;

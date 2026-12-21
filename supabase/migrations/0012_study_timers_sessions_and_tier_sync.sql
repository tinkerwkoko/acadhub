-- =============================================================================
-- 0012_study_timers_sessions_and_tier_sync.sql
-- Module 2: Persistent Study Timers, Study Sessions, Analytics Indexes,
-- and Authoritative Backend Study-Tier Synchronization.
--
-- Builds directly on existing `public.course_timers` (with trg_max_five_course_timers
-- & RLS policy `course_timers_own`) and `public.study_sessions` (with RLS policy
-- `study_sessions_own`) from migrations 0002 & 0005.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Extend public.course_timers for Persistent Cross-Device Timer State
-- -----------------------------------------------------------------------------
alter table public.course_timers
  add column if not exists course_offering_id uuid references public.course_offerings(id) on delete set null,
  add column if not exists name text,
  add column if not exists status text not null default 'idle',
  add column if not exists accumulated_seconds integer not null default 0,
  add column if not exists started_at timestamptz,
  add column if not exists paused_at timestamptz,
  add column if not exists completed_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_course_timers_name_len'
      and conrelid = 'public.course_timers'::regclass
  ) then
    alter table public.course_timers
      add constraint chk_course_timers_name_len
      check (name is null or char_length(btrim(name)) between 1 and 80);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_course_timers_status'
      and conrelid = 'public.course_timers'::regclass
  ) then
    alter table public.course_timers
      add constraint chk_course_timers_status
      check (status in ('idle', 'running', 'paused', 'completed'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_course_timers_accumulated_seconds'
      and conrelid = 'public.course_timers'::regclass
  ) then
    alter table public.course_timers
      add constraint chk_course_timers_accumulated_seconds
      check (accumulated_seconds >= 0 and accumulated_seconds <= 86400);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_course_timers_running_started_at'
      and conrelid = 'public.course_timers'::regclass
  ) then
    alter table public.course_timers
      add constraint chk_course_timers_running_started_at
      check (
        (status = 'running' and started_at is not null)
        or (status <> 'running' and started_at is null)
      );
  end if;
end $$;

-- Enforce at most ONE actively running course timer per student at the DB layer
create unique index if not exists uq_course_timers_single_running_per_user
  on public.course_timers (user_id)
  where status = 'running';

create index if not exists idx_course_timers_user_created
  on public.course_timers (user_id, created_at asc);

-- -----------------------------------------------------------------------------
-- 2. Extend public.study_sessions for Timer Provenance, Idempotency & Analytics
-- -----------------------------------------------------------------------------
alter table public.study_sessions
  add column if not exists course_offering_id uuid references public.course_offerings(id) on delete set null,
  add column if not exists course_title text,
  add column if not exists timer_id uuid references public.course_timers(id) on delete set null,
  add column if not exists status text not null default 'completed',
  add column if not exists idempotency_key text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_study_sessions_status'
      and conrelid = 'public.study_sessions'::regclass
  ) then
    alter table public.study_sessions
      add constraint chk_study_sessions_status
      check (status in ('completed'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_study_sessions_idempotency_key_len'
      and conrelid = 'public.study_sessions'::regclass
  ) then
    alter table public.study_sessions
      add constraint chk_study_sessions_idempotency_key_len
      check (idempotency_key is null or char_length(btrim(idempotency_key)) between 8 and 120);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_study_sessions_time_order'
      and conrelid = 'public.study_sessions'::regclass
  ) then
    alter table public.study_sessions
      add constraint chk_study_sessions_time_order
      check (ended_at is null or ended_at >= started_at);
  end if;
end $$;

-- Idempotency index prevents duplicate session submissions / double-completion inflation
create unique index if not exists uq_study_sessions_user_idempotency
  on public.study_sessions (user_id, idempotency_key)
  where idempotency_key is not null;

-- Analytics and paginated history indexes
create index if not exists idx_study_sessions_user_course_date
  on public.study_sessions (user_id, course_code, study_date_wat desc);

create index if not exists idx_study_sessions_user_ended
  on public.study_sessions (user_id, ended_at desc nulls last, created_at desc);

-- Confirm least-privilege grants remain explicit for authenticated role
revoke all on table public.course_timers from public, anon;
grant select, insert, update, delete on table public.course_timers to authenticated;
grant all on table public.course_timers to service_role;

revoke all on table public.study_sessions from public, anon;
grant select, insert, update, delete on table public.study_sessions to authenticated;
grant all on table public.study_sessions to service_role;

-- -----------------------------------------------------------------------------
-- 3. Authoritative Backend Study-Tier Sync (SECURITY DEFINER, auth.uid()-scoped)
--    Computes the caller's study_tier strictly from persisted public.study_sessions
--    and public.profiles.created_at using Africa/Lagos (WAT) day boundaries and the
--    codified @acadhub/shared thresholds:
--      - Qualifying study day: >= 20 minutes (1200 seconds) total study time in WAT
--      - Rolling 4-week window: last 28 WAT calendar days (today_wat - 27 .. today_wat)
--      - account_age_days < 14  -> 'New'
--      - qualifying_days >= 12  -> 'Gold'
--      - qualifying_days >= 8   -> 'Silver'
--      - otherwise              -> 'Bronze'
--
--    Because trg_prevent_profile_privilege_escalation blocks direct authenticated
--    writes to profiles.study_tier, this SECURITY DEFINER function (owned by postgres)
--    is the sole sanctioned write path for authenticated requests.
-- -----------------------------------------------------------------------------
create or replace function public.sync_my_study_tier()
returns table (
  study_tier public.study_tier,
  account_age_days integer,
  rolling_four_week_qualifying_days integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_created_at timestamptz;
  v_today_wat date := (pg_catalog.now() at time zone 'Africa/Lagos')::date;
  v_account_age integer;
  v_qualifying_days integer;
  v_computed_tier public.study_tier;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select p.created_at
    into v_created_at
  from public.profiles p
  where p.id = v_uid;

  if v_created_at is null then
    raise exception 'Student profile not found' using errcode = 'P0002';
  end if;

  v_account_age := greatest(
    0,
    (v_today_wat - (v_created_at at time zone 'Africa/Lagos')::date)::integer
  );

  select count(*)::integer
    into v_qualifying_days
  from (
    select s.study_date_wat
    from public.study_sessions s
    where s.user_id = v_uid
      and s.status = 'completed'
      and s.study_date_wat >= (v_today_wat - 27)
      and s.study_date_wat <= v_today_wat
    group by s.study_date_wat
    having sum(s.duration_seconds) >= 1200
  ) qualified_days;

  if v_account_age < 14 then
    v_computed_tier := 'New'::public.study_tier;
  elsif v_qualifying_days >= 12 then
    v_computed_tier := 'Gold'::public.study_tier;
  elsif v_qualifying_days >= 8 then
    v_computed_tier := 'Silver'::public.study_tier;
  else
    v_computed_tier := 'Bronze'::public.study_tier;
  end if;

  update public.profiles
  set study_tier = v_computed_tier
  where id = v_uid
    and public.profiles.study_tier is distinct from v_computed_tier;

  return query
  select v_computed_tier, v_account_age, v_qualifying_days;
end;
$$;

alter function public.sync_my_study_tier() owner to postgres;
revoke all on function public.sync_my_study_tier() from public, anon;
grant execute on function public.sync_my_study_tier() to authenticated, service_role;

commit;

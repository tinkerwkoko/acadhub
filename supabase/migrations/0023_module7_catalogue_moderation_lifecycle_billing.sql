-- =============================================================================
-- AcadHub Migration 0023: Module 7 Slice 2
--   - Material Contributions & Quarantine Moderation Workflow
--   - Unified Content Reporting & Moderation Queue
--   - Post-Pilot Provider-Neutral Subscriptions & Rewards Ledger Foundation
--   - Permission-Gated Admin RPCs for Catalogue Quality, Moderation,
--     Account Lifecycle & Billing Foundation (all audited immutably)
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Material Contributions (Quarantine -> Review -> Published Course Bank)
-- -----------------------------------------------------------------------------
create table if not exists public.material_contributions (
  id uuid primary key default gen_random_uuid(),
  submitted_by uuid not null references public.profiles(id) on delete cascade,
  canonical_course_id uuid not null references public.canonical_courses(id) on delete cascade,
  course_offering_id uuid references public.course_offerings(id) on delete set null,
  topic_id uuid references public.course_topics(id) on delete set null,
  title text not null,
  kind public.material_kind not null,
  academic_session text,
  source_description text,
  r2_quarantine_key text not null,
  mime_type text not null,
  file_size_bytes bigint not null check (file_size_bytes > 0 and file_size_bytes <= 52428800),
  file_sha256 text not null,
  status text not null default 'pending_review' check (
    status in ('pending_review', 'correction_requested', 'approved_published', 'rejected', 'withdrawn')
  ),
  reviewer_id uuid references public.profiles(id) on delete set null,
  review_feedback text,
  reviewed_at timestamptz,
  published_material_id uuid references public.course_materials(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_material_contributions_status_created
  on public.material_contributions (status, created_at desc);
create index if not exists idx_material_contributions_submitter
  on public.material_contributions (submitted_by, created_at desc);
create index if not exists idx_material_contributions_sha256
  on public.material_contributions (file_sha256);

alter table public.material_contributions enable row level security;
revoke all on table public.material_contributions from public, anon, authenticated;
grant select, insert on table public.material_contributions to authenticated;

drop policy if exists "contributions_select_own_or_mod" on public.material_contributions;
create policy "contributions_select_own_or_mod" on public.material_contributions
  for select to authenticated
  using (
    auth.uid() = submitted_by
    or private.has_admin_permission('contributions.review')
    or private.is_platform_owner()
  );

drop policy if exists "contributions_insert_own" on public.material_contributions;
create policy "contributions_insert_own" on public.material_contributions
  for insert to authenticated
  with check (
    auth.uid() = submitted_by
    and status = 'pending_review'
    and published_material_id is null
  );

-- -----------------------------------------------------------------------------
-- 2. Unified Content Reports & Moderation Queue
-- -----------------------------------------------------------------------------
create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles(id) on delete set null,
  target_type text not null check (
    target_type in (
      'pod_message',
      'partner_message',
      'pod_material',
      'course_material',
      'student_contribution',
      'quiz_question',
      'other'
    )
  ),
  target_id text not null,
  reason text not null,
  details text,
  status text not null default 'received' check (
    status in ('received', 'in_review', 'resolved', 'dismissed', 'appealed')
  ),
  assigned_moderator_id uuid references public.profiles(id) on delete set null,
  decision text,
  enforcement_action text not null default 'none' check (
    enforcement_action in ('none', 'warning', 'content_hidden', 'content_removed', 'account_suspended')
  ),
  moderator_notes text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_content_reports_status_created
  on public.content_reports (status, created_at desc);

alter table public.content_reports enable row level security;
revoke all on table public.content_reports from public, anon, authenticated;
grant select, insert on table public.content_reports to authenticated;

drop policy if exists "content_reports_select_own_or_mod" on public.content_reports;
create policy "content_reports_select_own_or_mod" on public.content_reports
  for select to authenticated
  using (
    auth.uid() = reporter_id
    or private.has_admin_permission('moderation.read')
    or private.is_platform_owner()
  );

drop policy if exists "content_reports_insert_own" on public.content_reports;
create policy "content_reports_insert_own" on public.content_reports
  for insert to authenticated
  with check (
    auth.uid() = reporter_id
    and status = 'received'
    and enforcement_action = 'none'
  );

-- -----------------------------------------------------------------------------
-- 3. Post-Pilot Provider-Neutral Subscriptions & Rewards Ledger Foundation
--    (Live payment collection remains INACTIVE by default)
-- -----------------------------------------------------------------------------
create table if not exists public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  plan_code text not null unique,
  display_name text not null,
  description text,
  billing_interval text not null check (billing_interval in ('monthly', 'semester', 'annual')),
  amount_minor integer not null default 0 check (amount_minor >= 0),
  currency text not null default 'NGN',
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.reward_definitions (
  id uuid primary key default gen_random_uuid(),
  reward_code text not null unique,
  display_name text not null,
  reward_type text not null check (reward_type in ('subscription_days', 'fee_credit', 'badge')),
  reward_value integer not null check (reward_value > 0),
  monthly_cap_per_user integer not null default 3 check (monthly_cap_per_user > 0),
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.contribution_reward_ledger (
  id uuid primary key default gen_random_uuid(),
  contribution_id uuid not null unique references public.material_contributions(id) on delete restrict,
  recipient_user_id uuid not null references public.profiles(id) on delete cascade,
  reviewer_user_id uuid references public.profiles(id) on delete set null,
  reward_type text not null check (reward_type in ('subscription_days', 'fee_credit', 'badge')),
  reward_value integer not null check (reward_value > 0),
  status text not null default 'granted' check (status in ('granted', 'revoked')),
  revoke_reason text,
  created_at timestamptz not null default now()
);

alter table public.subscription_plans enable row level security;
alter table public.reward_definitions enable row level security;
alter table public.contribution_reward_ledger enable row level security;

revoke all on table public.subscription_plans from public, anon, authenticated;
revoke all on table public.reward_definitions from public, anon, authenticated;
revoke all on table public.contribution_reward_ledger from public, anon, authenticated;
grant select on table public.subscription_plans to authenticated;
grant select on table public.reward_definitions to authenticated;
grant select on table public.contribution_reward_ledger to authenticated;

drop policy if exists "sub_plans_admin_select" on public.subscription_plans;
create policy "sub_plans_admin_select" on public.subscription_plans
  for select to authenticated
  using (private.has_admin_permission('subscriptions.read') or private.is_platform_owner());

drop policy if exists "reward_defs_admin_select" on public.reward_definitions;
create policy "reward_defs_admin_select" on public.reward_definitions
  for select to authenticated
  using (private.has_admin_permission('subscriptions.read') or private.is_platform_owner());

drop policy if exists "reward_ledger_own_or_admin" on public.contribution_reward_ledger;
create policy "reward_ledger_own_or_admin" on public.contribution_reward_ledger
  for select to authenticated
  using (
    auth.uid() = recipient_user_id
    or private.has_admin_permission('subscriptions.read')
    or private.is_platform_owner()
  );

-- Seed inactive provider-neutral plan definition (no fake revenue/transactions)
insert into public.subscription_plans (plan_code, display_name, description, billing_interval, amount_minor, currency, is_active)
values ('student_plus_monthly', 'Student Plus (Monthly)', 'Post-pilot optional plan (inactive during pilot).', 'monthly', 50000, 'NGN', false)
on conflict (plan_code) do nothing;

insert into public.reward_definitions (reward_code, display_name, reward_type, reward_value, monthly_cap_per_user, is_active)
values ('verified_contribution_7d', 'Verified Contribution Bonus', 'subscription_days', 7, 3, false)
on conflict (reward_code) do nothing;

-- -----------------------------------------------------------------------------
-- 4. Admin Catalogue Quality & Reconciliation RPCs
-- -----------------------------------------------------------------------------
create or replace function public.admin_get_catalogue_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_institutions jsonb;
  v_offerings jsonb;
  v_signals jsonb;
begin
  if not private.has_admin_permission('catalogue.read') and not private.is_platform_owner() then
    raise exception 'CATALOGUE_READ_PERMISSION_REQUIRED' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_institutions
  from (
    select
      i.id,
      i.slug,
      i.name,
      i.short_name,
      i.is_pilot_active,
      (select count(*)::int from public.departments d where d.institution_id = i.id) as department_count,
      (select count(*)::int from public.programmes p join public.departments d on d.id = p.department_id where d.institution_id = i.id) as programme_count
    from public.institutions i
    order by i.name asc
  ) t;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_offerings
  from (
    select
      co.id,
      co.course_code,
      co.title,
      co.academic_level,
      co.semester::text as semester,
      co.academic_session,
      co.units,
      co.verification_status,
      co.source_name,
      co.last_verified_at,
      p.slug as programme_slug,
      p.programme_type::text as programme_type,
      d.name as department_name,
      (select count(*)::int from public.course_offering_confirmations coc where coc.course_offering_id = co.id) as confirmation_count,
      (select count(*)::int from public.course_topics ct where ct.canonical_course_id = co.canonical_course_id) as topic_count
    from public.course_offerings co
    join public.programmes p on p.id = co.programme_id
    join public.departments d on d.id = p.department_id
    order by
      case when co.verification_status = 'student_proposed' then 0 else 1 end,
      co.academic_level asc,
      co.semester asc,
      co.course_code asc
    limit 200
  ) t;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_signals
  from (
    select
      ccs.id,
      ccs.course_offering_id,
      ccs.academic_session,
      ccs.signal_type,
      ccs.status,
      ccs.evidence_summary,
      ccs.created_at,
      co.course_code,
      co.title as course_title
    from public.course_change_signals ccs
    left join public.course_offerings co on co.id = ccs.course_offering_id
    order by
      case when ccs.status = 'open' then 0 else 1 end,
      ccs.created_at desc
    limit 100
  ) t;

  return jsonb_build_object(
    'institutions', v_institutions,
    'offerings', v_offerings,
    'signals', v_signals
  );
end;
$$;
alter function public.admin_get_catalogue_overview() owner to postgres;
revoke all on function public.admin_get_catalogue_overview() from public, anon, authenticated;
grant execute on function public.admin_get_catalogue_overview() to authenticated, service_role;

create or replace function public.admin_verify_course_offering(
  p_course_offering_id uuid,
  p_verification_status text,
  p_source_name text,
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
  v_off public.course_offerings%rowtype;
begin
  if not private.has_admin_permission('catalogue.verify') and not private.is_platform_owner() then
    raise exception 'CATALOGUE_VERIFY_PERMISSION_REQUIRED' using errcode = '42501';
  end if;

  if p_verification_status not in ('official', 'curated', 'student_proposed') then
    raise exception 'INVALID_VERIFICATION_STATUS' using errcode = '22023';
  end if;

  if pg_catalog.char_length(pg_catalog.btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;

  select * into v_off from public.course_offerings where id = p_course_offering_id limit 1;
  if not found then
    raise exception 'COURSE_OFFERING_NOT_FOUND' using errcode = 'P0002';
  end if;

  update public.course_offerings
  set
    verification_status = p_verification_status,
    source_name = coalesce(nullif(pg_catalog.btrim(p_source_name), ''), source_name),
    last_verified_at = case when p_verification_status in ('official', 'curated') then pg_catalog.now() else last_verified_at end,
    is_official_released = (p_verification_status = 'official')
  where id = p_course_offering_id;

  -- Preserve history snapshot idempotently
  insert into public.course_offering_history (
    canonical_course_id,
    programme_id,
    course_offering_id,
    academic_session,
    course_code,
    title,
    academic_level,
    semester,
    units,
    verification_status,
    source_name
  )
  values (
    v_off.canonical_course_id,
    v_off.programme_id,
    v_off.id,
    v_off.academic_session,
    v_off.course_code,
    v_off.title,
    v_off.academic_level,
    v_off.semester,
    v_off.units,
    p_verification_status,
    coalesce(nullif(pg_catalog.btrim(p_source_name), ''), v_off.source_name)
  )
  on conflict (programme_id, academic_session, course_code, semester)
  do update set
    verification_status = excluded.verification_status,
    source_name = excluded.source_name;

  perform public.write_admin_audit_log(
    'catalogue_offering_verified',
    'course_offerings',
    p_course_offering_id::text,
    case when private.is_platform_owner() then 'owner' else 'admin' end,
    p_environment,
    jsonb_build_object('verificationStatus', v_off.verification_status, 'sourceName', v_off.source_name),
    jsonb_build_object('verificationStatus', p_verification_status, 'sourceName', p_source_name),
    pg_catalog.btrim(p_reason),
    'success',
    p_correlation_id,
    '{}'::jsonb
  );

  return true;
end;
$$;
alter function public.admin_verify_course_offering(uuid, text, text, text, text, text) owner to postgres;
revoke all on function public.admin_verify_course_offering(uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_verify_course_offering(uuid, text, text, text, text, text) to authenticated, service_role;

create or replace function public.admin_resolve_course_signal(
  p_signal_id uuid,
  p_status text,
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
  v_sig public.course_change_signals%rowtype;
begin
  if not private.has_admin_permission('catalogue.propose_review')
     and not private.has_admin_permission('catalogue.verify')
     and not private.is_platform_owner()
  then
    raise exception 'CATALOGUE_REVIEW_PERMISSION_REQUIRED' using errcode = '42501';
  end if;

  if p_status not in ('resolved', 'dismissed') then
    raise exception 'INVALID_SIGNAL_STATUS' using errcode = '22023';
  end if;

  select * into v_sig from public.course_change_signals where id = p_signal_id limit 1;
  if not found then
    raise exception 'SIGNAL_NOT_FOUND' using errcode = 'P0002';
  end if;

  update public.course_change_signals
  set status = p_status
  where id = p_signal_id;

  perform public.write_admin_audit_log(
    'catalogue_signal_' || p_status,
    'course_change_signals',
    p_signal_id::text,
    case when private.is_platform_owner() then 'owner' else 'admin' end,
    p_environment,
    jsonb_build_object('status', v_sig.status),
    jsonb_build_object('status', p_status),
    pg_catalog.btrim(coalesce(p_reason, 'Reviewed by catalogue admin')),
    'success',
    p_correlation_id,
    '{}'::jsonb
  );

  return true;
end;
$$;
alter function public.admin_resolve_course_signal(uuid, text, text, text, text) owner to postgres;
revoke all on function public.admin_resolve_course_signal(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_resolve_course_signal(uuid, text, text, text, text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. Admin Moderation & Material Contribution Review RPCs
-- -----------------------------------------------------------------------------
create or replace function public.admin_review_material_contribution(
  p_contribution_id uuid,
  p_decision text,
  p_feedback text,
  p_environment text default 'staging',
  p_correlation_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_c public.material_contributions%rowtype;
  v_published_id uuid := null;
begin
  if not private.has_admin_permission('contributions.review') and not private.is_platform_owner() then
    raise exception 'CONTRIBUTIONS_REVIEW_PERMISSION_REQUIRED' using errcode = '42501';
  end if;

  if p_decision not in ('approved_published', 'rejected', 'correction_requested') then
    raise exception 'INVALID_CONTRIBUTION_DECISION' using errcode = '22023';
  end if;

  select * into v_c from public.material_contributions where id = p_contribution_id limit 1;
  if not found then
    raise exception 'CONTRIBUTION_NOT_FOUND' using errcode = 'P0002';
  end if;

  if p_decision = 'approved_published' and v_c.published_material_id is null then
    insert into public.course_materials (
      canonical_course_id,
      course_offering_id,
      topic_id,
      title,
      kind,
      academic_session,
      r2_object_key,
      mime_type,
      file_size_bytes,
      uploaded_by,
      is_published
    )
    values (
      v_c.canonical_course_id,
      v_c.course_offering_id,
      v_c.topic_id,
      v_c.title,
      v_c.kind,
      v_c.academic_session,
      v_c.r2_quarantine_key,
      v_c.mime_type,
      v_c.file_size_bytes,
      v_c.submitted_by,
      true
    )
    returning id into v_published_id;
  else
    v_published_id := v_c.published_material_id;
  end if;

  update public.material_contributions
  set
    status = p_decision,
    reviewer_id = v_actor,
    review_feedback = nullif(pg_catalog.btrim(coalesce(p_feedback, '')), ''),
    reviewed_at = pg_catalog.now(),
    published_material_id = v_published_id,
    updated_at = pg_catalog.now()
  where id = p_contribution_id;

  perform public.write_admin_audit_log(
    'contribution_' || p_decision,
    'material_contributions',
    p_contribution_id::text,
    case when private.is_platform_owner() then 'owner' else 'moderator' end,
    p_environment,
    jsonb_build_object('status', v_c.status),
    jsonb_build_object('status', p_decision, 'publishedMaterialId', v_published_id),
    nullif(pg_catalog.btrim(coalesce(p_feedback, '')), ''),
    'success',
    p_correlation_id,
    '{}'::jsonb
  );

  return jsonb_build_object(
    'contributionId', p_contribution_id,
    'status', p_decision,
    'publishedMaterialId', v_published_id
  );
end;
$$;
alter function public.admin_review_material_contribution(uuid, text, text, text, text) owner to postgres;
revoke all on function public.admin_review_material_contribution(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_review_material_contribution(uuid, text, text, text, text) to authenticated, service_role;

create or replace function public.admin_moderate_content_report(
  p_report_id uuid,
  p_status text,
  p_enforcement_action text,
  p_notes text,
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
  v_r public.content_reports%rowtype;
begin
  if not private.has_admin_permission('moderation.act') and not private.is_platform_owner() then
    raise exception 'MODERATION_ACT_PERMISSION_REQUIRED' using errcode = '42501';
  end if;

  if p_status not in ('in_review', 'resolved', 'dismissed', 'appealed') then
    raise exception 'INVALID_REPORT_STATUS' using errcode = '22023';
  end if;

  if p_enforcement_action not in ('none', 'warning', 'content_hidden', 'content_removed', 'account_suspended') then
    raise exception 'INVALID_ENFORCEMENT_ACTION' using errcode = '22023';
  end if;

  select * into v_r from public.content_reports where id = p_report_id limit 1;
  if not found then
    raise exception 'REPORT_NOT_FOUND' using errcode = 'P0002';
  end if;

  update public.content_reports
  set
    status = p_status,
    enforcement_action = p_enforcement_action,
    assigned_moderator_id = v_actor,
    moderator_notes = nullif(pg_catalog.btrim(coalesce(p_notes, '')), ''),
    resolved_at = case when p_status in ('resolved', 'dismissed') then pg_catalog.now() else resolved_at end,
    updated_at = pg_catalog.now()
  where id = p_report_id;

  perform public.write_admin_audit_log(
    'content_report_' || p_status,
    'content_reports',
    p_report_id::text,
    case when private.is_platform_owner() then 'owner' else 'moderator' end,
    p_environment,
    jsonb_build_object('status', v_r.status, 'enforcementAction', v_r.enforcement_action),
    jsonb_build_object('status', p_status, 'enforcementAction', p_enforcement_action),
    nullif(pg_catalog.btrim(coalesce(p_notes, '')), ''),
    'success',
    p_correlation_id,
    '{}'::jsonb
  );

  return true;
end;
$$;
alter function public.admin_moderate_content_report(uuid, text, text, text, text, text) owner to postgres;
revoke all on function public.admin_moderate_content_report(uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_moderate_content_report(uuid, text, text, text, text, text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6. Admin Account Lifecycle Management RPCs (Strictly Separated from Analytics)
-- -----------------------------------------------------------------------------
create or replace function public.admin_search_accounts(
  p_search text default null,
  p_status text default null,
  p_limit integer default 30,
  p_offset integer default 0
)
returns table (
  id uuid,
  full_name text,
  email text,
  role text,
  account_status text,
  suspended_reason text,
  is_test_account boolean,
  academic_level text,
  onboarding_completed_steps integer,
  onboarding_total_steps integer,
  course_selection_status text,
  enrolled_course_count integer,
  institution_short_name text,
  programme_name text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_needle text := lower(pg_catalog.btrim(coalesce(p_search, '')));
begin
  if not private.has_admin_permission('accounts.read') and not private.is_platform_owner() then
    raise exception 'ACCOUNTS_READ_PERMISSION_REQUIRED' using errcode = '42501';
  end if;

  return query
  select
    p.id,
    p.full_name,
    u.email::text,
    p.role::text,
    p.account_status,
    p.suspended_reason,
    p.is_test_account,
    p.academic_level,
    p.onboarding_completed_steps,
    p.onboarding_total_steps,
    p.course_selection_status,
    (select count(*)::int from public.student_courses sc where sc.user_id = p.id) as enrolled_course_count,
    i.short_name as institution_short_name,
    pr.name as programme_name,
    p.created_at
  from public.profiles p
  left join auth.users u on u.id = p.id
  left join public.institutions i on i.id = p.institution_id
  left join public.programmes pr on pr.id = p.programme_id
  where (
      v_needle = ''
      or lower(p.full_name) like '%' || v_needle || '%'
      or lower(coalesce(u.email, '')) like '%' || v_needle || '%'
    )
    and (p_status is null or p_status = '' or p.account_status = p_status)
  order by p.created_at desc
  limit greatest(1, least(coalesce(p_limit, 30), 100))
  offset greatest(0, coalesce(p_offset, 0));
end;
$$;
alter function public.admin_search_accounts(text, text, integer, integer) owner to postgres;
revoke all on function public.admin_search_accounts(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_search_accounts(text, text, integer, integer) to authenticated, service_role;

create or replace function public.admin_set_account_status(
  p_target_user_id uuid,
  p_status text,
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
  v_target public.profiles%rowtype;
begin
  if not private.has_admin_permission('accounts.manage') and not private.is_platform_owner() then
    raise exception 'ACCOUNTS_MANAGE_PERMISSION_REQUIRED' using errcode = '42501';
  end if;

  if p_status not in ('active', 'suspended', 'pending_deletion') then
    raise exception 'INVALID_ACCOUNT_STATUS' using errcode = '22023';
  end if;

  if pg_catalog.char_length(pg_catalog.btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;

  select * into v_target from public.profiles where id = p_target_user_id limit 1;
  if not found then
    raise exception 'ACCOUNT_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_target.id = v_actor and p_status <> 'active' then
    raise exception 'CANNOT_SUSPEND_SELF' using errcode = '42501';
  end if;

  if v_target.role = 'owner'::public.user_role and not private.is_platform_owner() then
    raise exception 'CANNOT_RESTRICT_PLATFORM_OWNER' using errcode = '42501';
  end if;

  update public.profiles
  set
    account_status = p_status,
    suspended_at = case when p_status = 'suspended' then pg_catalog.now() else null end,
    suspended_reason = case when p_status = 'suspended' then pg_catalog.btrim(p_reason) else null end,
    updated_at = pg_catalog.now()
  where id = p_target_user_id;

  perform public.write_admin_audit_log(
    case when p_status = 'suspended' then 'account_suspended'
         when p_status = 'active' then 'account_reinstated'
         else 'account_marked_pending_deletion' end,
    'profiles',
    p_target_user_id::text,
    case when private.is_platform_owner() then 'owner' else 'admin' end,
    p_environment,
    jsonb_build_object('accountStatus', v_target.account_status),
    jsonb_build_object('accountStatus', p_status),
    pg_catalog.btrim(p_reason),
    'success',
    p_correlation_id,
    '{}'::jsonb
  );

  return true;
end;
$$;
alter function public.admin_set_account_status(uuid, text, text, text, text) owner to postgres;
revoke all on function public.admin_set_account_status(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_set_account_status(uuid, text, text, text, text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. Post-Pilot Subscriptions & Rewards Foundation Read RPC (Zero Fake Revenue)
-- -----------------------------------------------------------------------------
create or replace function public.admin_get_billing_foundation()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_plans jsonb;
  v_rewards jsonb;
  v_sub_counts jsonb;
  v_ledger jsonb;
begin
  if not private.has_admin_permission('subscriptions.read') and not private.is_platform_owner() then
    raise exception 'SUBSCRIPTIONS_READ_PERMISSION_REQUIRED' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_plans
  from (select id, plan_code, display_name, description, billing_interval, amount_minor, currency, is_active from public.subscription_plans order by created_at asc) t;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rewards
  from (select id, reward_code, display_name, reward_type, reward_value, monthly_cap_per_user, is_active from public.reward_definitions order by created_at asc) t;

  select jsonb_build_object(
    'active', count(*) filter (where status = 'active'),
    'cancelled', count(*) filter (where status = 'cancelled'),
    'expired', count(*) filter (where status = 'expired'),
    'total', count(*)
  ) into v_sub_counts
  from public.subscriptions;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_ledger
  from (select id, contribution_id, recipient_user_id, reward_type, reward_value, status, created_at from public.contribution_reward_ledger order by created_at desc limit 50) t;

  return jsonb_build_object(
    'paymentsActivated', false,
    'provider', 'provider_neutral',
    'plans', v_plans,
    'rewardDefinitions', v_rewards,
    'subscriptionCounts', v_sub_counts,
    'recentLedger', v_ledger
  );
end;
$$;
alter function public.admin_get_billing_foundation() owner to postgres;
revoke all on function public.admin_get_billing_foundation() from public, anon, authenticated;
grant execute on function public.admin_get_billing_foundation() to authenticated, service_role;

commit;

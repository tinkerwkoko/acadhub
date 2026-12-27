-- =============================================================================
-- AcadHub Migration 0024: Complete Admin Portal, Platform Management &
--                         Product Intelligence Schema
--
-- Staging-first additive migration (forward-only):
--   - Academic calendar & exam periods management
--   - Versioned subscription plans, entitlements, payment transactions,
--     idempotent webhooks, refunds & disputes (provider-neutral, sandbox-ready)
--   - Privacy & compliance request workflows (NDPA export/access/deletion)
--   - Separate public visitor analytics (visitor_events), campaigns & referrals
--   - Support tickets, internal notes, announcements, notification templates
--     and delivery logs
--   - Infrastructure metric snapshots (explicit value_kind & status),
--     operational alerts, and versioned platform settings/feature flags
--   - Moderation & quarantine metadata enhancements
--   - Strict RLS, least-privilege grants, indexes, and audited RPCs
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Moderation & Quarantine Enhancements (additive columns)
-- -----------------------------------------------------------------------------
alter table public.content_reports
  add column if not exists severity text not null default 'medium',
  add column if not exists escalated_at timestamptz,
  add column if not exists reopened_count integer not null default 0;

alter table public.content_reports
  drop constraint if exists chk_content_reports_severity;
alter table public.content_reports
  add constraint chk_content_reports_severity
    check (severity in ('low', 'medium', 'high', 'critical'));

alter table public.material_contributions
  add column if not exists r2_published_key text,
  add column if not exists quarantine_status text not null default 'quarantined',
  add column if not exists cleanup_status text not null default 'pending';

alter table public.material_contributions
  drop constraint if exists chk_material_contributions_quarantine_status;
alter table public.material_contributions
  add constraint chk_material_contributions_quarantine_status
    check (quarantine_status in ('quarantined', 'scanning', 'promoted', 'rejected', 'cleaned'));

alter table public.material_contributions
  drop constraint if exists chk_material_contributions_cleanup_status;
alter table public.material_contributions
  add constraint chk_material_contributions_cleanup_status
    check (cleanup_status in ('pending', 'cleaned', 'not_needed'));

-- -----------------------------------------------------------------------------
-- 2. Academic Calendar & Exam Timetable Events
-- -----------------------------------------------------------------------------
create table if not exists public.academic_calendar_events (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid references public.institutions(id) on delete cascade,
  programme_id uuid references public.programmes(id) on delete set null,
  academic_session text not null,
  semester text,
  event_type text not null check (event_type in (
    'semester_start',
    'semester_end',
    'registration_deadline',
    'lecture_period',
    'exam_period',
    'break',
    'academic_deadline',
    'other'
  )),
  title text not null,
  description text,
  starts_on date not null,
  ends_on date,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  source_note text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_academic_calendar_dates check (ends_on is null or ends_on >= starts_on)
);

create index if not exists idx_academic_calendar_session_dates
  on public.academic_calendar_events (academic_session, starts_on asc);

alter table public.academic_calendar_events enable row level security;
revoke all on table public.academic_calendar_events from public, anon, authenticated;
grant select on table public.academic_calendar_events to authenticated;
grant insert, update, delete on table public.academic_calendar_events to authenticated;

drop policy if exists "academic_calendar_select" on public.academic_calendar_events;
create policy "academic_calendar_select" on public.academic_calendar_events
  for select to authenticated
  using (
    status = 'published'
    or private.has_admin_permission('calendar.manage')
    or private.has_admin_permission('catalogue.read')
    or private.is_platform_owner()
  );

drop policy if exists "academic_calendar_admin_write" on public.academic_calendar_events;
create policy "academic_calendar_admin_write" on public.academic_calendar_events
  for all to authenticated
  using (private.has_admin_permission('calendar.manage') or private.is_platform_owner())
  with check (private.has_admin_permission('calendar.manage') or private.is_platform_owner());

-- -----------------------------------------------------------------------------
-- 3. Payments, Finance, Versioned Plans, Entitlements, Refunds & Disputes
-- -----------------------------------------------------------------------------
create table if not exists public.subscription_plan_versions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.subscription_plans(id) on delete cascade,
  version_number integer not null check (version_number >= 1),
  amount_minor integer not null check (amount_minor >= 0),
  currency text not null default 'NGN',
  trial_days integer not null default 0 check (trial_days >= 0 and trial_days <= 90),
  entitlements_json jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'active', 'retired')),
  effective_from timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (plan_id, version_number)
);

create table if not exists public.subscription_entitlements (
  id uuid primary key default gen_random_uuid(),
  plan_code text not null references public.subscription_plans(plan_code) on delete cascade,
  entitlement_key text not null,
  entitlement_value jsonb not null default 'true'::jsonb,
  description text,
  updated_at timestamptz not null default now(),
  unique (plan_code, entitlement_key)
);

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  plan_code text references public.subscription_plans(plan_code) on delete set null,
  provider text not null default 'sandbox',
  provider_reference text not null,
  idempotency_key text,
  environment text not null default 'staging' check (environment in ('local', 'staging', 'production')),
  amount_minor integer not null check (amount_minor >= 0),
  fee_minor integer not null default 0 check (fee_minor >= 0),
  net_minor integer not null default 0,
  currency text not null default 'NGN',
  status text not null default 'pending' check (status in (
    'pending',
    'succeeded',
    'failed',
    'refunded',
    'partially_refunded',
    'disputed',
    'cancelled'
  )),
  is_sandbox boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_reference)
);

create unique index if not exists uq_payment_transactions_idempotency
  on public.payment_transactions (idempotency_key)
  where idempotency_key is not null;

create index if not exists idx_payment_transactions_env_created
  on public.payment_transactions (environment, created_at desc);

create index if not exists idx_payment_transactions_user
  on public.payment_transactions (user_id, created_at desc)
  where user_id is not null;

create table if not exists public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text not null,
  event_type text not null,
  signature_verified boolean not null default false,
  processing_status text not null default 'received' check (processing_status in ('received', 'processed', 'ignored', 'failed')),
  payload_hash text not null,
  error_summary text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, provider_event_id)
);

create table if not exists public.payment_refunds (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.payment_transactions(id) on delete restrict,
  amount_minor integer not null check (amount_minor > 0),
  currency text not null default 'NGN',
  reason text not null,
  status text not null default 'requested' check (status in ('requested', 'processing', 'succeeded', 'failed', 'rejected')),
  provider_refund_id text,
  initiated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_disputes (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.payment_transactions(id) on delete restrict,
  provider_dispute_id text not null unique,
  reason text not null,
  amount_minor integer not null check (amount_minor >= 0),
  currency text not null default 'NGN',
  status text not null default 'open' check (status in ('open', 'under_review', 'won', 'lost', 'closed')),
  due_at timestamptz,
  resolved_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.subscription_plan_versions enable row level security;
alter table public.subscription_entitlements enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.payment_webhook_events enable row level security;
alter table public.payment_refunds enable row level security;
alter table public.payment_disputes enable row level security;

revoke all on table public.subscription_plan_versions from public, anon, authenticated;
revoke all on table public.subscription_entitlements from public, anon, authenticated;
revoke all on table public.payment_transactions from public, anon, authenticated;
revoke all on table public.payment_webhook_events from public, anon, authenticated;
revoke all on table public.payment_refunds from public, anon, authenticated;
revoke all on table public.payment_disputes from public, anon, authenticated;

grant select on table public.subscription_plan_versions, public.subscription_entitlements, public.payment_transactions, public.payment_webhook_events, public.payment_refunds, public.payment_disputes to authenticated;
grant insert, update on table public.subscription_plan_versions, public.subscription_entitlements, public.payment_transactions, public.payment_refunds, public.payment_disputes to authenticated;

drop policy if exists "plan_versions_admin_select" on public.subscription_plan_versions;
create policy "plan_versions_admin_select" on public.subscription_plan_versions
  for select to authenticated
  using (private.has_admin_permission('subscriptions.read') or private.has_admin_permission('finance.read') or private.is_platform_owner());

drop policy if exists "plan_entitlements_admin_select" on public.subscription_entitlements;
create policy "plan_entitlements_admin_select" on public.subscription_entitlements
  for select to authenticated
  using (private.has_admin_permission('subscriptions.read') or private.has_admin_permission('finance.read') or private.is_platform_owner());

drop policy if exists "payment_tx_select" on public.payment_transactions;
create policy "payment_tx_select" on public.payment_transactions
  for select to authenticated
  using (
    auth.uid() = user_id
    or private.has_admin_permission('finance.read')
    or private.has_admin_permission('payments.manage')
    or private.is_platform_owner()
  );

drop policy if exists "payment_tx_admin_write" on public.payment_transactions;
create policy "payment_tx_admin_write" on public.payment_transactions
  for all to authenticated
  using (private.has_admin_permission('payments.manage') or private.is_platform_owner())
  with check (private.has_admin_permission('payments.manage') or private.is_platform_owner());

drop policy if exists "payment_webhooks_admin_select" on public.payment_webhook_events;
create policy "payment_webhooks_admin_select" on public.payment_webhook_events
  for select to authenticated
  using (private.has_admin_permission('finance.read') or private.has_admin_permission('payments.manage') or private.is_platform_owner());

drop policy if exists "payment_refunds_admin_select" on public.payment_refunds;
create policy "payment_refunds_admin_select" on public.payment_refunds
  for select to authenticated
  using (private.has_admin_permission('finance.read') or private.has_admin_permission('refunds.manage') or private.is_platform_owner());

drop policy if exists "payment_refunds_admin_write" on public.payment_refunds;
create policy "payment_refunds_admin_write" on public.payment_refunds
  for all to authenticated
  using (private.has_admin_permission('refunds.manage') or private.is_platform_owner())
  with check (private.has_admin_permission('refunds.manage') or private.is_platform_owner());

drop policy if exists "payment_disputes_admin_select" on public.payment_disputes;
create policy "payment_disputes_admin_select" on public.payment_disputes
  for select to authenticated
  using (private.has_admin_permission('finance.read') or private.has_admin_permission('payments.manage') or private.is_platform_owner());

-- -----------------------------------------------------------------------------
-- 4. Privacy & Compliance Requests (NDPA Access / Export / Deletion)
-- -----------------------------------------------------------------------------
create table if not exists public.privacy_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  request_type text not null check (request_type in ('access', 'export', 'deletion', 'consent_withdrawal')),
  status text not null default 'received' check (status in ('received', 'in_progress', 'completed', 'rejected')),
  requested_reason text,
  resolution_notes text,
  handled_by uuid references public.profiles(id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_privacy_requests_status_created
  on public.privacy_requests (status, created_at desc);

alter table public.privacy_requests enable row level security;
revoke all on table public.privacy_requests from public, anon, authenticated;
grant select, insert, update on table public.privacy_requests to authenticated;

drop policy if exists "privacy_requests_select" on public.privacy_requests;
create policy "privacy_requests_select" on public.privacy_requests
  for select to authenticated
  using (
    auth.uid() = user_id
    or private.has_admin_permission('privacy.manage')
    or private.is_platform_owner()
  );

drop policy if exists "privacy_requests_insert_own" on public.privacy_requests;
create policy "privacy_requests_insert_own" on public.privacy_requests
  for insert to authenticated
  with check (
    auth.uid() = user_id
    or private.has_admin_permission('privacy.manage')
    or private.is_platform_owner()
  );

drop policy if exists "privacy_requests_admin_update" on public.privacy_requests;
create policy "privacy_requests_admin_update" on public.privacy_requests
  for update to authenticated
  using (private.has_admin_permission('privacy.manage') or private.is_platform_owner())
  with check (private.has_admin_permission('privacy.manage') or private.is_platform_owner());

-- -----------------------------------------------------------------------------
-- 5. Growth, Acquisition & Website Visitor Analytics
--    (Strictly separate from authenticated student analytics_events; no IPs)
-- -----------------------------------------------------------------------------
create table if not exists public.visitor_events (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null unique,
  visitor_session_id text not null,
  event_name text not null check (event_name in ('page_view', 'landing_view', 'cta_click', 'signup_page_view', 'login_page_view', 'exit')),
  path text not null,
  referrer_domain text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_term text,
  utm_content text,
  device_category text check (device_category is null or device_category in ('desktop', 'mobile', 'tablet', 'unknown')),
  browser_family text,
  os_family text,
  country_code text,
  environment text not null default 'staging' check (environment in ('local', 'staging', 'production')),
  created_at timestamptz not null default now()
);

create index if not exists idx_visitor_events_env_time
  on public.visitor_events (environment, created_at desc);

create index if not exists idx_visitor_events_session
  on public.visitor_events (visitor_session_id, created_at asc);

alter table public.visitor_events enable row level security;
revoke all on table public.visitor_events from public, anon, authenticated;
grant select on table public.visitor_events to authenticated;

drop policy if exists "visitor_events_admin_select" on public.visitor_events;
create policy "visitor_events_admin_select" on public.visitor_events
  for select to authenticated
  using (private.has_admin_permission('analytics.read') or private.is_platform_owner());

create or replace function public.ingest_visitor_event(
  p_event_id uuid,
  p_visitor_session_id text,
  p_event_name text,
  p_path text,
  p_referrer_domain text default null,
  p_utm_source text default null,
  p_utm_medium text default null,
  p_utm_campaign text default null,
  p_utm_term text default null,
  p_utm_content text default null,
  p_device_category text default 'unknown',
  p_browser_family text default null,
  p_os_family text default null,
  p_country_code text default null,
  p_environment text default 'staging'
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_event_id is null or coalesce(pg_catalog.btrim(p_visitor_session_id), '') = '' or coalesce(pg_catalog.btrim(p_path), '') = '' then
    return false;
  end if;

  insert into public.visitor_events (
    event_id,
    visitor_session_id,
    event_name,
    path,
    referrer_domain,
    utm_source,
    utm_medium,
    utm_campaign,
    utm_term,
    utm_content,
    device_category,
    browser_family,
    os_family,
    country_code,
    environment
  )
  values (
    p_event_id,
    pg_catalog.left(pg_catalog.btrim(p_visitor_session_id), 120),
    p_event_name,
    pg_catalog.left(pg_catalog.btrim(p_path), 240),
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_referrer_domain, '')), 120), ''),
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_utm_source, '')), 80), ''),
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_utm_medium, '')), 80), ''),
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_utm_campaign, '')), 120), ''),
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_utm_term, '')), 80), ''),
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_utm_content, '')), 80), ''),
    case when p_device_category in ('desktop', 'mobile', 'tablet', 'unknown') then p_device_category else 'unknown' end,
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_browser_family, '')), 40), ''),
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_os_family, '')), 40), ''),
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_country_code, '')), 8), ''),
    case when p_environment in ('local', 'staging', 'production') then p_environment else 'staging' end
  )
  on conflict (event_id) do nothing;

  return true;
end;
$$;
alter function public.ingest_visitor_event(uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, text) owner to postgres;
revoke all on function public.ingest_visitor_event(uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.ingest_visitor_event(uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, text) to anon, authenticated, service_role;

create table if not exists public.acquisition_campaigns (
  id uuid primary key default gen_random_uuid(),
  campaign_code text not null unique,
  name text not null,
  channel text not null,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  status text not null default 'draft' check (status in ('draft', 'active', 'paused', 'ended')),
  starts_at timestamptz,
  ends_at timestamptz,
  budget_minor integer check (budget_minor is null or budget_minor >= 0),
  currency text not null default 'NGN',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.referral_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  campaign_id uuid references public.acquisition_campaigns(id) on delete set null,
  owner_user_id uuid references public.profiles(id) on delete set null,
  description text,
  reward_description text,
  max_uses integer check (max_uses is null or max_uses > 0),
  uses_count integer not null default 0 check (uses_count >= 0),
  is_active boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.acquisition_campaigns enable row level security;
alter table public.referral_codes enable row level security;
revoke all on table public.acquisition_campaigns, public.referral_codes from public, anon, authenticated;
grant select, insert, update on table public.acquisition_campaigns, public.referral_codes to authenticated;

drop policy if exists "campaigns_admin_all" on public.acquisition_campaigns;
create policy "campaigns_admin_all" on public.acquisition_campaigns
  for all to authenticated
  using (private.has_admin_permission('analytics.read') or private.is_platform_owner())
  with check (private.has_admin_permission('system.config') or private.is_platform_owner());

drop policy if exists "referrals_admin_all" on public.referral_codes;
create policy "referrals_admin_all" on public.referral_codes
  for all to authenticated
  using (private.has_admin_permission('analytics.read') or private.is_platform_owner())
  with check (private.has_admin_permission('system.config') or private.is_platform_owner());

-- -----------------------------------------------------------------------------
-- 6. Support Tickets, Internal Notes, Announcements & Notifications
-- -----------------------------------------------------------------------------
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique,
  user_id uuid references public.profiles(id) on delete set null,
  category text not null check (category in ('account', 'catalogue', 'materials', 'quizzes', 'pods', 'matching', 'billing', 'bug', 'privacy', 'other')),
  subject text not null,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'waiting_student', 'resolved', 'closed')),
  assigned_to uuid references public.profiles(id) on delete set null,
  sla_due_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_support_tickets_status_created
  on public.support_tickets (status, created_at desc);

create table if not exists public.support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  author_role text not null check (author_role in ('student', 'support', 'admin')),
  body text not null,
  is_internal boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_support_ticket_messages_ticket
  on public.support_ticket_messages (ticket_id, created_at asc);

alter table public.support_tickets enable row level security;
alter table public.support_ticket_messages enable row level security;
revoke all on table public.support_tickets, public.support_ticket_messages from public, anon, authenticated;
grant select, insert, update on table public.support_tickets, public.support_ticket_messages to authenticated;

drop policy if exists "support_tickets_select" on public.support_tickets;
create policy "support_tickets_select" on public.support_tickets
  for select to authenticated
  using (
    auth.uid() = user_id
    or private.has_admin_permission('support.read')
    or private.has_admin_permission('support.manage')
    or private.is_platform_owner()
  );

drop policy if exists "support_tickets_insert" on public.support_tickets;
create policy "support_tickets_insert" on public.support_tickets
  for insert to authenticated
  with check (
    auth.uid() = user_id
    or private.has_admin_permission('support.manage')
    or private.is_platform_owner()
  );

drop policy if exists "support_tickets_admin_update" on public.support_tickets;
create policy "support_tickets_admin_update" on public.support_tickets
  for update to authenticated
  using (private.has_admin_permission('support.manage') or private.is_platform_owner())
  with check (private.has_admin_permission('support.manage') or private.is_platform_owner());

drop policy if exists "support_messages_select" on public.support_ticket_messages;
create policy "support_messages_select" on public.support_ticket_messages
  for select to authenticated
  using (
    (
      is_internal = false
      and exists (select 1 from public.support_tickets t where t.id = ticket_id and t.user_id = auth.uid())
    )
    or private.has_admin_permission('support.read')
    or private.has_admin_permission('support.manage')
    or private.is_platform_owner()
  );

drop policy if exists "support_messages_insert" on public.support_ticket_messages;
create policy "support_messages_insert" on public.support_ticket_messages
  for insert to authenticated
  with check (
    (
      is_internal = false
      and exists (select 1 from public.support_tickets t where t.id = ticket_id and t.user_id = auth.uid())
    )
    or private.has_admin_permission('support.manage')
    or private.is_platform_owner()
  );

create table if not exists public.platform_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  target_scope text not null default 'platform' check (target_scope in ('platform', 'institution', 'programme', 'course', 'level')),
  target_id text,
  severity text not null default 'info' check (severity in ('info', 'warning', 'important')),
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'published', 'expired', 'archived')),
  starts_at timestamptz,
  expires_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.platform_announcements enable row level security;
revoke all on table public.platform_announcements from public, anon, authenticated;
grant select, insert, update on table public.platform_announcements to authenticated;

drop policy if exists "announcements_select" on public.platform_announcements;
create policy "announcements_select" on public.platform_announcements
  for select to authenticated
  using (
    status = 'published'
    or private.has_admin_permission('announcements.manage')
    or private.is_platform_owner()
  );

drop policy if exists "announcements_admin_write" on public.platform_announcements;
create policy "announcements_admin_write" on public.platform_announcements
  for all to authenticated
  using (private.has_admin_permission('announcements.manage') or private.is_platform_owner())
  with check (private.has_admin_permission('announcements.manage') or private.is_platform_owner());

create table if not exists public.notification_templates (
  id uuid primary key default gen_random_uuid(),
  template_key text not null unique,
  category text not null check (category in ('auth', 'academic', 'pods', 'matching', 'moderation', 'billing', 'support', 'announcement')),
  channel text not null check (channel in ('in_app', 'email', 'push')),
  subject_template text,
  body_template text not null,
  is_active boolean not null default true,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notification_delivery_logs (
  id uuid primary key default gen_random_uuid(),
  template_key text references public.notification_templates(template_key) on delete set null,
  user_id uuid references public.profiles(id) on delete set null,
  channel text not null check (channel in ('in_app', 'email', 'push')),
  status text not null check (status in ('queued', 'sent', 'delivered', 'failed', 'skipped_opt_out')),
  provider_ref text,
  error_category text,
  retry_count integer not null default 0 check (retry_count >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_notification_logs_created
  on public.notification_delivery_logs (created_at desc);

alter table public.notification_templates enable row level security;
alter table public.notification_delivery_logs enable row level security;
revoke all on table public.notification_templates, public.notification_delivery_logs from public, anon, authenticated;
grant select, insert, update on table public.notification_templates to authenticated;
grant select on table public.notification_delivery_logs to authenticated;

drop policy if exists "notif_templates_admin_all" on public.notification_templates;
create policy "notif_templates_admin_all" on public.notification_templates
  for all to authenticated
  using (private.has_admin_permission('notifications.manage') or private.is_platform_owner())
  with check (private.has_admin_permission('notifications.manage') or private.is_platform_owner());

drop policy if exists "notif_logs_admin_select" on public.notification_delivery_logs;
create policy "notif_logs_admin_select" on public.notification_delivery_logs
  for select to authenticated
  using (private.has_admin_permission('notifications.manage') or private.has_admin_permission('operations.read') or private.is_platform_owner());

-- -----------------------------------------------------------------------------
-- 7. Infrastructure Metric Snapshots, Operational Alerts & Platform Settings
-- -----------------------------------------------------------------------------
create table if not exists public.infrastructure_metric_snapshots (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('cloudflare_workers', 'cloudflare_r2', 'supabase', 'render_api', 'notifications', 'payments')),
  resource_name text not null,
  metric_name text not null,
  metric_value numeric,
  unit text not null,
  window_label text not null,
  source text not null,
  value_kind text not null check (value_kind in ('measured', 'derived', 'estimate', 'unavailable')),
  status text not null check (status in ('ok', 'not_configured', 'error')),
  error_message text,
  environment text not null default 'staging' check (environment in ('local', 'staging', 'production')),
  captured_at timestamptz not null default now()
);

create index if not exists idx_infra_snapshots_env_provider
  on public.infrastructure_metric_snapshots (environment, provider, captured_at desc);

create table if not exists public.operational_alerts (
  id uuid primary key default gen_random_uuid(),
  alert_key text not null,
  title text not null,
  severity text not null check (severity in ('info', 'warning', 'critical')),
  provider text not null,
  metric_name text,
  threshold_value numeric,
  current_value numeric,
  status text not null default 'open' check (status in ('open', 'acknowledged', 'resolved')),
  acknowledged_by uuid references public.profiles(id) on delete set null,
  acknowledged_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  notes text,
  environment text not null default 'staging' check (environment in ('local', 'staging', 'production')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_operational_alerts_status_env
  on public.operational_alerts (environment, status, created_at desc);

create table if not exists public.platform_settings (
  setting_key text not null,
  environment text not null default 'staging' check (environment in ('local', 'staging', 'production')),
  category text not null check (category in ('feature_flags', 'matching', 'pods', 'academic', 'notifications', 'rewards', 'subscriptions', 'analytics', 'moderation')),
  value_json jsonb not null default '{}'::jsonb,
  description text,
  is_sensitive boolean not null default false,
  version integer not null default 1,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (setting_key, environment)
);

create table if not exists public.platform_setting_history (
  id uuid primary key default gen_random_uuid(),
  setting_key text not null,
  environment text not null,
  version integer not null,
  previous_value jsonb,
  new_value jsonb not null,
  changed_by uuid references public.profiles(id) on delete set null,
  reason text not null,
  changed_at timestamptz not null default now()
);

alter table public.infrastructure_metric_snapshots enable row level security;
alter table public.operational_alerts enable row level security;
alter table public.platform_settings enable row level security;
alter table public.platform_setting_history enable row level security;

revoke all on table public.infrastructure_metric_snapshots, public.operational_alerts, public.platform_settings, public.platform_setting_history from public, anon, authenticated;
grant select, insert on table public.infrastructure_metric_snapshots to authenticated;
grant select, insert, update on table public.operational_alerts, public.platform_settings to authenticated;
grant select, insert on table public.platform_setting_history to authenticated;

drop policy if exists "infra_snapshots_admin_select" on public.infrastructure_metric_snapshots;
create policy "infra_snapshots_admin_select" on public.infrastructure_metric_snapshots
  for select to authenticated
  using (private.has_admin_permission('infrastructure.read') or private.has_admin_permission('operations.read') or private.is_platform_owner());

drop policy if exists "infra_snapshots_admin_insert" on public.infrastructure_metric_snapshots;
create policy "infra_snapshots_admin_insert" on public.infrastructure_metric_snapshots
  for insert to authenticated
  with check (private.has_admin_permission('infrastructure.read') or private.has_admin_permission('operations.read') or private.is_platform_owner());

drop policy if exists "ops_alerts_admin_all" on public.operational_alerts;
create policy "ops_alerts_admin_all" on public.operational_alerts
  for all to authenticated
  using (private.has_admin_permission('infrastructure.read') or private.has_admin_permission('operations.read') or private.is_platform_owner())
  with check (private.has_admin_permission('infrastructure.read') or private.has_admin_permission('operations.read') or private.is_platform_owner());

drop policy if exists "platform_settings_admin_all" on public.platform_settings;
create policy "platform_settings_admin_all" on public.platform_settings
  for all to authenticated
  using (private.has_admin_permission('system.config') or private.is_platform_owner())
  with check (private.has_admin_permission('system.config') or private.is_platform_owner());

drop policy if exists "platform_setting_history_admin_select" on public.platform_setting_history;
create policy "platform_setting_history_admin_select" on public.platform_setting_history
  for select to authenticated
  using (private.has_admin_permission('system.config') or private.has_admin_permission('audit.read') or private.is_platform_owner());

drop policy if exists "platform_setting_history_admin_insert" on public.platform_setting_history;
create policy "platform_setting_history_admin_insert" on public.platform_setting_history
  for insert to authenticated
  with check (private.has_admin_permission('system.config') or private.is_platform_owner());

-- Seed default safe staging platform settings (idempotent)
insert into public.platform_settings (setting_key, environment, category, value_json, description, version)
values
  ('payments.live_collection_enabled', 'staging', 'subscriptions', 'false'::jsonb, 'Keep live payment collection disabled until commercial approval and live credentials are verified.', 1),
  ('matching.min_cohort_size', 'staging', 'matching', '5'::jsonb, 'Minimum cohort threshold for suppressed analytics reporting.', 1),
  ('pods.max_members_default', 'staging', 'pods', '8'::jsonb, 'Default upper bound for newly created Course Pods.', 1),
  ('pods.approval_mode_enabled', 'staging', 'pods', 'false'::jsonb, 'Controls whether approval-based Course Pod joining is available.', 1),
  ('analytics.visitor_tracking_enabled', 'staging', 'analytics', 'true'::jsonb, 'Privacy-safe website visitor event tracking without IP storage.', 1),
  ('moderation.sla_hours_high', 'staging', 'moderation', '24'::jsonb, 'Target SLA in hours for high-severity moderation reports.', 1)
on conflict (setting_key, environment) do nothing;

-- Seed default notification templates (idempotent)
insert into public.notification_templates (template_key, category, channel, subject_template, body_template, is_active)
values
  ('welcome_verified', 'auth', 'email', 'Welcome to AcadHub', 'Your student account is verified. Finish setting up your semester courses.', true),
  ('contribution_approved', 'moderation', 'in_app', 'Material Contribution Approved', 'Your submitted course material passed review and is now available in the Course Bank.', true),
  ('contribution_correction_requested', 'moderation', 'in_app', 'Correction Needed on Your Material', 'A moderator requested updates before publishing your contribution.', true),
  ('partner_request_received', 'matching', 'in_app', 'New Study Partner Request', 'A compatible student invited you to connect as a study partner.', true),
  ('support_ticket_reply', 'support', 'email', 'Update on Your Support Ticket', 'Our support team replied to your ticket.', true)
on conflict (template_key) do nothing;

-- -----------------------------------------------------------------------------
-- 8. Idempotent Payment Webhook Ingestion RPC (SECURITY DEFINER)
-- -----------------------------------------------------------------------------
create or replace function public.process_payment_webhook_event(
  p_provider text,
  p_provider_event_id text,
  p_event_type text,
  p_provider_reference text,
  p_environment text,
  p_amount_minor integer,
  p_fee_minor integer,
  p_currency text,
  p_status text,
  p_is_sandbox boolean,
  p_payload_hash text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_row uuid;
  v_net_minor integer;
begin
  insert into public.payment_webhook_events (
    provider,
    provider_event_id,
    event_type,
    signature_verified,
    processing_status,
    payload_hash
  )
  values (
    p_provider,
    p_provider_event_id,
    p_event_type,
    true,
    'received',
    p_payload_hash
  )
  on conflict (provider, provider_event_id) do nothing
  returning id into v_event_row;

  if v_event_row is null then
    return 'duplicate_ignored';
  end if;

  v_net_minor := greatest(0, p_amount_minor - p_fee_minor);

  insert into public.payment_transactions (
    provider,
    provider_reference,
    environment,
    amount_minor,
    fee_minor,
    net_minor,
    currency,
    status,
    is_sandbox,
    paid_at
  )
  values (
    p_provider,
    p_provider_reference,
    case when p_environment in ('local', 'staging', 'production') then p_environment else 'staging' end,
    greatest(0, p_amount_minor),
    greatest(0, p_fee_minor),
    v_net_minor,
    coalesce(nullif(pg_catalog.upper(p_currency), ''), 'NGN'),
    p_status,
    coalesce(p_is_sandbox, true),
    case when p_status = 'succeeded' then pg_catalog.now() else null end
  )
  on conflict (provider, provider_reference)
  do update set
    status = excluded.status,
    fee_minor = excluded.fee_minor,
    net_minor = excluded.net_minor,
    updated_at = pg_catalog.now();

  update public.payment_webhook_events
  set processing_status = 'processed', processed_at = pg_catalog.now()
  where id = v_event_row;

  return 'processed';
end;
$$;
alter function public.process_payment_webhook_event(text, text, text, text, text, integer, integer, text, text, boolean, text) owner to postgres;
revoke all on function public.process_payment_webhook_event(text, text, text, text, text, integer, integer, text, text, boolean, text) from public, anon, authenticated;
grant execute on function public.process_payment_webhook_event(text, text, text, text, text, integer, integer, text, text, boolean, text) to anon, authenticated, service_role;

commit;

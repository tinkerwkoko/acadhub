-- =============================================================================
-- AcadHub Migration 0025: SECURITY DEFINER RPCs for Admin Users Directory
--                         and Student 360 Profile
--
-- Fixes HTTP 500 caused by `authenticated` role attempting to JOIN `auth.users`
-- directly in AdminPlatformService.listUsers() / getStudentProfile360().
-- Strictly gated by private.has_admin_permission('accounts.read').
-- =============================================================================

begin;

create or replace function public.admin_list_users(
  p_search text default null,
  p_status text default null,
  p_is_test boolean default null,
  p_limit integer default 30,
  p_offset integer default 0
)
returns table (
  id uuid,
  full_name text,
  email text,
  role text,
  account_status text,
  is_test_account boolean,
  academic_level text,
  active_semester text,
  course_selection_status text,
  onboarding_completed_steps integer,
  onboarding_total_steps integer,
  institution_short_name text,
  programme_name text,
  enrolled_courses integer,
  active_pods integer,
  study_sessions integer,
  created_at timestamptz,
  updated_at timestamptz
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
    u.email::text as email,
    p.role::text as role,
    p.account_status,
    p.is_test_account,
    p.academic_level,
    p.active_semester::text as active_semester,
    p.course_selection_status,
    p.onboarding_completed_steps,
    p.onboarding_total_steps,
    i.short_name as institution_short_name,
    pr.name as programme_name,
    (select count(*)::int from public.student_courses sc where sc.user_id = p.id) as enrolled_courses,
    (select count(*)::int from public.course_pod_members pm where pm.user_id = p.id) as active_pods,
    (select count(*)::int from public.study_sessions ss where ss.user_id = p.id) as study_sessions,
    p.created_at,
    p.updated_at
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
    and (p_is_test is null or p.is_test_account = p_is_test)
  order by p.created_at desc
  limit greatest(1, least(coalesce(p_limit, 30), 100))
  offset greatest(0, coalesce(p_offset, 0));
end;
$$;
alter function public.admin_list_users(text, text, boolean, integer, integer) owner to postgres;
revoke all on function public.admin_list_users(text, text, boolean, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_list_users(text, text, boolean, integer, integer) to authenticated, service_role;

create or replace function public.admin_get_student_360(p_target_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile jsonb;
  v_courses jsonb;
  v_study jsonb;
  v_pods jsonb;
  v_matching jsonb;
  v_contributions jsonb;
  v_reports jsonb;
  v_payments jsonb;
  v_tickets jsonb;
  v_privacy jsonb;
  v_timeline jsonb;
begin
  if not private.has_admin_permission('accounts.read') and not private.is_platform_owner() then
    raise exception 'ACCOUNTS_READ_PERMISSION_REQUIRED' using errcode = '42501';
  end if;

  select row_to_json(t)::jsonb into v_profile
  from (
    select
      p.id,
      p.full_name,
      u.email::text as email,
      u.email_confirmed_at,
      p.role::text as role,
      p.study_tier::text as study_tier,
      p.account_status,
      p.suspended_at,
      p.suspended_reason,
      p.is_test_account,
      p.academic_level,
      p.active_semester::text as active_semester,
      p.course_selection_status,
      p.onboarding_completed_steps,
      p.onboarding_total_steps,
      p.ndpa_analytics_consent,
      i.name as institution_name,
      i.short_name as institution_short_name,
      d.name as department_name,
      pr.name as programme_name,
      pr.programme_type::text as programme_type,
      p.created_at,
      p.updated_at
    from public.profiles p
    left join auth.users u on u.id = p.id
    left join public.institutions i on i.id = p.institution_id
    left join public.departments d on d.id = p.department_id
    left join public.programmes pr on pr.id = p.programme_id
    where p.id = p_target_user_id
    limit 1
  ) t;

  if v_profile is null then
    return null;
  end if;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_courses
  from (
    select sc.id, sc.created_at, co.course_code as code, co.title, co.semester::text as semester
    from public.student_courses sc
    join public.course_offerings co on co.id = sc.course_offering_id
    where sc.user_id = p_target_user_id
    order by sc.created_at desc
    limit 50
  ) t;

  select row_to_json(t)::jsonb into v_study
  from (
    select
      count(*)::int as session_count,
      coalesce(sum(duration_seconds), 0)::bigint as total_seconds,
      max(started_at) as last_studied_at
    from public.study_sessions
    where user_id = p_target_user_id
  ) t;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_pods
  from (
    select sp.id, sp.name, sp.status, pm.role as member_role, pm.joined_at
    from public.course_pod_members pm
    join public.course_pods sp on sp.id = pm.pod_id
    where pm.user_id = p_target_user_id
    order by pm.joined_at desc
    limit 20
  ) t;

  select row_to_json(t)::jsonb into v_matching
  from (
    select
      count(*) filter (where requester_id = p_target_user_id)::int as sent_requests,
      count(*) filter (where recipient_id = p_target_user_id)::int as received_requests,
      count(*) filter (where status = 'accepted' and (requester_id = p_target_user_id or recipient_id = p_target_user_id))::int as accepted_partnerships
    from public.partner_match_requests
  ) t;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_contributions
  from (
    select id, title, kind::text as kind, status, created_at
    from public.material_contributions
    where submitted_by = p_target_user_id
    order by created_at desc
    limit 20
  ) t;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_reports
  from (
    select id, target_type, status, severity, enforcement_action, created_at
    from public.content_reports
    where reporter_id = p_target_user_id
    order by created_at desc
    limit 20
  ) t;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_payments
  from (
    select id, provider, provider_reference, amount_minor, currency, status, is_sandbox, created_at
    from public.payment_transactions
    where user_id = p_target_user_id
    order by created_at desc
    limit 20
  ) t;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_tickets
  from (
    select id, ticket_number, category, subject, priority, status, created_at
    from public.support_tickets
    where user_id = p_target_user_id
    order by created_at desc
    limit 20
  ) t;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_privacy
  from (
    select id, request_type, status, created_at, completed_at
    from public.privacy_requests
    where user_id = p_target_user_id
    order by created_at desc
    limit 20
  ) t;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_timeline
  from (
    select event_name, feature_area, created_at
    from public.analytics_events
    where user_id = p_target_user_id
    order by created_at desc
    limit 40
  ) t;

  return jsonb_build_object(
    'profile', v_profile,
    'courses', v_courses,
    'studySummary', v_study,
    'pods', v_pods,
    'matchingSummary', v_matching,
    'contributions', v_contributions,
    'reportsFiled', v_reports,
    'payments', v_payments,
    'supportTickets', v_tickets,
    'privacyRequests', v_privacy,
    'activityTimeline', v_timeline,
    'privacyNotice', 'Private notes, personal chat messages, DMs, passwords, and tokens are never returned.'
  );
end;
$$;
alter function public.admin_get_student_360(uuid) owner to postgres;
revoke all on function public.admin_get_student_360(uuid) from public, anon, authenticated;
grant execute on function public.admin_get_student_360(uuid) to authenticated, service_role;

commit;

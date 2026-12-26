-- =============================================================================
-- AcadHub Migration 0021: Explicit Course Selection Status & Course Flagging
--   1. Adds `course_selection_status` ('not_started' | 'skipped' | 'confirmed')
--      to `public.profiles` so profile completion and semester course-selection
--      completion are tracked distinctly (and backfills existing students safely).
--   2. Adds `public.flag_course_offering_issue()` SECURITY DEFINER helper so
--      students can report inaccurate course metadata (title/semester/level/code)
--      into `public.course_change_signals` without ever editing official records.
-- =============================================================================

begin;

-- 1. Separate course-selection completion state from academic profile completion
alter table public.profiles
  add column if not exists course_selection_status text not null default 'not_started';

alter table public.profiles
  drop constraint if exists chk_profiles_course_selection_status;
alter table public.profiles
  add constraint chk_profiles_course_selection_status
    check (course_selection_status in ('not_started', 'skipped', 'confirmed'));

-- Backfill existing profiles accurately without touching unrelated fields
update public.profiles p
set course_selection_status = 'confirmed'
where p.course_selection_status = 'not_started'
  and (
    exists (select 1 from public.student_courses sc where sc.user_id = p.id)
    or exists (select 1 from public.course_offering_confirmations coc where coc.user_id = p.id)
  );

update public.profiles p
set course_selection_status = 'skipped'
where p.course_selection_status = 'not_started'
  and p.onboarding_completed_steps >= 6
  and not exists (select 1 from public.student_courses sc where sc.user_id = p.id);

-- 2. Controlled Course Issue Flagging Helper (records signal; never mutates official records)
create or replace function public.flag_course_offering_issue(
  p_course_offering_id uuid,
  p_signal_type text,
  p_note text
)
returns table (
  signal_id uuid,
  course_offering_id uuid,
  signal_type text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_user_id uuid := auth.uid();
  v_offering public.course_offerings%rowtype;
  v_clean_note text;
  v_signal_id uuid;
  v_created_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_signal_type not in (
    'code_change',
    'title_change',
    'semester_change',
    'level_change',
    'potential_equivalence',
    'missing_course'
  ) then
    raise exception 'INVALID_SIGNAL_TYPE' using errcode = '22023';
  end if;

  v_clean_note := pg_catalog.btrim(coalesce(p_note, ''));
  if pg_catalog.char_length(v_clean_note) < 5 or pg_catalog.char_length(v_clean_note) > 400 then
    raise exception 'INVALID_FLAG_NOTE' using errcode = '22023';
  end if;

  select *
  into v_offering
  from public.course_offerings co
  where co.id = p_course_offering_id
  limit 1;

  if not found then
    raise exception 'COURSE_OFFERING_NOT_FOUND' using errcode = 'P0002';
  end if;

  insert into public.course_change_signals (
    canonical_course_id,
    course_offering_id,
    programme_id,
    academic_session,
    signal_type,
    evidence_summary
  )
  values (
    v_offering.canonical_course_id,
    v_offering.id,
    v_offering.programme_id,
    v_offering.academic_session,
    p_signal_type,
    jsonb_build_object(
      'reportedBy', v_user_id,
      'note', v_clean_note,
      'courseCode', v_offering.course_code,
      'title', v_offering.title,
      'academicLevel', v_offering.academic_level,
      'semester', v_offering.semester,
      'verificationStatus', v_offering.verification_status
    )
  )
  returning id, created_at into v_signal_id, v_created_at;

  return query select v_signal_id, v_offering.id, p_signal_type, v_created_at;
end;
$$;
alter function public.flag_course_offering_issue(uuid, text, text) owner to postgres;
revoke all on function public.flag_course_offering_issue(uuid, text, text) from public, anon, authenticated;
grant execute on function public.flag_course_offering_issue(uuid, text, text) to authenticated, service_role;

commit;

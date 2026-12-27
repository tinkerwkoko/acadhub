-- =============================================================================
-- AcadHub Migration 0020: Allow optional p_programme_id in
-- public.propose_student_course_offering() so students can add a missing course
-- during Onboarding Step 2 (before profiles.programme_id is persisted), while
-- still enforcing a valid non-fixture programme and student_proposed status.
-- =============================================================================

drop function if exists public.propose_student_course_offering(text, text, text, public.academic_semester, text, integer);

create or replace function public.propose_student_course_offering(
  p_course_code text,
  p_title text,
  p_academic_level text,
  p_semester public.academic_semester,
  p_academic_session text default '2025/2026',
  p_units integer default 3,
  p_programme_id uuid default null
)
returns table (
  course_offering_id uuid,
  canonical_course_id uuid,
  slug text,
  course_code text,
  title text,
  academic_level text,
  semester public.academic_semester,
  academic_session text,
  units integer,
  verification_status text,
  was_reused boolean,
  detected_signal_type text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_user_id uuid := auth.uid();
  v_profile_programme_id uuid;
  v_programme_id uuid;
  v_programme_slug text;
  v_norm_code text;
  v_clean_title text;
  v_clean_session text;
  v_clean_units integer;
  v_existing public.course_offerings%rowtype;
  v_prior public.course_offerings%rowtype;
  v_canonical_id uuid;
  v_new_slug text;
  v_offering_id uuid;
  v_signal text := 'missing_course';
  v_related_id uuid := null;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select p.programme_id into v_profile_programme_id
  from public.profiles p
  where p.id = v_user_id;

  v_programme_id := coalesce(v_profile_programme_id, p_programme_id);

  if v_programme_id is null then
    raise exception 'PROPOSAL_NO_PROGRAMME' using errcode = '22023';
  end if;

  -- Verify programme exists and is not an isolated synthetic fixture programme unless caller belongs to it
  select pr.slug into v_programme_slug
  from public.programmes pr
  where pr.id = v_programme_id;

  if v_programme_slug is null then
    raise exception 'PROPOSAL_NO_PROGRAMME' using errcode = '22023';
  end if;
  if v_profile_programme_id is null and v_programme_slug like 'fixture-%' then
    raise exception 'PROPOSAL_NO_PROGRAMME' using errcode = '22023';
  end if;

  v_norm_code := pg_catalog.upper(pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(p_course_code, '')), '\s+', ' ', 'g'));
  v_clean_title := pg_catalog.btrim(coalesce(p_title, ''));
  v_clean_session := pg_catalog.btrim(coalesce(nullif(p_academic_session, ''), '2025/2026'));
  v_clean_units := greatest(1, least(6, coalesce(p_units, 3)));

  if pg_catalog.char_length(v_norm_code) < 3 or pg_catalog.char_length(v_norm_code) > 24 then
    raise exception 'INVALID_COURSE_CODE' using errcode = '22023';
  end if;
  if pg_catalog.char_length(v_clean_title) < 3 or pg_catalog.char_length(v_clean_title) > 140 then
    raise exception 'INVALID_COURSE_TITLE' using errcode = '22023';
  end if;
  if p_academic_level not in ('100L', '200L', '300L', '400L', '500L') then
    raise exception 'INVALID_ACADEMIC_LEVEL' using errcode = '22023';
  end if;
  if v_clean_session !~ '^[0-9]{4}/[0-9]{4}$' then
    raise exception 'INVALID_ACADEMIC_SESSION' using errcode = '22023';
  end if;

  -- 1. Duplicate check inside same programme + session + normalized code
  select *
  into v_existing
  from public.course_offerings co
  where co.programme_id = v_programme_id
    and co.academic_session = v_clean_session
    and pg_catalog.upper(pg_catalog.regexp_replace(pg_catalog.btrim(co.course_code), '\s+', ' ', 'g')) = v_norm_code
    and co.is_active = true
  limit 1;

  if found then
    insert into public.student_courses (user_id, course_offering_id)
    values (v_user_id, v_existing.id)
    on conflict (user_id, course_offering_id) do nothing;

    insert into public.course_offering_confirmations (course_offering_id, user_id, academic_session)
    values (v_existing.id, v_user_id, v_existing.academic_session)
    on conflict (course_offering_id, user_id, academic_session) do nothing;

    if v_existing.semester <> p_semester then
      insert into public.course_change_signals (
        canonical_course_id, course_offering_id, programme_id, academic_session,
        signal_type, evidence_summary
      ) values (
        v_existing.canonical_course_id, v_existing.id, v_programme_id, v_clean_session,
        'semester_change',
        jsonb_build_object('existingSemester', v_existing.semester, 'reportedSemester', p_semester, 'reportedBy', v_user_id)
      );
      v_signal := 'semester_change';
    elsif v_existing.academic_level <> p_academic_level then
      insert into public.course_change_signals (
        canonical_course_id, course_offering_id, programme_id, academic_session,
        signal_type, evidence_summary
      ) values (
        v_existing.canonical_course_id, v_existing.id, v_programme_id, v_clean_session,
        'level_change',
        jsonb_build_object('existingLevel', v_existing.academic_level, 'reportedLevel', p_academic_level, 'reportedBy', v_user_id)
      );
      v_signal := 'level_change';
    elsif pg_catalog.lower(v_existing.title) <> pg_catalog.lower(v_clean_title) then
      insert into public.course_change_signals (
        canonical_course_id, course_offering_id, programme_id, academic_session,
        signal_type, evidence_summary
      ) values (
        v_existing.canonical_course_id, v_existing.id, v_programme_id, v_clean_session,
        'title_change',
        jsonb_build_object('existingTitle', v_existing.title, 'reportedTitle', v_clean_title, 'reportedBy', v_user_id)
      );
      v_signal := 'title_change';
    else
      v_signal := null;
    end if;

    return query select
      v_existing.id,
      v_existing.canonical_course_id,
      v_existing.slug,
      v_existing.course_code,
      v_existing.title,
      v_existing.academic_level,
      v_existing.semester,
      v_existing.academic_session,
      v_existing.units,
      v_existing.verification_status,
      true,
      v_signal;
    return;
  end if;

  -- 2. Check for historical offering in same programme WITHOUT auto-merging unrelated courses
  select *
  into v_prior
  from public.course_offerings co
  where co.programme_id = v_programme_id
    and pg_catalog.upper(pg_catalog.regexp_replace(pg_catalog.btrim(co.course_code), '\s+', ' ', 'g')) = v_norm_code
  order by co.academic_session desc
  limit 1;

  if found then
    v_canonical_id := v_prior.canonical_course_id;
    v_related_id := v_prior.id;
    if v_prior.semester <> p_semester then
      v_signal := 'semester_change';
    elsif v_prior.academic_level <> p_academic_level then
      v_signal := 'level_change';
    elsif pg_catalog.lower(v_prior.title) <> pg_catalog.lower(v_clean_title) then
      v_signal := 'title_change';
    else
      v_signal := 'missing_course';
    end if;
  else
    select *
    into v_prior
    from public.course_offerings co
    where co.programme_id = v_programme_id
      and pg_catalog.lower(pg_catalog.regexp_replace(pg_catalog.btrim(co.title), '\s+', ' ', 'g')) =
          pg_catalog.lower(pg_catalog.regexp_replace(v_clean_title, '\s+', ' ', 'g'))
    order by co.academic_session desc
    limit 1;

    if found then
      v_related_id := v_prior.id;
      v_signal := 'potential_equivalence';
    end if;

    select cc.id into v_canonical_id
    from public.canonical_courses cc
    where pg_catalog.upper(pg_catalog.regexp_replace(pg_catalog.btrim(cc.code), '\s+', ' ', 'g')) = v_norm_code
    limit 1;

    if v_canonical_id is null then
      insert into public.canonical_courses (code, title)
      values (v_norm_code, v_clean_title)
      returning id into v_canonical_id;
    end if;
  end if;

  v_new_slug := pg_catalog.lower(pg_catalog.regexp_replace(v_norm_code, '[^a-zA-Z0-9]+', '-', 'g'));
  v_new_slug := pg_catalog.btrim(v_new_slug, '-');
  if exists (
    select 1 from public.course_offerings co
    where co.programme_id = v_programme_id and co.slug = v_new_slug
  ) then
    v_new_slug := v_new_slug || '-' || pg_catalog.replace(v_clean_session, '/', '-');
  end if;
  if exists (
    select 1 from public.course_offerings co
    where co.programme_id = v_programme_id and co.slug = v_new_slug
  ) then
    v_new_slug := v_new_slug || '-' || pg_catalog.substr(gen_random_uuid()::text, 1, 6);
  end if;

  insert into public.course_offerings (
    programme_id,
    canonical_course_id,
    slug,
    course_code,
    title,
    academic_level,
    semester,
    academic_session,
    units,
    is_suggested_week_one,
    is_official_released,
    verification_status,
    source_name,
    submitted_by,
    is_active
  )
  values (
    v_programme_id,
    v_canonical_id,
    v_new_slug,
    v_norm_code,
    v_clean_title,
    p_academic_level,
    p_semester,
    v_clean_session,
    v_clean_units,
    false,
    false,
    'student_proposed',
    'student_submission',
    v_user_id,
    true
  )
  returning id into v_offering_id;

  insert into public.course_offering_history (
    canonical_course_id, programme_id, course_offering_id, academic_session,
    course_code, title, academic_level, semester, units, verification_status, source_name
  ) values (
    v_canonical_id, v_programme_id, v_offering_id, v_clean_session,
    v_norm_code, v_clean_title, p_academic_level, p_semester, v_clean_units,
    'student_proposed', 'student_submission'
  )
  on conflict (programme_id, academic_session, course_code, semester) do nothing;

  insert into public.course_change_signals (
    canonical_course_id, course_offering_id, related_offering_id, programme_id,
    academic_session, signal_type, evidence_summary
  ) values (
    v_canonical_id, v_offering_id, v_related_id, v_programme_id,
    v_clean_session, v_signal,
    jsonb_build_object(
      'courseCode', v_norm_code,
      'title', v_clean_title,
      'academicLevel', p_academic_level,
      'semester', p_semester,
      'submittedBy', v_user_id
    )
  );

  insert into public.student_courses (user_id, course_offering_id)
  values (v_user_id, v_offering_id)
  on conflict (user_id, course_offering_id) do nothing;

  insert into public.course_offering_confirmations (course_offering_id, user_id, academic_session)
  values (v_offering_id, v_user_id, v_clean_session)
  on conflict (course_offering_id, user_id, academic_session) do nothing;

  return query select
    v_offering_id,
    v_canonical_id,
    v_new_slug,
    v_norm_code,
    v_clean_title,
    p_academic_level,
    p_semester,
    v_clean_session,
    v_clean_units,
    'student_proposed'::text,
    false,
    v_signal;
end;
$$;
alter function public.propose_student_course_offering(text, text, text, public.academic_semester, text, integer, uuid) owner to postgres;
revoke all on function public.propose_student_course_offering(text, text, text, public.academic_semester, text, integer, uuid) from public, anon, authenticated;
grant execute on function public.propose_student_course_offering(text, text, text, public.academic_semester, text, integer, uuid) to authenticated, service_role;

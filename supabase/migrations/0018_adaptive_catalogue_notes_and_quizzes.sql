-- =============================================================================
-- 0018_adaptive_catalogue_notes_and_quizzes.sql
-- Module 6: Shared Course Bank, Topic Notes, Practice Quizzes & Adaptive
-- Academic Catalogue
--
--   1. Adaptive Academic Catalogue & Curriculum History:
--      - Extends public.departments (faculty) and public.course_offerings
--        (academic_session, verification_status, source_name, last_verified_at,
--        submitted_by, is_active) while preserving all existing records.
--      - Adds public.course_offering_history (immutable session-by-session
--        curriculum record), public.course_offering_confirmations (1 per
--        student per offering per session), and public.course_change_signals
--        (continuous curriculum change intelligence without auto-merging).
--      - Adds least-privilege SECURITY DEFINER helpers for aggregate
--        confirmation counts and student course proposal deduplication/submission.
--   2. Shared Course Bank:
--      - Adds nullable topic_id on public.course_materials for topic filtering.
--      - Adds least-privilege uploader display label helper for published materials.
--   3. Personal Topic Notes:
--      - Extends public.student_topic_notes with canonical_course_id (NOT NULL
--        after backfill), nullable topic_id (ON DELETE SET NULL so topic edits
--        never destroy student notes), and expanded 20,000-char Markdown body.
--   4. Practice Quizzes (Server-Side Scoring & Protected Answer Keys):
--      - Adds public.practice_quizzes, extends public.shared_quiz_questions
--        (quiz_id, sort_order, source_tag), and revokes direct authenticated
--        SELECT on correct_index / reference_answer / explanation before submit.
--      - Adds public.quiz_attempts and public.quiz_attempt_answers with strict
--        owner-only RLS, immutability triggers after submission, idempotency
--        keys, and atomic SECURITY DEFINER grading (`public.score_quiz_attempt`).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Adaptive Academic Catalogue & Curriculum History
-- -----------------------------------------------------------------------------
alter table public.departments
  add column if not exists faculty text;

update public.departments
set faculty = 'Faculty of Science'
where slug = 'computer-science'
  and faculty is null;

alter table public.course_offerings
  add column if not exists academic_session text not null default '2025/2026',
  add column if not exists verification_status text not null default 'curated',
  add column if not exists source_name text,
  add column if not exists last_verified_at timestamptz,
  add column if not exists submitted_by uuid references public.profiles(id) on delete set null,
  add column if not exists is_active boolean not null default true;

alter table public.course_offerings
  drop constraint if exists chk_course_offerings_verification_status;
alter table public.course_offerings
  add constraint chk_course_offerings_verification_status
    check (verification_status in ('official', 'curated', 'student_proposed'));

alter table public.course_offerings
  drop constraint if exists chk_course_offerings_session_format;
alter table public.course_offerings
  add constraint chk_course_offerings_session_format
    check (academic_session ~ '^[0-9]{4}/[0-9]{4}$');

update public.course_offerings
set source_name = coalesce(source_name, 'LASU Computer Science Curated Catalogue'),
    last_verified_at = coalesce(last_verified_at, created_at)
where verification_status in ('curated', 'official');

create index if not exists idx_course_offerings_programme_session_level
  on public.course_offerings (programme_id, academic_session, academic_level, semester)
  where is_active = true;

-- Immutable Curriculum History (preserves code/title/semester/level per session)
create table if not exists public.course_offering_history (
  id uuid primary key default gen_random_uuid(),
  canonical_course_id uuid not null references public.canonical_courses(id) on delete restrict,
  programme_id uuid not null references public.programmes(id) on delete cascade,
  course_offering_id uuid references public.course_offerings(id) on delete set null,
  academic_session text not null check (academic_session ~ '^[0-9]{4}/[0-9]{4}$'),
  course_code text not null,
  title text not null,
  academic_level text not null check (academic_level in ('100L', '200L', '300L', '400L', '500L')),
  semester public.academic_semester not null,
  units integer not null default 3 check (units between 1 and 6),
  verification_status text not null check (verification_status in ('official', 'curated', 'student_proposed')),
  source_name text,
  recorded_at timestamptz not null default now(),
  unique (programme_id, academic_session, course_code, semester)
);

create index if not exists idx_course_offering_history_canonical_session
  on public.course_offering_history (canonical_course_id, academic_session desc);

-- Backfill baseline history for existing offerings idempotently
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
select
  co.canonical_course_id,
  co.programme_id,
  co.id,
  co.academic_session,
  co.course_code,
  co.title,
  co.academic_level,
  co.semester,
  co.units,
  co.verification_status,
  co.source_name
from public.course_offerings co
on conflict (programme_id, academic_session, course_code, semester) do nothing;

-- Independent Student Confirmations (strictly 1 per student per offering per session)
create table if not exists public.course_offering_confirmations (
  course_offering_id uuid not null references public.course_offerings(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  academic_session text not null default '2025/2026' check (academic_session ~ '^[0-9]{4}/[0-9]{4}$'),
  confirmed_at timestamptz not null default now(),
  primary key (course_offering_id, user_id, academic_session)
);

create index if not exists idx_course_offering_confirmations_offering_session
  on public.course_offering_confirmations (course_offering_id, academic_session);

-- Backfill independent confirmations from existing student_courses enrollments idempotently
insert into public.course_offering_confirmations (course_offering_id, user_id, academic_session, confirmed_at)
select sc.course_offering_id, sc.user_id, co.academic_session, sc.created_at
from public.student_courses sc
join public.course_offerings co on co.id = sc.course_offering_id
on conflict (course_offering_id, user_id, academic_session) do nothing;

-- Continuous Catalogue Intelligence Signals (never auto-overwrites official records)
create table if not exists public.course_change_signals (
  id uuid primary key default gen_random_uuid(),
  canonical_course_id uuid references public.canonical_courses(id) on delete set null,
  course_offering_id uuid references public.course_offerings(id) on delete set null,
  related_offering_id uuid references public.course_offerings(id) on delete set null,
  programme_id uuid not null references public.programmes(id) on delete cascade,
  academic_session text not null check (academic_session ~ '^[0-9]{4}/[0-9]{4}$'),
  signal_type text not null check (
    signal_type in (
      'missing_course',
      'code_change',
      'title_change',
      'semester_change',
      'level_change',
      'ft_pt_divergence',
      'potentially_discontinued',
      'potential_equivalence'
    )
  ),
  evidence_summary jsonb not null default '{}'::jsonb,
  evidence_count integer not null default 1 check (evidence_count >= 1),
  status text not null default 'open' check (status in ('open', 'reconciled', 'dismissed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_course_change_signals_programme_status
  on public.course_change_signals (programme_id, status, updated_at desc);

-- RLS & Grants for Catalogue History, Confirmations, and Signals
alter table public.course_offering_history enable row level security;
alter table public.course_offering_confirmations enable row level security;
alter table public.course_change_signals enable row level security;

revoke all on public.course_offering_history,
              public.course_offering_confirmations,
              public.course_change_signals
  from public, anon, authenticated;

grant select on public.course_offering_history to anon, authenticated;
grant select, insert, delete on public.course_offering_confirmations to authenticated;
grant select on public.course_change_signals to authenticated;
grant all on public.course_offering_history,
             public.course_offering_confirmations,
             public.course_change_signals
  to service_role;

drop policy if exists "course_offering_history_read" on public.course_offering_history;
create policy "course_offering_history_read" on public.course_offering_history
  for select to anon, authenticated using (true);

drop policy if exists "course_offering_confirmations_own" on public.course_offering_confirmations;
create policy "course_offering_confirmations_own" on public.course_offering_confirmations
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "course_change_signals_owner_select" on public.course_change_signals;
create policy "course_change_signals_owner_select" on public.course_change_signals
  for select to authenticated
  using (private.is_platform_owner());

-- Aggregate confirmation counts helper (exposes ONLY counts, never student identities)
create or replace function public.get_course_offering_confirmation_counts(
  p_offering_ids uuid[],
  p_academic_session text default null
)
returns table (
  course_offering_id uuid,
  confirmation_count integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.course_offering_id,
    count(distinct c.user_id)::integer as confirmation_count
  from public.course_offering_confirmations c
  where c.course_offering_id = any(coalesce(p_offering_ids, array[]::uuid[]))
    and (p_academic_session is null or c.academic_session = p_academic_session)
  group by c.course_offering_id;
$$;
alter function public.get_course_offering_confirmation_counts(uuid[], text) owner to postgres;
revoke all on function public.get_course_offering_confirmation_counts(uuid[], text) from public, anon, authenticated;
grant execute on function public.get_course_offering_confirmation_counts(uuid[], text) to anon, authenticated, service_role;

-- Safe Student-Proposed Course Submission Helper:
--   - Enforces student's own active programme_id.
--   - Never edits official/curated records and never sets verification_status='official'.
--   - Deduplicates by (programme_id, normalized code, academic_session).
--   - Detects potential curriculum-change signals (code/title/semester/level/equivalence)
--     without auto-merging or overwriting historical offerings.
--   - Auto-enrolls & confirms the submitting student cleanly.
create or replace function public.propose_student_course_offering(
  p_course_code text,
  p_title text,
  p_academic_level text,
  p_semester public.academic_semester,
  p_academic_session text default '2025/2026',
  p_units integer default 3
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
declare
  v_user_id uuid := auth.uid();
  v_programme_id uuid;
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

  select p.programme_id into v_programme_id
  from public.profiles p
  where p.id = v_user_id;

  if v_programme_id is null then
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
    -- Reuse existing record without mutating official/curated fields; record student confirmation + enrollment
    insert into public.student_courses (user_id, course_offering_id)
    values (v_user_id, v_existing.id)
    on conflict (user_id, course_offering_id) do nothing;

    insert into public.course_offering_confirmations (course_offering_id, user_id, academic_session)
    values (v_existing.id, v_user_id, v_existing.academic_session)
    on conflict (course_offering_id, user_id, academic_session) do nothing;

    -- Log conflict signal if student reported a different title/semester/level for an existing offering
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

  -- 2. Check for historical offering in same programme (code or exact title match) WITHOUT auto-merging unrelated courses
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
    -- Look for exact normalized title in same programme under a different code -> flag potential code_change/equivalence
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

    -- Always look up canonical course by exact code or create a distinct canonical course (never auto-merge merely by title!)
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

  -- Generate unique programme-scoped slug preserving historical offerings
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
alter function public.propose_student_course_offering(text, text, text, public.academic_semester, text, integer) owner to postgres;
revoke all on function public.propose_student_course_offering(text, text, text, public.academic_semester, text, integer) from public, anon, authenticated;
grant execute on function public.propose_student_course_offering(text, text, text, public.academic_semester, text, integer) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Shared Course Bank Extensions (Topic Linkage & Safe Uploader Display Name)
-- -----------------------------------------------------------------------------
alter table public.course_materials
  add column if not exists topic_id uuid references public.course_topics(id) on delete set null;

create index if not exists idx_course_materials_canonical_topic
  on public.course_materials (canonical_course_id, topic_id)
  where is_published = true;

create or replace function public.get_course_material_uploaders(p_material_ids uuid[])
returns table (
  material_id uuid,
  uploader_display_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    cm.id as material_id,
    case
      when p.id is null then 'AcadHub Curated'
      when pg_catalog.split_part(pg_catalog.btrim(p.full_name), ' ', 2) <> '' then
        p.first_name || ' ' || pg_catalog.upper(pg_catalog.left(pg_catalog.split_part(pg_catalog.btrim(p.full_name), ' ', 2), 1)) || '.'
      else
        coalesce(nullif(p.first_name, ''), 'Contributor')
    end as uploader_display_name
  from public.course_materials cm
  left join public.profiles p on p.id = cm.uploaded_by
  where auth.uid() is not null
    and cm.is_published = true
    and cm.id = any(coalesce(p_material_ids, array[]::uuid[]));
$$;
alter function public.get_course_material_uploaders(uuid[]) owner to postgres;
revoke all on function public.get_course_material_uploaders(uuid[]) from public, anon, authenticated;
grant execute on function public.get_course_material_uploaders(uuid[]) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Personal Topic Notes Extensions (Course-Level + Optional Topic Association)
-- -----------------------------------------------------------------------------
alter table public.student_topic_notes
  add column if not exists canonical_course_id uuid references public.canonical_courses(id) on delete cascade;

update public.student_topic_notes n
set canonical_course_id = ct.canonical_course_id
from public.course_topics ct
where n.topic_id = ct.id
  and n.canonical_course_id is null;

alter table public.student_topic_notes
  alter column canonical_course_id set not null;

-- Make topic_id nullable and switch FK to ON DELETE SET NULL so topic changes never destroy notes
do $$
declare
  fk_name text;
begin
  for fk_name in
    select conname
    from pg_constraint
    where conrelid = 'public.student_topic_notes'::regclass
      and contype = 'f'
      and pg_get_constraintdef(oid) ilike '%topic_id%'
  loop
    execute format('alter table public.student_topic_notes drop constraint %I', fk_name);
  end loop;
end $$;

alter table public.student_topic_notes
  alter column topic_id drop not null;

alter table public.student_topic_notes
  add constraint student_topic_notes_topic_id_fkey
    foreign key (topic_id) references public.course_topics(id) on delete set null;

-- Expand personal note body limit to 20,000 chars for structured Markdown study notes
do $$
declare
  chk_name text;
begin
  for chk_name in
    select conname
    from pg_constraint
    where conrelid = 'public.student_topic_notes'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%content%'
  loop
    execute format('alter table public.student_topic_notes drop constraint %I', chk_name);
  end loop;
end $$;

alter table public.student_topic_notes
  add constraint student_topic_notes_content_len_check
    check (char_length(btrim(content)) between 1 and 20000);

create index if not exists idx_student_topic_notes_user_course
  on public.student_topic_notes (user_id, canonical_course_id, updated_at desc);

-- -----------------------------------------------------------------------------
-- 4. Practice Quizzes (Protected Answer Keys, Server-Side Scoring, Immutable Attempts)
-- -----------------------------------------------------------------------------
create table if not exists public.practice_quizzes (
  id uuid primary key default gen_random_uuid(),
  canonical_course_id uuid not null references public.canonical_courses(id) on delete cascade,
  topic_id uuid references public.course_topics(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 3 and 140),
  instructions text not null default 'Choose the best answer for each question. Your score and explanations are revealed immediately after submission.',
  academic_session text check (academic_session is null or academic_session ~ '^[0-9]{4}/[0-9]{4}$'),
  source_tag text not null default 'curated' check (source_tag in ('curated', 'staging_fixture')),
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_practice_quizzes_course_published
  on public.practice_quizzes (canonical_course_id, topic_id)
  where is_published = true;

alter table public.shared_quiz_questions
  add column if not exists quiz_id uuid references public.practice_quizzes(id) on delete set null,
  add column if not exists sort_order integer not null default 0,
  add column if not exists source_tag text not null default 'curated';

alter table public.shared_quiz_questions
  drop constraint if exists chk_shared_quiz_questions_source_tag;
alter table public.shared_quiz_questions
  add constraint chk_shared_quiz_questions_source_tag
    check (source_tag in ('curated', 'staging_fixture'));

create index if not exists idx_shared_quiz_questions_quiz_order
  on public.shared_quiz_questions (quiz_id, sort_order asc)
  where is_hidden = false;

-- CRITICAL SECURITY HARDENING:
-- Revoke blanket SELECT on shared_quiz_questions from authenticated and re-grant ONLY
-- non-secret columns so answer keys (correct_index, reference_answer, explanation)
-- cannot be read directly via PostgREST or unsubmitted queries!
revoke select on public.shared_quiz_questions from public, anon, authenticated;
grant select (
  id,
  canonical_course_id,
  topic_id,
  quiz_id,
  sort_order,
  question_type,
  source_category,
  prompt,
  options,
  is_hidden,
  source_tag,
  created_at
) on public.shared_quiz_questions to authenticated;

create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.practice_quizzes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  canonical_course_id uuid not null references public.canonical_courses(id) on delete cascade,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted')),
  score integer,
  total_questions integer not null default 0 check (total_questions >= 0),
  percentage integer check (percentage is null or (percentage between 0 and 100)),
  client_submission_id text check (client_submission_id is null or (char_length(client_submission_id) between 8 and 128)),
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_quiz_attempts_one_in_progress
  on public.quiz_attempts (user_id, quiz_id)
  where status = 'in_progress';

create unique index if not exists uq_quiz_attempts_client_submission
  on public.quiz_attempts (user_id, quiz_id, client_submission_id)
  where client_submission_id is not null;

create index if not exists idx_quiz_attempts_user_submitted
  on public.quiz_attempts (user_id, submitted_at desc nulls last, started_at desc);

create table if not exists public.quiz_attempt_answers (
  attempt_id uuid not null references public.quiz_attempts(id) on delete cascade,
  question_id uuid not null references public.shared_quiz_questions(id) on delete cascade,
  selected_index integer not null check (selected_index >= 0 and selected_index <= 10),
  is_correct boolean,
  updated_at timestamptz not null default now(),
  primary key (attempt_id, question_id)
);

-- Immutability guards: submitted attempts and their answers cannot be modified or deleted by students
create or replace function private.guard_quiz_attempt_immutability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_trusted boolean;
begin
  is_trusted := current_user in ('postgres', 'supabase_admin', 'supabase_auth_admin', 'service_role');
  if not is_trusted then
    if tg_op = 'DELETE' and old.status = 'submitted' then
      raise exception 'Submitted quiz attempts cannot be deleted' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' then
      if old.status = 'submitted' then
        raise exception 'Submitted quiz attempts are immutable' using errcode = '42501';
      end if;
      if new.status = 'submitted' or new.score is distinct from old.score or new.percentage is distinct from old.percentage then
        raise exception 'Quiz attempts must be scored server-side via score_quiz_attempt()' using errcode = '42501';
      end if;
    end if;
  end if;
  if tg_op = 'UPDATE' then
    new.updated_at := pg_catalog.now();
  end if;
  return coalesce(new, old);
end;
$$;
alter function private.guard_quiz_attempt_immutability() owner to postgres;
revoke all on function private.guard_quiz_attempt_immutability() from public, anon, authenticated;
grant execute on function private.guard_quiz_attempt_immutability() to service_role;

drop trigger if exists trg_guard_quiz_attempt_immutability on public.quiz_attempts;
create trigger trg_guard_quiz_attempt_immutability
  before update or delete on public.quiz_attempts
  for each row execute function private.guard_quiz_attempt_immutability();

create or replace function private.guard_quiz_attempt_answer_immutability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  is_trusted boolean;
begin
  is_trusted := current_user in ('postgres', 'supabase_admin', 'supabase_auth_admin', 'service_role');
  if not is_trusted then
    select qa.status into v_status
    from public.quiz_attempts qa
    where qa.id = coalesce(new.attempt_id, old.attempt_id);

    if v_status = 'submitted' then
      raise exception 'Answers for a submitted quiz attempt are immutable' using errcode = '42501';
    end if;
    if tg_op in ('INSERT', 'UPDATE') and new.is_correct is not null then
      raise exception 'is_correct is computed server-side upon submission' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'UPDATE' then
    new.updated_at := pg_catalog.now();
  end if;
  return coalesce(new, old);
end;
$$;
alter function private.guard_quiz_attempt_answer_immutability() owner to postgres;
revoke all on function private.guard_quiz_attempt_answer_immutability() from public, anon, authenticated;
grant execute on function private.guard_quiz_attempt_answer_immutability() to service_role;

drop trigger if exists trg_guard_quiz_attempt_answer_immutability on public.quiz_attempt_answers;
create trigger trg_guard_quiz_attempt_answer_immutability
  before insert or update or delete on public.quiz_attempt_answers
  for each row execute function private.guard_quiz_attempt_answer_immutability();

-- RLS & Grants for Practice Quizzes, Attempts, and Answers
alter table public.practice_quizzes enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.quiz_attempt_answers enable row level security;

revoke all on public.practice_quizzes, public.quiz_attempts, public.quiz_attempt_answers
  from public, anon, authenticated;

grant select on public.practice_quizzes to authenticated;
grant select, insert, update on public.quiz_attempts to authenticated;
grant select, insert, update, delete on public.quiz_attempt_answers to authenticated;
grant all on public.practice_quizzes, public.quiz_attempts, public.quiz_attempt_answers to service_role;

drop policy if exists "practice_quizzes_read_published" on public.practice_quizzes;
create policy "practice_quizzes_read_published" on public.practice_quizzes
  for select to authenticated
  using (is_published = true or private.is_platform_owner());

drop policy if exists "quiz_attempts_own" on public.quiz_attempts;
create policy "quiz_attempts_own" on public.quiz_attempts
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "quiz_attempt_answers_own" on public.quiz_attempt_answers;
create policy "quiz_attempt_answers_own" on public.quiz_attempt_answers
  for all to authenticated
  using (
    exists (
      select 1 from public.quiz_attempts qa
      where qa.id = quiz_attempt_answers.attempt_id
        and qa.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.quiz_attempts qa
      where qa.id = quiz_attempt_answers.attempt_id
        and qa.user_id = auth.uid()
        and qa.status = 'in_progress'
    )
  );

-- Atomic Server-Side Quiz Grading Helper (NEVER exposes answer keys prior to submission)
create or replace function public.score_quiz_attempt(
  p_attempt_id uuid,
  p_client_submission_id text default null
)
returns table (
  attempt_id uuid,
  quiz_id uuid,
  status text,
  score integer,
  total_questions integer,
  percentage integer,
  submitted_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_attempt public.quiz_attempts%rowtype;
  v_total integer := 0;
  v_correct integer := 0;
  v_pct integer := 0;
  v_submitted_at timestamptz := pg_catalog.now();
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select *
  into v_attempt
  from public.quiz_attempts qa
  where qa.id = p_attempt_id
  for update;

  if not found then
    raise exception 'QUIZ_ATTEMPT_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_attempt.user_id <> v_user_id then
    raise exception 'QUIZ_ATTEMPT_FORBIDDEN' using errcode = '42501';
  end if;

  -- Idempotent replay when matching client_submission_id already submitted this attempt
  if v_attempt.status = 'submitted' then
    if p_client_submission_id is not null and v_attempt.client_submission_id = p_client_submission_id then
      return query select
        v_attempt.id,
        v_attempt.quiz_id,
        v_attempt.status,
        v_attempt.score,
        v_attempt.total_questions,
        v_attempt.percentage,
        v_attempt.submitted_at;
      return;
    end if;
    raise exception 'QUIZ_ATTEMPT_ALREADY_SUBMITTED' using errcode = '23505';
  end if;

  -- Grade each saved answer against the authoritative answer key
  update public.quiz_attempt_answers qaa
  set is_correct = (qaa.selected_index = q.correct_index),
      updated_at = v_submitted_at
  from public.shared_quiz_questions q
  where qaa.attempt_id = v_attempt.id
    and q.id = qaa.question_id
    and q.quiz_id = v_attempt.quiz_id
    and q.is_hidden = false;

  select count(*)::integer
  into v_total
  from public.shared_quiz_questions q
  where q.quiz_id = v_attempt.quiz_id
    and q.is_hidden = false;

  select count(*)::integer
  into v_correct
  from public.quiz_attempt_answers qaa
  join public.shared_quiz_questions q on q.id = qaa.question_id
  where qaa.attempt_id = v_attempt.id
    and q.quiz_id = v_attempt.quiz_id
    and q.is_hidden = false
    and qaa.is_correct = true;

  v_pct := case when v_total > 0 then round((v_correct::numeric * 100.0) / v_total::numeric)::integer else 0 end;

  update public.quiz_attempts
  set status = 'submitted',
      score = v_correct,
      total_questions = v_total,
      percentage = v_pct,
      client_submission_id = coalesce(p_client_submission_id, client_submission_id),
      submitted_at = v_submitted_at,
      updated_at = v_submitted_at
  where id = v_attempt.id;

  return query select
    v_attempt.id,
    v_attempt.quiz_id,
    'submitted'::text,
    v_correct,
    v_total,
    v_pct,
    v_submitted_at;
end;
$$;
alter function public.score_quiz_attempt(uuid, text) owner to postgres;
revoke all on function public.score_quiz_attempt(uuid, text) from public, anon, authenticated;
grant execute on function public.score_quiz_attempt(uuid, text) to authenticated, service_role;

-- Post-Submission Graded Review Helper (returns correct_index & explanation ONLY when status = 'submitted')
create or replace function public.get_submitted_quiz_attempt_review(p_attempt_id uuid)
returns table (
  question_id uuid,
  topic_id uuid,
  sort_order integer,
  question_type text,
  source_category text,
  prompt text,
  options jsonb,
  selected_index integer,
  correct_index integer,
  is_correct boolean,
  explanation text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    q.id as question_id,
    q.topic_id,
    q.sort_order,
    q.question_type,
    q.source_category,
    q.prompt,
    q.options,
    qaa.selected_index,
    q.correct_index,
    coalesce(qaa.is_correct, false) as is_correct,
    q.explanation
  from public.quiz_attempts qa
  join public.shared_quiz_questions q
    on q.quiz_id = qa.quiz_id
   and q.is_hidden = false
  left join public.quiz_attempt_answers qaa
    on qaa.attempt_id = qa.id
   and qaa.question_id = q.id
  where qa.id = p_attempt_id
    and qa.user_id = auth.uid()
    and qa.status = 'submitted'
  order by q.sort_order asc, q.created_at asc;
$$;
alter function public.get_submitted_quiz_attempt_review(uuid) owner to postgres;
revoke all on function public.get_submitted_quiz_attempt_review(uuid) from public, anon, authenticated;
grant execute on function public.get_submitted_quiz_attempt_review(uuid) to authenticated, service_role;

commit;

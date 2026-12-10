-- =============================================================================
-- 0002_library_quizzes_timers.sql
-- Protected Materials (R2), Takedowns, Hybrid Shared AI Notes & Practice Quizzes
-- with 3-distinct-flag auto-hide trigger, Exam Timetable, Flip Course Timers,
-- and Study Sessions.
-- =============================================================================

create type material_kind as enum ('past_question', 'lecture_note', 'handout', 'media');
create type report_status as enum ('received', 'in_review', 'resolved');

create table public.course_materials (
  id uuid primary key default gen_random_uuid(),
  canonical_course_id uuid not null references public.canonical_courses(id) on delete cascade,
  course_offering_id uuid references public.course_offerings(id) on delete set null,
  title text not null,
  kind material_kind not null,
  academic_session text,
  r2_object_key text not null,
  mime_type text not null,
  file_size_bytes bigint not null check (file_size_bytes > 0 and file_size_bytes <= 52428800),
  uploaded_by uuid references public.profiles(id) on delete set null,
  is_published boolean not null default true,
  offline_ttl_days integer not null default 60,
  created_at timestamptz not null default now()
);

create table public.material_reports (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.course_materials(id) on delete cascade,
  reporter_id uuid references public.profiles(id) on delete set null,
  reporter_email text,
  reason text not null check (reason in ('wrong_course', 'wrong_session', 'inappropriate', 'ownership_claim')),
  details text,
  status report_status not null default 'received',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- Hybrid Shared Course Bank: AI Study Notes & Practice Quiz Questions
create table public.shared_topic_notes (
  id uuid primary key default gen_random_uuid(),
  canonical_course_id uuid not null references public.canonical_courses(id) on delete cascade,
  topic_id uuid not null references public.course_topics(id) on delete cascade,
  content_markdown text not null,
  source_citations jsonb not null default '[]'::jsonb,
  model_name text not null,
  is_hidden boolean not null default false,
  created_at timestamptz not null default now(),
  unique (topic_id)
);

create table public.shared_quiz_questions (
  id uuid primary key default gen_random_uuid(),
  canonical_course_id uuid not null references public.canonical_courses(id) on delete cascade,
  topic_id uuid references public.course_topics(id) on delete set null,
  question_type text not null check (question_type in ('mcq', 'true_false', 'theory')),
  source_category text not null check (source_category in ('curriculum', 'lecture_material', 'past_question')),
  prompt text not null,
  options jsonb,
  correct_index integer,
  reference_answer text,
  explanation text not null,
  is_hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.quiz_question_flags (
  question_id uuid not null references public.shared_quiz_questions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('wrong_answer', 'unclear', 'off_topic', 'outdated')),
  created_at timestamptz not null default now(),
  primary key (question_id, user_id)
);

-- Auto-hide shared quiz questions after 3 distinct student flags
create or replace function public.handle_quiz_flag_autohide()
returns trigger language plpgsql security definer as $$
declare
  flag_count integer;
begin
  select count(*) into flag_count from public.quiz_question_flags where question_id = new.question_id;
  if flag_count >= 3 then
    update public.shared_quiz_questions set is_hidden = true where id = new.question_id;
  end if;
  return new;
end;
$$;

create trigger trg_quiz_flag_autohide
  after insert on public.quiz_question_flags
  for each row execute function public.handle_quiz_flag_autohide();

-- Optional Exam Timetable per Student
create table public.exam_timetable_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_code text not null,
  course_title text not null,
  exam_date date not null,
  exam_time text not null default '09:00 AM',
  created_at timestamptz not null default now(),
  unique (user_id, course_code)
);

-- Flip-Style Allocated Course Timers (Max 5 per student)
create table public.course_timers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_code text not null,
  course_title text not null,
  allocated_minutes integer not null check (allocated_minutes between 10 and 240),
  created_at timestamptz not null default now()
);

create or replace function public.enforce_max_five_course_timers()
returns trigger language plpgsql as $$
declare
  timer_count integer;
begin
  select count(*) into timer_count from public.course_timers where user_id = new.user_id;
  if timer_count >= 5 then
    raise exception 'Maximum of 5 allocated course timers per student';
  end if;
  return new;
end;
$$;

create trigger trg_max_five_course_timers
  before insert on public.course_timers
  for each row execute function public.enforce_max_five_course_timers();

-- Persistent Study Sessions (Open Stopwatch & Course Timers)
create table public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_code text not null default 'General Study',
  mode text not null check (mode in ('course_timer', 'open_stopwatch')),
  started_at timestamptz not null,
  ended_at timestamptz,
  duration_seconds integer not null check (duration_seconds >= 0 and duration_seconds <= 86400),
  study_date_wat date not null default ((now() at time zone 'Africa/Lagos')::date),
  created_at timestamptz not null default now()
);

create index idx_study_sessions_user_date on public.study_sessions (user_id, study_date_wat desc);

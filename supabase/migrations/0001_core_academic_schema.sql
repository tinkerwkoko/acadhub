-- =============================================================================
-- 0001_core_academic_schema.sql
-- Institutions, Departments, Programmes (FT/PT), Canonical Courses, Offerings,
-- User Profiles, Scoped Course Rep Roles, and Immutable Audit Logs.
-- =============================================================================

create extension if not exists "pgcrypto";

create type programme_type as enum ('full_time', 'part_time');
create type academic_semester as enum ('first', 'second');
create type study_style as enum ('quiet', 'discussion', 'mixed');
create type study_tier as enum ('New', 'Bronze', 'Silver', 'Gold');
create type user_role as enum ('student', 'course_rep', 'owner');

create table public.institutions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  short_name text not null,
  is_pilot_active boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  slug text not null,
  name text not null,
  created_at timestamptz not null default now(),
  unique (institution_id, slug)
);

create table public.programmes (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id) on delete cascade,
  slug text not null unique,
  name text not null,
  programme_type programme_type not null,
  created_at timestamptz not null default now()
);

create table public.canonical_courses (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  description text,
  created_at timestamptz not null default now()
);

-- Strict FT/PT separation while sharing materials via canonical_course_id
create table public.course_offerings (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid not null references public.programmes(id) on delete cascade,
  canonical_course_id uuid not null references public.canonical_courses(id),
  slug text not null,
  course_code text not null,
  title text not null,
  academic_level text not null check (academic_level in ('100L', '200L', '300L', '400L', '500L')),
  semester academic_semester not null,
  units integer not null default 3 check (units between 1 and 6),
  is_suggested_week_one boolean not null default true,
  is_official_released boolean not null default false,
  created_at timestamptz not null default now(),
  unique (programme_id, slug)
);

create table public.course_topics (
  id uuid primary key default gen_random_uuid(),
  canonical_course_id uuid not null references public.canonical_courses(id) on delete cascade,
  sort_order integer not null,
  title text not null,
  youtube_url text,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  first_name text generated always as (split_part(full_name, ' ', 1)) stored,
  role user_role not null default 'student',
  institution_id uuid references public.institutions(id),
  department_id uuid references public.departments(id),
  programme_id uuid references public.programmes(id),
  academic_level text check (academic_level in ('100L', '200L', '300L', '400L', '500L')),
  active_semester academic_semester default 'first',
  study_style study_style default 'mixed',
  preferred_slot text default 'Weekday Evenings',
  opt_in_matching boolean not null default false,
  contact_handle text,
  study_tier study_tier not null default 'New',
  onboarding_completed_steps integer not null default 0,
  onboarding_total_steps integer not null default 7,
  ndpa_analytics_consent boolean not null default true,
  quiet_hours_start time not null default '22:00',
  quiet_hours_end time not null default '06:00',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.student_courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_offering_id uuid not null references public.course_offerings(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, course_offering_id)
);

create table public.student_topic_progress (
  user_id uuid not null references public.profiles(id) on delete cascade,
  topic_id uuid not null references public.course_topics(id) on delete cascade,
  completed boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);

-- Scoped Course Representative assignments
create table public.role_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_offering_id uuid not null references public.course_offerings(id) on delete cascade,
  granted_by uuid references public.profiles(id),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_table text not null,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

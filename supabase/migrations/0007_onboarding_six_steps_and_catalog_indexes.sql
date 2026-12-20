-- =============================================================================
-- 0007_onboarding_six_steps_and_catalog_indexes.sql
-- Align public.profiles.onboarding_total_steps default from 7 to 6 (matching
-- the optional exam-timetable frontend/API contract), safely backfill existing
-- profiles without losing completed onboarding progress, and add non-unique
-- catalog filter indexes for programmes and course_offerings.
-- =============================================================================

begin;

-- 1. Align onboarding_total_steps column default to 6
alter table public.profiles
  alter column onboarding_total_steps set default 6;

-- 2. Safely backfill existing profiles still carrying the legacy 7-step total.
--    Preserves each user's completed step count (only capping legacy 7/7 -> 6/6)
--    and leaves profiles already on 6 steps completely untouched.
update public.profiles
set
  onboarding_total_steps = 6,
  onboarding_completed_steps = least(onboarding_completed_steps, 6)
where onboarding_total_steps = 7;

-- 3. Add non-unique catalog filter indexes for Module 1 read endpoints
create index if not exists idx_programmes_department_id
  on public.programmes (department_id);

create index if not exists idx_course_offerings_programme_level_semester
  on public.course_offerings (programme_id, academic_level, semester);

commit;

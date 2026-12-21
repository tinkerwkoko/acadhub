-- =============================================================================
-- 0013_scheduled_study_blocks_and_continuity.sql
-- Extends public.course_timers for Scheduled Study Blocks (12-hour AM/PM start
-- & end times, countdown/stopwatch mode, persistent logged_seconds across
-- multiple study segments, and explicit paused vs completed vs abandoned states).
--
-- Forward-only, idempotent, preserves all existing timers and study_sessions.
-- =============================================================================

begin;

alter table public.course_timers
  add column if not exists scheduled_start_time text,
  add column if not exists scheduled_end_time text,
  add column if not exists timer_mode text not null default 'countdown',
  add column if not exists logged_seconds integer not null default 0,
  add column if not exists abandoned_at timestamptz;

-- Allow up to 720 minutes (12 hours) for a scheduled study block while keeping >= 10 min floor
alter table public.course_timers
  drop constraint if exists course_timers_allocated_minutes_check;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_course_timers_allocated_minutes'
      and conrelid = 'public.course_timers'::regclass
  ) then
    alter table public.course_timers
      add constraint chk_course_timers_allocated_minutes
      check (allocated_minutes between 10 and 720);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_course_timers_timer_mode'
      and conrelid = 'public.course_timers'::regclass
  ) then
    alter table public.course_timers
      add constraint chk_course_timers_timer_mode
      check (timer_mode in ('countdown', 'stopwatch'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_course_timers_logged_seconds'
      and conrelid = 'public.course_timers'::regclass
  ) then
    alter table public.course_timers
      add constraint chk_course_timers_logged_seconds
      check (logged_seconds >= 0 and logged_seconds <= 86400);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_course_timers_scheduled_times'
      and conrelid = 'public.course_timers'::regclass
  ) then
    alter table public.course_timers
      add constraint chk_course_timers_scheduled_times
      check (
        (scheduled_start_time is null and scheduled_end_time is null)
        or (
          scheduled_start_time ~ '^(0?[1-9]|1[0-2]):[0-5][0-9] (AM|PM)$'
          and scheduled_end_time ~ '^(0?[1-9]|1[0-2]):[0-5][0-9] (AM|PM)$'
        )
      );
  end if;
end $$;

-- Update status check to explicitly distinguish paused (resumable), completed, and abandoned
alter table public.course_timers
  drop constraint if exists chk_course_timers_status;

alter table public.course_timers
  add constraint chk_course_timers_status
  check (status in ('idle', 'running', 'paused', 'completed', 'abandoned'));

-- Preserve historical completed timers by migrating their accumulated_seconds into logged_seconds
update public.course_timers
set
  logged_seconds = accumulated_seconds,
  accumulated_seconds = 0
where status = 'completed'
  and logged_seconds = 0
  and accumulated_seconds > 0;

-- Index for fast per-block segment aggregation without N+1 queries
create index if not exists idx_study_sessions_user_timer
  on public.study_sessions (user_id, timer_id, ended_at desc nulls last)
  where timer_id is not null;

commit;

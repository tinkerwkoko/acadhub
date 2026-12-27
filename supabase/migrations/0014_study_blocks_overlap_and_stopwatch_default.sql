-- =============================================================================
-- 0014_study_blocks_overlap_and_stopwatch_default.sql
-- 1. Adds Africa/Lagos scheduled date (`scheduled_date_wat`) and half-open
--    minute-of-day bounds (`scheduled_start_minute`, `scheduled_end_minute`)
--    to `public.course_timers`.
-- 2. Enforces concurrency-safe non-overlapping scheduled study blocks per
--    student per WAT date via a PostgreSQL GiST exclusion constraint
--    (`btree_gist`), allowing adjacent intervals `[start, end)` and freeing
--    cancelled (`abandoned`) slots.
-- 3. Sets `stopwatch` as the default `timer_mode` while keeping `countdown`
--    valid for backward compatibility.
--
-- Forward-only, idempotent, zero data loss for pre-existing rows.
-- =============================================================================

begin;

create extension if not exists btree_gist;

alter table public.course_timers
  add column if not exists scheduled_date_wat date,
  add column if not exists scheduled_start_minute integer,
  add column if not exists scheduled_end_minute integer;

-- Make stopwatch (count-up) the default timer mode for new study blocks
alter table public.course_timers
  alter column timer_mode set default 'stopwatch';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_course_timers_scheduled_minutes'
      and conrelid = 'public.course_timers'::regclass
  ) then
    alter table public.course_timers
      add constraint chk_course_timers_scheduled_minutes
      check (
        (scheduled_start_minute is null and scheduled_end_minute is null)
        or (
          scheduled_date_wat is not null
          and scheduled_start_minute is not null
          and scheduled_end_minute is not null
          and scheduled_start_minute >= 0
          and scheduled_start_minute < 1440
          and scheduled_end_minute > scheduled_start_minute
          and scheduled_end_minute <= 1440
        )
      );
  end if;
end $$;

-- Safely backfill `scheduled_date_wat` and minute bounds for pre-existing
-- scheduled rows without losing or failing on any legacy overlapping rows.
do $$
declare
  rec record;
  v_date date;
  v_match text[];
  v_h12 integer;
  v_min integer;
  v_h24 integer;
  v_start_min integer;
  v_end_min integer;
  v_has_conflict boolean;
begin
  for rec in
    select id, user_id, scheduled_start_time, scheduled_end_time, status, created_at
    from public.course_timers
    where scheduled_start_time is not null
      and scheduled_end_time is not null
      and scheduled_start_minute is null
    order by created_at asc, id asc
  loop
    v_date := (rec.created_at at time zone 'Africa/Lagos')::date;

    v_match := regexp_match(rec.scheduled_start_time, '^(0?[1-9]|1[0-2]):([0-5][0-9]) (AM|PM)$');
    if v_match is null then
      continue;
    end if;
    v_h12 := v_match[1]::integer;
    v_min := v_match[2]::integer;
    v_h24 := (v_h12 % 12) + case when v_match[3] = 'PM' then 12 else 0 end;
    v_start_min := v_h24 * 60 + v_min;

    v_match := regexp_match(rec.scheduled_end_time, '^(0?[1-9]|1[0-2]):([0-5][0-9]) (AM|PM)$');
    if v_match is null then
      continue;
    end if;
    v_h12 := v_match[1]::integer;
    v_min := v_match[2]::integer;
    v_h24 := (v_h12 % 12) + case when v_match[3] = 'PM' then 12 else 0 end;
    v_end_min := v_h24 * 60 + v_min;

    if v_end_min <= v_start_min then
      continue;
    end if;

    select exists (
      select 1
      from public.course_timers existing
      where existing.user_id = rec.user_id
        and existing.id <> rec.id
        and existing.scheduled_date_wat = v_date
        and existing.scheduled_start_minute is not null
        and existing.scheduled_end_minute is not null
        and existing.status <> 'abandoned'
        and int4range(existing.scheduled_start_minute, existing.scheduled_end_minute, '[)')
            && int4range(v_start_min, v_end_min, '[)')
    ) into v_has_conflict;

    if rec.status = 'abandoned' or not v_has_conflict then
      update public.course_timers
      set
        scheduled_date_wat = v_date,
        scheduled_start_minute = v_start_min,
        scheduled_end_minute = v_end_min
      where id = rec.id;
    else
      -- Legacy pre-migration overlapping row: record date only so migration
      -- remains non-destructive while all new/edited rows enforce strict exclusion.
      update public.course_timers
      set scheduled_date_wat = v_date
      where id = rec.id;
    end if;
  end loop;
end $$;

-- Database-level concurrency-safe exclusion constraint preventing overlapping
-- scheduled blocks per student on the same Africa/Lagos date.
-- Half-open `[start, end)` allows adjacent blocks (e.g. 10:00 AM–12:00 PM and 12:00 PM–2:00 PM).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'excl_course_timers_no_overlap_per_user_day'
      and conrelid = 'public.course_timers'::regclass
  ) then
    alter table public.course_timers
      add constraint excl_course_timers_no_overlap_per_user_day
      exclude using gist (
        user_id with =,
        scheduled_date_wat with =,
        int4range(scheduled_start_minute, scheduled_end_minute, '[)') with &&
      )
      where (
        scheduled_date_wat is not null
        and scheduled_start_minute is not null
        and scheduled_end_minute is not null
        and status <> 'abandoned'
      );
  end if;
end $$;

-- Helpful lookup index for same-user same-date scheduled block queries
create index if not exists idx_course_timers_user_scheduled_date
  on public.course_timers (user_id, scheduled_date_wat, scheduled_start_minute)
  where scheduled_date_wat is not null and status <> 'abandoned';

commit;

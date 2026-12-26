import { ACADHUB_CONFIG } from '@acadhub/shared';
import type { StudyTimerApiResponse, StudyTimerModeApi } from '../../lib/apiClient';

export const MIN_STUDY_TIMER_MINUTES = 10;
export const MAX_STUDY_TIMER_MINUTES = 720; // 12 hours max scheduled study block

export const CLOCK_HOURS_12 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
export const CLOCK_MINUTES_STEP = ['00', '15', '30', '45'] as const;
export const CLOCK_PERIODS = ['AM', 'PM'] as const;
export type ClockPeriod = (typeof CLOCK_PERIODS)[number];

const TWELVE_HOUR_REGEX = /^(0?[1-9]|1[0-2]):([0-5][0-9])\s*(AM|PM)$/i;

export interface Parsed12HourClock {
  hour12: number;
  minute: number;
  period: ClockPeriod;
  minutesSinceMidnight: number;
  normalized: string;
}

export function format12HourClock(hour12: number, minute: number, period: ClockPeriod): string {
  const safeHour = Math.max(1, Math.min(12, Math.floor(hour12)));
  const safeMin = Math.max(0, Math.min(59, Math.floor(minute)));
  return `${String(safeHour).padStart(2, '0')}:${String(safeMin).padStart(2, '0')} ${period}`;
}

export function parse12HourClock(raw: string): Parsed12HourClock | null {
  const match = TWELVE_HOUR_REGEX.exec(raw.trim());
  if (!match) return null;
  const hour12 = Number.parseInt(match[1] ?? '0', 10);
  const minute = Number.parseInt(match[2] ?? '0', 10);
  const period = (match[3] ?? 'AM').toUpperCase() as ClockPeriod;
  if (hour12 < 1 || hour12 > 12 || minute < 0 || minute > 59) return null;

  let hour24 = hour12 % 12;
  if (period === 'PM') hour24 += 12;

  return {
    hour12,
    minute,
    period,
    minutesSinceMidnight: hour24 * 60 + minute,
    normalized: format12HourClock(hour12, minute, period)
  };
}

export function calculateScheduledBlockDuration(
  startRaw: string,
  endRaw: string
):
  | {
      ok: true;
      allocatedMinutes: number;
      normalizedStart: string;
      normalizedEnd: string;
      startMinute: number;
      endMinute: number;
    }
  | { ok: false; error: string } {
  const start = parse12HourClock(startRaw);
  const end = parse12HourClock(endRaw);
  if (!start || !end) {
    return { ok: false, error: 'Select valid 12-hour AM/PM start and end times.' };
  }
  const diff = end.minutesSinceMidnight - start.minutesSinceMidnight;
  if (diff <= 0) {
    return {
      ok: false,
      error: 'End time must be after start time (zero or negative study blocks are not allowed).'
    };
  }
  if (diff < MIN_STUDY_TIMER_MINUTES) {
    return {
      ok: false,
      error: `Study block duration must be at least ${MIN_STUDY_TIMER_MINUTES} minutes.`
    };
  }
  if (diff > MAX_STUDY_TIMER_MINUTES) {
    return {
      ok: false,
      error: `Study block duration cannot exceed ${MAX_STUDY_TIMER_MINUTES / 60} hours.`
    };
  }
  return {
    ok: true,
    allocatedMinutes: diff,
    normalizedStart: start.normalized,
    normalizedEnd: end.normalized,
    startMinute: start.minutesSinceMidnight,
    endMinute: end.minutesSinceMidnight
  };
}

export interface TimeSlotOption {
  value: string; // e.g. "10:30 AM"
  minutesSinceMidnight: number;
  hourGroupLabel: string; // e.g. "10 AM"
  durationLabel?: string; // e.g. "1h 30m" for End Time picker
  disabled?: boolean;
  conflictLabel?: string;
}

export interface TimeSlotHourGroup {
  groupLabel: string;
  options: TimeSlotOption[];
}

export function minutesTo12HourLabel(minutesSinceMidnight: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.floor(minutesSinceMidnight)));
  const hour24 = Math.floor(clamped / 60);
  const minute = clamped % 60;
  const period: ClockPeriod = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return format12HourClock(hour12, minute, period);
}

export function minutesToHourGroupLabel(minutesSinceMidnight: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.floor(minutesSinceMidnight)));
  const hour24 = Math.floor(clamped / 60);
  const period: ClockPeriod = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12} ${period}`;
}

export function intervalsOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function extractBlockMinuteWindow(
  block: Pick<
    StudyTimerApiResponse,
    'scheduledStartTime' | 'scheduledEndTime' | 'scheduledStartMinute' | 'scheduledEndMinute'
  >
): { startMinute: number; endMinute: number } | null {
  if (
    typeof block.scheduledStartMinute === 'number' &&
    typeof block.scheduledEndMinute === 'number' &&
    block.scheduledEndMinute > block.scheduledStartMinute
  ) {
    return {
      startMinute: block.scheduledStartMinute,
      endMinute: block.scheduledEndMinute
    };
  }
  if (block.scheduledStartTime && block.scheduledEndTime) {
    const start = parse12HourClock(block.scheduledStartTime);
    const end = parse12HourClock(block.scheduledEndTime);
    if (start && end && end.minutesSinceMidnight > start.minutesSinceMidnight) {
      return {
        startMinute: start.minutesSinceMidnight,
        endMinute: end.minutesSinceMidnight
      };
    }
  }
  return null;
}

export function findOverlappingBlockOnDate(params: {
  scheduledDateWat: string;
  startMinute: number;
  endMinute: number;
  existingBlocks: readonly StudyTimerApiResponse[];
  excludeTimerId?: string;
}): StudyTimerApiResponse | null {
  for (const block of params.existingBlocks) {
    if (params.excludeTimerId && block.id === params.excludeTimerId) continue;
    if (block.status === 'abandoned') continue;
    const blockDate = block.scheduledDateWat ?? getWatTodayIso(new Date(block.createdAt));
    if (blockDate !== params.scheduledDateWat) continue;
    const window = extractBlockMinuteWindow(block);
    if (!window) continue;
    if (intervalsOverlap(params.startMinute, params.endMinute, window.startMinute, window.endMinute)) {
      return block;
    }
  }
  return null;
}

export function formatBlockConflictMessage(conflict: StudyTimerApiResponse): string {
  const windowText =
    conflict.scheduledStartTime && conflict.scheduledEndTime
      ? `${conflict.scheduledStartTime} – ${conflict.scheduledEndTime}`
      : 'an existing time slot';
  const suggestion = conflict.scheduledEndTime
    ? ` Try starting at ${conflict.scheduledEndTime} or pick another slot.`
    : ' Choose a non-overlapping time window.';
  return `Overlaps with your ${conflict.courseCode} block (${windowText}).${suggestion}`;
}

/**
 * Generates clean 15-minute start-time slots across the full 12-hour AM/PM day
 * (00:00 -> 23:30 so at least one 15-min end time always exists), marking any
 * start instant that falls inside an existing non-abandoned block on `scheduledDateWat`.
 */
export function buildStartTimeOptions(params?: {
  scheduledDateWat?: string;
  existingBlocks?: readonly StudyTimerApiResponse[];
  excludeTimerId?: string;
  stepMinutes?: number;
}): TimeSlotOption[] {
  const step = params?.stepMinutes ?? 15;
  const options: TimeSlotOption[] = [];

  for (let m = 0; m <= 1440 - step * 2; m += step) {
    let conflictLabel: string | undefined;
    if (params?.scheduledDateWat && params.existingBlocks?.length) {
      // A start time is blocked if an existing block already occupies `[m, m + step)`
      const conflict = findOverlappingBlockOnDate({
        scheduledDateWat: params.scheduledDateWat,
        startMinute: m,
        endMinute: m + step,
        existingBlocks: params.existingBlocks,
        excludeTimerId: params.excludeTimerId
      });
      if (conflict) {
        conflictLabel = `Booked · ${conflict.courseCode}`;
      }
    }
    options.push({
      value: minutesTo12HourLabel(m),
      minutesSinceMidnight: m,
      hourGroupLabel: minutesToHourGroupLabel(m),
      disabled: Boolean(conflictLabel),
      conflictLabel
    });
  }
  return options;
}

/**
 * Generates valid end-time slots strictly after `startRaw` (up to 12 hours),
 * displaying readable duration hints (Teams-style) and flagging any end time
 * whose `[start, end)` range would cross an existing block on `scheduledDateWat`.
 */
export function buildEndTimeOptionsForStart(params: {
  startRaw: string;
  scheduledDateWat?: string;
  existingBlocks?: readonly StudyTimerApiResponse[];
  excludeTimerId?: string;
  stepMinutes?: number;
}): TimeSlotOption[] {
  const start = parse12HourClock(params.startRaw);
  if (!start) return [];
  const step = params.stepMinutes ?? 15;
  const maxEnd = Math.min(1439, start.minutesSinceMidnight + MAX_STUDY_TIMER_MINUTES);
  const options: TimeSlotOption[] = [];

  for (let endMin = start.minutesSinceMidnight + step; endMin <= maxEnd; endMin += step) {
    const durationMin = endMin - start.minutesSinceMidnight;
    if (durationMin < MIN_STUDY_TIMER_MINUTES) continue;

    let conflictLabel: string | undefined;
    if (params.scheduledDateWat && params.existingBlocks?.length) {
      const conflict = findOverlappingBlockOnDate({
        scheduledDateWat: params.scheduledDateWat,
        startMinute: start.minutesSinceMidnight,
        endMinute: endMin,
        existingBlocks: params.existingBlocks,
        excludeTimerId: params.excludeTimerId
      });
      if (conflict) {
        conflictLabel = `Overlaps ${conflict.courseCode}`;
      }
    }

    options.push({
      value: minutesTo12HourLabel(endMin),
      minutesSinceMidnight: endMin,
      hourGroupLabel: minutesToHourGroupLabel(endMin),
      durationLabel: formatMinutesReadable(durationMin),
      disabled: Boolean(conflictLabel),
      conflictLabel
    });
  }
  return options;
}

/**
 * When a student picks a new start time, smoothly keeps the previous block duration
 * (default 60–120 min) if valid and non-overlapping, or picks the nearest valid end time.
 */
export function adjustEndTimeForNewStart(params: {
  newStartRaw: string;
  previousStartRaw: string;
  previousEndRaw: string;
  scheduledDateWat?: string;
  existingBlocks?: readonly StudyTimerApiResponse[];
  excludeTimerId?: string;
}): string {
  const newStart = parse12HourClock(params.newStartRaw);
  if (!newStart) return params.previousEndRaw;

  const prevStart = parse12HourClock(params.previousStartRaw);
  const prevEnd = parse12HourClock(params.previousEndRaw);
  const prevDuration =
    prevStart && prevEnd && prevEnd.minutesSinceMidnight > prevStart.minutesSinceMidnight
      ? prevEnd.minutesSinceMidnight - prevStart.minutesSinceMidnight
      : 60;

  const endOptions = buildEndTimeOptionsForStart({
    startRaw: params.newStartRaw,
    scheduledDateWat: params.scheduledDateWat,
    existingBlocks: params.existingBlocks,
    excludeTimerId: params.excludeTimerId
  });

  const desiredEndMin = newStart.minutesSinceMidnight + prevDuration;
  const exactValid = endOptions.find(
    (opt) => !opt.disabled && opt.minutesSinceMidnight === desiredEndMin
  );
  if (exactValid) return exactValid.value;

  const firstValid = endOptions.find((opt) => !opt.disabled);
  if (firstValid) return firstValid.value;

  return endOptions[0]?.value ?? params.previousEndRaw;
}

export function groupTimeOptionsByHour(options: readonly TimeSlotOption[]): TimeSlotHourGroup[] {
  const groups: TimeSlotHourGroup[] = [];
  for (const opt of options) {
    const last = groups[groups.length - 1];
    if (last && last.groupLabel === opt.hourGroupLabel) {
      last.options.push(opt);
    } else {
      groups.push({ groupLabel: opt.hourGroupLabel, options: [opt] });
    }
  }
  return groups;
}

/** Suggests a clean default non-overlapping slot (preferring 10:00 AM–12:00 PM or next free 1-hr slot). */
export function suggestInitialStudySlot(params: {
  scheduledDateWat: string;
  existingBlocks: readonly StudyTimerApiResponse[];
}): { startTime: string; endTime: string } {
  const preferredStart = 10 * 60; // 10:00 AM
  const preferredEnd = 12 * 60; // 12:00 PM
  if (
    !findOverlappingBlockOnDate({
      scheduledDateWat: params.scheduledDateWat,
      startMinute: preferredStart,
      endMinute: preferredEnd,
      existingBlocks: params.existingBlocks
    })
  ) {
    return { startTime: '10:00 AM', endTime: '12:00 PM' };
  }

  for (let start = 8 * 60; start <= 21 * 60; start += 30) {
    const end = start + 60;
    if (
      !findOverlappingBlockOnDate({
        scheduledDateWat: params.scheduledDateWat,
        startMinute: start,
        endMinute: end,
        existingBlocks: params.existingBlocks
      })
    ) {
      return {
        startTime: minutesTo12HourLabel(start),
        endTime: minutesTo12HourLabel(end)
      };
    }
  }

  return { startTime: '10:00 AM', endTime: '11:00 AM' };
}

export function formatFlipParts(totalSeconds: number): { hh: string; mm: string; ss: string } {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return {
    hh: String(hrs).padStart(2, '0'),
    mm: String(mins).padStart(2, '0'),
    ss: String(secs).padStart(2, '0')
  };
}

export function formatDurationReadable(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  if (safe < 60) {
    return `${safe}s`;
  }
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hrs === 0) {
    return `${mins} min`;
  }
  if (mins === 0) {
    return `${hrs} ${hrs === 1 ? 'hr' : 'hrs'}`;
  }
  return `${hrs}h ${mins}m`;
}

export function formatMinutesReadable(totalMinutes: number): string {
  return formatDurationReadable(Math.max(0, Math.floor(totalMinutes)) * 60);
}

export function formatHoursOneDecimal(totalSeconds: number): string {
  return (Math.max(0, totalSeconds) / 3600).toFixed(1);
}

/**
 * Derives live logged, unlogged, total elapsed, and remaining seconds strictly
 * from persisted server fields (`loggedSeconds` + `accumulatedSeconds` + `startedAt`)
 * adjusted by server clock offset, so page reloads, tab suspension, and multi-segment
 * study blocks stay accurate without counting paused time.
 */
export function computeLiveTimerDisplay(
  timer: Pick<
    StudyTimerApiResponse,
    'status' | 'allocatedMinutes' | 'accumulatedSeconds' | 'startedAt'
  > & { loggedSeconds?: number },
  nowMs: number,
  serverClockOffsetMs = 0
): {
  allocatedSeconds: number;
  loggedSeconds: number;
  unloggedElapsedSeconds: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  progressPercent: number;
} {
  const allocatedSeconds = Math.max(60, timer.allocatedMinutes * 60);
  const loggedSeconds = Math.max(0, timer.loggedSeconds ?? 0);
  let unloggedElapsedSeconds = Math.max(0, timer.accumulatedSeconds);

  if (timer.status === 'running' && timer.startedAt) {
    const startMs = Date.parse(timer.startedAt);
    if (Number.isFinite(startMs)) {
      const serverNowMs = nowMs + serverClockOffsetMs;
      const runningDelta = Math.max(0, Math.floor((serverNowMs - startMs) / 1000));
      unloggedElapsedSeconds = Math.min(86400, unloggedElapsedSeconds + runningDelta);
    }
  }

  const elapsedSeconds = Math.min(86400, loggedSeconds + unloggedElapsedSeconds);
  const remainingSeconds = Math.max(0, allocatedSeconds - elapsedSeconds);
  const progressPercent = Math.min(100, Math.round((elapsedSeconds / allocatedSeconds) * 100));

  return {
    allocatedSeconds,
    loggedSeconds,
    unloggedElapsedSeconds,
    elapsedSeconds,
    remainingSeconds,
    progressPercent
  };
}

export function validateScheduledStudyBlockForm(input: {
  courseOfferingId: string;
  name: string;
  scheduledDateWat?: string;
  scheduledStartTime: string;
  scheduledEndTime: string;
  timerMode?: StudyTimerModeApi;
  currentTimerCount: number;
  existingBlocks?: readonly StudyTimerApiResponse[];
  excludeTimerId?: string;
  maxTimers?: number;
}):
  | {
      ok: true;
      payload: {
        courseOfferingId: string;
        name?: string;
        scheduledDateWat: string;
        scheduledStartTime: string;
        scheduledEndTime: string;
        timerMode: StudyTimerModeApi;
        allocatedMinutes: number;
      };
    }
  | { ok: false; error: string } {
  const maxTimers = input.maxTimers ?? ACADHUB_CONFIG.maxAllocatedCourseTimers;
  if (!input.excludeTimerId && input.currentTimerCount >= maxTimers) {
    return {
      ok: false,
      error: `You have reached the maximum of ${maxTimers} study blocks. Delete one before creating another.`
    };
  }
  if (!input.courseOfferingId.trim()) {
    return { ok: false, error: 'Select one of your enrolled courses.' };
  }
  const scheduledDateWat = input.scheduledDateWat?.trim() || getWatTodayIso();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduledDateWat)) {
    return { ok: false, error: 'Select a valid study date.' };
  }
  const calc = calculateScheduledBlockDuration(input.scheduledStartTime, input.scheduledEndTime);
  if (!calc.ok) {
    return calc;
  }
  if (input.existingBlocks?.length) {
    const conflict = findOverlappingBlockOnDate({
      scheduledDateWat,
      startMinute: calc.startMinute,
      endMinute: calc.endMinute,
      existingBlocks: input.existingBlocks,
      excludeTimerId: input.excludeTimerId
    });
    if (conflict) {
      return { ok: false, error: formatBlockConflictMessage(conflict) };
    }
  }
  const trimmedName = input.name.trim();
  if (trimmedName.length > 80) {
    return { ok: false, error: 'Study block label must be 80 characters or fewer.' };
  }
  return {
    ok: true,
    payload: {
      courseOfferingId: input.courseOfferingId.trim(),
      name: trimmedName || undefined,
      scheduledDateWat,
      scheduledStartTime: calc.normalizedStart,
      scheduledEndTime: calc.normalizedEnd,
      timerMode: input.timerMode ?? 'stopwatch',
      allocatedMinutes: calc.allocatedMinutes
    }
  };
}

/** Backwards-compatible wrapper for minute-based validation tests. */
export function validateCreateTimerForm(input: {
  courseOfferingId: string;
  name: string;
  allocatedMinutes: number;
  currentTimerCount: number;
  maxTimers?: number;
}): { ok: true; payload: { courseOfferingId: string; name?: string; allocatedMinutes: number } } | { ok: false; error: string } {
  const maxTimers = input.maxTimers ?? ACADHUB_CONFIG.maxAllocatedCourseTimers;
  if (input.currentTimerCount >= maxTimers) {
    return {
      ok: false,
      error: `You have reached the maximum of ${maxTimers} study timers. Delete one before creating another.`
    };
  }
  if (!input.courseOfferingId.trim()) {
    return { ok: false, error: 'Select one of your enrolled courses.' };
  }
  const mins = Number(input.allocatedMinutes);
  if (!Number.isInteger(mins) || mins < MIN_STUDY_TIMER_MINUTES || mins > MAX_STUDY_TIMER_MINUTES) {
    return {
      ok: false,
      error: `Set a study duration between ${MIN_STUDY_TIMER_MINUTES} and ${MAX_STUDY_TIMER_MINUTES} minutes.`
    };
  }
  const trimmedName = input.name.trim();
  if (trimmedName.length > 80) {
    return { ok: false, error: 'Timer label must be 80 characters or fewer.' };
  }
  return {
    ok: true,
    payload: {
      courseOfferingId: input.courseOfferingId.trim(),
      name: trimmedName || undefined,
      allocatedMinutes: mins
    }
  };
}

export function validateCustomDateRange(
  fromDate: string,
  toDate: string
): { ok: true } | { ok: false; error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
    return { ok: false, error: 'Choose valid start and end dates.' };
  }
  if (fromDate > toDate) {
    return { ok: false, error: 'End date must be on or after the start date.' };
  }
  const diffDays =
    Math.round((Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / 86_400_000) +
    1;
  if (diffDays > 366) {
    return { ok: false, error: 'Custom date range cannot exceed 366 days.' };
  }
  return { ok: true };
}

export function createStudyIdempotencyKey(prefix: 'timer' | 'segment' | 'stopwatch'): string {
  const rand =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}:${rand}`;
}

export function getWatTodayIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

export function shiftIsoDateLocal(isoDate: string, deltaDays: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`) + deltaDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

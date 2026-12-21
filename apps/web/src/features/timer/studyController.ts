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
  | { ok: true; allocatedMinutes: number; normalizedStart: string; normalizedEnd: string }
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
    normalizedEnd: end.normalized
  };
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
  scheduledStartTime: string;
  scheduledEndTime: string;
  timerMode: StudyTimerModeApi;
  currentTimerCount: number;
  maxTimers?: number;
}):
  | {
      ok: true;
      payload: {
        courseOfferingId: string;
        name?: string;
        scheduledStartTime: string;
        scheduledEndTime: string;
        timerMode: StudyTimerModeApi;
        allocatedMinutes: number;
      };
    }
  | { ok: false; error: string } {
  const maxTimers = input.maxTimers ?? ACADHUB_CONFIG.maxAllocatedCourseTimers;
  if (input.currentTimerCount >= maxTimers) {
    return {
      ok: false,
      error: `You have reached the maximum of ${maxTimers} study blocks. Delete one before creating another.`
    };
  }
  if (!input.courseOfferingId.trim()) {
    return { ok: false, error: 'Select one of your enrolled courses.' };
  }
  const calc = calculateScheduledBlockDuration(input.scheduledStartTime, input.scheduledEndTime);
  if (!calc.ok) {
    return calc;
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
      scheduledStartTime: calc.normalizedStart,
      scheduledEndTime: calc.normalizedEnd,
      timerMode: input.timerMode,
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

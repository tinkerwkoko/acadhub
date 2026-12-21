import { ACADHUB_CONFIG } from '@acadhub/shared';
import type { StudyTimerApiResponse } from '../../lib/apiClient';

export const MIN_STUDY_TIMER_MINUTES = 10;
export const MAX_STUDY_TIMER_MINUTES = 240;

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

export function formatHoursOneDecimal(totalSeconds: number): string {
  return (Math.max(0, totalSeconds) / 3600).toFixed(1);
}

/**
 * Derives live elapsed and remaining seconds strictly from persisted server
 * timestamps (`startedAt` + `accumulatedSeconds`) adjusted by server clock offset,
 * so page reloads, backgrounded tabs, and cross-device switches stay accurate.
 */
export function computeLiveTimerDisplay(
  timer: Pick<
    StudyTimerApiResponse,
    'status' | 'allocatedMinutes' | 'accumulatedSeconds' | 'startedAt'
  >,
  nowMs: number,
  serverClockOffsetMs = 0
): { allocatedSeconds: number; elapsedSeconds: number; remainingSeconds: number; progressPercent: number } {
  const allocatedSeconds = Math.max(60, timer.allocatedMinutes * 60);
  let elapsedSeconds = Math.max(0, timer.accumulatedSeconds);

  if (timer.status === 'running' && timer.startedAt) {
    const startMs = Date.parse(timer.startedAt);
    if (Number.isFinite(startMs)) {
      const serverNowMs = nowMs + serverClockOffsetMs;
      const runningDelta = Math.max(0, Math.floor((serverNowMs - startMs) / 1000));
      elapsedSeconds = Math.min(86400, elapsedSeconds + runningDelta);
    }
  }

  const remainingSeconds = Math.max(0, allocatedSeconds - elapsedSeconds);
  const progressPercent = Math.min(100, Math.round((elapsedSeconds / allocatedSeconds) * 100));

  return { allocatedSeconds, elapsedSeconds, remainingSeconds, progressPercent };
}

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

export function createStudyIdempotencyKey(prefix: 'timer' | 'stopwatch'): string {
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

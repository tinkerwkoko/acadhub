import { ACADHUB_CONFIG, type StudyTier } from '@acadhub/shared';
import { z } from 'zod';

export const STUDY_TIMER_STATUSES = [
  'idle',
  'running',
  'paused',
  'completed',
  'abandoned'
] as const;
export type StudyTimerStatus = (typeof STUDY_TIMER_STATUSES)[number];

export const STUDY_TIMER_MODES = ['countdown', 'stopwatch'] as const;
export type StudyTimerMode = (typeof STUDY_TIMER_MODES)[number];

export const STUDY_SESSION_MODES = ['course_timer', 'open_stopwatch'] as const;
export type StudySessionMode = (typeof STUDY_SESSION_MODES)[number];

export const STUDY_ANALYTICS_RANGES = ['yesterday', '7d', '30d', 'custom'] as const;
export type StudyAnalyticsRange = (typeof STUDY_ANALYTICS_RANGES)[number];

export const MAX_STUDY_TIMERS = ACADHUB_CONFIG.maxAllocatedCourseTimers; // 5
export const MIN_TIMER_MINUTES = 10;
export const MAX_TIMER_MINUTES = 720; // 12 hours max scheduled study block
export const MAX_SESSION_DURATION_SECONDS = 12 * 3600; // 12 hours max single session
export const QUALIFYING_STUDY_DAY_SECONDS = ACADHUB_CONFIG.weeklyStreakQualifyingMinutes * 60; // 1200s (20 min)

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const twelveHourTimeRegex = /^(0?[1-9]|1[0-2]):([0-5][0-9])\s*(AM|PM)$/i;

/**
 * Parses a conventional 12-hour clock string (e.g. "10:00 AM", "12:00 PM") into
 * minutes since midnight (0..1439) and normalized "HH:MM AM/PM" display text.
 */
export function parse12HourClockTime(
  raw: string
): { minutesSinceMidnight: number; normalized: string } | null {
  const match = twelveHourTimeRegex.exec(raw.trim());
  if (!match) return null;
  const hour12 = Number.parseInt(match[1] ?? '0', 10);
  const minute = Number.parseInt(match[2] ?? '0', 10);
  const period = (match[3] ?? 'AM').toUpperCase() as 'AM' | 'PM';

  if (hour12 < 1 || hour12 > 12 || minute < 0 || minute > 59) {
    return null;
  }

  let hour24 = hour12 % 12;
  if (period === 'PM') {
    hour24 += 12;
  }

  const normalized = `${String(hour12).padStart(2, '0')}:${String(minute).padStart(2, '0')} ${period}`;
  return {
    minutesSinceMidnight: hour24 * 60 + minute,
    normalized
  };
}

/**
 * Calculates positive allocated minutes between a 12-hour start and end time on the same day.
 * Rejects zero-duration, negative-duration, < 10 min, and > 12 hour ranges.
 */
export function calculateScheduledBlockMinutes(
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
  const start = parse12HourClockTime(startRaw);
  const end = parse12HourClockTime(endRaw);
  if (!start || !end) {
    return {
      ok: false,
      error: 'Use 12-hour AM/PM times such as 10:00 AM and 12:00 PM.'
    };
  }
  const diff = end.minutesSinceMidnight - start.minutesSinceMidnight;
  if (diff <= 0) {
    return {
      ok: false,
      error: 'End time must be after start time (zero or negative study blocks are not allowed).'
    };
  }
  if (diff < MIN_TIMER_MINUTES) {
    return {
      ok: false,
      error: `Study block duration must be at least ${MIN_TIMER_MINUTES} minutes.`
    };
  }
  if (diff > MAX_TIMER_MINUTES) {
    return {
      ok: false,
      error: `Study block duration cannot exceed ${MAX_TIMER_MINUTES / 60} hours.`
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

/**
 * Half-open interval `[start, end)` overlap check.
 * Allows adjacent blocks where one ends exactly when the next begins (`aEnd === bStart`).
 */
export function intervalsOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export interface SchedulableBlockLike {
  id: string;
  courseCode: string;
  name?: string | null;
  status: string;
  scheduledDateWat: string | null;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  scheduledStartMinute?: number | null;
  scheduledEndMinute?: number | null;
}

/**
 * Finds any non-abandoned scheduled study block on the same Africa/Lagos date
 * whose `[startMinute, endMinute)` interval overlaps the candidate interval.
 * Excludes `excludeTimerId` when editing an existing block.
 */
export function findOverlappingStudyBlock<T extends SchedulableBlockLike>(params: {
  scheduledDateWat: string;
  startMinute: number;
  endMinute: number;
  existingBlocks: readonly T[];
  excludeTimerId?: string;
}): T | null {
  for (const block of params.existingBlocks) {
    if (params.excludeTimerId && block.id === params.excludeTimerId) {
      continue;
    }
    if (block.status === 'abandoned') {
      continue;
    }
    if (block.scheduledDateWat !== params.scheduledDateWat) {
      continue;
    }
    let existingStart = block.scheduledStartMinute ?? null;
    let existingEnd = block.scheduledEndMinute ?? null;
    if ((existingStart === null || existingEnd === null) && block.scheduledStartTime && block.scheduledEndTime) {
      const parsedStart = parse12HourClockTime(block.scheduledStartTime);
      const parsedEnd = parse12HourClockTime(block.scheduledEndTime);
      if (parsedStart && parsedEnd) {
        existingStart = parsedStart.minutesSinceMidnight;
        existingEnd = parsedEnd.minutesSinceMidnight;
      }
    }
    if (existingStart === null || existingEnd === null) {
      continue;
    }
    if (intervalsOverlap(params.startMinute, params.endMinute, existingStart, existingEnd)) {
      return block;
    }
  }
  return null;
}

export function formatStudyBlockConflictMessage(
  conflict: Pick<SchedulableBlockLike, 'courseCode' | 'scheduledStartTime' | 'scheduledEndTime' | 'scheduledDateWat'>
): string {
  const windowText =
    conflict.scheduledStartTime && conflict.scheduledEndTime
      ? `${conflict.scheduledStartTime} – ${conflict.scheduledEndTime}`
      : 'an existing time slot';
  const dateSuffix = conflict.scheduledDateWat ? ` on ${conflict.scheduledDateWat}` : '';
  const suggestion = conflict.scheduledEndTime
    ? ` Choose another time or start at ${conflict.scheduledEndTime}.`
    : ' Choose a non-overlapping time window.';
  return `This time overlaps with your ${conflict.courseCode} study block (${windowText})${dateSuffix}.${suggestion}`;
}

const optionalIdempotencyKeySchema = z
  .string()
  .trim()
  .min(8, 'Idempotency key must be at least 8 characters.')
  .max(120, 'Idempotency key must be 120 characters or fewer.')
  .regex(/^[a-zA-Z0-9._:-]+$/, 'Idempotency key contains unsupported characters.')
  .optional();

export const timerIdParamSchema = z.string().uuid('Timer ID must be a valid UUID.');

export const createStudyTimerSchema = z
  .object({
    courseOfferingId: z.string().uuid('Select a valid enrolled course.'),
    name: z
      .string()
      .trim()
      .min(1, 'Timer name cannot be empty.')
      .max(80, 'Timer name must be 80 characters or fewer.')
      .optional(),
    scheduledDateWat: z
      .string()
      .regex(isoDateRegex, 'scheduledDateWat must use YYYY-MM-DD format.')
      .optional(),
    scheduledStartTime: z.string().trim().optional(),
    scheduledEndTime: z.string().trim().optional(),
    timerMode: z.enum(STUDY_TIMER_MODES).default('stopwatch'),
    allocatedMinutes: z
      .number()
      .int('Duration must be a whole number of minutes.')
      .min(MIN_TIMER_MINUTES, `Timer duration must be at least ${MIN_TIMER_MINUTES} minutes.`)
      .max(MAX_TIMER_MINUTES, `Timer duration must be ${MAX_TIMER_MINUTES} minutes or fewer.`)
      .optional()
  })
  .superRefine((val, ctx) => {
    const hasStart = Boolean(val.scheduledStartTime);
    const hasEnd = Boolean(val.scheduledEndTime);

    if (hasStart !== hasEnd) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasStart ? 'scheduledEndTime' : 'scheduledStartTime'],
        message: 'Provide both start time and end time (e.g. 10:00 AM and 12:00 PM).'
      });
      return;
    }

    if (hasStart && hasEnd) {
      const calc = calculateScheduledBlockMinutes(val.scheduledStartTime!, val.scheduledEndTime!);
      if (!calc.ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['scheduledEndTime'],
          message: calc.error
        });
      }
      return;
    }

    if (val.allocatedMinutes === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['scheduledStartTime'],
        message: 'Provide a start and end time (AM/PM) or an allocated duration in minutes.'
      });
    }
  });

export type CreateStudyTimerInput = z.infer<typeof createStudyTimerSchema>;

export const updateStudyTimerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Timer name cannot be empty.')
      .max(80, 'Timer name must be 80 characters or fewer.')
      .nullable()
      .optional(),
    scheduledDateWat: z
      .string()
      .regex(isoDateRegex, 'scheduledDateWat must use YYYY-MM-DD format.')
      .nullable()
      .optional(),
    scheduledStartTime: z.string().trim().nullable().optional(),
    scheduledEndTime: z.string().trim().nullable().optional(),
    timerMode: z.enum(STUDY_TIMER_MODES).optional(),
    allocatedMinutes: z
      .number()
      .int('Duration must be a whole number of minutes.')
      .min(MIN_TIMER_MINUTES, `Timer duration must be at least ${MIN_TIMER_MINUTES} minutes.`)
      .max(MAX_TIMER_MINUTES, `Timer duration must be ${MAX_TIMER_MINUTES} minutes or fewer.`)
      .optional()
  })
  .superRefine((val, ctx) => {
    const hasAnyField =
      val.name !== undefined ||
      val.allocatedMinutes !== undefined ||
      val.scheduledDateWat !== undefined ||
      val.scheduledStartTime !== undefined ||
      val.scheduledEndTime !== undefined ||
      val.timerMode !== undefined;
    if (!hasAnyField) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide at least one field to update.'
      });
      return;
    }

    const startProvided = val.scheduledStartTime !== undefined;
    const endProvided = val.scheduledEndTime !== undefined;
    if (startProvided !== endProvided) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [startProvided ? 'scheduledEndTime' : 'scheduledStartTime'],
        message: 'Update both start time and end time together.'
      });
      return;
    }

    if (val.scheduledStartTime && val.scheduledEndTime) {
      const calc = calculateScheduledBlockMinutes(val.scheduledStartTime, val.scheduledEndTime);
      if (!calc.ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['scheduledEndTime'],
          message: calc.error
        });
      }
    }
  });

export type UpdateStudyTimerInput = z.infer<typeof updateStudyTimerSchema>;

export const logTimerSegmentSchema = z
  .object({
    idempotencyKey: optionalIdempotencyKeySchema
  })
  .optional()
  .default({});

export type LogTimerSegmentInput = z.infer<typeof logTimerSegmentSchema>;

export const completeStudyTimerSchema = logTimerSegmentSchema;
export type CompleteStudyTimerInput = LogTimerSegmentInput;

export const createStudySessionSchema = z
  .object({
    mode: z.enum(STUDY_SESSION_MODES),
    courseOfferingId: z.string().uuid('Course offering ID must be a valid UUID.').nullable().optional(),
    startedAt: z.string().datetime({ offset: true, message: 'startedAt must be an ISO-8601 timestamp.' }),
    endedAt: z.string().datetime({ offset: true, message: 'endedAt must be an ISO-8601 timestamp.' }),
    idempotencyKey: optionalIdempotencyKeySchema
  })
  .superRefine((val, ctx) => {
    if (val.mode === 'course_timer' && !val.courseOfferingId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['courseOfferingId'],
        message: 'Course timer sessions must reference an enrolled course.'
      });
    }
    const startMs = Date.parse(val.startedAt);
    const endMs = Date.parse(val.endedAt);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
      return;
    }
    if (endMs <= startMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endedAt'],
        message: 'Session end time must be after start time.'
      });
    } else if (Math.floor((endMs - startMs) / 1000) > MAX_SESSION_DURATION_SECONDS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endedAt'],
        message: 'A single study session cannot exceed 12 hours.'
      });
    }
  });

export type CreateStudySessionInput = z.infer<typeof createStudySessionSchema>;

export const listStudySessionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(5000).default(0),
  courseCode: z.string().trim().min(1).max(32).optional()
});

export type ListStudySessionsQuery = z.infer<typeof listStudySessionsQuerySchema>;

export const studyAnalyticsQuerySchema = z
  .object({
    range: z.enum(STUDY_ANALYTICS_RANGES).default('7d'),
    from: z.string().regex(isoDateRegex, 'from must use YYYY-MM-DD format.').optional(),
    to: z.string().regex(isoDateRegex, 'to must use YYYY-MM-DD format.').optional()
  })
  .superRefine((val, ctx) => {
    if (val.range === 'custom') {
      if (!val.from || !val.to) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['from'],
          message: 'Custom range requires both from and to dates (YYYY-MM-DD).'
        });
        return;
      }
      if (val.from > val.to) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['to'],
          message: 'End date must be on or after start date.'
        });
        return;
      }
      const startMs = Date.parse(`${val.from}T00:00:00Z`);
      const endMs = Date.parse(`${val.to}T00:00:00Z`);
      const diffDays = Math.round((endMs - startMs) / 86_400_000) + 1;
      if (diffDays > 366) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['to'],
          message: 'Custom analytics range cannot exceed 366 days.'
        });
      }
    }
  });

export type StudyAnalyticsQuery = z.infer<typeof studyAnalyticsQuerySchema>;

export interface StudyTimerResponse {
  id: string;
  courseOfferingId: string | null;
  courseCode: string;
  courseTitle: string;
  name: string | null;
  scheduledDateWat: string | null;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  scheduledStartMinute: number | null;
  scheduledEndMinute: number | null;
  timerMode: StudyTimerMode;
  allocatedMinutes: number;
  allocatedSeconds: number;
  status: StudyTimerStatus;
  loggedSeconds: number;
  accumulatedSeconds: number;
  unloggedElapsedSeconds: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  completedSegmentsCount: number;
  startedAt: string | null;
  pausedAt: string | null;
  completedAt: string | null;
  abandonedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListStudyTimersResponse {
  items: StudyTimerResponse[];
  maxTimers: number;
  serverNowIso: string;
}

export interface DeleteStudyTimerResponse {
  deleted: true;
  timerId: string;
}

export interface StudySessionResponse {
  id: string;
  courseOfferingId: string | null;
  courseCode: string;
  courseTitle: string;
  timerId: string | null;
  mode: StudySessionMode;
  status: 'completed';
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  studyDateWat: string;
  createdAt: string;
}

export interface ListStudySessionsResponse {
  items: StudySessionResponse[];
  totalCount: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface StudyTierProgressResponse {
  currentTier: StudyTier;
  accountAgeDays: number;
  newUserGraceDays: number;
  rollingFourWeekQualifyingDays: number;
  nextTier: StudyTier | null;
  qualifyingDaysToNextTier: number;
  thresholds: {
    qualifyingMinutesPerDay: number;
    weeklyTargetDays: number;
    silverRolling28dDays: number;
    goldRolling28dDays: number;
    newUserGraceDays: number;
  };
}

export interface LogTimerSegmentResponse {
  timer: StudyTimerResponse;
  session: StudySessionResponse;
  tier: StudyTierProgressResponse;
  duplicate: boolean;
  blockCompleted: boolean;
}

export interface CompleteTimerResponse {
  timer: StudyTimerResponse;
  session: StudySessionResponse | null;
  tier: StudyTierProgressResponse;
  duplicate: boolean;
}

export interface CreateStudySessionResponse {
  session: StudySessionResponse;
  tier: StudyTierProgressResponse;
  duplicate: boolean;
}

export interface StudyAnalyticsSeriesPoint {
  key: string;
  label: string;
  seconds: number;
  hours: number;
  sessions: number;
}

export interface StudyCourseBreakdownItem {
  courseOfferingId: string | null;
  courseCode: string;
  courseTitle: string;
  totalSeconds: number;
  hours: number;
  sessionCount: number;
  sharePercent: number;
}

export interface StudyAnalyticsResponse {
  range: StudyAnalyticsRange;
  fromDateWat: string;
  toDateWat: string;
  todayDateWat: string;
  timeZone: 'Africa/Lagos';
  overview: {
    totalAllTimeSeconds: number;
    totalAllTimeSessions: number;
    todaySeconds: number;
    todaySessions: number;
    currentWeekSeconds: number;
    currentWeekQualifyingDays: number;
    currentWeekTargetDays: number;
    currentWeekActiveWeekdays: string[];
    last7DaysSeconds: number;
    last30DaysSeconds: number;
  };
  streaks: {
    currentStreakDays: number;
    longestStreakDays: number;
    qualifyingDayThresholdMinutes: number;
  };
  tier: StudyTierProgressResponse;
  selectedRange: {
    totalSeconds: number;
    sessionCount: number;
    activeQualifyingDays: number;
    windowDays: number;
    series: StudyAnalyticsSeriesPoint[];
    courseBreakdown: StudyCourseBreakdownItem[];
    mostStudiedCourse: StudyCourseBreakdownItem | null;
    leastStudiedEnrolledCourse: StudyCourseBreakdownItem | null;
  };
  recentSessions: StudySessionResponse[];
}

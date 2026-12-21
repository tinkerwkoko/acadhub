import { ACADHUB_CONFIG, type StudyTier } from '@acadhub/shared';
import { z } from 'zod';

export const STUDY_TIMER_STATUSES = ['idle', 'running', 'paused', 'completed'] as const;
export type StudyTimerStatus = (typeof STUDY_TIMER_STATUSES)[number];

export const STUDY_SESSION_MODES = ['course_timer', 'open_stopwatch'] as const;
export type StudySessionMode = (typeof STUDY_SESSION_MODES)[number];

export const STUDY_ANALYTICS_RANGES = ['yesterday', '7d', '30d', 'custom'] as const;
export type StudyAnalyticsRange = (typeof STUDY_ANALYTICS_RANGES)[number];

export const MAX_STUDY_TIMERS = ACADHUB_CONFIG.maxAllocatedCourseTimers; // 5
export const MIN_TIMER_MINUTES = 10;
export const MAX_TIMER_MINUTES = 240;
export const MAX_SESSION_DURATION_SECONDS = 12 * 3600; // 12 hours max single session
export const QUALIFYING_STUDY_DAY_SECONDS = ACADHUB_CONFIG.weeklyStreakQualifyingMinutes * 60; // 1200s (20 min)

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const optionalIdempotencyKeySchema = z
  .string()
  .trim()
  .min(8, 'Idempotency key must be at least 8 characters.')
  .max(120, 'Idempotency key must be 120 characters or fewer.')
  .regex(/^[a-zA-Z0-9._:-]+$/, 'Idempotency key contains unsupported characters.')
  .optional();

export const timerIdParamSchema = z.string().uuid('Timer ID must be a valid UUID.');

export const createStudyTimerSchema = z.object({
  courseOfferingId: z.string().uuid('Select a valid enrolled course.'),
  name: z
    .string()
    .trim()
    .min(1, 'Timer name cannot be empty.')
    .max(80, 'Timer name must be 80 characters or fewer.')
    .optional(),
  allocatedMinutes: z
    .number()
    .int('Duration must be a whole number of minutes.')
    .min(MIN_TIMER_MINUTES, `Timer duration must be at least ${MIN_TIMER_MINUTES} minutes.`)
    .max(MAX_TIMER_MINUTES, `Timer duration must be ${MAX_TIMER_MINUTES} minutes or fewer.`)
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
    allocatedMinutes: z
      .number()
      .int('Duration must be a whole number of minutes.')
      .min(MIN_TIMER_MINUTES, `Timer duration must be at least ${MIN_TIMER_MINUTES} minutes.`)
      .max(MAX_TIMER_MINUTES, `Timer duration must be ${MAX_TIMER_MINUTES} minutes or fewer.`)
      .optional()
  })
  .refine((val) => val.name !== undefined || val.allocatedMinutes !== undefined, {
    message: 'Provide at least a timer name or duration to update.'
  });

export type UpdateStudyTimerInput = z.infer<typeof updateStudyTimerSchema>;

export const completeStudyTimerSchema = z
  .object({
    idempotencyKey: optionalIdempotencyKeySchema
  })
  .optional()
  .default({});

export type CompleteStudyTimerInput = z.infer<typeof completeStudyTimerSchema>;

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
  allocatedMinutes: number;
  allocatedSeconds: number;
  status: StudyTimerStatus;
  accumulatedSeconds: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  startedAt: string | null;
  pausedAt: string | null;
  completedAt: string | null;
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

export interface CompleteTimerResponse {
  timer: StudyTimerResponse;
  session: StudySessionResponse;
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

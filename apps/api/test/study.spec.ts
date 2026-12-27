import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException
} from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_API_HOST,
  DEFAULT_API_PORT,
  DEFAULT_CORS_ORIGIN,
  DEFAULT_DATABASE_POOL_MAX,
  DEFAULT_SUPABASE_JWT_AUDIENCE,
  type ApiEnvConfig
} from '../src/config/env';
import { DatabaseService } from '../src/database/database.service';
import { SupabaseAuthGuard } from '../src/modules/auth/supabase-auth.guard';
import {
  buildAnalyticsSeries,
  buildStudyTierProgress,
  calculateWatStudyStreaks,
  computeEnrolledCourseHighlights,
  getWatWeekStartMonday,
  resolveAnalyticsDateWindow
} from '../src/modules/study/study.analytics';
import { StudyService, computeLiveTimerSeconds } from '../src/modules/study/study.service';
import {
  calculateScheduledBlockMinutes,
  createStudyTimerSchema,
  findOverlappingStudyBlock,
  formatStudyBlockConflictMessage,
  intervalsOverlap,
  parse12HourClockTime
} from '../src/modules/study/study.types';

const TEST_SUPABASE_URL = 'https://study-module-test.supabase.co';

const TEST_ENV: ApiEnvConfig = {
  nodeEnv: 'test',
  host: DEFAULT_API_HOST,
  port: DEFAULT_API_PORT,
  corsOrigins: [DEFAULT_CORS_ORIGIN],
  enableApiDocs: false,
  supabaseUrl: TEST_SUPABASE_URL,
  supabaseIssuer: `${TEST_SUPABASE_URL}/auth/v1`,
  supabaseJwksUrl: `${TEST_SUPABASE_URL}/auth/v1/.well-known/jwks.json`,
  supabaseJwtAudience: DEFAULT_SUPABASE_JWT_AUDIENCE,
  database: {
    host: '127.0.0.1',
    port: 5432,
    database: 'postgres',
    user: 'postgres',
    password: 'test-only-password',
    poolMax: DEFAULT_DATABASE_POOL_MAX,
    sslMode: 'disable'
  }
};

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OFFERING_ID = '22222222-2222-4222-8222-222222222222';
const TIMER_ID = '33333333-3333-4333-8333-333333333333';
const SESSION_ID = '44444444-4444-4444-8444-444444444444';

describe('Migration 0012 Study Timers, Sessions & Authoritative Tier Sync Verification', () => {
  it('enforces single-running timer index, session idempotency, explicit grants, and auth.uid()-scoped SECURITY DEFINER tier sync', () => {
    const sqlPath = resolve(
      process.cwd(),
      '../../supabase/migrations/0012_study_timers_sessions_and_tier_sync.sql'
    );
    const sqlText = readFileSync(sqlPath, 'utf8');

    // Persistent timer state machine columns & single running timer uniqueness
    expect(sqlText).toContain('alter table public.course_timers');
    expect(sqlText).toContain("check (status in ('idle', 'running', 'paused', 'completed'))");
    expect(sqlText).toContain('chk_course_timers_running_started_at');
    expect(sqlText).toContain('uq_course_timers_single_running_per_user');
    expect(sqlText).toContain("where status = 'running'");

    // Study session provenance, idempotency, and analytics indexes
    expect(sqlText).toContain('alter table public.study_sessions');
    expect(sqlText).toContain('timer_id uuid references public.course_timers(id) on delete set null');
    expect(sqlText).toContain('uq_study_sessions_user_idempotency');
    expect(sqlText).toContain('idx_study_sessions_user_course_date');
    expect(sqlText).toContain('idx_study_sessions_user_ended');

    // Least-privilege grants
    expect(sqlText).toContain('revoke all on table public.course_timers from public, anon');
    expect(sqlText).toContain('grant select, insert, update, delete on table public.course_timers to authenticated');
    expect(sqlText).toContain('revoke all on table public.study_sessions from public, anon');
    expect(sqlText).toContain('grant select, insert, update, delete on table public.study_sessions to authenticated');

    // Authoritative zero-argument auth.uid()-scoped SECURITY DEFINER study tier sync
    expect(sqlText).toContain('create or replace function public.sync_my_study_tier()');
    expect(sqlText).toContain('security definer');
    expect(sqlText).toContain("set search_path = ''");
    expect(sqlText).toContain('v_uid uuid := auth.uid()');
    expect(sqlText).toContain('having sum(s.duration_seconds) >= 1200');
    expect(sqlText).toContain('alter function public.sync_my_study_tier() owner to postgres');
    expect(sqlText).toContain('revoke all on function public.sync_my_study_tier() from public, anon');
    expect(sqlText).toContain('grant execute on function public.sync_my_study_tier() to authenticated, service_role');
  });

  it('verifies Migration 0013 adds 12-hour scheduled study blocks, countdown/stopwatch mode, logged_seconds, and abandoned status', () => {
    const sqlPath = resolve(
      process.cwd(),
      '../../supabase/migrations/0013_scheduled_study_blocks_and_continuity.sql'
    );
    const sqlText = readFileSync(sqlPath, 'utf8');

    expect(sqlText).toContain('scheduled_start_time');
    expect(sqlText).toContain('scheduled_end_time');
    expect(sqlText).toContain('timer_mode');
    expect(sqlText).toContain("check (timer_mode in ('countdown', 'stopwatch'))");
    expect(sqlText).toContain('logged_seconds');
    expect(sqlText).toContain('abandoned_at');
    expect(sqlText).toContain("check (status in ('idle', 'running', 'paused', 'completed', 'abandoned'))");
    expect(sqlText).toContain('between 10 and 720');
    expect(sqlText).toContain('idx_study_sessions_user_timer');
  });

  it('verifies Migration 0014 adds btree_gist overlap exclusion constraint, WAT scheduled date/minutes, and stopwatch default', () => {
    const sqlPath = resolve(
      process.cwd(),
      '../../supabase/migrations/0014_study_blocks_overlap_and_stopwatch_default.sql'
    );
    const sqlText = readFileSync(sqlPath, 'utf8');

    expect(sqlText).toContain('create extension if not exists btree_gist');
    expect(sqlText).toContain('scheduled_date_wat date');
    expect(sqlText).toContain('scheduled_start_minute integer');
    expect(sqlText).toContain('scheduled_end_minute integer');
    expect(sqlText).toContain("alter column timer_mode set default 'stopwatch'");
    expect(sqlText).toContain('excl_course_timers_no_overlap_per_user_day');
    expect(sqlText).toContain("int4range(scheduled_start_minute, scheduled_end_minute, '[)') with &&");
    expect(sqlText).toContain("and status <> 'abandoned'");
  });
});

describe('12-Hour Scheduled Study Block Parsing, Overlap Detection & Concurrency Safety', () => {
  it('calculates allocated duration and minute bounds from 12-hour AM/PM times and defaults timerMode to stopwatch', () => {
    expect(parse12HourClockTime('10:00 AM')).toEqual({
      minutesSinceMidnight: 600,
      normalized: '10:00 AM'
    });
    expect(parse12HourClockTime('12:00 PM')).toEqual({
      minutesSinceMidnight: 720,
      normalized: '12:00 PM'
    });
    expect(calculateScheduledBlockMinutes('10:00 AM', '12:00 PM')).toEqual({
      ok: true,
      allocatedMinutes: 120,
      normalizedStart: '10:00 AM',
      normalizedEnd: '12:00 PM',
      startMinute: 600,
      endMinute: 720
    });

    const parsed = createStudyTimerSchema.parse({
      courseOfferingId: OFFERING_ID,
      scheduledDateWat: '2026-12-21',
      scheduledStartTime: '10:00 AM',
      scheduledEndTime: '12:00 PM'
    });
    expect(parsed.timerMode).toBe('stopwatch');
    expect(parsed.scheduledDateWat).toBe('2026-12-21');
    expect(parsed.scheduledStartTime).toBe('10:00 AM');
    expect(parsed.scheduledEndTime).toBe('12:00 PM');
  });

  it('rejects exact duplicates, partial overlaps, and containment while allowing adjacent blocks, different dates, edits, and cancelled slots', () => {
    const existing = [
      {
        id: 'block-1',
        courseCode: 'CSC 301',
        name: 'Trees & Graphs',
        status: 'paused',
        scheduledDateWat: '2026-12-21',
        scheduledStartTime: '10:00 AM',
        scheduledEndTime: '12:00 PM',
        scheduledStartMinute: 600,
        scheduledEndMinute: 720
      },
      {
        id: 'block-abandoned',
        courseCode: 'CSC 305',
        name: 'Cancelled slot',
        status: 'abandoned',
        scheduledDateWat: '2026-12-21',
        scheduledStartTime: '02:00 PM',
        scheduledEndTime: '04:00 PM',
        scheduledStartMinute: 840,
        scheduledEndMinute: 960
      }
    ];

    // Half-open interval semantics
    expect(intervalsOverlap(600, 720, 720, 840)).toBe(false);
    expect(intervalsOverlap(600, 720, 719, 840)).toBe(true);

    // 1. Exact duplicate -> rejected
    const dup = findOverlappingStudyBlock({
      scheduledDateWat: '2026-12-21',
      startMinute: 600,
      endMinute: 720,
      existingBlocks: existing
    });
    expect(dup?.id).toBe('block-1');
    expect(formatStudyBlockConflictMessage(dup!)).toContain('10:00 AM – 12:00 PM');

    // 2. Partial overlaps (late start & early start) -> rejected
    expect(
      findOverlappingStudyBlock({
        scheduledDateWat: '2026-12-21',
        startMinute: 660,
        endMinute: 780,
        existingBlocks: existing
      })?.id
    ).toBe('block-1');
    expect(
      findOverlappingStudyBlock({
        scheduledDateWat: '2026-12-21',
        startMinute: 540,
        endMinute: 630,
        existingBlocks: existing
      })?.id
    ).toBe('block-1');

    // 3. Complete containment (outer containing inner) -> rejected
    expect(
      findOverlappingStudyBlock({
        scheduledDateWat: '2026-12-21',
        startMinute: 540,
        endMinute: 780,
        existingBlocks: existing
      })?.id
    ).toBe('block-1');

    // 4. Contained within existing block -> rejected
    expect(
      findOverlappingStudyBlock({
        scheduledDateWat: '2026-12-21',
        startMinute: 630,
        endMinute: 690,
        existingBlocks: existing
      })?.id
    ).toBe('block-1');

    // 5. Adjacent blocks (ends at 10:00 AM or starts at 12:00 PM) -> ALLOWED
    expect(
      findOverlappingStudyBlock({
        scheduledDateWat: '2026-12-21',
        startMinute: 720,
        endMinute: 840,
        existingBlocks: existing
      })
    ).toBeNull();
    expect(
      findOverlappingStudyBlock({
        scheduledDateWat: '2026-12-21',
        startMinute: 480,
        endMinute: 600,
        existingBlocks: existing
      })
    ).toBeNull();

    // 6. Editing self excludes current block -> ALLOWED
    expect(
      findOverlappingStudyBlock({
        scheduledDateWat: '2026-12-21',
        startMinute: 600,
        endMinute: 750,
        existingBlocks: existing,
        excludeTimerId: 'block-1'
      })
    ).toBeNull();

    // 7. Same time on a DIFFERENT date -> ALLOWED
    expect(
      findOverlappingStudyBlock({
        scheduledDateWat: '2026-12-22',
        startMinute: 600,
        endMinute: 720,
        existingBlocks: existing
      })
    ).toBeNull();

    // 8. Abandoned/cancelled block frees its slot -> ALLOWED
    expect(
      findOverlappingStudyBlock({
        scheduledDateWat: '2026-12-21',
        startMinute: 840,
        endMinute: 960,
        existingBlocks: existing
      })
    ).toBeNull();
  });

  it('acquires per-user advisory lock on createTimer and translates Postgres 23P01 exclusion violation to 409 Conflict under concurrency', async () => {
    const executeSpy = vi.fn().mockResolvedValue({ rows: [] });
    const fakeDb = {
      withUserContext: vi.fn(async (_user: unknown, fn: (tx: unknown) => Promise<unknown>) => {
        let selectCount = 0;
        const tx = {
          execute: executeSpy,
          select: () => {
            selectCount += 1;
            const idx = selectCount;
            const chain = {
              from: () => chain,
              innerJoin: () => chain,
              where: () => {
                if (idx === 1) return chain; // requireEnrolledCourse -> .limit(1)
                if (idx === 2) return Promise.resolve([]); // count existing timers
                return Promise.resolve([]); // overlap check sees empty due to simulated race
              },
              limit: () =>
                Promise.resolve([
                  {
                    courseOfferingId: OFFERING_ID,
                    courseCode: 'CSC 301',
                    courseTitle: 'Data Structures & Algorithms'
                  }
                ])
            };
            return chain;
          },
          insert: () => ({
            values: () => ({
              returning: () =>
                Promise.reject(
                  Object.assign(new Error('conflicting key value violates exclusion constraint'), {
                    code: '23P01'
                  })
                )
            })
          })
        };
        return fn(tx);
      })
    };

    const realService = new StudyService(fakeDb as unknown as DatabaseService);
    const fakeUser = {
      id: USER_ID,
      email: 'student@acadhub.study',
      role: 'authenticated' as const,
      algorithm: 'ES256' as const,
      expiresAt: Math.floor(Date.now() / 1000) + 3600
    };

    await expect(
      realService.createTimer(fakeUser, {
        courseOfferingId: OFFERING_ID,
        scheduledDateWat: '2026-12-21',
        scheduledStartTime: '10:00 AM',
        scheduledEndTime: '12:00 PM',
        timerMode: 'stopwatch'
      })
    ).rejects.toBeInstanceOf(ConflictException);

    // Confirm pg_advisory_xact_lock was acquired before checking overlaps / inserting
    expect(executeSpy).toHaveBeenCalledTimes(1);
  });

  it('rejects zero-duration, negative-duration, 24-hour, too-short, and >12h study blocks', () => {
    expect(calculateScheduledBlockMinutes('10:00 AM', '10:00 AM').ok).toBe(false);
    expect(calculateScheduledBlockMinutes('02:00 PM', '10:00 AM').ok).toBe(false);
    expect(calculateScheduledBlockMinutes('14:00', '16:00').ok).toBe(false);
    expect(calculateScheduledBlockMinutes('10:00 AM', '10:05 AM').ok).toBe(false);
    expect(calculateScheduledBlockMinutes('07:00 AM', '08:00 PM').ok).toBe(false);
  });
});

describe('Study WAT Analytics, Streaks, Live Timer Math & Tier Progress Logic', () => {
  it('resolves yesterday, 7d, 30d, and custom WAT windows without off-by-one-day drift', () => {
    const today = '2026-12-21'; // Monday
    expect(getWatWeekStartMonday(today)).toBe('2026-12-21');
    expect(getWatWeekStartMonday('2026-12-20')).toBe('2026-12-14'); // Sunday belongs to prior Mon

    expect(resolveAnalyticsDateWindow({ range: 'yesterday', todayWat: today })).toEqual({
      fromDateWat: '2026-12-20',
      toDateWat: '2026-12-20',
      windowDays: 1
    });
    expect(resolveAnalyticsDateWindow({ range: '7d', todayWat: today })).toEqual({
      fromDateWat: '2026-12-15',
      toDateWat: '2026-12-21',
      windowDays: 7
    });
    expect(resolveAnalyticsDateWindow({ range: '30d', todayWat: today })).toEqual({
      fromDateWat: '2026-11-22',
      toDateWat: '2026-12-21',
      windowDays: 30
    });
    expect(
      resolveAnalyticsDateWindow({
        range: 'custom',
        todayWat: today,
        from: '2026-12-01',
        to: '2026-12-10'
      })
    ).toEqual({
      fromDateWat: '2026-12-01',
      toDateWat: '2026-12-10',
      windowDays: 10
    });
  });

  it('computes current and longest WAT streaks accurately (including active yesterday grace)', () => {
    expect(
      calculateWatStudyStreaks({ qualifyingDatesWat: [], todayWat: '2026-12-21' })
    ).toEqual({ currentStreakDays: 0, longestStreakDays: 0 });

    // Streak ending today (3 days) with an older 4-day longest streak
    expect(
      calculateWatStudyStreaks({
        qualifyingDatesWat: [
          '2026-12-01',
          '2026-12-02',
          '2026-12-03',
          '2026-12-04',
          '2026-12-19',
          '2026-12-20',
          '2026-12-21'
        ],
        todayWat: '2026-12-21'
      })
    ).toEqual({ currentStreakDays: 3, longestStreakDays: 4 });

    // Streak active yesterday (today not logged yet -> stays 2)
    expect(
      calculateWatStudyStreaks({
        qualifyingDatesWat: ['2026-12-19', '2026-12-20'],
        todayWat: '2026-12-21'
      })
    ).toEqual({ currentStreakDays: 2, longestStreakDays: 2 });

    // Gap of 2 days breaks current streak
    expect(
      calculateWatStudyStreaks({
        qualifyingDatesWat: ['2026-12-18', '2026-12-19'],
        todayWat: '2026-12-21'
      })
    ).toEqual({ currentStreakDays: 0, longestStreakDays: 2 });
  });

  it('computes study tier progress and enrolled course highlights accurately', () => {
    expect(
      buildStudyTierProgress({
        currentTier: 'Bronze',
        accountAgeDays: 20,
        rollingFourWeekQualifyingDays: 5
      })
    ).toMatchObject({
      currentTier: 'Bronze',
      nextTier: 'Silver',
      qualifyingDaysToNextTier: 3
    });

    expect(
      buildStudyTierProgress({
        currentTier: 'Silver',
        accountAgeDays: 35,
        rollingFourWeekQualifyingDays: 10
      })
    ).toMatchObject({
      currentTier: 'Silver',
      nextTier: 'Gold',
      qualifyingDaysToNextTier: 2
    });

    expect(
      buildStudyTierProgress({
        currentTier: 'Gold',
        accountAgeDays: 60,
        rollingFourWeekQualifyingDays: 15
      })
    ).toMatchObject({
      currentTier: 'Gold',
      nextTier: null,
      qualifyingDaysToNextTier: 0
    });

    const highlights = computeEnrolledCourseHighlights({
      courseBreakdown: [
        {
          courseOfferingId: OFFERING_ID,
          courseCode: 'CSC 301',
          courseTitle: 'Data Structures & Algorithms',
          totalSeconds: 3600,
          hours: 1,
          sessionCount: 2,
          sharePercent: 100
        }
      ],
      enrolledCourses: [
        {
          courseOfferingId: OFFERING_ID,
          courseCode: 'CSC 301',
          courseTitle: 'Data Structures & Algorithms'
        },
        {
          courseOfferingId: '55555555-5555-4555-8555-555555555555',
          courseCode: 'CSC 305',
          courseTitle: 'Operating Systems'
        }
      ]
    });
    expect(highlights.mostStudiedCourse?.courseCode).toBe('CSC 301');
    expect(highlights.leastStudiedEnrolledCourse?.courseCode).toBe('CSC 305');
    expect(highlights.leastStudiedEnrolledCourse?.totalSeconds).toBe(0);
  });

  it('computes live elapsed & remaining seconds from persisted server timestamps and builds chart series', () => {
    const start = new Date('2026-12-21T08:00:00.000Z');
    const now = new Date('2026-12-21T08:15:30.000Z');
    const running = computeLiveTimerSeconds(
      {
        status: 'running',
        allocatedMinutes: 120,
        loggedSeconds: 2400, // 40 min already logged in a prior segment
        accumulatedSeconds: 300, // 5 min unlogged before resuming
        startedAt: start
      },
      now
    );
    expect(running.loggedSeconds).toBe(2400);
    expect(running.unloggedElapsedSeconds).toBe(300 + 930);
    expect(running.elapsedSeconds).toBe(2400 + 300 + 930);
    expect(running.remainingSeconds).toBe(120 * 60 - (2400 + 1230));

    // Paused time must never increment elapsed seconds
    const paused = computeLiveTimerSeconds(
      {
        status: 'paused',
        allocatedMinutes: 120,
        loggedSeconds: 2400,
        accumulatedSeconds: 180,
        startedAt: null
      },
      new Date('2026-12-21T11:55:00.000Z')
    );
    expect(paused.elapsedSeconds).toBe(2580);
    expect(paused.remainingSeconds).toBe(120 * 60 - 2580);

    const series7d = buildAnalyticsSeries({
      range: '7d',
      fromDateWat: '2026-12-15',
      toDateWat: '2026-12-21',
      dailyRows: [{ studyDateWat: '2026-12-21', totalSeconds: 1800, sessionCount: 1 }]
    });
    expect(series7d).toHaveLength(7);
    expect(series7d[6]?.hours).toBe(0.5);
  });
});

describe('Study Timers, Sessions & Analytics HTTP API Contracts', () => {
  let app: NestFastifyApplication;

  const studyServiceMock = {
    listTimers: vi.fn(),
    createTimer: vi.fn(),
    updateTimer: vi.fn(),
    startTimer: vi.fn(),
    pauseTimer: vi.fn(),
    resumeTimer: vi.fn(),
    resetTimer: vi.fn(),
    logSegment: vi.fn(),
    abandonTimer: vi.fn(),
    completeTimer: vi.fn(),
    deleteTimer: vi.fn(),
    listSessions: vi.fn(),
    createSession: vi.fn(),
    getAnalytics: vi.fn()
  };

  beforeAll(async () => {
    const mockGuard = {
      canActivate: (ctx: { switchToHttp: () => { getRequest: () => Record<string, unknown> } }) => {
        const req = ctx.switchToHttp().getRequest();
        const headers = (req.headers ?? {}) as Record<string, string | undefined>;
        if (headers.authorization !== 'Bearer valid-study-token') {
          return false;
        }
        req.user = {
          id: USER_ID,
          email: 'student@acadhub.study',
          role: 'authenticated',
          amr: ['pwd']
        };
        return true;
      }
    };

    const { Test } = await import('@nestjs/testing');
    const { FastifyAdapter } = await import('@nestjs/platform-fastify');
    const { AppModule } = await import('../src/app.module');
    const { configureApiApp } = await import('../src/app.factory');

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.forRoot(TEST_ENV)]
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(mockGuard)
      .overrideProvider(DatabaseService)
      .useValue({ withUserContext: vi.fn(), withAnonymousContext: vi.fn(), checkConnection: vi.fn() })
      .overrideProvider(StudyService)
      .useValue(studyServiceMock)
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApiApp(app, TEST_ENV);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects unauthenticated requests to all study endpoints', async () => {
    const timersRes = await app.inject({ method: 'GET', url: '/api/v1/study/timers' });
    expect(timersRes.statusCode).toBe(403);

    const sessionsRes = await app.inject({ method: 'GET', url: '/api/v1/study/sessions' });
    expect(sessionsRes.statusCode).toBe(403);

    const analyticsRes = await app.inject({ method: 'GET', url: '/api/v1/study/analytics' });
    expect(analyticsRes.statusCode).toBe(403);
  });

  it('validates timer creation, 5-timer limit conflict, non-enrolled rejection, and state transitions', async () => {
    // Reject duration out of bounds (< 10 or > 240)
    const badDuration = await app.inject({
      method: 'POST',
      url: '/api/v1/study/timers',
      headers: { authorization: 'Bearer valid-study-token' },
      payload: { courseOfferingId: OFFERING_ID, allocatedMinutes: 5 }
    });
    expect(badDuration.statusCode).toBe(400);

    // Reject 6th timer with 409 Conflict
    studyServiceMock.createTimer.mockRejectedValueOnce(
      new ConflictException('Maximum of 5 study timers reached.')
    );
    const sixthTimer = await app.inject({
      method: 'POST',
      url: '/api/v1/study/timers',
      headers: { authorization: 'Bearer valid-study-token' },
      payload: { courseOfferingId: OFFERING_ID, allocatedMinutes: 45 }
    });
    expect(sixthTimer.statusCode).toBe(409);

    // Reject non-enrolled course with 403 Forbidden
    studyServiceMock.createTimer.mockRejectedValueOnce(
      new ForbiddenException('You can only create timers for enrolled courses.')
    );
    const notEnrolled = await app.inject({
      method: 'POST',
      url: '/api/v1/study/timers',
      headers: { authorization: 'Bearer valid-study-token' },
      payload: { courseOfferingId: OFFERING_ID, allocatedMinutes: 45 }
    });
    expect(notEnrolled.statusCode).toBe(403);

    // Valid timer creation with 12-hour scheduled block
    const baseTimer = {
      id: TIMER_ID,
      courseOfferingId: OFFERING_ID,
      courseCode: 'CSC 301',
      courseTitle: 'Data Structures & Algorithms',
      name: 'Past Questions',
      allocatedMinutes: 120,
      allocatedSeconds: 7200,
      scheduledStartTime: '10:00 AM',
      scheduledEndTime: '12:00 PM',
      timerMode: 'countdown' as const,
      status: 'idle' as const,
      loggedSeconds: 0,
      accumulatedSeconds: 0,
      unloggedElapsedSeconds: 0,
      elapsedSeconds: 0,
      remainingSeconds: 7200,
      completedSegmentsCount: 0,
      startedAt: null,
      pausedAt: null,
      completedAt: null,
      abandonedAt: null,
      createdAt: '2026-12-21T08:00:00.000Z',
      updatedAt: '2026-12-21T08:00:00.000Z'
    };

    // Reject zero/negative scheduled block
    const invalidBlock = await app.inject({
      method: 'POST',
      url: '/api/v1/study/timers',
      headers: { authorization: 'Bearer valid-study-token' },
      payload: {
        courseOfferingId: OFFERING_ID,
        scheduledStartTime: '12:00 PM',
        scheduledEndTime: '10:00 AM'
      }
    });
    expect(invalidBlock.statusCode).toBe(400);

    studyServiceMock.createTimer.mockResolvedValueOnce(baseTimer);
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/study/timers',
      headers: { authorization: 'Bearer valid-study-token' },
      payload: {
        courseOfferingId: OFFERING_ID,
        name: 'Past Questions',
        scheduledStartTime: '10:00 AM',
        scheduledEndTime: '12:00 PM',
        timerMode: 'countdown'
      }
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().allocatedMinutes).toBe(120);
    expect(created.json().timerMode).toBe('countdown');

    // Start, Pause, Resume, Complete, Invalid transition & Delete
    studyServiceMock.startTimer.mockResolvedValueOnce({
      ...baseTimer,
      status: 'running',
      startedAt: '2026-12-21T08:01:00.000Z'
    });
    const started = await app.inject({
      method: 'POST',
      url: `/api/v1/study/timers/${TIMER_ID}/start`,
      headers: { authorization: 'Bearer valid-study-token' }
    });
    expect(started.statusCode).toBe(200);
    expect(started.json().status).toBe('running');

    studyServiceMock.pauseTimer.mockRejectedValueOnce(
      new ConflictException('Only a running timer can be paused.')
    );
    const invalidPause = await app.inject({
      method: 'POST',
      url: `/api/v1/study/timers/${TIMER_ID}/pause`,
      headers: { authorization: 'Bearer valid-study-token' }
    });
    expect(invalidPause.statusCode).toBe(409);

    studyServiceMock.completeTimer.mockResolvedValueOnce({
      timer: { ...baseTimer, status: 'completed', accumulatedSeconds: 1500 },
      session: {
        id: SESSION_ID,
        courseOfferingId: OFFERING_ID,
        courseCode: 'CSC 301',
        courseTitle: 'Data Structures & Algorithms',
        timerId: TIMER_ID,
        mode: 'course_timer',
        status: 'completed',
        startedAt: '2026-12-21T08:00:00.000Z',
        endedAt: '2026-12-21T08:25:00.000Z',
        durationSeconds: 1500,
        studyDateWat: '2026-12-21',
        createdAt: '2026-12-21T08:25:00.000Z'
      },
      tier: buildStudyTierProgress({
        currentTier: 'New',
        accountAgeDays: 2,
        rollingFourWeekQualifyingDays: 1
      }),
      duplicate: false
    });
    const completed = await app.inject({
      method: 'POST',
      url: `/api/v1/study/timers/${TIMER_ID}/complete`,
      headers: { authorization: 'Bearer valid-study-token' },
      payload: { idempotencyKey: 'timer:12345678-aaaa-bbbb' }
    });
    expect(completed.statusCode).toBe(200);
    expect(completed.json().session.durationSeconds).toBe(1500);

    // Log a 40-minute segment from a 2-hour block: keeps parent block paused with 80 minutes remaining
    studyServiceMock.logSegment.mockResolvedValueOnce({
      timer: {
        ...baseTimer,
        status: 'paused',
        loggedSeconds: 2400,
        accumulatedSeconds: 0,
        unloggedElapsedSeconds: 0,
        elapsedSeconds: 2400,
        remainingSeconds: 4800,
        completedSegmentsCount: 1
      },
      session: {
        id: SESSION_ID,
        courseOfferingId: OFFERING_ID,
        courseCode: 'CSC 301',
        courseTitle: 'Data Structures & Algorithms',
        timerId: TIMER_ID,
        mode: 'course_timer',
        status: 'completed',
        startedAt: '2026-12-21T09:00:00.000Z',
        endedAt: '2026-12-21T09:40:00.000Z',
        durationSeconds: 2400,
        studyDateWat: '2026-12-21',
        createdAt: '2026-12-21T09:40:00.000Z'
      },
      tier: buildStudyTierProgress({
        currentTier: 'New',
        accountAgeDays: 2,
        rollingFourWeekQualifyingDays: 1
      }),
      duplicate: false,
      blockCompleted: false
    });
    const loggedSegment = await app.inject({
      method: 'POST',
      url: `/api/v1/study/timers/${TIMER_ID}/segments`,
      headers: { authorization: 'Bearer valid-study-token' },
      payload: { idempotencyKey: 'segment:12345678-first' }
    });
    expect(loggedSegment.statusCode).toBe(201);
    expect(loggedSegment.json().timer.status).toBe('paused');
    expect(loggedSegment.json().timer.remainingSeconds).toBe(4800);
    expect(loggedSegment.json().blockCompleted).toBe(false);

    // Abandon block distinguishes cancelled blocks from completed blocks
    studyServiceMock.abandonTimer.mockResolvedValueOnce({
      ...baseTimer,
      status: 'abandoned',
      abandonedAt: '2026-12-21T10:15:00.000Z'
    });
    const abandoned = await app.inject({
      method: 'POST',
      url: `/api/v1/study/timers/${TIMER_ID}/abandon`,
      headers: { authorization: 'Bearer valid-study-token' }
    });
    expect(abandoned.statusCode).toBe(200);
    expect(abandoned.json().status).toBe('abandoned');

    // Deleting another student's or missing timer returns 404
    studyServiceMock.deleteTimer.mockRejectedValueOnce(new NotFoundException('Study timer not found.'));
    const missingDel = await app.inject({
      method: 'DELETE',
      url: `/api/v1/study/timers/${TIMER_ID}`,
      headers: { authorization: 'Bearer valid-study-token' }
    });
    expect(missingDel.statusCode).toBe(404);
  });

  it('validates session timestamps, prevents >12h sessions, enforces pagination bounds, and validates custom analytics ranges', async () => {
    // Reject endedAt <= startedAt
    const reversedTimes = await app.inject({
      method: 'POST',
      url: '/api/v1/study/sessions',
      headers: { authorization: 'Bearer valid-study-token' },
      payload: {
        mode: 'open_stopwatch',
        startedAt: '2026-12-21T09:00:00.000Z',
        endedAt: '2026-12-21T08:30:00.000Z'
      }
    });
    expect(reversedTimes.statusCode).toBe(400);

    // Reject impossible > 12h single session
    const tooLong = await app.inject({
      method: 'POST',
      url: '/api/v1/study/sessions',
      headers: { authorization: 'Bearer valid-study-token' },
      payload: {
        mode: 'open_stopwatch',
        startedAt: '2026-12-20T08:00:00.000Z',
        endedAt: '2026-12-21T09:00:00.000Z'
      }
    });
    expect(tooLong.statusCode).toBe(400);

    // Reject course_timer session without courseOfferingId
    const missingCourse = await app.inject({
      method: 'POST',
      url: '/api/v1/study/sessions',
      headers: { authorization: 'Bearer valid-study-token' },
      payload: {
        mode: 'course_timer',
        startedAt: '2026-12-21T08:00:00.000Z',
        endedAt: '2026-12-21T08:30:00.000Z'
      }
    });
    expect(missingCourse.statusCode).toBe(400);

    // Valid open stopwatch session with idempotency key
    studyServiceMock.createSession.mockResolvedValueOnce({
      session: {
        id: SESSION_ID,
        courseOfferingId: null,
        courseCode: 'OPEN',
        courseTitle: 'Open Stopwatch',
        timerId: null,
        mode: 'open_stopwatch',
        status: 'completed',
        startedAt: '2026-12-21T08:00:00.000Z',
        endedAt: '2026-12-21T08:30:00.000Z',
        durationSeconds: 1800,
        studyDateWat: '2026-12-21',
        createdAt: '2026-12-21T08:30:00.000Z'
      },
      tier: buildStudyTierProgress({
        currentTier: 'Bronze',
        accountAgeDays: 20,
        rollingFourWeekQualifyingDays: 3
      }),
      duplicate: false
    });
    const okSession = await app.inject({
      method: 'POST',
      url: '/api/v1/study/sessions',
      headers: { authorization: 'Bearer valid-study-token' },
      payload: {
        mode: 'open_stopwatch',
        startedAt: '2026-12-21T08:00:00.000Z',
        endedAt: '2026-12-21T08:30:00.000Z',
        idempotencyKey: 'stopwatch:12345678-abcd'
      }
    });
    expect(okSession.statusCode).toBe(201);
    expect(okSession.json().tier.currentTier).toBe('Bronze');

    // Over-limit pagination rejected
    const badLimit = await app.inject({
      method: 'GET',
      url: '/api/v1/study/sessions?limit=200',
      headers: { authorization: 'Bearer valid-study-token' }
    });
    expect(badLimit.statusCode).toBe(400);

    // Custom analytics rejects missing to date or from > to
    const badCustom = await app.inject({
      method: 'GET',
      url: '/api/v1/study/analytics?range=custom&from=2026-12-21&to=2026-12-01',
      headers: { authorization: 'Bearer valid-study-token' }
    });
    expect(badCustom.statusCode).toBe(400);

    // Future end timestamp returns 400 from service
    studyServiceMock.createSession.mockRejectedValueOnce(
      new BadRequestException('Session end time cannot be in the future.')
    );
    const futureSession = await app.inject({
      method: 'POST',
      url: '/api/v1/study/sessions',
      headers: { authorization: 'Bearer valid-study-token' },
      payload: {
        mode: 'open_stopwatch',
        startedAt: '2026-12-21T08:00:00.000Z',
        endedAt: '2026-12-21T08:30:00.000Z'
      }
    });
    expect(futureSession.statusCode).toBe(400);
  });
});

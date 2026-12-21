import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyStudyAnalyticsFailed,
  applyStudyAnalyticsLoaded,
  applyStudyTimersFailed,
  applyStudyTimersLoaded,
  createEmptyModule1BackendState
} from '../../lib/workspaceHydration';
import {
  calculateScheduledBlockDuration,
  computeLiveTimerDisplay,
  createStudyIdempotencyKey,
  format12HourClock,
  formatDurationReadable,
  formatFlipParts,
  validateCreateTimerForm,
  validateCustomDateRange,
  validateScheduledStudyBlockForm
} from './studyController';

describe('Module 2: Study Timers, Sessions & Analytics Frontend Flows', () => {
  it('validates timer creation, 5-timer maximum, and custom analytics date ranges', () => {
    expect(
      validateCreateTimerForm({
        courseOfferingId: '',
        name: 'Revision',
        allocatedMinutes: 45,
        currentTimerCount: 0
      }).ok
    ).toBe(false);

    expect(
      validateCreateTimerForm({
        courseOfferingId: '11111111-1111-4111-8111-111111111111',
        name: 'Too short',
        allocatedMinutes: 5,
        currentTimerCount: 1
      }).ok
    ).toBe(false);

    expect(
      validateCreateTimerForm({
        courseOfferingId: '11111111-1111-4111-8111-111111111111',
        name: 'Sixth timer',
        allocatedMinutes: 45,
        currentTimerCount: 5
      }).ok
    ).toBe(false);

    expect(
      validateCreateTimerForm({
        courseOfferingId: '11111111-1111-4111-8111-111111111111',
        name: '  Algorithms Review ',
        allocatedMinutes: 60,
        currentTimerCount: 2
      })
    ).toEqual({
      ok: true,
      payload: {
        courseOfferingId: '11111111-1111-4111-8111-111111111111',
        name: 'Algorithms Review',
        allocatedMinutes: 60
      }
    });

    expect(validateCustomDateRange('2026-12-20', '2026-12-10').ok).toBe(false);
    expect(validateCustomDateRange('2025-01-01', '2026-12-21').ok).toBe(false);
    expect(validateCustomDateRange('2026-12-01', '2026-12-21').ok).toBe(true);
  });

  it('validates 12-hour AM/PM scheduled study blocks, auto-calculates duration, and defaults to countdown mode', () => {
    expect(format12HourClock(10, 0, 'AM')).toBe('10:00 AM');
    expect(calculateScheduledBlockDuration('10:00 AM', '12:00 PM')).toEqual({
      ok: true,
      allocatedMinutes: 120,
      normalizedStart: '10:00 AM',
      normalizedEnd: '12:00 PM'
    });

    // Reject zero-duration, negative-duration, and 24-hour inputs
    expect(calculateScheduledBlockDuration('10:00 AM', '10:00 AM').ok).toBe(false);
    expect(calculateScheduledBlockDuration('01:00 PM', '10:00 AM').ok).toBe(false);
    expect(calculateScheduledBlockDuration('14:00', '16:00').ok).toBe(false);

    const validBlock = validateScheduledStudyBlockForm({
      courseOfferingId: '11111111-1111-4111-8111-111111111111',
      name: '  CSC 301 Deep Work ',
      scheduledStartTime: '10:00 AM',
      scheduledEndTime: '12:00 PM',
      timerMode: 'countdown',
      currentTimerCount: 0
    });
    expect(validBlock).toEqual({
      ok: true,
      payload: {
        courseOfferingId: '11111111-1111-4111-8111-111111111111',
        name: 'CSC 301 Deep Work',
        allocatedMinutes: 120,
        scheduledStartTime: '10:00 AM',
        scheduledEndTime: '12:00 PM',
        timerMode: 'countdown'
      }
    });
  });

  it('calculates multi-segment countdowns from persisted server timestamps without counting paused time', () => {
    const startedAt = '2026-12-21T08:00:00.000Z';
    const localNowMs = Date.parse('2026-12-21T08:10:00.000Z');
    // Simulate client clock lagging 30 seconds behind server
    const serverOffsetMs = 30_000;

    // Parent block is 2 hours (10:00 AM - 12:00 PM), with 40 min already logged in Segment 1
    const live = computeLiveTimerDisplay(
      {
        status: 'running',
        allocatedMinutes: 120,
        loggedSeconds: 2400,
        accumulatedSeconds: 120,
        startedAt
      },
      localNowMs,
      serverOffsetMs
    );

    expect(live.loggedSeconds).toBe(2400);
    expect(live.unloggedElapsedSeconds).toBe(120 + 630); // 750s = 12m 30s
    expect(live.elapsedSeconds).toBe(2400 + 750); // 3150s = 52m 30s
    expect(live.remainingSeconds).toBe(7200 - 3150); // 4050s = 1h 07m 30s
    expect(formatFlipParts(live.remainingSeconds)).toEqual({ hh: '01', mm: '07', ss: '30' });
    expect(formatDurationReadable(live.unloggedElapsedSeconds)).toBe('12 min');
    expect(formatDurationReadable(3660)).toBe('1h 1m');

    // When paused, advancing the clock must NOT increase elapsed time
    const paused = computeLiveTimerDisplay(
      {
        status: 'paused',
        allocatedMinutes: 120,
        loggedSeconds: 2400,
        accumulatedSeconds: 300,
        startedAt: null
      },
      Date.parse('2026-12-21T11:55:00.000Z'),
      0
    );
    expect(paused.elapsedSeconds).toBe(2700);
    expect(paused.remainingSeconds).toBe(7200 - 2700);

    const key = createStudyIdempotencyKey('timer');
    expect(key.startsWith('timer:')).toBe(true);
    expect(key.length).toBeGreaterThanOrEqual(12);
  });

  it('preserves previously confirmed timers and analytics when subsequent refreshes fail', () => {
    const empty = createEmptyModule1BackendState();
    const withTimers = applyStudyTimersLoaded(
      empty,
      [
        {
          id: 't1',
          courseOfferingId: 'o1',
          courseCode: 'CSC 301',
          courseTitle: 'Data Structures',
          name: null,
          allocatedMinutes: 120,
          allocatedSeconds: 7200,
          scheduledStartTime: '10:00 AM',
          scheduledEndTime: '12:00 PM',
          timerMode: 'countdown',
          status: 'paused',
          loggedSeconds: 1800,
          accumulatedSeconds: 600,
          unloggedElapsedSeconds: 600,
          elapsedSeconds: 2400,
          remainingSeconds: 4800,
          completedSegmentsCount: 1,
          startedAt: null,
          pausedAt: '2026-12-21T08:10:00.000Z',
          completedAt: null,
          abandonedAt: null,
          createdAt: '2026-12-21T08:00:00.000Z',
          updatedAt: '2026-12-21T08:10:00.000Z'
        }
      ],
      100
    );
    const afterTimerFail = applyStudyTimersFailed(withTimers, 'Network error');
    expect(afterTimerFail.studyTimers).toHaveLength(1);
    expect(afterTimerFail.studyTimersError).toBe('Network error');

    const withAnalytics = applyStudyAnalyticsLoaded(afterTimerFail, {
      range: '7d',
      fromDateWat: '2026-12-15',
      toDateWat: '2026-12-21',
      todayDateWat: '2026-12-21',
      timeZone: 'Africa/Lagos',
      overview: {
        totalAllTimeSeconds: 3600,
        totalAllTimeSessions: 2,
        todaySeconds: 1800,
        todaySessions: 1,
        currentWeekSeconds: 1800,
        currentWeekQualifyingDays: 1,
        currentWeekTargetDays: 3,
        currentWeekActiveWeekdays: ['Mon'],
        last7DaysSeconds: 3600,
        last30DaysSeconds: 3600
      },
      streaks: {
        currentStreakDays: 1,
        longestStreakDays: 1,
        qualifyingDayThresholdMinutes: 20
      },
      tier: {
        currentTier: 'New',
        accountAgeDays: 3,
        newUserGraceDays: 14,
        rollingFourWeekQualifyingDays: 1,
        nextTier: 'Bronze',
        qualifyingDaysToNextTier: 0,
        thresholds: {
          qualifyingMinutesPerDay: 20,
          weeklyTargetDays: 3,
          silverRolling28dDays: 8,
          goldRolling28dDays: 12,
          newUserGraceDays: 14
        }
      },
      selectedRange: {
        totalSeconds: 3600,
        sessionCount: 2,
        activeQualifyingDays: 1,
        windowDays: 7,
        series: [],
        courseBreakdown: [],
        mostStudiedCourse: null,
        leastStudiedEnrolledCourse: null
      },
      recentSessions: []
    });
    const afterAnalyticsFail = applyStudyAnalyticsFailed(withAnalytics, 'Temporarily unavailable');
    expect(afterAnalyticsFail.studyAnalytics?.overview.totalAllTimeSeconds).toBe(3600);
    expect(afterAnalyticsFail.studyAnalyticsError).toBe('Temporarily unavailable');
  });

  it('wires StudyTimerPage, AnalyticsPage, and DashboardPage to live backend Study APIs without simulated local stats', () => {
    const timerSource = readFileSync(
      resolve(process.cwd(), 'src/features/timer/StudyTimerPage.tsx'),
      'utf8'
    );
    const analyticsSource = readFileSync(
      resolve(process.cwd(), 'src/features/analytics/AnalyticsPage.tsx'),
      'utf8'
    );
    const dashboardSource = readFileSync(
      resolve(process.cwd(), 'src/features/dashboard/DashboardPage.tsx'),
      'utf8'
    );

    // StudyTimerPage uses scheduled study blocks, multi-segment continuity, skeletons, and ConfirmDialog
    expect(timerSource).toContain('enrolledCoursesWithProgress');
    expect(timerSource).toContain('apiClient.createStudyTimer');
    expect(timerSource).toContain('apiClient.startStudyTimer');
    expect(timerSource).toContain('apiClient.pauseStudyTimer');
    expect(timerSource).toContain('apiClient.resumeStudyTimer');
    expect(timerSource).toContain('apiClient.logStudyTimerSegment');
    expect(timerSource).toContain('apiClient.abandonStudyTimer');
    expect(timerSource).toContain('apiClient.resetStudyTimer');
    expect(timerSource).toContain('apiClient.completeStudyTimer');
    expect(timerSource).toContain('apiClient.deleteStudyTimer');
    expect(timerSource).toContain('apiClient.createStudySession');
    expect(timerSource).toContain('StudyTimerSkeleton');
    expect(timerSource).toContain('ConfirmDialog');
    expect(timerSource).toContain('createStudyIdempotencyKey');
    expect(timerSource).not.toContain('addCourseTimer(');
    expect(timerSource).not.toContain('recordTimerSeconds(');

    // AnalyticsPage uses real backend analytics, skeleton loader, & paginated session history (zero local studyLogs)
    expect(analyticsSource).toContain('AnalyticsWorkspaceSkeleton');
    expect(analyticsSource).toContain('apiClient.fetchStudyAnalytics');
    expect(analyticsSource).toContain('apiClient.fetchStudySessions');
    expect(analyticsSource).toContain('Load older sessions');
    expect(analyticsSource).toContain('mostStudiedCourse');
    expect(analyticsSource).toContain('leastStudiedEnrolledCourse');
    expect(analyticsSource).not.toContain('studyLogs');

    // Warm shimmer skeleton respects prefers-reduced-motion
    const tokensSource = readFileSync(resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');
    expect(tokensSource).toContain('.skeleton-shimmer');
    expect(tokensSource).toContain('prefers-reduced-motion: reduce');

    // DashboardPage reads liveStudyTimers & liveStudyAnalytics (zero local timers/studyLogs stats)
    expect(dashboardSource).toContain('liveStudyTimers');
    expect(dashboardSource).toContain('liveStudyAnalytics');
    expect(dashboardSource).not.toContain('studyLogs');
  });
});

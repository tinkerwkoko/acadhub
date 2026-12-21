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
  computeLiveTimerDisplay,
  createStudyIdempotencyKey,
  formatDurationReadable,
  formatFlipParts,
  validateCreateTimerForm,
  validateCustomDateRange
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

  it('calculates accurate countdowns from persisted server timestamps across reloads and tab suspension', () => {
    const startedAt = '2026-12-21T08:00:00.000Z';
    const localNowMs = Date.parse('2026-12-21T08:10:00.000Z');
    // Simulate client clock lagging 30 seconds behind server
    const serverOffsetMs = 30_000;

    const live = computeLiveTimerDisplay(
      {
        status: 'running',
        allocatedMinutes: 30,
        accumulatedSeconds: 120,
        startedAt
      },
      localNowMs,
      serverOffsetMs
    );

    expect(live.elapsedSeconds).toBe(120 + 630); // 750s = 12m 30s
    expect(live.remainingSeconds).toBe(1800 - 750); // 1050s = 17m 30s
    expect(formatFlipParts(live.remainingSeconds)).toEqual({ hh: '00', mm: '17', ss: '30' });
    expect(formatDurationReadable(live.elapsedSeconds)).toBe('12 min');
    expect(formatDurationReadable(3660)).toBe('1h 1m');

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
          allocatedMinutes: 45,
          allocatedSeconds: 2700,
          status: 'paused',
          accumulatedSeconds: 600,
          elapsedSeconds: 600,
          remainingSeconds: 2100,
          startedAt: null,
          pausedAt: '2026-12-21T08:10:00.000Z',
          completedAt: null,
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

    // StudyTimerPage uses enrolled-course dropdown, persisted API mutations, idempotency, and ConfirmDialog
    expect(timerSource).toContain('enrolledCoursesWithProgress');
    expect(timerSource).toContain('apiClient.createStudyTimer');
    expect(timerSource).toContain('apiClient.startStudyTimer');
    expect(timerSource).toContain('apiClient.pauseStudyTimer');
    expect(timerSource).toContain('apiClient.resumeStudyTimer');
    expect(timerSource).toContain('apiClient.resetStudyTimer');
    expect(timerSource).toContain('apiClient.completeStudyTimer');
    expect(timerSource).toContain('apiClient.deleteStudyTimer');
    expect(timerSource).toContain('apiClient.createStudySession');
    expect(timerSource).toContain('ConfirmDialog');
    expect(timerSource).toContain('createStudyIdempotencyKey');
    expect(timerSource).not.toContain('addCourseTimer(');
    expect(timerSource).not.toContain('recordTimerSeconds(');

    // AnalyticsPage uses real backend analytics & paginated session history (zero local studyLogs)
    expect(analyticsSource).toContain('apiClient.fetchStudyAnalytics');
    expect(analyticsSource).toContain('apiClient.fetchStudySessions');
    expect(analyticsSource).toContain('Load older sessions');
    expect(analyticsSource).toContain('mostStudiedCourse');
    expect(analyticsSource).toContain('leastStudiedEnrolledCourse');
    expect(analyticsSource).not.toContain('studyLogs');

    // DashboardPage reads liveStudyTimers & liveStudyAnalytics (zero local timers/studyLogs stats)
    expect(dashboardSource).toContain('liveStudyTimers');
    expect(dashboardSource).toContain('liveStudyAnalytics');
    expect(dashboardSource).not.toContain('studyLogs');
  });
});

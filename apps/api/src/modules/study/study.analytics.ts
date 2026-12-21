import { ACADHUB_CONFIG, type StudyTier } from '@acadhub/shared';
import {
  QUALIFYING_STUDY_DAY_SECONDS,
  type StudyAnalyticsRange,
  type StudyAnalyticsSeriesPoint,
  type StudyCourseBreakdownItem,
  type StudyTierProgressResponse
} from './study.types';

const WAT_TIMEZONE = 'Africa/Lagos';
const DAY_MS = 86_400_000;
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function formatWatDate(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: WAT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

export function getWatHour(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: WAT_TIMEZONE,
    hour: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const hourStr = parts.find((p) => p.type === 'hour')?.value ?? '0';
  const parsed = Number.parseInt(hourStr, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`) + deltaDays * DAY_MS;
  return new Date(ms).toISOString().slice(0, 10);
}

export function diffIsoDays(startIso: string, endIso: string): number {
  const startMs = Date.parse(`${startIso}T00:00:00Z`);
  const endMs = Date.parse(`${endIso}T00:00:00Z`);
  return Math.round((endMs - startMs) / DAY_MS);
}

/**
 * Returns the Monday (start of week) YYYY-MM-DD for a given WAT date.
 */
export function getWatWeekStartMonday(todayWat: string): string {
  const dt = new Date(`${todayWat}T12:00:00Z`);
  const dayOfWeek = dt.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const offsetToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  return shiftIsoDate(todayWat, offsetToMonday);
}

export function getWeekdayShortLabel(isoDate: string): string {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  return WEEKDAY_NAMES[dt.getUTCDay()] ?? isoDate.slice(5);
}

export function resolveAnalyticsDateWindow(params: {
  range: StudyAnalyticsRange;
  todayWat: string;
  from?: string;
  to?: string;
}): { fromDateWat: string; toDateWat: string; windowDays: number } {
  const { range, todayWat, from, to } = params;

  if (range === 'yesterday') {
    const yesterday = shiftIsoDate(todayWat, -1);
    return { fromDateWat: yesterday, toDateWat: yesterday, windowDays: 1 };
  }

  if (range === '7d') {
    return {
      fromDateWat: shiftIsoDate(todayWat, -6),
      toDateWat: todayWat,
      windowDays: 7
    };
  }

  if (range === '30d') {
    return {
      fromDateWat: shiftIsoDate(todayWat, -29),
      toDateWat: todayWat,
      windowDays: 30
    };
  }

  const resolvedFrom = from ?? shiftIsoDate(todayWat, -6);
  const resolvedTo = to ?? todayWat;
  return {
    fromDateWat: resolvedFrom,
    toDateWat: resolvedTo,
    windowDays: Math.max(1, diffIsoDays(resolvedFrom, resolvedTo) + 1)
  };
}

/**
 * Calculates current and longest study streaks strictly from qualifying WAT days
 * (days whose persisted completed study duration >= 20 minutes / 1200 seconds).
 *
 * Current streak stays active if the student qualified today OR yesterday (so a
 * student checking in the morning hasn't lost yesterday's streak yet).
 */
export function calculateWatStudyStreaks(params: {
  qualifyingDatesWat: readonly string[];
  todayWat: string;
}): { currentStreakDays: number; longestStreakDays: number } {
  const uniqueSorted = Array.from(new Set(params.qualifyingDatesWat)).sort();
  if (uniqueSorted.length === 0) {
    return { currentStreakDays: 0, longestStreakDays: 0 };
  }

  let longestStreakDays = 1;
  let running = 1;
  for (let i = 1; i < uniqueSorted.length; i += 1) {
    const prev = uniqueSorted[i - 1]!;
    const curr = uniqueSorted[i]!;
    if (diffIsoDays(prev, curr) === 1) {
      running += 1;
      if (running > longestStreakDays) {
        longestStreakDays = running;
      }
    } else {
      running = 1;
    }
  }

  const dateSet = new Set(uniqueSorted);
  const yesterdayWat = shiftIsoDate(params.todayWat, -1);
  let anchor: string | null = null;
  if (dateSet.has(params.todayWat)) {
    anchor = params.todayWat;
  } else if (dateSet.has(yesterdayWat)) {
    anchor = yesterdayWat;
  }

  let currentStreakDays = 0;
  if (anchor) {
    let cursor = anchor;
    while (dateSet.has(cursor)) {
      currentStreakDays += 1;
      cursor = shiftIsoDate(cursor, -1);
    }
  }

  return { currentStreakDays, longestStreakDays };
}

export function buildStudyTierProgress(params: {
  currentTier: StudyTier;
  accountAgeDays: number;
  rollingFourWeekQualifyingDays: number;
}): StudyTierProgressResponse {
  const { currentTier, accountAgeDays, rollingFourWeekQualifyingDays } = params;
  const silverTarget = 8;
  const goldTarget = 12;

  let nextTier: StudyTier | null = null;
  let qualifyingDaysToNextTier = 0;

  if (currentTier === 'New') {
    // During the 14-day grace window, show distance to Silver once established
    nextTier = 'Bronze';
    qualifyingDaysToNextTier = 0;
  } else if (currentTier === 'Bronze') {
    nextTier = 'Silver';
    qualifyingDaysToNextTier = Math.max(0, silverTarget - rollingFourWeekQualifyingDays);
  } else if (currentTier === 'Silver') {
    nextTier = 'Gold';
    qualifyingDaysToNextTier = Math.max(0, goldTarget - rollingFourWeekQualifyingDays);
  } else {
    nextTier = null;
    qualifyingDaysToNextTier = 0;
  }

  return {
    currentTier,
    accountAgeDays,
    newUserGraceDays: ACADHUB_CONFIG.newUserGraceDays,
    rollingFourWeekQualifyingDays,
    nextTier,
    qualifyingDaysToNextTier,
    thresholds: {
      qualifyingMinutesPerDay: ACADHUB_CONFIG.weeklyStreakQualifyingMinutes,
      weeklyTargetDays: ACADHUB_CONFIG.weeklyStreakTargetDays,
      silverRolling28dDays: silverTarget,
      goldRolling28dDays: goldTarget,
      newUserGraceDays: ACADHUB_CONFIG.newUserGraceDays
    }
  };
}

export function buildAnalyticsSeries(params: {
  range: StudyAnalyticsRange;
  fromDateWat: string;
  toDateWat: string;
  dailyRows: readonly { studyDateWat: string; totalSeconds: number; sessionCount: number }[];
  yesterdaySessions?: readonly { endedAt: Date; durationSeconds: number }[];
}): StudyAnalyticsSeriesPoint[] {
  const { range, fromDateWat, toDateWat, dailyRows, yesterdaySessions = [] } = params;

  if (range === 'yesterday') {
    const labels = ['00–07', '08–10', '11–13', '14–16', '17–19', '20–23'];
    const sums = [0, 0, 0, 0, 0, 0];
    const counts = [0, 0, 0, 0, 0, 0];
    for (const s of yesterdaySessions) {
      const hr = getWatHour(s.endedAt);
      const idx =
        hr < 8 ? 0 : hr < 11 ? 1 : hr < 14 ? 2 : hr < 17 ? 3 : hr < 20 ? 4 : 5;
      sums[idx] = (sums[idx] ?? 0) + s.durationSeconds;
      counts[idx] = (counts[idx] ?? 0) + 1;
    }
    return labels.map((label, idx) => ({
      key: `${fromDateWat}:b${idx}`,
      label,
      seconds: sums[idx] ?? 0,
      hours: +((sums[idx] ?? 0) / 3600).toFixed(2),
      sessions: counts[idx] ?? 0
    }));
  }

  const byDay = new Map<string, { seconds: number; sessions: number }>();
  for (const row of dailyRows) {
    byDay.set(row.studyDateWat, {
      seconds: row.totalSeconds,
      sessions: row.sessionCount
    });
  }

  if (range === '7d') {
    const points: StudyAnalyticsSeriesPoint[] = [];
    for (let i = 0; i < 7; i += 1) {
      const day = shiftIsoDate(fromDateWat, i);
      const bucket = byDay.get(day) ?? { seconds: 0, sessions: 0 };
      points.push({
        key: day,
        label: getWeekdayShortLabel(day),
        seconds: bucket.seconds,
        hours: +(bucket.seconds / 3600).toFixed(2),
        sessions: bucket.sessions
      });
    }
    return points;
  }

  if (range === '30d') {
    // 4 chronological buckets across the 30-day window (Wk 1..Wk 4)
    const buckets = [
      { key: 'wk-1', label: 'Wk 1', seconds: 0, sessions: 0 },
      { key: 'wk-2', label: 'Wk 2', seconds: 0, sessions: 0 },
      { key: 'wk-3', label: 'Wk 3', seconds: 0, sessions: 0 },
      { key: 'wk-4', label: 'Wk 4', seconds: 0, sessions: 0 }
    ];
    for (const row of dailyRows) {
      const daysFromEnd = Math.max(0, diffIsoDays(row.studyDateWat, toDateWat));
      const idx = Math.max(0, Math.min(3, 3 - Math.floor(daysFromEnd / 7.5)));
      buckets[idx]!.seconds += row.totalSeconds;
      buckets[idx]!.sessions += row.sessionCount;
    }
    return buckets.map((b) => ({
      key: b.key,
      label: b.label,
      seconds: b.seconds,
      hours: +(b.seconds / 3600).toFixed(2),
      sessions: b.sessions
    }));
  }

  // Custom range: daily buckets up to 31 days; weekly buckets for longer ranges
  const totalDays = Math.max(1, diffIsoDays(fromDateWat, toDateWat) + 1);
  if (totalDays <= 31) {
    const points: StudyAnalyticsSeriesPoint[] = [];
    for (let i = 0; i < totalDays; i += 1) {
      const day = shiftIsoDate(fromDateWat, i);
      const bucket = byDay.get(day) ?? { seconds: 0, sessions: 0 };
      points.push({
        key: day,
        label: day.slice(5),
        seconds: bucket.seconds,
        hours: +(bucket.seconds / 3600).toFixed(2),
        sessions: bucket.sessions
      });
    }
    return points;
  }

  const weekBuckets = new Map<string, { label: string; seconds: number; sessions: number }>();
  for (let i = 0; i < totalDays; i += 7) {
    const weekStart = shiftIsoDate(fromDateWat, i);
    weekBuckets.set(weekStart, { label: weekStart.slice(5), seconds: 0, sessions: 0 });
  }
  const bucketStarts = Array.from(weekBuckets.keys()).sort();
  for (const row of dailyRows) {
    const offset = Math.max(0, diffIsoDays(fromDateWat, row.studyDateWat));
    const idx = Math.min(bucketStarts.length - 1, Math.floor(offset / 7));
    const bucketKey = bucketStarts[idx]!;
    const target = weekBuckets.get(bucketKey)!;
    target.seconds += row.totalSeconds;
    target.sessions += row.sessionCount;
  }
  return bucketStarts.map((key) => {
    const b = weekBuckets.get(key)!;
    return {
      key,
      label: b.label,
      seconds: b.seconds,
      hours: +(b.seconds / 3600).toFixed(2),
      sessions: b.sessions
    };
  });
}

export function computeEnrolledCourseHighlights(params: {
  courseBreakdown: readonly StudyCourseBreakdownItem[];
  enrolledCourses: readonly {
    courseOfferingId: string;
    courseCode: string;
    courseTitle: string;
  }[];
}): {
  mostStudiedCourse: StudyCourseBreakdownItem | null;
  leastStudiedEnrolledCourse: StudyCourseBreakdownItem | null;
} {
  const courseOnly = params.courseBreakdown.filter(
    (c) => c.courseCode !== 'OPEN' && c.courseCode !== 'General Study'
  );
  const mostStudiedCourse = courseOnly[0] ?? params.courseBreakdown[0] ?? null;

  if (params.enrolledCourses.length === 0) {
    return { mostStudiedCourse, leastStudiedEnrolledCourse: null };
  }

  const byCode = new Map(courseOnly.map((c) => [c.courseCode.toUpperCase(), c]));
  const enrolledWithStats: StudyCourseBreakdownItem[] = params.enrolledCourses.map((ec) => {
    const existing = byCode.get(ec.courseCode.toUpperCase());
    if (existing) return existing;
    return {
      courseOfferingId: ec.courseOfferingId,
      courseCode: ec.courseCode,
      courseTitle: ec.courseTitle,
      totalSeconds: 0,
      hours: 0,
      sessionCount: 0,
      sharePercent: 0
    };
  });

  enrolledWithStats.sort(
    (a, b) => a.totalSeconds - b.totalSeconds || a.courseCode.localeCompare(b.courseCode)
  );
  return {
    mostStudiedCourse,
    leastStudiedEnrolledCourse: enrolledWithStats[0] ?? null
  };
}

export function isQualifyingStudyDay(totalSeconds: number): boolean {
  return totalSeconds >= QUALIFYING_STUDY_DAY_SECONDS;
}

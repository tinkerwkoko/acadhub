import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight,
  Award,
  Calendar,
  Clock,
  Flame,
  RefreshCw,
  Timer as TimerIcon
} from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import {
  apiClient,
  isApiConfigured,
  type StudyAnalyticsApiResponse,
  type StudyAnalyticsRangeApi,
  type StudySessionApiResponse
} from '../../lib/apiClient';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import {
  formatDurationReadable,
  formatHoursOneDecimal,
  getWatTodayIso,
  shiftIsoDateLocal,
  validateCustomDateRange
} from '../timer/studyController';

const HISTORY_PAGE_SIZE = 10;

export function AnalyticsPage() {
  const { profile, liveStudyAnalytics, syncLiveStudyAnalytics, showToast } = useSession();

  const todayWat = useMemo(() => getWatTodayIso(), []);
  const [preset, setPreset] = useState<StudyAnalyticsRangeApi>('7d');
  const [fromDate, setFromDate] = useState(() => shiftIsoDateLocal(todayWat, -6));
  const [toDate, setToDate] = useState(() => todayWat);
  const [appliedFrom, setAppliedFrom] = useState(() => shiftIsoDateLocal(todayWat, -6));
  const [appliedTo, setAppliedTo] = useState(() => todayWat);
  const [rangeError, setRangeError] = useState<string | null>(null);

  const [analytics, setAnalytics] = useState<StudyAnalyticsApiResponse | null>(
    liveStudyAnalytics
  );
  const [loading, setLoading] = useState(!liveStudyAnalytics);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Paginated study session history
  const [historyItems, setHistoryItems] = useState<StudySessionApiResponse[]>(
    liveStudyAnalytics?.recentSessions ?? []
  );
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historyLoadingMore, setHistoryLoadingMore] = useState(false);

  const loadAnalytics = useCallback(
    async (signal?: AbortSignal) => {
      if (!isApiConfigured) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadError(null);
      try {
        const query =
          preset === 'custom'
            ? { range: 'custom' as const, from: appliedFrom, to: appliedTo }
            : { range: preset };
        const [analyticsRes, historyRes] = await Promise.all([
          apiClient.fetchStudyAnalytics(query, signal),
          apiClient.fetchStudySessions({ limit: HISTORY_PAGE_SIZE, offset: 0 }, signal)
        ]);
        if (signal?.aborted) return;
        setAnalytics(analyticsRes);
        if (preset === '7d') {
          syncLiveStudyAnalytics(analyticsRes);
        }
        setHistoryItems(historyRes.items);
        setHistoryTotal(historyRes.totalCount);
        setHistoryHasMore(historyRes.hasMore);
      } catch (err) {
        if (signal?.aborted) return;
        setLoadError(formatApiErrorForUi(err).error);
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [preset, appliedFrom, appliedTo, syncLiveStudyAnalytics]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadAnalytics(controller.signal);
    return () => controller.abort();
  }, [loadAnalytics, reloadTick]);

  const handleLoadMoreHistory = async () => {
    if (historyLoadingMore || !historyHasMore) return;
    setHistoryLoadingMore(true);
    try {
      const next = await apiClient.fetchStudySessions({
        limit: HISTORY_PAGE_SIZE,
        offset: historyItems.length
      });
      setHistoryItems((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const merged = [...prev];
        for (const item of next.items) {
          if (!seen.has(item.id)) merged.push(item);
        }
        return merged;
      });
      setHistoryTotal(next.totalCount);
      setHistoryHasMore(next.hasMore);
    } catch (err) {
      showToast(formatApiErrorForUi(err).error);
    } finally {
      setHistoryLoadingMore(false);
    }
  };

  const applyCustomRange = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateCustomDateRange(fromDate, toDate);
    if (!validation.ok) {
      setRangeError(validation.error);
      return;
    }
    setRangeError(null);
    setAppliedFrom(fromDate);
    setAppliedTo(toDate);
    setPreset('custom');
  };

  const points = useMemo(() => analytics?.selectedRange.series ?? [], [analytics]);
  const courseBreakdown = useMemo(() => analytics?.selectedRange.courseBreakdown ?? [], [analytics]);
  const maxCourseHours = Math.max(...courseBreakdown.map((c) => c.hours), 0.1);

  const maxVal = useMemo(() => {
    const peak = Math.max(...points.map((p) => p.hours), 1);
    return Math.ceil(peak * 1.15);
  }, [points]);

  // SVG Geometry (viewBox 640 x 260)
  const chartGeom = useMemo(() => {
    const padL = 44;
    const padR = 24;
    const padT = 20;
    const padB = 34;
    const w = 640 - padL - padR;
    const h = 260 - padT - padB;

    const coords = points.map((p, idx) => {
      const x = points.length === 1 ? padL + w / 2 : padL + (idx / (points.length - 1)) * w;
      const y = padT + h - (p.hours / maxVal) * h;
      return { ...p, x, y };
    });

    const linePath = coords
      .map((pt, i) => {
        if (i === 0) return `M ${pt.x} ${pt.y}`;
        const prev = coords[i - 1]!;
        const cx = (prev.x + pt.x) / 2;
        return `C ${cx} ${prev.y}, ${cx} ${pt.y}, ${pt.x} ${pt.y}`;
      })
      .join(' ');

    const areaPath =
      coords.length > 0
        ? `${linePath} L ${coords[coords.length - 1]!.x} ${padT + h} L ${coords[0]!.x} ${padT + h} Z`
        : '';

    const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
      y: padT + h - ratio * h,
      label: `${(ratio * maxVal).toFixed(1)}h`
    }));

    return { coords, linePath, areaPath, gridTicks, baselineY: padT + h };
  }, [points, maxVal]);

  const totalRangeHours = formatHoursOneDecimal(analytics?.selectedRange.totalSeconds ?? 0);
  const todayHours = formatHoursOneDecimal(analytics?.overview.todaySeconds ?? 0);
  const weekHours = formatHoursOneDecimal(analytics?.overview.currentWeekSeconds ?? 0);
  const tierInfo = analytics?.tier ?? null;
  const activeTier = tierInfo?.currentTier ?? profile.tier;
  const currentStreak = analytics?.streaks.currentStreakDays ?? 0;
  const longestStreak = analytics?.streaks.longestStreakDays ?? 0;

  return (
    <div className="space-y-8">
      {/* Clean Header + Range Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink tracking-tight">
            Study Analytics
          </h1>
          <p className="text-xs sm:text-sm text-slateWarm mt-1">
            Verified from your persisted Study Timer and Open Stopwatch sessions (Africa/Lagos WAT).
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Analytics time range"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-oat text-xs font-semibold"
        >
          {(
            [
              { key: 'yesterday', label: 'Yesterday' },
              { key: '7d', label: '7 Days' },
              { key: '30d', label: '30 Days' },
              { key: 'custom', label: 'Custom Range' }
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={preset === item.key}
              onClick={() => {
                setRangeError(null);
                setPreset(item.key);
              }}
              className={`px-3.5 py-1.5 rounded-full cursor-pointer transition-colors ${
                preset === item.key ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Custom Self-Select Date Range Bar */}
      {preset === 'custom' ? (
        <form onSubmit={applyCustomRange} className="card-float p-4 space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-wine mr-2 pb-2">
              <Calendar size={15} aria-hidden="true" />
              <span>Select WAT Date Range</span>
            </div>
            <div>
              <label htmlFor="analytics-from-date" className="block text-[11px] font-semibold text-slateWarm mb-1">
                From
              </label>
              <input
                id="analytics-from-date"
                name="fromDate"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-3 py-2 rounded-xl bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
              />
            </div>
            <div>
              <label htmlFor="analytics-to-date" className="block text-[11px] font-semibold text-slateWarm mb-1">
                To
              </label>
              <input
                id="analytics-to-date"
                name="toDate"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-3 py-2 rounded-xl bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
            >
              Apply Range
            </button>
          </div>
          {rangeError ? (
            <p role="alert" className="text-xs text-wine font-medium">
              {rangeError}
            </p>
          ) : null}
        </form>
      ) : null}

      {loadError ? (
        <div
          role="alert"
          className="p-4 rounded-xl bg-oatSoft border border-wine/25 text-xs text-ink flex items-center justify-between gap-3"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => setReloadTick((v) => v + 1)}
            className="inline-flex items-center gap-1.5 font-semibold text-wine underline cursor-pointer shrink-0"
          >
            <RefreshCw size={12} aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : null}

      {/* 4 Restrained KPI Summary Cards */}
      {loading && !analytics ? (
        <div role="status" aria-live="polite" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <span className="sr-only">Loading study analytics...</span>
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className="h-32 rounded-2xl bg-white border border-divider/60 animate-pulse motion-reduce:animate-none" />
          ))}
        </div>
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="card-float p-6">
            <div className="flex items-center justify-between text-stoneWarm">
              <p className="text-xs font-semibold uppercase tracking-wider">Study Time</p>
              <Clock size={15} aria-hidden="true" />
            </div>
            <p className="font-serif text-3xl font-semibold text-ink mt-2">
              {totalRangeHours} hrs
            </p>
            <p className="text-xs text-slateWarm mt-1">
              Today: {todayHours}h · This week: {weekHours}h
            </p>
          </div>

          <div className="card-float p-6">
            <div className="flex items-center justify-between text-stoneWarm">
              <p className="text-xs font-semibold uppercase tracking-wider">Active Study Days</p>
              <Calendar size={15} aria-hidden="true" />
            </div>
            <p className="font-serif text-3xl font-semibold text-ink mt-2">
              {analytics?.selectedRange.activeQualifyingDays ?? 0} /{' '}
              {analytics?.selectedRange.windowDays ?? 7}
            </p>
            <p className="text-xs text-slateWarm mt-1">
              Days with {analytics?.streaks.qualifyingDayThresholdMinutes ?? 20}+ min logged in WAT
            </p>
          </div>

          <div className="card-float p-6">
            <div className="flex items-center justify-between text-stoneWarm">
              <p className="text-xs font-semibold uppercase tracking-wider">Study Streak</p>
              <Flame size={15} aria-hidden="true" />
            </div>
            <p className="font-serif text-3xl font-semibold text-ink mt-2">
              {currentStreak} {currentStreak === 1 ? 'day' : 'days'}
            </p>
            <p className="text-xs text-slateWarm mt-1">
              Longest streak: {longestStreak} {longestStreak === 1 ? 'day' : 'days'}
            </p>
          </div>

          <div className="rounded-2xl bg-wineSoft p-6">
            <div className="flex items-center justify-between text-wine">
              <p className="text-xs font-semibold uppercase tracking-wider">Study Tier</p>
              <Award size={15} aria-hidden="true" />
            </div>
            <p className="font-serif text-3xl font-semibold text-wineSoftInk mt-2">
              {activeTier} Tier
            </p>
            <p className="text-xs text-slateWarm mt-1">
              {tierInfo
                ? tierInfo.currentTier === 'New'
                  ? `Day ${tierInfo.accountAgeDays + 1} of ${tierInfo.newUserGraceDays}-day starter window · ${tierInfo.rollingFourWeekQualifyingDays} active days`
                  : tierInfo.nextTier
                    ? `${tierInfo.rollingFourWeekQualifyingDays} active days in 28d · ${tierInfo.qualifyingDaysToNextTier} more for ${tierInfo.nextTier}`
                    : `${tierInfo.rollingFourWeekQualifyingDays} active days in last 28d · Top consistency tier`
                : 'Private to you. Calculated from verified sessions.'}
            </p>
          </div>
        </section>
      )}

      {/* 12-Col Study Hours Chart + Course Breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 card-float p-6 sm:p-7 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-serif text-xl font-semibold text-ink">Study Hours Over Time</h2>
              <p className="text-xs text-slateWarm mt-0.5">
                {preset === 'yesterday'
                  ? `Time-of-day breakdown for ${analytics?.fromDateWat ?? 'yesterday'} (WAT)`
                  : preset === '7d'
                    ? 'Daily focus rhythm across the last 7 days'
                    : preset === '30d'
                      ? 'Weekly totals across the last 30 days'
                      : `Custom window: ${analytics?.fromDateWat ?? appliedFrom} to ${analytics?.toDateWat ?? appliedTo}`}
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-wineSoft text-wineSoftInk text-xs font-bold">
              {totalRangeHours} hrs · {analytics?.selectedRange.sessionCount ?? 0}{' '}
              {(analytics?.selectedRange.sessionCount ?? 0) === 1 ? 'session' : 'sessions'}
            </span>
          </div>

          <div className="w-full overflow-x-auto">
            <svg viewBox="0 0 640 260" className="w-full h-auto min-w-[440px]">
              <defs>
                <linearGradient id="wineAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#8E2D3E" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#8E2D3E" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {chartGeom.gridTicks.map((tick, idx) => (
                <g key={idx}>
                  <line
                    x1="44"
                    y1={tick.y}
                    x2="616"
                    y2={tick.y}
                    stroke="#E5DFD3"
                    strokeDasharray="3 4"
                    strokeWidth="1"
                  />
                  <text
                    x="36"
                    y={tick.y + 4}
                    textAnchor="end"
                    className="fill-stoneWarm text-[10px] font-mono"
                  >
                    {tick.label}
                  </text>
                </g>
              ))}

              {chartGeom.areaPath ? (
                <path d={chartGeom.areaPath} fill="url(#wineAreaGrad)" />
              ) : null}
              {chartGeom.linePath ? (
                <path
                  d={chartGeom.linePath}
                  fill="none"
                  stroke="#8E2D3E"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              ) : null}

              {chartGeom.coords.map((pt) => (
                <g key={pt.key}>
                  <circle cx={pt.x} cy={pt.y} r="5" fill="#FCF9EF" stroke="#8E2D3E" strokeWidth="2.5" />
                  {pt.hours > 0 ? (
                    <text
                      x={pt.x}
                      y={pt.y - 11}
                      textAnchor="middle"
                      className="fill-ink text-[10px] font-semibold font-mono"
                    >
                      {pt.hours}h
                    </text>
                  ) : null}
                  <text
                    x={pt.x}
                    y={chartGeom.baselineY + 20}
                    textAnchor="middle"
                    className="fill-slateWarm text-[11px] font-medium"
                  >
                    {pt.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </div>

        <div className="lg:col-span-4 card-float p-6 sm:p-7 flex flex-col justify-between space-y-5">
          <div>
            <h2 className="font-serif text-xl font-semibold text-ink">Time by Course</h2>
            <p className="text-xs text-slateWarm mt-0.5">
              Aggregated from your completed sessions in this window
            </p>
          </div>

          {courseBreakdown.length > 0 ? (
            <div className="space-y-4">
              {courseBreakdown.map((course) => {
                const pct = Math.max(8, Math.round((course.hours / maxCourseHours) * 100));
                return (
                  <div key={course.courseCode} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-ink truncate">
                        {course.courseCode === 'OPEN'
                          ? 'Open Stopwatch'
                          : `${course.courseCode} · ${course.courseTitle}`}
                      </span>
                      <span className="font-mono font-bold text-wine shrink-0">
                        {formatDurationReadable(course.totalSeconds)}
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-oat overflow-hidden">
                      <div
                        className="h-full rounded-full bg-wine transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-5 rounded-2xl bg-body text-center space-y-2.5">
              <p className="text-xs text-slateWarm leading-relaxed">
                Complete a study block in the Study Timer to see your real time breakdown by course here.
              </p>
              <Link
                to="/app/timer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
              >
                <span>Open Study Timer</span>
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          )}

          {/* Most & Least Studied Enrolled Course Highlights */}
          {analytics &&
          (analytics.selectedRange.mostStudiedCourse ||
            analytics.selectedRange.leastStudiedEnrolledCourse) ? (
            <div className="p-4 rounded-xl bg-body space-y-2 text-xs">
              {analytics.selectedRange.mostStudiedCourse ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-stoneWarm">Most studied</span>
                  <span className="font-semibold text-ink">
                    {analytics.selectedRange.mostStudiedCourse.courseCode === 'OPEN'
                      ? 'Open Stopwatch'
                      : analytics.selectedRange.mostStudiedCourse.courseCode}{' '}
                    ({formatDurationReadable(analytics.selectedRange.mostStudiedCourse.totalSeconds)})
                  </span>
                </div>
              ) : null}
              {analytics.selectedRange.leastStudiedEnrolledCourse ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-stoneWarm">Needs attention</span>
                  <span className="font-semibold text-wine">
                    {analytics.selectedRange.leastStudiedEnrolledCourse.courseCode} (
                    {formatDurationReadable(
                      analytics.selectedRange.leastStudiedEnrolledCourse.totalSeconds
                    )}
                    )
                  </span>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-body text-xs text-slateWarm leading-relaxed">
              Your Study Tier updates automatically from active 20+ minute days across the last 28 days — rewarding steady rhythm over marathons.
            </div>
          )}
        </div>
      </section>

      {/* Paginated Recent Study Sessions History */}
      <section className="card-float p-6 sm:p-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-xl font-semibold text-ink">Recent Study Sessions</h2>
            <p className="text-xs text-slateWarm mt-0.5">
              {historyTotal > 0
                ? `Showing ${historyItems.length} of ${historyTotal} completed ${historyTotal === 1 ? 'session' : 'sessions'}`
                : 'Completed study sessions appear here automatically'}
            </p>
          </div>
          <Link
            to="/app/timer"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-wine hover:underline"
          >
            <span>Start a Study Session</span>
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>

        {historyItems.length > 0 ? (
          <>
            <div className="divide-y divide-divider/60">
              {historyItems.map((session) => (
                <div
                  key={session.id}
                  className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-wineSoft text-wine flex items-center justify-center shrink-0">
                      <TimerIcon size={16} aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-wine">
                          {session.courseCode === 'OPEN' ? 'OPEN' : session.courseCode}
                        </span>
                        <span className="text-xs font-semibold text-ink truncate">
                          {session.courseTitle}
                        </span>
                      </div>
                      <p className="text-[11px] text-slateWarm mt-0.5">
                        {session.studyDateWat} ·{' '}
                        {session.mode === 'course_timer' ? 'Course Timer' : 'Open Stopwatch'}
                      </p>
                    </div>
                  </div>

                  <span className="px-3 py-1 rounded-full bg-body font-mono text-xs font-bold text-ink shrink-0">
                    {formatDurationReadable(session.durationSeconds)}
                  </span>
                </div>
              ))}
            </div>

            {historyHasMore ? (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  disabled={historyLoadingMore}
                  onClick={() => void handleLoadMoreHistory()}
                  className="px-5 py-2 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {historyLoadingMore ? 'Loading older sessions...' : 'Load older sessions'}
                </button>
              </div>
            ) : null}
          </>
        ) : (
          <div className="p-6 rounded-2xl bg-body text-center space-y-2">
            <p className="text-sm font-semibold text-ink">No completed study sessions yet</p>
            <p className="text-xs text-slateWarm max-w-md mx-auto">
              Finish a Course Timer or Open Stopwatch block to log your first verified session.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

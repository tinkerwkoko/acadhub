import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Calendar, ArrowRight, Check } from 'lucide-react';
import { BrandLogo } from '../../components/BrandLogo';
import { ExamTimetableModal } from '../../components/ExamTimetableModal';
import { DashboardWorkspaceSkeleton } from '../../components/Skeletons';
import { useSession } from '../../context/SessionContext';
import {
  apiClient,
  isApiConfigured,
  type AcademicLevel,
  type PartnerSuggestionItem
} from '../../lib/apiClient';
import { CourseSuggestionsPanel } from '../courses/CourseSuggestionsPanel';
import { resolveDashboardLoadingMode } from '../../lib/workspaceHydration';
import {
  filterUpcomingExams,
  formatExamCountdownBadge,
  formatExamCountdownLabel,
  sliceDashboardCourses
} from '../courses/coursesController';
import { formatFlipParts, formatMinutesReadable } from '../timer/studyController';

const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const MAX_DASHBOARD_COURSES = 4;

export function formatDashboardAcademicContext(profile: {
  institutionShortName: string | null;
  departmentName: string | null;
  programmeName: string | null;
  programmeLabel: string;
}): string | null {
  if (!profile.institutionShortName && !profile.programmeName) {
    return null;
  }

  const shortName = profile.institutionShortName?.trim() || null;
  const departmentName = profile.departmentName?.trim() || null;
  let trackLabel = profile.programmeLabel.trim();

  if (shortName) {
    const duplicatePrefix = `${shortName} · `;
    if (trackLabel.toLowerCase().startsWith(duplicatePrefix.toLowerCase())) {
      trackLabel = trackLabel.slice(duplicatePrefix.length).trim();
    } else if (trackLabel.toLowerCase() === shortName.toLowerCase()) {
      trackLabel = '';
    }
  }

  const parts = [shortName, departmentName, trackLabel || null].filter((part): part is string =>
    Boolean(part)
  );
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function DashboardPage() {
  const {
    isAuthenticated,
    isFirstTimeOnboardingHandoff,
    consumeFirstTimeOnboardingHandoff,
    profile,
    profileLoading,
    profileError,
    enrolledCoursesWithProgress,
    coursesLoaded,
    coursesLoading,
    coursesError,
    liveExams,
    examsLoaded,
    examsLoading,
    examsError,
    livePods,
    podsLoaded,
    liveStudyTimers,
    liveStudyAnalytics,
    refreshWorkspaceData,
    refreshEnrolledCourses,
    refreshProfile,
    updateProfilePreferences,
    syncLiveExams,
    savedFiles,
    completeMatchingOnboarding,
    showToast
  } = useSession();

  const [examModalOpen, setExamModalOpen] = useState(false);
  const [skippingCourseSelection, setSkippingCourseSelection] = useState(false);
  const [topPartnerSuggestion, setTopPartnerSuggestion] = useState<PartnerSuggestionItem | null>(
    null
  );
  const [activePartnerCount, setActivePartnerCount] = useState(0);
  const [incomingRequestCount, setIncomingRequestCount] = useState(0);

  useEffect(() => {
    if (!isAuthenticated || !isApiConfigured || !profile.id) {
      setTopPartnerSuggestion(null);
      setActivePartnerCount(0);
      setIncomingRequestCount(0);
      return;
    }
    const controller = new AbortController();
    Promise.all([
      apiClient.fetchPartnerRequests(controller.signal),
      profile.matchingOptIn
        ? apiClient.fetchMatchingSuggestions({ limit: 1, signal: controller.signal })
        : Promise.resolve(null)
    ])
      .then(([reqs, sug]) => {
        if (controller.signal.aborted) return;
        setActivePartnerCount(reqs.partners.length);
        setIncomingRequestCount(reqs.incoming.length);
        setTopPartnerSuggestion(sug?.items?.[0] ?? null);
      })
      .catch(() => {
        // Non-blocking dashboard summary widget
      });

    return () => controller.abort();
  }, [isAuthenticated, profile.id, profile.matchingOptIn]);

  const loadingMode = resolveDashboardLoadingMode({
    isApiConfigured,
    isAuthenticated,
    isFirstTimeOnboardingHandoff,
    profileBackendHydrated: profile.backendHydrated,
    profileLoading,
    profileError,
    coursesLoaded,
    coursesLoading,
    coursesError
  });

  // Consume the one-shot first-time onboarding handoff flag as soon as Dashboard is ready
  // so subsequent navigation, refreshes, or sign-out/sign-in never replay personalization.
  useEffect(() => {
    if (isFirstTimeOnboardingHandoff && loadingMode === 'none') {
      consumeFirstTimeOnboardingHandoff();
    }
  }, [isFirstTimeOnboardingHandoff, loadingMode, consumeFirstTimeOnboardingHandoff]);

  const enrolledCourses = useMemo(
    () =>
      enrolledCoursesWithProgress.map((c) => ({
        id: c.courseOfferingId,
        code: c.courseCode,
        slug: c.slug,
        title: c.title,
        units: c.units,
        academicLevel: c.academicLevel,
        semester: c.semester,
        totalTopics: c.totalTopics,
        completedTopics: c.completedTopics,
        progressPercent: c.progressPercent
      })),
    [enrolledCoursesWithProgress]
  );

  const courseSlice = useMemo(
    () => sliceDashboardCourses(enrolledCourses, MAX_DASHBOARD_COURSES),
    [enrolledCourses]
  );

  const enrolledSlugByCode = useMemo(
    () => new Map(enrolledCourses.map((c) => [c.code.toUpperCase(), c.slug])),
    [enrolledCourses]
  );

  const upcomingExams = useMemo(() => filterUpcomingExams(liveExams), [liveExams]);

  const examsByCode = useMemo(
    () => new Map(upcomingExams.map((ex) => [ex.courseCode.toUpperCase(), ex])),
    [upcomingExams]
  );

  const totalHours = useMemo(() => {
    const secs = liveStudyAnalytics?.overview.totalAllTimeSeconds ?? 0;
    return +(secs / 3600).toFixed(1);
  }, [liveStudyAnalytics]);

  const todayHours = useMemo(() => {
    const secs = liveStudyAnalytics?.overview.todaySeconds ?? 0;
    return +(secs / 3600).toFixed(1);
  }, [liveStudyAnalytics]);

  const weekHours = useMemo(() => {
    const secs = liveStudyAnalytics?.overview.currentWeekSeconds ?? 0;
    return +(secs / 3600).toFixed(1);
  }, [liveStudyAnalytics]);

  const activeWeekdaySet = useMemo(() => {
    return new Set<string>(liveStudyAnalytics?.overview.currentWeekActiveWeekdays ?? []);
  }, [liveStudyAnalytics]);

  const weekQualifyingDays = liveStudyAnalytics?.overview.currentWeekQualifyingDays ?? 0;
  const weekTargetDays = liveStudyAnalytics?.overview.currentWeekTargetDays ?? 3;
  const currentStreakDays = liveStudyAnalytics?.streaks.currentStreakDays ?? 0;
  const verifiedTier = liveStudyAnalytics?.tier.currentTier ?? profile.tier;
  const totalSessionsCount = liveStudyAnalytics?.overview.totalAllTimeSessions ?? 0;

  if (loadingMode === 'first_time_personalization') {
    const greetingName = profile.firstName && profile.firstName !== 'Student' ? profile.firstName : null;
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="dashboard-personalized-loading"
        className="max-w-xl mx-auto py-12"
      >
        <div className="card-float p-8 sm:p-11 text-center space-y-6">
          <div className="flex justify-center">
            <BrandLogo />
          </div>
          <div className="w-8 h-8 mx-auto rounded-full border-2 border-wine/30 border-t-wine animate-spin" />
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink">
              {greetingName
                ? `Personalizing your dashboard, ${greetingName}...`
                : 'Personalizing your dashboard...'}
            </h1>
            <p className="mt-1.5 text-sm text-slateWarm">
              Setting up your courses, syllabus progress, and upcoming exam timetable.
            </p>
          </div>
          <div className="max-w-sm mx-auto space-y-2.5 text-left text-xs">
            <div
              className={`p-3 rounded-xl transition-colors ${
                profile.backendHydrated
                  ? 'bg-wineSoft text-wineSoftInk font-semibold'
                  : 'bg-body text-slateWarm'
              }`}
            >
              {profile.backendHydrated ? (
                <span className="inline-flex items-center gap-1.5">
                  <Check size={13} aria-hidden="true" />
                  <span>Academic track &amp; profile synced</span>
                </span>
              ) : (
                'Syncing your academic profile...'
              )}
            </div>
            <div
              className={`p-3 rounded-xl transition-colors ${
                coursesLoaded
                  ? 'bg-wineSoft text-wineSoftInk font-semibold'
                  : 'bg-body text-slateWarm'
              }`}
            >
              {coursesLoaded ? (
                <span className="inline-flex items-center gap-1.5">
                  <Check size={13} aria-hidden="true" />
                  <span>Enrolled courses &amp; topic progress ready</span>
                </span>
              ) : (
                'Loading your enrolled courses & progress...'
              )}
            </div>
            <div
              className={`p-3 rounded-xl transition-colors ${
                examsLoaded && podsLoaded
                  ? 'bg-wineSoft text-wineSoftInk font-semibold'
                  : 'bg-body text-slateWarm'
              }`}
            >
              {examsLoaded && podsLoaded ? (
                <span className="inline-flex items-center gap-1.5">
                  <Check size={13} aria-hidden="true" />
                  <span>Exam timetable &amp; Course Pods ready</span>
                </span>
              ) : (
                'Checking upcoming exams & Course Pods...'
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (loadingMode === 'workspace') {
    return <DashboardWorkspaceSkeleton />;
  }

  const nextTimer =
    liveStudyTimers.find((t) => t.status === 'running') ??
    liveStudyTimers.find((t) => t.status === 'paused') ??
    liveStudyTimers.find((t) => t.status === 'idle') ??
    liveStudyTimers.find((t) => t.status !== 'abandoned') ??
    null;
  const nextTimerFlip = nextTimer ? formatFlipParts(nextTimer.elapsedSeconds) : null;
  const safeTotalSteps = profile.onboardingTotalSteps > 0 ? profile.onboardingTotalSteps : 6;
  const onbPct = Math.min(
    100,
    Math.round((profile.onboardingCompletedSteps / safeTotalSteps) * 100)
  );
  const remaining = Math.max(0, safeTotalSteps - profile.onboardingCompletedSteps);
  const hasActivity = enrolledCourses.length > 0 || totalSessionsCount > 0 || livePods.length > 0;
  const academicContextLabel = formatDashboardAcademicContext(profile);

  return (
    <div className="space-y-11">
      {/* Chapter 1: Greeting + Optional Complete Onboarding Progress + 3 Real Metrics */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink">
              {hasActivity ? `Welcome back, ${profile.firstName}` : `Welcome, ${profile.firstName}`}
            </h1>
            <p className="text-sm sm:text-base text-slateWarm mt-1.5">
              {academicContextLabel ? (
                <span className="font-semibold text-ink">
                  {academicContextLabel}
                  {' · '}
                </span>
              ) : null}
              {coursesLoaded && enrolledCourses.length > 0
                ? `${enrolledCourses.length} ${enrolledCourses.length === 1 ? 'course' : 'courses'} on your shelf · ${livePods.length} ${livePods.length === 1 ? 'Course Pod' : 'Course Pods'} · ${totalHours.toFixed(1)} hrs logged.`
                : coursesError
                  ? 'Some saved course data could not be loaded right now.'
                  : 'Pick your courses, track syllabus topics, and start your first study block whenever you are ready.'}
            </p>
            {profileError || coursesError ? (
              <div role="alert" className="mt-2 inline-flex flex-wrap items-center gap-2 text-xs text-wine">
                <span>
                  Could not refresh all saved data ({profileError ?? coursesError}).
                </span>
                <button
                  type="button"
                  onClick={() => void refreshWorkspaceData()}
                  className="underline font-semibold cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/app/pods-partners"
              className="px-5 py-2.5 rounded-full bg-white text-ink text-xs font-semibold card-float hover:bg-oatSoft"
            >
              Study Partners &amp; Pods
            </Link>
            <Link
              to={enrolledCourses[0] ? `/app/courses/${enrolledCourses[0].slug}` : '/app/courses'}
              className="px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
            >
              {enrolledCourses[0] ? `Open ${enrolledCourses[0].code} Materials` : 'Pick Your Courses'}
            </Link>
          </div>
        </div>

        {/* Complete Your Onboarding Card (real progress remaining) */}
        {remaining > 0 ? (
          <div className="card-float p-6 border border-wineMuted/60 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-ink">Complete your onboarding</h2>
                <p className="text-xs text-slateWarm mt-0.5">
                  {remaining} quick {remaining === 1 ? 'step' : 'steps'} remaining to finish personalizing your semester.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="px-3 py-1 rounded-full bg-wineSoft text-wineSoftInk text-xs font-bold font-mono">
                  {profile.onboardingCompletedSteps}/{profile.onboardingTotalSteps} · {onbPct}%
                </span>
                <div className="w-28 h-2 rounded-full bg-oat overflow-hidden">
                  <div className="h-full bg-wine rounded-full transition-all duration-300" style={{ width: `${onbPct}%` }} />
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="p-4 rounded-2xl bg-body flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-ink">Study Style &amp; Partner Matching</p>
                  <p className="text-xs text-slateWarm mt-0.5">
                    {profile.matchingOptIn ? 'Opted in for 1-to-1 partner matching.' : 'Set your reading style and opt in when ready.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!profile.matchingOptIn) void completeMatchingOnboarding();
                  }}
                  className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 cursor-pointer ${
                    profile.matchingOptIn ? 'bg-wineSoft text-wineSoftInk' : 'bg-wine text-white'
                  }`}
                >
                  {profile.matchingOptIn ? (
                    <>
                      <span>Done</span>
                      <Check size={12} aria-hidden="true" />
                    </>
                  ) : (
                    'Set up'
                  )}
                </button>
              </div>
              <div className="p-4 rounded-2xl bg-body flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-ink">Semester Track &amp; Courses</p>
                  <p className="text-xs text-slateWarm mt-0.5">
                    Pick your level, programme, and courses for this semester.
                  </p>
                </div>
                <Link
                  to="/onboarding"
                  className="px-3.5 py-1.5 rounded-full bg-wine text-white text-xs font-semibold shrink-0"
                >
                  Continue
                </Link>
              </div>
            </div>
          </div>
        ) : null}

        {/* Separate Semester Course-Selection Completion State (distinct from academic profile setup) */}
        {remaining === 0 && coursesLoaded && enrolledCourses.length === 0 ? (
          profile.courseSelectionStatus === 'skipped' ? (
            <div
              data-testid="dashboard-course-selection-skipped"
              className="card-float p-4 sm:p-5 border border-stoneWarm/25 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-full bg-oat text-ink text-[11px] font-semibold">
                    Courses skipped for now
                  </span>
                  <span className="text-xs text-stoneWarm">Academic profile saved</span>
                </div>
                <p className="text-xs text-slateWarm mt-1">
                  You can use timers, study pods, and settings anytime — confirm your semester courses whenever you&apos;re ready to unlock your Course Bank and topic checklists.
                </p>
              </div>
              <Link
                to="/app/courses#likely-courses"
                className="px-4 py-2 rounded-full bg-wineSoft hover:bg-wine hover:text-white text-wineSoftInk text-xs font-semibold shrink-0 transition-colors"
              >
                Continue Course Selection
              </Link>
            </div>
          ) : (
            <div
              data-testid="dashboard-course-selection-incomplete"
              className="card-float p-5 sm:p-6 border border-wine/35 bg-wineSoft/25 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-full bg-wine text-white text-[11px] font-semibold">
                      Course selection incomplete
                    </span>
                    <span className="text-xs text-slateWarm font-medium">
                      Academic profile complete · 0 courses confirmed
                    </span>
                  </div>
                  <h2 className="mt-1.5 text-base font-bold text-ink">
                    Confirm your semester courses to finish setting up your workspace
                  </h2>
                  <p className="text-xs text-slateWarm mt-0.5 leading-relaxed">
                    Your academic track is saved, but you haven&apos;t confirmed your courses yet. Confirming your First and Second Semester courses unlocks your Course Bank, syllabus progress, practice quizzes, and Course Pods.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Link
                  to="/app/courses#likely-courses"
                  className="px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold transition-colors"
                >
                  Continue Course Selection
                </Link>
                <Link
                  to="/onboarding"
                  className="px-4 py-2 rounded-full bg-white border border-stoneWarm/25 hover:bg-oatSoft text-ink text-xs font-semibold transition-colors"
                >
                  Open Onboarding Courses
                </Link>
                <button
                  type="button"
                  disabled={skippingCourseSelection}
                  onClick={async () => {
                    if (skippingCourseSelection) return;
                    setSkippingCourseSelection(true);
                    try {
                      const res = await updateProfilePreferences({ courseSelectionStatus: 'skipped' });
                      if (res.ok) {
                        showToast('Skipped course selection for now — you can confirm courses anytime.');
                      } else if (res.error) {
                        showToast(res.error);
                      }
                    } finally {
                      setSkippingCourseSelection(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-full text-slateWarm hover:text-ink hover:bg-white/70 text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {skippingCourseSelection ? 'Saving...' : 'Skip for now'}
                </button>
              </div>
            </div>
          )
        ) : null}

        {/* Dedicated Upcoming Exams Banner (Africa/Lagos WAT countdowns) */}
        <div
          data-testid="dashboard-upcoming-exams-banner"
          className="card-float p-5 sm:p-6 border border-wineMuted/40 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-wineSoft text-wine flex items-center justify-center shrink-0">
                <Calendar size={16} />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-ink">Upcoming Exams</h2>
                <p className="text-xs text-slateWarm">
                  {examsError
                    ? 'Unable to load your exam schedule right now.'
                    : upcomingExams.length > 0
                      ? `${upcomingExams.length} upcoming ${upcomingExams.length === 1 ? 'exam' : 'exams'} · Africa/Lagos countdown`
                      : 'No upcoming exams scheduled yet. Add dates whenever your timetable drops.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {upcomingExams.length > 0 ? (
                <Link
                  to="/app/courses#exam-timetable"
                  className="px-3.5 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold"
                >
                  Full Timetable
                </Link>
              ) : null}
              <button
                type="button"
                onClick={() => setExamModalOpen(true)}
                className="px-4 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                {liveExams.length > 0 ? 'Manage Exams' : '+ Add Exam Date'}
              </button>
            </div>
          </div>

          {examsError ? (
            <div role="alert" className="p-3 rounded-xl bg-oatSoft border border-wine/25 text-xs text-ink flex items-center justify-between gap-3">
              <span>{examsError}</span>
              <button
                type="button"
                onClick={() => void refreshWorkspaceData()}
                className="text-wine font-semibold underline cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          ) : examsLoading && !examsLoaded ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {[1, 2, 3].map((idx) => (
                <div key={idx} className="h-16 rounded-2xl bg-body animate-pulse motion-reduce:animate-none" />
              ))}
            </div>
          ) : upcomingExams.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {upcomingExams.slice(0, 6).map((ex) => {
                const matchedSlug = enrolledSlugByCode.get(ex.courseCode.toUpperCase());
                const targetTo = matchedSlug
                  ? `/app/courses/${matchedSlug}`
                  : '/app/courses#exam-timetable';
                return (
                  <Link
                    key={ex.id}
                    to={targetTo}
                    className="p-3.5 rounded-2xl bg-body hover:bg-oatSoft transition-colors flex items-center justify-between gap-3 group"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-wine">
                          {ex.courseCode}
                        </span>
                        {ex.isExamWeek ? (
                          <span className="px-1.5 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[10px] font-bold">
                            Exam Week
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs font-semibold text-ink truncate mt-0.5">
                        {ex.courseTitle}
                      </p>
                      <p className="text-[11px] text-slateWarm mt-0.5">
                        {ex.examDate} · {ex.examTime}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-wineSoft text-wineSoftInk font-mono text-xs font-bold shrink-0 group-hover:bg-wine group-hover:text-white transition-colors">
                      {formatExamCountdownBadge(ex)}
                    </span>
                  </Link>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* 3 Real Metrics */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="card-soft-wine p-6 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase text-wineSoftInk">Study Tier · {verifiedTier}</span>
              <span className="text-xs font-semibold text-wineSoftInk">
                {weekQualifyingDays} of {weekTargetDays} days
                {currentStreakDays > 0 ? ` · ${currentStreakDays}d streak` : ''}
              </span>
            </div>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {WEEK_DAYS.map((day) => {
                const done = activeWeekdaySet.has(day);
                return (
                  <span
                    key={day}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                      done ? 'bg-wine text-white' : 'bg-white text-slateWarm'
                    }`}
                  >
                    <span>{day}</span>
                    {done ? <Check size={11} aria-hidden="true" /> : null}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="card-float p-6">
            <div className="flex justify-between">
              <span className="text-xs font-bold uppercase text-stoneWarm">Offline Library</span>
              <Link to="/app/library" className="text-xs font-semibold text-wine hover:underline">
                Open
              </Link>
            </div>
            <p className="mt-2 font-serif text-3xl font-semibold text-ink">
              {savedFiles.length} {savedFiles.length === 1 ? 'file' : 'files'} saved
            </p>
            <p className="mt-1 text-xs text-slateWarm">
              {savedFiles.length > 0
                ? 'Readable on your phone without data'
                : 'Open a course to save past papers offline'}
            </p>
          </div>

          <div className="card-float p-6">
            <div className="flex justify-between">
              <span className="text-xs font-bold uppercase text-stoneWarm">Focus Volume</span>
              <Link to="/app/analytics" className="text-xs font-semibold text-wine hover:underline">
                Analytics
              </Link>
            </div>
            <p className="mt-2 font-serif text-3xl font-semibold text-ink">{weekHours.toFixed(1)} hrs</p>
            <p className="mt-1 text-xs text-slateWarm">
              {totalSessionsCount > 0
                ? `This week · Today ${todayHours.toFixed(1)}h · All-time ${totalHours.toFixed(1)}h`
                : 'Start a Study Timer to log your first verified block'}
            </p>
          </div>
        </div>
      </section>

      {/* Chapter 2: Your Courses (Up to 4 Overview Cards + Manage All Courses) */}
      {isAuthenticated && profile.programmeId ? (
        <CourseSuggestionsPanel
          compact
          programmeId={profile.programmeId}
          academicLevel={(profile.level as AcademicLevel) || '300L'}
          semester={profile.activeSemester ?? 'first'}
          onCoursesUpdated={() => {
            void refreshEnrolledCourses();
            void refreshProfile();
          }}
          showToast={showToast}
        />
      ) : null}

      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-ink">Your Courses</h2>
            <p className="text-sm text-slateWarm mt-0.5">
              {courseSlice.hiddenCount > 0
                ? `Showing ${courseSlice.visible.length} of ${courseSlice.totalCount} enrolled courses. Open Manage All Courses to view every course.`
                : 'Open past papers, topic checklists, or practice quizzes from week one.'}
            </p>
          </div>
          <Link
            to="/app/courses"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-wineSoft hover:bg-wine hover:text-white text-wineSoftInk text-xs font-semibold transition-colors"
          >
            {courseSlice.hiddenCount > 0
              ? `View All Courses (${courseSlice.totalCount})`
              : 'Manage All Courses'}
            <ArrowRight size={13} />
          </Link>
        </div>

        {coursesError && !coursesLoaded ? (
          <div role="alert" className="card-float p-7 text-center space-y-3">
            <h3 className="font-serif text-xl font-semibold text-ink">Unable to load your courses</h3>
            <p className="text-xs text-slateWarm max-w-md mx-auto">
              {coursesError} Your saved enrollments and topic progress are safe on the server.
            </p>
            <button
              type="button"
              onClick={() => void refreshWorkspaceData()}
              className="inline-flex px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
            >
              Retry loading courses
            </button>
          </div>
        ) : courseSlice.visible.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {courseSlice.visible.map((c) => {
              const savedCount = savedFiles.filter((f) => f.courseCode === c.code).length;
              const matchExam = examsByCode.get(c.code.toUpperCase());
              return (
                <div key={c.id} className="card-float card-float-hover p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="font-mono text-xs font-bold text-wine">{c.code}</span>
                      {matchExam && !matchExam.isPast ? (
                        <span className="px-2 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[11px] font-semibold">
                          Exam {formatExamCountdownLabel(matchExam).toLowerCase()}
                        </span>
                      ) : (
                        <span className="text-xs text-stoneWarm">
                          {c.units} {c.units === 1 ? 'unit' : 'units'}
                          {savedCount > 0 ? ` · ${savedCount} offline` : ''}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-ink leading-snug">{c.title}</h3>
                    <p className="mt-1 text-[11px] text-stoneWarm">
                      {c.academicLevel} · {c.semester === 'second' ? 'Second Semester' : 'First Semester'}
                    </p>
                    <div className="mt-4 h-1.5 rounded-full bg-oat overflow-hidden">
                      <div
                        className="h-full bg-wine rounded-full transition-all"
                        style={{ width: `${c.progressPercent}%` }}
                      />
                    </div>
                    <p className="mt-2 text-xs text-slateWarm">
                      {c.totalTopics > 0
                        ? `${c.completedTopics}/${c.totalTopics} topics · ${c.progressPercent}% covered`
                        : 'No syllabus topics published yet'}
                    </p>
                  </div>
                  <div className="mt-5 flex gap-2">
                    <Link
                      to={`/app/courses/${c.slug}`}
                      className="flex-1 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold text-center"
                    >
                      Open Course
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="card-float p-8 text-center space-y-3">
            <h3 className="font-serif text-xl font-semibold text-ink">No courses added yet</h3>
            <p className="text-xs text-slateWarm max-w-md mx-auto">
              Add your {profile.programmeLabel} courses to organize past papers, syllabus checklists, and practice quizzes.
            </p>
            <div className="pt-1">
              <Link
                to="/app/courses"
                className="inline-flex px-6 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
              >
                + Pick Your Courses
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* Chapter 3: Pods & 1-to-1 Study Partners */}
      <section className="space-y-5">
        <div className="flex items-end justify-between">
          <h2 className="font-serif text-2xl font-semibold text-ink">Course Pods &amp; Study Partners</h2>
          <Link
            to="/app/messages"
            className="inline-flex items-center gap-1 text-xs font-bold text-wine hover:underline"
          >
            <span>Open Messages Inbox</span>
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7">
          <div className="lg:col-span-7 card-float p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">Your Course Pods</h3>
              <Link to="/app/pods-partners" className="text-xs font-bold text-wine hover:underline">
                Discover or Create Pod
              </Link>
            </div>
            {livePods.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {livePods.slice(0, 4).map((pod) => (
                  <Link
                    key={pod.id}
                    to={`/app/pods/${pod.id}`}
                    data-testid={`dashboard-pod-card-${pod.id}`}
                    className="p-4 rounded-2xl bg-body hover:bg-oatSoft border border-transparent hover:border-wine/20 transition-colors flex flex-col justify-between gap-2 group"
                  >
                    <div>
                      <div className="flex justify-between items-center mb-1.5 gap-2">
                        <span className="font-mono text-xs font-bold text-wine">{pod.course.courseCode}</span>
                        <span className="text-xs font-semibold text-wineSoftInk">
                          {pod.memberCount}/{pod.maxMembers}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-ink group-hover:text-wine transition-colors">
                        {pod.name}
                      </p>
                      <p className="mt-1.5 text-xs text-slateWarm truncate">{pod.checkInSlot}</p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-wine pt-1">
                      <span>Open Pod Workspace</span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="p-6 rounded-2xl bg-body text-center space-y-2.5">
                <p className="text-sm font-bold text-ink">You haven&apos;t joined a Course Pod yet</p>
                <p className="text-xs text-slateWarm">
                  Start your own 5-person study pod for any course or browse open pods from classmates.
                </p>
                <Link
                  to="/app/pods-partners"
                  className="inline-flex px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
                >
                  Create or Discover a Pod
                </Link>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 card-float p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-ink">1-to-1 Study Partner</h3>
                {activePartnerCount > 0 ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[11px] font-semibold">
                    {activePartnerCount} {activePartnerCount === 1 ? 'partner' : 'partners'}
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-slateWarm mt-0.5 mb-4">
                Private matching based on shared courses, study style, and schedule overlap.
              </p>
              {incomingRequestCount > 0 ? (
                <div className="p-4 rounded-2xl bg-wineSoft/75 border border-wine/20 text-xs text-ink leading-relaxed">
                  You have <strong>{incomingRequestCount}</strong> incoming study partner{' '}
                  {incomingRequestCount === 1 ? 'request' : 'requests'} waiting for review.
                </div>
              ) : topPartnerSuggestion ? (
                <div className="p-4 rounded-2xl bg-body space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-wineSoft text-wineSoftInk flex items-center justify-center text-xs font-bold shrink-0">
                        {topPartnerSuggestion.initials}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-ink truncate">
                          {topPartnerSuggestion.displayName}
                        </p>
                        <p className="text-xs text-slateWarm truncate">
                          {topPartnerSuggestion.sharedCourses.slice(0, 3).join(', ') ||
                            topPartnerSuggestion.compatibilityLabel}
                        </p>
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-white text-[11px] font-semibold shrink-0">
                      {topPartnerSuggestion.studyTier}
                    </span>
                  </div>
                  {topPartnerSuggestion.compatibilityReasons[0] ? (
                    <p className="text-[11px] text-slateWarm">
                      {topPartnerSuggestion.compatibilityReasons[0]}
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-body text-xs text-slateWarm leading-relaxed">
                  {profile.matchingOptIn
                    ? activePartnerCount > 0
                      ? 'Your accepted study partners are ready in 1-to-1 Messages.'
                      : 'You are opted in. Open Study Partners to browse compatible students or adjust preferences.'
                    : 'Opt into partner matching above whenever you want private 1-to-1 study partner suggestions.'}
                </div>
              )}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                to="/app/pods-partners#study-partners"
                className="flex-1 py-3 px-4 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold text-center"
              >
                {incomingRequestCount > 0
                  ? 'Review Requests'
                  : topPartnerSuggestion
                    ? 'Explore Study Partners'
                    : 'Open Study Partners'}
              </Link>
              {activePartnerCount > 0 ? (
                <Link
                  to="/app/messages?tab=partner"
                  className="py-3 px-4 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold text-center"
                >
                  1-to-1 DMs
                </Link>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* Chapter 4: Study Timer Preview */}
      <section className="space-y-5">
        <div className="flex items-end justify-between">
          <h2 className="font-serif text-2xl font-semibold text-ink">Flip Study Timer</h2>
          <Link
            to="/app/timer"
            className="inline-flex items-center gap-1 text-xs font-bold text-wine hover:underline"
          >
            <span>Open Study Timer</span>
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>
        <div className="card-float p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-center gap-5">
            <div className="flip-tile px-5 py-3.5 shrink-0">
              <span className="font-mono text-2xl font-bold">
                {nextTimerFlip
                  ? `${nextTimerFlip.hh} : ${nextTimerFlip.mm} : ${nextTimerFlip.ss}`
                  : '00 : 00 : 00'}
              </span>
            </div>
            <div>
              <span className="font-mono text-xs font-bold text-wine">
                {nextTimer
                  ? `${nextTimer.courseCode} · ${
                      nextTimer.status === 'running'
                        ? 'RUNNING NOW'
                        : nextTimer.status === 'paused'
                          ? 'PAUSED'
                          : nextTimer.scheduledStartTime && nextTimer.scheduledEndTime
                            ? `${nextTimer.scheduledStartTime} – ${nextTimer.scheduledEndTime}`
                            : 'SCHEDULED BLOCK'
                    }`
                  : 'READY WHEN YOU ARE'}
              </span>
              <h3 className="text-base font-bold text-ink mt-0.5">
                {nextTimer
                  ? `${nextTimer.name ?? nextTimer.courseTitle} (${formatMinutesReadable(nextTimer.allocatedMinutes)} allocated)`
                  : 'Schedule a study block with 12-hour start & end times or run a stopwatch'}
              </h3>
              <p className="text-xs text-slateWarm mt-0.5">
                {liveStudyTimers.filter((t) => t.status !== 'abandoned').length} of 5 study blocks set up. Every logged segment updates your Analytics and Study Tier automatically.
              </p>
            </div>
          </div>
          <div className="flex gap-3">
            <Link
              to="/app/timer"
              className="px-6 py-3 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
            >
              {nextTimer
                ? nextTimer.status === 'running'
                  ? `Open ${nextTimer.courseCode}`
                  : nextTimer.status === 'paused'
                    ? `Continue ${nextTimer.courseCode}`
                    : `Start ${nextTimer.courseCode}`
                : 'Schedule Study Block'}
            </Link>
            <Link
              to="/app/timer?mode=stopwatch"
              className="px-5 py-3 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold"
            >
              Open Stopwatch
            </Link>
          </div>
        </div>
      </section>

      <ExamTimetableModal
        open={examModalOpen}
        onClose={() => setExamModalOpen(false)}
        onChanged={syncLiveExams}
      />
    </div>
  );
}

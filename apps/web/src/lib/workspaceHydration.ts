import type {
  CoursePodSummary,
  CourseTopicProgressSummary,
  EnrolledCourseWithProgress,
  ExamEntryApiResponse,
  StudyAnalyticsApiResponse,
  StudyTimerApiResponse
} from './apiClient';
import { sortExamEntries } from '../features/courses/coursesController';

export interface Module1BackendState {
  enrolledCourses: EnrolledCourseWithProgress[];
  coursesLoaded: boolean;
  coursesLoading: boolean;
  coursesError: string | null;
  exams: ExamEntryApiResponse[];
  examsLoaded: boolean;
  examsLoading: boolean;
  examsError: string | null;
  pods: CoursePodSummary[];
  podsLoaded: boolean;
  podsLoading: boolean;
  podsError: string | null;
  studyTimers: StudyTimerApiResponse[];
  studyTimersServerOffsetMs: number;
  studyTimersLoaded: boolean;
  studyTimersLoading: boolean;
  studyTimersError: string | null;
  studyAnalytics: StudyAnalyticsApiResponse | null;
  studyAnalyticsLoaded: boolean;
  studyAnalyticsLoading: boolean;
  studyAnalyticsError: string | null;
}

export function createEmptyModule1BackendState(): Module1BackendState {
  return {
    enrolledCourses: [],
    coursesLoaded: false,
    coursesLoading: false,
    coursesError: null,
    exams: [],
    examsLoaded: false,
    examsLoading: false,
    examsError: null,
    pods: [],
    podsLoaded: false,
    podsLoading: false,
    podsError: null,
    studyTimers: [],
    studyTimersServerOffsetMs: 0,
    studyTimersLoaded: false,
    studyTimersLoading: false,
    studyTimersError: null,
    studyAnalytics: null,
    studyAnalyticsLoaded: false,
    studyAnalyticsLoading: false,
    studyAnalyticsError: null
  };
}

/**
 * Pure reducer transitions guaranteeing:
 * - Failed API requests NEVER silently wipe previously confirmed courses/exams/pods
 *   or fabricate 0% progress.
 * - Sign-out clears all private in-memory state cleanly without touching DB records.
 */
export function markCoursesLoading(prev: Module1BackendState): Module1BackendState {
  return {
    ...prev,
    coursesLoading: true,
    coursesError: null
  };
}

export function applyCoursesLoaded(
  prev: Module1BackendState,
  items: EnrolledCourseWithProgress[]
): Module1BackendState {
  return {
    ...prev,
    enrolledCourses: [...items].sort((a, b) => a.courseCode.localeCompare(b.courseCode)),
    coursesLoaded: true,
    coursesLoading: false,
    coursesError: null
  };
}

export function applyCoursesFailed(
  prev: Module1BackendState,
  errorMessage: string
): Module1BackendState {
  return {
    ...prev,
    // Keep any previously confirmed enrolledCourses intact; never overwrite with [] or 0%
    coursesLoading: false,
    coursesError: errorMessage
  };
}

export function applyTopicProgressToEnrolledList(
  courses: readonly EnrolledCourseWithProgress[],
  courseSlug: string,
  progress: CourseTopicProgressSummary
): EnrolledCourseWithProgress[] {
  return courses.map((course) =>
    course.slug === courseSlug
      ? {
          ...course,
          totalTopics: progress.totalTopics,
          completedTopics: progress.completedTopics,
          progressPercent: progress.progressPercent
        }
      : course
  );
}

export function markExamsLoading(prev: Module1BackendState): Module1BackendState {
  return {
    ...prev,
    examsLoading: true,
    examsError: null
  };
}

export function applyExamsLoaded(
  prev: Module1BackendState,
  items: ExamEntryApiResponse[]
): Module1BackendState {
  return {
    ...prev,
    exams: sortExamEntries(items),
    examsLoaded: true,
    examsLoading: false,
    examsError: null
  };
}

export function applyExamsFailed(
  prev: Module1BackendState,
  errorMessage: string
): Module1BackendState {
  return {
    ...prev,
    examsLoading: false,
    examsError: errorMessage
  };
}

export function markPodsLoading(prev: Module1BackendState): Module1BackendState {
  return {
    ...prev,
    podsLoading: true,
    podsError: null
  };
}

export function applyPodsLoaded(
  prev: Module1BackendState,
  items: CoursePodSummary[]
): Module1BackendState {
  return {
    ...prev,
    pods: items.filter((pod) => pod.status === 'active'),
    podsLoaded: true,
    podsLoading: false,
    podsError: null
  };
}

export function applyPodsFailed(
  prev: Module1BackendState,
  errorMessage: string
): Module1BackendState {
  return {
    ...prev,
    podsLoading: false,
    podsError: errorMessage
  };
}

export function markStudyTimersLoading(prev: Module1BackendState): Module1BackendState {
  return {
    ...prev,
    studyTimersLoading: true,
    studyTimersError: null
  };
}

export function applyStudyTimersLoaded(
  prev: Module1BackendState,
  items: StudyTimerApiResponse[],
  serverClockOffsetMs = prev.studyTimersServerOffsetMs
): Module1BackendState {
  return {
    ...prev,
    studyTimers: items,
    studyTimersServerOffsetMs: serverClockOffsetMs,
    studyTimersLoaded: true,
    studyTimersLoading: false,
    studyTimersError: null
  };
}

export function applyStudyTimersFailed(
  prev: Module1BackendState,
  errorMessage: string
): Module1BackendState {
  return {
    ...prev,
    studyTimersLoading: false,
    studyTimersError: errorMessage
  };
}

export function markStudyAnalyticsLoading(prev: Module1BackendState): Module1BackendState {
  return {
    ...prev,
    studyAnalyticsLoading: true,
    studyAnalyticsError: null
  };
}

export function applyStudyAnalyticsLoaded(
  prev: Module1BackendState,
  analytics: StudyAnalyticsApiResponse
): Module1BackendState {
  return {
    ...prev,
    studyAnalytics: analytics,
    studyAnalyticsLoaded: true,
    studyAnalyticsLoading: false,
    studyAnalyticsError: null
  };
}

export function applyStudyAnalyticsFailed(
  prev: Module1BackendState,
  errorMessage: string
): Module1BackendState {
  return {
    ...prev,
    studyAnalyticsLoading: false,
    studyAnalyticsError: errorMessage
  };
}

export type DashboardLoadingMode = 'none' | 'workspace' | 'first_time_personalization';

/**
 * Determines whether a student's profile is still in first-time onboarding
 * (not yet completed initial setup).
 */
export function isFirstTimeOnboardingProfile(profile: {
  onboardingCompletedSteps: number;
  onboardingTotalSteps: number;
  institutionId: string | null;
  programmeId: string | null;
}): boolean {
  const safeTotal = profile.onboardingTotalSteps > 0 ? profile.onboardingTotalSteps : 6;
  return (
    profile.onboardingCompletedSteps < safeTotal ||
    (!profile.institutionId && !profile.programmeId)
  );
}

/**
 * Resolves which loading view (if any) DashboardPage should render:
 * - `'none'` when valid backend profile and enrolled course progress are already in memory,
 *   or when an unrecovered load error should be displayed instead of spinning.
 * - `'first_time_personalization'` ONLY during the one-shot handoff from first-time
 *   onboarding completion — NEVER on ordinary login, page refresh, logout/login, or navigation.
 * - `'workspace'` during ordinary authenticated workspace hydration for returning/existing users.
 */
export function resolveDashboardLoadingMode(params: {
  isApiConfigured: boolean;
  isAuthenticated: boolean;
  isFirstTimeOnboardingHandoff: boolean;
  profileBackendHydrated: boolean;
  profileLoading: boolean;
  profileError: string | null;
  coursesLoaded: boolean;
  coursesLoading: boolean;
  coursesError: string | null;
}): DashboardLoadingMode {
  if (!params.isApiConfigured || !params.isAuthenticated) {
    return 'none';
  }

  // Already have confirmed live profile and enrolled course progress in memory
  if (params.profileBackendHydrated && params.coursesLoaded) {
    return 'none';
  }

  // If a terminal load error occurred without any confirmed data, surface error instead of loading
  if (!params.profileLoading && !params.coursesLoading && (params.profileError || params.coursesError)) {
    return 'none';
  }

  const stillHydrating =
    params.profileLoading ||
    params.coursesLoading ||
    (!params.profileBackendHydrated && !params.profileError) ||
    (!params.coursesLoaded && !params.coursesError);

  if (!stillHydrating) {
    return 'none';
  }

  return params.isFirstTimeOnboardingHandoff ? 'first_time_personalization' : 'workspace';
}

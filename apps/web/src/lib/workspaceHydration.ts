import type {
  CoursePodSummary,
  CourseTopicProgressSummary,
  EnrolledCourseWithProgress,
  ExamEntryApiResponse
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
    podsError: null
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

/**
 * Determines whether the Personalized Dashboard Loading Experience should render.
 * - Shows while initial authenticated profile or course progress data is still loading.
 * - Skips immediately when valid backend data is already loaded in memory.
 * - Stops showing when an error occurred so the recoverable error state renders instead.
 */
export function shouldShowPersonalizedDashboardLoading(params: {
  isApiConfigured: boolean;
  isAuthenticated: boolean;
  profileBackendHydrated: boolean;
  profileLoading: boolean;
  profileError: string | null;
  coursesLoaded: boolean;
  coursesLoading: boolean;
  coursesError: string | null;
}): boolean {
  if (!params.isApiConfigured || !params.isAuthenticated) {
    return false;
  }

  // Already have confirmed live profile and enrolled course progress in memory
  if (params.profileBackendHydrated && params.coursesLoaded) {
    return false;
  }

  // If a terminal load error occurred without any confirmed data, surface error instead of loading
  if (!params.profileLoading && !params.coursesLoading && (params.profileError || params.coursesError)) {
    return false;
  }

  return (
    params.profileLoading ||
    params.coursesLoading ||
    (!params.profileBackendHydrated && !params.profileError) ||
    (!params.coursesLoaded && !params.coursesError)
  );
}

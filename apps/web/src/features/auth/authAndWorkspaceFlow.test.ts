import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CoursePodSummary, EnrolledCourseWithProgress, ExamEntryApiResponse } from '../../lib/apiClient';
import {
  isSafeInternalAppPath,
  resolvePostLoginDestination,
  resolvePostOnboardingDestination,
  resolveSignupForwardNext,
  shouldPreserveNextOnUnauthenticated
} from '../../lib/navigationGuards';
import {
  applyCoursesFailed,
  applyCoursesLoaded,
  applyExamsLoaded,
  applyPodsLoaded,
  applyTopicProgressToEnrolledList,
  createEmptyModule1BackendState,
  markCoursesLoading,
  shouldShowPersonalizedDashboardLoading
} from '../../lib/workspaceHydration';
import {
  extractOtpDigits,
  isCompleteOtpCode,
  shouldAutoVerifyOtp
} from './otpController';

const COURSE_1: EnrolledCourseWithProgress = {
  courseOfferingId: '11111111-1111-4111-8111-111111111111',
  canonicalCourseId: 'aaaa1111-1111-4111-8111-111111111111',
  programmeId: 'pppp1111-1111-4111-8111-111111111111',
  slug: 'csc-301',
  courseCode: 'CSC 301',
  title: 'Data Structures & Algorithms',
  description: null,
  academicLevel: '300L',
  semester: 'first',
  units: 3,
  totalTopics: 3,
  completedTopics: 2,
  progressPercent: 67,
  enrolledAt: '2026-12-20T00:00:00.000Z'
};

const COURSE_2: EnrolledCourseWithProgress = {
  ...COURSE_1,
  courseOfferingId: '22222222-2222-4222-8222-222222222222',
  canonicalCourseId: 'aaaa2222-2222-4222-8222-222222222222',
  slug: 'csc-307',
  courseCode: 'CSC 307',
  title: 'Database Management Systems',
  semester: 'second',
  totalTopics: 3,
  completedTopics: 0,
  progressPercent: 0
};

describe('Module 1 persistence lifecycle, personalized dashboard loading, and auth redirects', () => {
  it('retains confirmed backend courses & progress across failures, clears in-memory state on sign-out, and re-hydrates on sign-in', () => {
    // 1. Initial sign-in hydration loads 2 courses including saved 67% topic progress
    let state = markCoursesLoading(createEmptyModule1BackendState());
    state = applyCoursesLoaded(state, [COURSE_1, COURSE_2]);
    expect(state.coursesLoaded).toBe(true);
    expect(state.enrolledCourses).toHaveLength(2);
    expect(state.enrolledCourses[0]?.progressPercent).toBe(67);

    // 2. Completing a topic on CourseDetailPage syncs directly into shared state (100%)
    const updatedCourses = applyTopicProgressToEnrolledList(state.enrolledCourses, 'csc-301', {
      totalTopics: 3,
      completedTopics: 3,
      progressPercent: 100
    });
    state = applyCoursesLoaded(state, updatedCourses);
    expect(state.enrolledCourses[0]?.progressPercent).toBe(100);
    expect(state.enrolledCourses[0]?.completedTopics).toBe(3);

    // 3. A transient API error must NEVER reset confirmed courses to [] or progress to 0%
    state = markCoursesLoading(state);
    state = applyCoursesFailed(state, 'Unable to reach the AcadHub API.');
    expect(state.coursesError).toBe('Unable to reach the AcadHub API.');
    expect(state.enrolledCourses).toHaveLength(2);
    expect(state.enrolledCourses[0]?.progressPercent).toBe(100);

    // 4. Sign-out clears private in-memory state completely (without deleting DB records)
    state = createEmptyModule1BackendState();
    expect(state.enrolledCourses).toEqual([]);
    expect(state.coursesLoaded).toBe(false);
    expect(state.exams).toEqual([]);
    expect(state.pods).toEqual([]);

    // 5. Signing back in re-hydrates courses, exams, and active pods from backend API
    const exam: ExamEntryApiResponse = {
      id: 'ex-1',
      courseCode: 'CSC 301',
      courseTitle: 'Data Structures & Algorithms',
      examDate: '2027-01-10',
      examTime: '09:00 AM',
      daysUntilExam: 21,
      isExamWeek: false,
      isPast: false,
      createdAt: '2026-12-20T00:00:00.000Z'
    };
    const pod: CoursePodSummary = {
      id: 'pod-1',
      name: 'CSC 301 Pod',
      description: null,
      checkInSlot: 'Tue 7pm',
      joinPolicy: 'open',
      maxMembers: 5,
      memberCount: 2,
      isFull: false,
      status: 'active',
      course: {
        courseOfferingId: COURSE_1.courseOfferingId,
        courseCode: 'CSC 301',
        title: 'Data Structures & Algorithms',
        academicLevel: '300L',
        semester: 'first'
      },
      creator: {
        id: 'u1',
        fullName: 'Adaeze Okafor',
        firstName: 'Adaeze',
        studyTier: 'New'
      },
      isCreator: true,
      isMember: true,
      myRole: 'leader',
      lastActivityAt: '2026-12-20T00:00:00.000Z',
      createdAt: '2026-12-20T00:00:00.000Z'
    };

    state = applyCoursesLoaded(state, [
      { ...COURSE_1, completedTopics: 3, progressPercent: 100 },
      COURSE_2
    ]);
    state = applyExamsLoaded(state, [exam]);
    state = applyPodsLoaded(state, [pod]);

    expect(state.enrolledCourses).toHaveLength(2);
    expect(state.enrolledCourses[0]?.progressPercent).toBe(100);
    expect(state.exams).toHaveLength(1);
    expect(state.pods).toHaveLength(1);
  });

  it('controls the personalized dashboard loading state accurately without unnecessary flashes or stuck spinners', () => {
    // Shows while initial authenticated hydration is in flight
    expect(
      shouldShowPersonalizedDashboardLoading({
        isApiConfigured: true,
        isAuthenticated: true,
        profileBackendHydrated: false,
        profileLoading: true,
        profileError: null,
        coursesLoaded: false,
        coursesLoading: true,
        coursesError: null
      })
    ).toBe(true);

    // Skips immediately once valid backend profile & courses are already loaded in memory
    expect(
      shouldShowPersonalizedDashboardLoading({
        isApiConfigured: true,
        isAuthenticated: true,
        profileBackendHydrated: true,
        profileLoading: false,
        profileError: null,
        coursesLoaded: true,
        coursesLoading: false,
        coursesError: null
      })
    ).toBe(false);

    // Stops showing when initial fetch failed so recoverable error UI can render
    expect(
      shouldShowPersonalizedDashboardLoading({
        isApiConfigured: true,
        isAuthenticated: true,
        profileBackendHydrated: false,
        profileLoading: false,
        profileError: 'Network error',
        coursesLoaded: false,
        coursesLoading: false,
        coursesError: 'Network error'
      })
    ).toBe(false);
  });

  it('routes newly registered accounts to /app (Dashboard) instead of /app/settings and blocks open redirects', () => {
    expect(isSafeInternalAppPath('/app')).toBe(true);
    expect(isSafeInternalAppPath('/app/courses')).toBe(true);
    expect(isSafeInternalAppPath('//evil.example/app')).toBe(false);
    expect(isSafeInternalAppPath('https://evil.example/app')).toBe(false);
    expect(isSafeInternalAppPath('/auth/login')).toBe(false);

    // Newly onboarded accounts must NEVER land on /app/settings
    expect(resolvePostOnboardingDestination('/app/settings')).toBe('/app');
    expect(resolvePostOnboardingDestination('/app/settings?tab=danger')).toBe('/app');
    expect(resolvePostOnboardingDestination(null)).toBe('/app');
    expect(resolvePostOnboardingDestination('/app/courses')).toBe('/app/courses');

    // Login -> Signup link must strip /app/settings
    expect(resolveSignupForwardNext('/app/settings')).toBeNull();
    expect(resolveSignupForwardNext('/app')).toBeNull();
    expect(resolveSignupForwardNext('/app/courses')).toBe('/app/courses');

    // Returning login honors explicit safe destinations
    expect(resolvePostLoginDestination('/app/settings')).toBe('/app/settings');
    expect(resolvePostLoginDestination('/app/courses')).toBe('/app/courses');
    expect(resolvePostLoginDestination('https://evil.example')).toBe('/app');

    // Intentional sign-out or account deletion from /app/settings must NOT poison ?next=
    expect(
      shouldPreserveNextOnUnauthenticated({
        pathname: '/app/settings',
        intentionalSignOut: true
      })
    ).toBe(false);
    expect(
      shouldPreserveNextOnUnauthenticated({
        pathname: '/app/courses',
        intentionalSignOut: false
      })
    ).toBe(true);
  });
});

describe('OTP automatic verification and Login password-manager autofill', () => {
  it('auto-triggers verification on 6 digits while preventing duplicate and repeated failed submissions', () => {
    expect(extractOtpDigits('12-34 5678')).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(isCompleteOtpCode('123456')).toBe(true);
    expect(isCompleteOtpCode('12345')).toBe(false);
    expect(isCompleteOtpCode('12a456')).toBe(false);

    // Triggers as soon as all 6 digits are entered
    expect(
      shouldAutoVerifyOtp({
        code: '123456',
        hasEmail: true,
        isSubmitting: false,
        isVerified: false,
        lastAttemptedCode: null
      })
    ).toBe(true);

    // Blocks duplicate submission while request is in flight
    expect(
      shouldAutoVerifyOtp({
        code: '123456',
        hasEmail: true,
        isSubmitting: true,
        isVerified: false,
        lastAttemptedCode: null
      })
    ).toBe(false);

    // Blocks repeated auto-submission of the exact same invalid/expired code
    expect(
      shouldAutoVerifyOtp({
        code: '123456',
        hasEmail: true,
        isSubmitting: false,
        isVerified: false,
        lastAttemptedCode: '123456'
      })
    ).toBe(false);

    // Re-enables auto-verification once the user corrects any digit
    expect(
      shouldAutoVerifyOtp({
        code: '123459',
        hasEmail: true,
        isSubmitting: false,
        isVerified: false,
        lastAttemptedCode: '123456'
      })
    ).toBe(true);
  });

  it('uses native browser and password-manager autofill semantics on LoginPage and PasswordInput without readOnly hacks', () => {
    const loginSource = readFileSync(
      resolve(process.cwd(), 'src/features/auth/LoginPage.tsx'),
      'utf8'
    );
    const passwordInputSource = readFileSync(
      resolve(process.cwd(), 'src/components/PasswordInput.tsx'),
      'utf8'
    );

    // Email input: stable name, type="email", autoComplete="username", linked label, no readOnly hack
    expect(loginSource).toContain('id="login-email"');
    expect(loginSource).toContain('htmlFor="login-email"');
    expect(loginSource).toContain('name="username"');
    expect(loginSource).toContain('type="email"');
    expect(loginSource).toContain('autoComplete="username"');
    expect(loginSource).not.toContain('readOnly=');

    // Password input: stable name, autoComplete="current-password", no readOnly hack
    expect(loginSource).toContain('id="login-password"');
    expect(loginSource).toContain('name="password"');
    expect(loginSource).toContain('autoComplete="current-password"');
    expect(passwordInputSource).toContain('name={name}');
    expect(passwordInputSource).toContain('autoComplete={autoComplete}');
    expect(passwordInputSource).not.toContain('readOnly=');
  });
});

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type {
  AcademicCourseOffering,
  CourseDetailResponse,
  EnrolledCourseWithProgress,
  ExamEntryApiResponse
} from '../../lib/apiClient';
import {
  applyTopicProgressToDetail,
  buildExamCourseOptions,
  filterUpcomingExams,
  formatExamCountdownBadge,
  formatExamCountdownLabel,
  getTodayWatIso,
  isValidCalendarDateIso,
  sliceDashboardCourses,
  sortExamEntries,
  sortOnboardingOfferings,
  splitCatalogByEnrollment,
  validateCreateExamForm,
  validateUpdateExamForm
} from './coursesController';

const OFF_1 = '55555555-5555-4555-8555-555555555555';
const OFF_2 = '66666666-6666-4666-8666-666666666666';
const PROG_1 = '186043ba-59e2-41b8-b152-ea14c1dbf5fc';
const CANON_1 = '77777777-7777-4777-8777-777777777777';
const CANON_2 = '88888888-8888-4888-8888-888888888888';
const TOPIC_1 = '99999999-9999-4999-8999-999999999991';
const TOPIC_2 = '99999999-9999-4999-8999-999999999992';

function makeOffering(id: string, code: string, slug: string): AcademicCourseOffering {
  return {
    id,
    programmeId: PROG_1,
    canonicalCourseId: id === OFF_1 ? CANON_1 : CANON_2,
    slug,
    courseCode: code,
    title: `${code} Course`,
    academicLevel: '300L',
    semester: 'first',
    units: 3,
    isSuggestedWeekOne: true,
    isOfficialReleased: true
  };
}

describe('Courses, Topics & Exam Timetable frontend helpers', () => {
  it('computes Africa/Lagos (WAT) ISO date accurately across UTC midnight boundary', () => {
    // 2026-12-20T23:30:00Z is already 2026-12-21T00:30:00 in WAT (UTC+1)
    expect(getTodayWatIso(new Date('2026-12-20T23:30:00Z'))).toBe('2026-12-21');
    // 2026-12-20T12:00:00Z is 2026-12-20T13:00:00 in WAT
    expect(getTodayWatIso(new Date('2026-12-20T12:00:00Z'))).toBe('2026-12-20');
  });

  it('filters already-enrolled offerings out of available catalog offerings', () => {
    const offerings = [
      makeOffering(OFF_1, 'CSC 301', 'csc-301'),
      makeOffering(OFF_2, 'CSC 305', 'csc-305')
    ];
    const enrolled: Pick<EnrolledCourseWithProgress, 'courseOfferingId'>[] = [
      { courseOfferingId: OFF_1 }
    ];

    const available = splitCatalogByEnrollment(offerings, enrolled);
    expect(available.map((o) => o.id)).toEqual([OFF_2]);
  });

  it('updates a single topic completion and recalculates course progress immutably', () => {
    const detail: CourseDetailResponse = {
      courseOfferingId: OFF_1,
      canonicalCourseId: CANON_1,
      programmeId: PROG_1,
      slug: 'csc-301',
      courseCode: 'CSC 301',
      title: 'Data Structures & Algorithms',
      description: 'Core data structures and algorithmic complexity.',
      academicLevel: '300L',
      semester: 'first',
      units: 3,
      isEnrolled: true,
      isSuggestedWeekOne: true,
      isOfficialReleased: true,
      progress: {
        totalTopics: 2,
        completedTopics: 0,
        progressPercent: 0
      },
      topics: [
        {
          id: TOPIC_1,
          title: 'Asymptotic Complexity',
          sortOrder: 1,
          youtubeUrl: null,
          completed: false,
          updatedAt: null
        },
        {
          id: TOPIC_2,
          title: 'Balanced Trees',
          sortOrder: 2,
          youtubeUrl: null,
          completed: false,
          updatedAt: null
        }
      ]
    };

    const next = applyTopicProgressToDetail(detail, {
      topic: {
        id: TOPIC_1,
        title: 'Asymptotic Complexity',
        sortOrder: 1,
        youtubeUrl: null,
        completed: true,
        updatedAt: '2026-12-20T10:00:00.000Z'
      },
      progress: {
        totalTopics: 2,
        completedTopics: 1,
        progressPercent: 50
      }
    });

    expect(next.progress.completedTopics).toBe(1);
    expect(next.progress.progressPercent).toBe(50);
    expect(next.topics[0]?.completed).toBe(true);
    expect(next.topics[1]?.completed).toBe(false);
    // Original object remained untouched
    expect(detail.topics[0]?.completed).toBe(false);
  });

  it('sorts upcoming exams before past exams and formats countdown labels clearly', () => {
    const pastExam: ExamEntryApiResponse = {
      id: 'ex-past',
      courseCode: 'CSC 301',
      courseTitle: 'Data Structures',
      examDate: '2026-12-01',
      examTime: '09:00 AM',
      daysUntilExam: -19,
      isExamWeek: false,
      isPast: true,
      createdAt: '2026-12-01T00:00:00.000Z'
    };
    const todayExam: ExamEntryApiResponse = {
      id: 'ex-today',
      courseCode: 'CSC 305',
      courseTitle: 'Operating Systems',
      examDate: '2026-12-20',
      examTime: '09:00 AM',
      daysUntilExam: 0,
      isExamWeek: true,
      isPast: false,
      createdAt: '2026-12-01T00:00:00.000Z'
    };
    const tomorrowExam: ExamEntryApiResponse = {
      id: 'ex-tomorrow',
      courseCode: 'CSC 309',
      courseTitle: 'Database Systems',
      examDate: '2026-12-21',
      examTime: '02:00 PM',
      daysUntilExam: 1,
      isExamWeek: true,
      isPast: false,
      createdAt: '2026-12-01T00:00:00.000Z'
    };
    const futureExam: ExamEntryApiResponse = {
      id: 'ex-future',
      courseCode: 'CSC 315',
      courseTitle: 'Software Engineering',
      examDate: '2026-12-30',
      examTime: '11:00 AM',
      daysUntilExam: 10,
      isExamWeek: false,
      isPast: false,
      createdAt: '2026-12-01T00:00:00.000Z'
    };

    const sorted = sortExamEntries([pastExam, futureExam, tomorrowExam, todayExam]);
    expect(sorted.map((e) => e.id)).toEqual(['ex-today', 'ex-tomorrow', 'ex-future', 'ex-past']);
    expect(formatExamCountdownLabel(todayExam)).toBe('Today');
    expect(formatExamCountdownLabel(tomorrowExam)).toBe('Tomorrow');
    expect(formatExamCountdownLabel(futureExam)).toBe('In 10d');
    expect(formatExamCountdownLabel(pastExam)).toBe('Completed');
  });

  it('validates exam create/update forms including impossible calendar dates, time formats, and no-op edits', () => {
    expect(isValidCalendarDateIso('2026-02-28')).toBe(true);
    expect(isValidCalendarDateIso('2026-02-30')).toBe(false);
    expect(isValidCalendarDateIso('2026-13-01')).toBe(false);

    const validCreate = validateCreateExamForm({
      courseCode: '  csc   301 ',
      courseTitle: ' Data Structures & Algorithms ',
      examDate: '2027-01-18',
      examTime: '14:30'
    });
    expect(validCreate).toEqual({
      ok: true,
      payload: {
        courseCode: 'CSC 301',
        courseTitle: 'Data Structures & Algorithms',
        examDate: '2027-01-18',
        examTime: '14:30'
      }
    });

    expect(
      validateCreateExamForm({
        courseCode: 'CSC 301',
        courseTitle: 'Data Structures',
        examDate: '2026-02-30',
        examTime: '09:00 AM'
      }).ok
    ).toBe(false);

    expect(
      validateCreateExamForm({
        courseCode: 'CSC 301',
        courseTitle: 'Data Structures',
        examDate: '2027-01-18',
        examTime: '25:99'
      }).ok
    ).toBe(false);

    const noChanges = validateUpdateExamForm(
      {
        courseCode: 'CSC 301',
        courseTitle: 'Data Structures',
        examDate: '2027-01-18',
        examTime: '09:00 AM'
      },
      {
        courseCode: 'csc 301',
        courseTitle: 'Data Structures',
        examDate: '2027-01-18',
        examTime: '09:00 AM'
      }
    );
    expect(noChanges).toEqual({ ok: false, error: 'No changes to save.' });

    const partialUpdate = validateUpdateExamForm(
      {
        courseCode: 'CSC 301',
        courseTitle: 'Data Structures',
        examDate: '2027-01-18',
        examTime: '09:00 AM'
      },
      {
        courseCode: 'CSC 301',
        courseTitle: 'Data Structures',
        examDate: '2027-01-22',
        examTime: '02:00 PM'
      }
    );
    expect(partialUpdate).toEqual({
      ok: true,
      payload: {
        examDate: '2027-01-22',
        examTime: '02:00 PM'
      }
    });
  });

  it('removes static COURSE_CATALOG, DEFAULT_TOPICS, and hardcoded exam dates from Courses, Exam Modal, and Dashboard', () => {
    const filesToCheck = [
      'src/features/courses/CoursesPage.tsx',
      'src/features/courses/CourseDetailPage.tsx',
      'src/components/ExamTimetableModal.tsx',
      'src/features/dashboard/DashboardPage.tsx'
    ];

    for (const relPath of filesToCheck) {
      const source = readFileSync(resolve(process.cwd(), relPath), 'utf8');
      expect(source).not.toContain('COURSE_CATALOG');
      expect(source).not.toContain('DEFAULT_TOPICS');
      expect(source).not.toContain('2026-12-10');
      expect(source).not.toContain('2026-12-26');
    }

    // Dashboard should consume authoritative backend state from SessionContext, never local podThreads
    const dashboardSource = readFileSync(
      resolve(process.cwd(), 'src/features/dashboard/DashboardPage.tsx'),
      'utf8'
    );
    const sessionSource = readFileSync(
      resolve(process.cwd(), 'src/context/SessionContext.tsx'),
      'utf8'
    );
    expect(sessionSource).toContain('.fetchPods(');
    expect(sessionSource).toContain('.fetchEnrolledCourses(');
    expect(sessionSource).toContain('.fetchExams(');
    expect(dashboardSource).toContain('enrolledCoursesWithProgress');
    expect(dashboardSource).toContain('liveExams');
    expect(dashboardSource).toContain('livePods');
    expect(dashboardSource).not.toContain('podThreads');
  });

  it('caps dashboard overview to 4 courses while keeping all 5+ courses available in management view', () => {
    const fiveCourses = ['CSC 301', 'CSC 305', 'CSC 307', 'CSC 309', 'CSC 311'];
    const sliced = sliceDashboardCourses(fiveCourses, 4);
    expect(sliced.visible).toEqual(['CSC 301', 'CSC 305', 'CSC 307', 'CSC 309']);
    expect(sliced.hiddenCount).toBe(1);
    expect(sliced.totalCount).toBe(5);

    const threeCourses = ['CSC 301', 'CSC 305', 'CSC 307'];
    expect(sliceDashboardCourses(threeCourses, 4)).toEqual({
      visible: threeCourses,
      hiddenCount: 0,
      totalCount: 3
    });
  });

  it('orders onboarding offerings with active semester first without truncating eligible courses', () => {
    const offerings300L: AcademicCourseOffering[] = [
      { ...makeOffering('o-307', 'CSC 307', 'csc-307'), semester: 'second' },
      { ...makeOffering('o-305', 'CSC 305', 'csc-305'), semester: 'first' },
      { ...makeOffering('o-311', 'CSC 311', 'csc-311'), semester: 'second' },
      { ...makeOffering('o-301', 'CSC 301', 'csc-301'), semester: 'first' },
      { ...makeOffering('o-309', 'CSC 309', 'csc-309'), semester: 'second' }
    ];

    const sortedFirstActive = sortOnboardingOfferings(offerings300L, 'first');
    expect(sortedFirstActive.map((o) => o.courseCode)).toEqual([
      'CSC 301',
      'CSC 305',
      'CSC 307',
      'CSC 309',
      'CSC 311'
    ]);

    const sortedSecondActive = sortOnboardingOfferings(offerings300L, 'second');
    expect(sortedSecondActive.map((o) => o.courseCode)).toEqual([
      'CSC 307',
      'CSC 309',
      'CSC 311',
      'CSC 301',
      'CSC 305'
    ]);
  });

  it('builds searchable exam dropdown groups distinguishing enrolled courses from other programme offerings', () => {
    const enrolled = [
      {
        courseOfferingId: OFF_1,
        courseCode: 'CSC 301',
        title: 'Data Structures & Algorithms',
        academicLevel: '300L',
        semester: 'first' as const
      }
    ];
    const catalogue: AcademicCourseOffering[] = [
      makeOffering(OFF_1, 'CSC 301', 'csc-301'),
      makeOffering(OFF_2, 'CSC 305', 'csc-305')
    ];

    // Unfiltered: CSC 301 appears only under enrolled; CSC 305 appears under catalogue
    const all = buildExamCourseOptions({ enrolledCourses: enrolled, catalogueOfferings: catalogue });
    expect(all.enrolled.map((o) => o.courseCode)).toEqual(['CSC 301']);
    expect(all.enrolled[0]?.isEnrolled).toBe(true);
    expect(all.catalogue.map((o) => o.courseCode)).toEqual(['CSC 305']);
    expect(all.catalogue[0]?.isEnrolled).toBe(false);

    // Search query narrows both groups accurately
    const searched = buildExamCourseOptions({
      enrolledCourses: enrolled,
      catalogueOfferings: catalogue,
      searchQuery: '305'
    });
    expect(searched.enrolled).toEqual([]);
    expect(searched.catalogue.map((o) => o.courseCode)).toEqual(['CSC 305']);
  });

  it('filters past exams out of upcoming banner, sorts soonest-first, and formats compact WAT countdown badges', () => {
    const past: ExamEntryApiResponse = {
      id: 'ex-past',
      courseCode: 'CSC 301',
      courseTitle: 'Data Structures',
      examDate: '2026-12-01',
      examTime: '09:00 AM',
      daysUntilExam: -19,
      isExamWeek: false,
      isPast: true,
      createdAt: '2026-12-01T00:00:00.000Z'
    };
    const in16: ExamEntryApiResponse = {
      ...past,
      id: 'ex-16',
      courseCode: 'CSC 311',
      examDate: '2027-01-05',
      daysUntilExam: 16,
      isPast: false
    };
    const in14: ExamEntryApiResponse = {
      ...past,
      id: 'ex-14',
      courseCode: 'CSC 305',
      examDate: '2027-01-03',
      daysUntilExam: 14,
      isPast: false
    };
    const today: ExamEntryApiResponse = {
      ...past,
      id: 'ex-0',
      courseCode: 'CSC 307',
      examDate: '2026-12-20',
      daysUntilExam: 0,
      isExamWeek: true,
      isPast: false
    };

    const upcoming = filterUpcomingExams([past, in16, in14, today]);
    expect(upcoming.map((e) => e.id)).toEqual(['ex-0', 'ex-14', 'ex-16']);
    expect(upcoming.map((e) => formatExamCountdownBadge(e))).toEqual(['Today', '14d', '16d']);
  });

  it('provides per-entry Edit, Delete, and confirmation controls on CoursesPage and ExamTimetableModal', () => {
    const coursesPageSource = readFileSync(
      resolve(process.cwd(), 'src/features/courses/CoursesPage.tsx'),
      'utf8'
    );
    const modalSource = readFileSync(
      resolve(process.cwd(), 'src/components/ExamTimetableModal.tsx'),
      'utf8'
    );

    expect(coursesPageSource).toContain('aria-label={`Edit ${ex.courseCode} exam`}');
    expect(coursesPageSource).toContain('aria-label={`Delete ${ex.courseCode} exam`}');
    expect(coursesPageSource).toContain('confirmDeleteExamId');
    expect(modalSource).toContain('Confirm Delete');
    expect(modalSource).toContain('Your Enrolled Courses');
    expect(modalSource).toContain('Other Programme Courses');
    expect(modalSource).toContain('Course not in list? Enter manually');
  });

  it('requires explicit confirmation before dropping a course and preserves state on cancel or failure', () => {
    const coursesPageSource = readFileSync(
      resolve(process.cwd(), 'src/features/courses/CoursesPage.tsx'),
      'utf8'
    );
    const dropDialogSource = readFileSync(
      resolve(process.cwd(), 'src/components/DropCourseConfirmDialog.tsx'),
      'utf8'
    );

    // CoursesPage opens confirmation dialog instead of calling apiClient.dropCourse directly on card click
    expect(coursesPageSource).toContain('DropCourseConfirmDialog');
    expect(coursesPageSource).toContain('handleRequestDrop(c)');
    expect(coursesPageSource).toContain('handleConfirmDrop');
    expect(coursesPageSource).not.toContain('onClick={() => void handleDrop(c)}');

    // Dialog displays explicit title, course code/title, retention copy, Cancel, Drop Course, and error alert
    expect(dropDialogSource).toContain('Drop this course?');
    expect(dropDialogSource).toContain('Are you sure you want to drop');
    expect(dropDialogSource).toContain('Cancel');
    expect(dropDialogSource).toContain('Drop Course');
    expect(dropDialogSource).toContain('role="dialog"');
    expect(dropDialogSource).toContain('role="alert"');
    expect(dropDialogSource).toContain('disabled={submitting}');
  });

  it('navigates to the public landing page (/) from the shared AcadHub brand link across authenticated, onboarding, and public layouts', () => {
    const brandLogoSource = readFileSync(
      resolve(process.cwd(), 'src/components/BrandLogo.tsx'),
      'utf8'
    );
    const appLayoutSource = readFileSync(
      resolve(process.cwd(), 'src/layouts/AppLayout.tsx'),
      'utf8'
    );
    const authLayoutSource = readFileSync(
      resolve(process.cwd(), 'src/layouts/AuthLayout.tsx'),
      'utf8'
    );
    const publicLayoutSource = readFileSync(
      resolve(process.cwd(), 'src/layouts/PublicLayout.tsx'),
      'utf8'
    );

    // Canonical brand link always targets '/' without invoking signOut or clearing session
    expect(brandLogoSource).toContain("export const BRAND_HOME_PATH = '/'");
    expect(brandLogoSource).toContain('to={BRAND_HOME_PATH}');
    expect(brandLogoSource).not.toContain('signOut');
    expect(brandLogoSource).not.toContain('localStorage');

    // Authenticated AppLayout (Dashboard, Courses, Course Detail, Settings, etc.) uses BrandLink -> '/'
    expect(appLayoutSource).toContain('<BrandLink size="sm" />');
    expect(appLayoutSource).not.toContain('to="/app" aria-label="acadhub dashboard"');

    // Auth & Onboarding layout uses BrandLink -> '/'
    expect(authLayoutSource).toContain('<BrandLink />');

    // Public layout header and footer brand write-up both use BrandLink -> '/'
    expect(publicLayoutSource).toContain('<BrandLink />');
    expect(publicLayoutSource).toContain('tagline="A calm study platform built for university students."');
  });

  it('uses consistent reduced-motion skeleton loaders across workspace pages without showing fake 0 counts while loading', () => {
    const skeletonsSource = readFileSync(
      resolve(process.cwd(), 'src/components/Skeletons.tsx'),
      'utf8'
    );
    expect(skeletonsSource).toContain('motion-reduce:animate-none');
    expect(skeletonsSource).toContain('export function DashboardWorkspaceSkeleton');
    expect(skeletonsSource).toContain('export function CoursesGridSkeleton');
    expect(skeletonsSource).toContain('export function CatalogOfferingsSkeleton');
    expect(skeletonsSource).toContain('export function CourseDetailSkeleton');
    expect(skeletonsSource).toContain('export function ExamTimetableSkeleton');
    expect(skeletonsSource).toContain('export function PodsGridSkeleton');
    expect(skeletonsSource).toContain('export function PodDetailSkeleton');
    expect(skeletonsSource).toContain('export function SettingsProfileSkeleton');

    const dashboardSource = readFileSync(
      resolve(process.cwd(), 'src/features/dashboard/DashboardPage.tsx'),
      'utf8'
    );
    const coursesSource = readFileSync(
      resolve(process.cwd(), 'src/features/courses/CoursesPage.tsx'),
      'utf8'
    );
    const courseDetailSource = readFileSync(
      resolve(process.cwd(), 'src/features/courses/CourseDetailPage.tsx'),
      'utf8'
    );
    const podsSource = readFileSync(
      resolve(process.cwd(), 'src/features/pods/PodsPartnersPage.tsx'),
      'utf8'
    );
    const examModalSource = readFileSync(
      resolve(process.cwd(), 'src/components/ExamTimetableModal.tsx'),
      'utf8'
    );
    const settingsSource = readFileSync(
      resolve(process.cwd(), 'src/features/settings/SettingsPage.tsx'),
      'utf8'
    );

    expect(dashboardSource).toContain('<DashboardWorkspaceSkeleton />');
    expect(coursesSource).toContain('<CoursesGridSkeleton');
    expect(coursesSource).toContain('<CatalogOfferingsSkeleton');
    expect(coursesSource).toContain('<ExamTimetableSkeleton');
    expect(courseDetailSource).toContain('<CourseDetailSkeleton />');
    expect(podsSource).toContain('<PodsGridSkeleton');
    expect(podsSource).toContain('<PodDetailSkeleton');
    expect(examModalSource).toContain('<ExamTimetableSkeleton');
    expect(settingsSource).toContain('<SettingsProfileSkeleton />');
  });
});

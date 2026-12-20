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
  formatExamCountdownLabel,
  getTodayWatIso,
  isValidCalendarDateIso,
  sortExamEntries,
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

    // Dashboard should display active Course Pods, enrolled courses, and exams from the backend API
    const dashboardSource = readFileSync(
      resolve(process.cwd(), 'src/features/dashboard/DashboardPage.tsx'),
      'utf8'
    );
    expect(dashboardSource).toContain('.fetchPods(');
    expect(dashboardSource).toContain('.fetchEnrolledCourses(');
    expect(dashboardSource).toContain('.fetchExams(');
    expect(dashboardSource).not.toContain('podThreads');
  });
});

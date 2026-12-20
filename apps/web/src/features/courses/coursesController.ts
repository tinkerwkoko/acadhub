import type {
  AcademicCourseOffering,
  CourseDetailResponse,
  CreateExamApiPayload,
  EnrolledCourseWithProgress,
  ExamEntryApiResponse,
  UpdateExamApiPayload,
  UpdateTopicProgressResponse
} from '../../lib/apiClient';

export function getTodayWatIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

export function splitCatalogByEnrollment(
  offerings: readonly AcademicCourseOffering[],
  enrolled: readonly Pick<EnrolledCourseWithProgress, 'courseOfferingId'>[]
): AcademicCourseOffering[] {
  const enrolledIds = new Set(enrolled.map((c) => c.courseOfferingId));
  return offerings.filter((offering) => !enrolledIds.has(offering.id));
}

export function applyTopicProgressToDetail(
  detail: CourseDetailResponse,
  updated: UpdateTopicProgressResponse
): CourseDetailResponse {
  return {
    ...detail,
    topics: detail.topics.map((topic) =>
      topic.id === updated.topic.id ? updated.topic : topic
    ),
    progress: updated.progress
  };
}

export function formatExamCountdownLabel(exam: Pick<ExamEntryApiResponse, 'daysUntilExam' | 'isPast'>): string {
  if (exam.isPast) {
    return 'Completed';
  }
  if (exam.daysUntilExam === 0) {
    return 'Today';
  }
  if (exam.daysUntilExam === 1) {
    return 'Tomorrow';
  }
  return `In ${exam.daysUntilExam}d`;
}

export function sortExamEntries(items: readonly ExamEntryApiResponse[]): ExamEntryApiResponse[] {
  return [...items].sort((a, b) => {
    if (a.isPast !== b.isPast) {
      return a.isPast ? 1 : -1;
    }
    const dateCmp = a.examDate.localeCompare(b.examDate);
    if (dateCmp !== 0) return dateCmp;
    return a.courseCode.localeCompare(b.courseCode);
  });
}

export function isValidCalendarDateIso(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

export function validateCreateExamForm(input: {
  courseCode: string;
  courseTitle: string;
  examDate: string;
  examTime: string;
}): { ok: true; payload: CreateExamApiPayload } | { ok: false; error: string } {
  const courseCode = input.courseCode.trim().replace(/\s+/g, ' ').toUpperCase();
  const courseTitle = input.courseTitle.trim();
  const examDate = input.examDate.trim();
  const examTime = input.examTime.trim() || '09:00 AM';

  if (courseCode.length < 2 || courseCode.length > 24) {
    return { ok: false, error: 'Enter a valid course code (e.g. CSC 301).' };
  }
  if (courseTitle.length < 2 || courseTitle.length > 140) {
    return { ok: false, error: 'Enter a course title (2 to 140 characters).' };
  }
  if (!isValidCalendarDateIso(examDate)) {
    return { ok: false, error: 'Choose a valid calendar exam date (YYYY-MM-DD).' };
  }
  const timeValid =
    /^(0?[1-9]|1[0-2]):([0-5]\d)\s*(AM|PM)$/i.test(examTime) ||
    /^([01]?\d|2[0-3]):([0-5]\d)$/.test(examTime);
  if (!timeValid) {
    return { ok: false, error: 'Enter a valid exam time (e.g. 09:00 AM or 14:30).' };
  }

  return {
    ok: true,
    payload: {
      courseCode,
      courseTitle,
      examDate,
      examTime
    }
  };
}

export function validateUpdateExamForm(
  original: Pick<ExamEntryApiResponse, 'courseCode' | 'courseTitle' | 'examDate' | 'examTime'>,
  draft: {
    courseCode: string;
    courseTitle: string;
    examDate: string;
    examTime: string;
  }
): { ok: true; payload: UpdateExamApiPayload } | { ok: false; error: string } {
  const checked = validateCreateExamForm(draft);
  if (!checked.ok) {
    return checked;
  }

  const patch: UpdateExamApiPayload = {};
  if (checked.payload.courseCode !== original.courseCode) {
    patch.courseCode = checked.payload.courseCode;
  }
  if (checked.payload.courseTitle !== original.courseTitle) {
    patch.courseTitle = checked.payload.courseTitle;
  }
  if (checked.payload.examDate !== original.examDate) {
    patch.examDate = checked.payload.examDate;
  }
  if (checked.payload.examTime && checked.payload.examTime !== original.examTime) {
    patch.examTime = checked.payload.examTime;
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, error: 'No changes to save.' };
  }

  return { ok: true, payload: patch };
}

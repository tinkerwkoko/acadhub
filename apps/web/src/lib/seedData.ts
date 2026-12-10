import type { StudyTier } from '@acadhub/shared';

export interface CourseItem {
  code: string;
  slug: string;
  title: string;
  level: string;
  programme: 'full_time' | 'part_time';
  units: number;
  pastPapersCount: number;
  quizSetsCount: number;
  activePodsCount: number;
  progressPct: number;
  savedOfflineCount: number;
}

export interface ChatMessageItem {
  id: string;
  author: string;
  mine: boolean;
  time: string;
  kind: 'text' | 'voice_note';
  text: string;
  duration?: string;
  replyTo?: { author: string; snippet: string } | null;
}

export interface ChatThreadItem {
  id: string;
  kind: 'pod' | 'partner';
  code: string;
  name: string;
  subtitle: string;
  members?: string[];
  cap?: number;
  nextSession?: string;
  agenda?: string;
  messages: ChatMessageItem[];
}

export interface DiscoverPodItem {
  id: string;
  code: string;
  name: string;
  members: string[];
  cap: number;
  nextSession: string;
  agenda: string;
  gated: boolean;
  requested: boolean;
}

export interface StudyPartnerItem {
  id: string;
  dmThreadId: string | null;
  accepted: boolean;
  initials: string;
  name: string;
  levelLabel: string;
  tier: StudyTier;
  sharedCourses: string;
  whyMatch: string;
  requested: boolean;
}

export interface CourseTimerItem {
  id: string;
  code: string;
  title: string;
  targetMin: number;
  elapsedSec: number;
}

export interface StudySessionLog {
  id: string;
  courseCode: string;
  durationSeconds: number;
  recordedAtIso: string;
}

export interface SavedOfflineFile {
  id: string;
  courseCode: string;
  courseSlug: string;
  title: string;
  kind: 'papers' | 'notes';
  sizeMb: number;
  savedAtIso: string;
  bookmarked: boolean;
}

// Real curriculum catalog for the opening pilot cohort (LASU Computer Science FT & PT)
export const COURSE_CATALOG: CourseItem[] = [
  { code: 'CSC 301', slug: 'csc-301', title: 'Data Structures & Algorithms', level: '300L', programme: 'full_time', units: 3, pastPapersCount: 12, quizSetsCount: 8, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 305', slug: 'csc-305', title: 'Operating Systems', level: '300L', programme: 'full_time', units: 3, pastPapersCount: 10, quizSetsCount: 6, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 311', slug: 'csc-311', title: 'Design & Analysis of Algorithms', level: '300L', programme: 'full_time', units: 3, pastPapersCount: 9, quizSetsCount: 7, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 309', slug: 'csc-309', title: 'Systems Analysis & Design', level: '300L', programme: 'full_time', units: 3, pastPapersCount: 7, quizSetsCount: 5, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 301 PT', slug: 'csc-301-pt', title: 'Data Structures (Part-Time)', level: '300L', programme: 'part_time', units: 3, pastPapersCount: 11, quizSetsCount: 8, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 307 PT', slug: 'csc-307-pt', title: 'Database Management Systems', level: '300L', programme: 'part_time', units: 3, pastPapersCount: 8, quizSetsCount: 5, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 315 PT', slug: 'csc-315-pt', title: 'Software Engineering Practice', level: '300L', programme: 'part_time', units: 3, pastPapersCount: 7, quizSetsCount: 5, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 }
];

// Exported alias for public directory preview screens
export const INITIAL_COURSES = COURSE_CATALOG;

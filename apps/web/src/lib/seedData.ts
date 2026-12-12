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

// Real curriculum catalog across 100L to 400L for LASU Computer Science (Full-Time & Part-Time kept strictly separate)
export const COURSE_CATALOG: CourseItem[] = [
  // 100L Full-Time
  { code: 'CSC 101', slug: 'csc-101', title: 'Introduction to Computer Science', level: '100L', programme: 'full_time', units: 3, pastPapersCount: 10, quizSetsCount: 6, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 111', slug: 'csc-111', title: 'Introduction to Problem Solving', level: '100L', programme: 'full_time', units: 3, pastPapersCount: 9, quizSetsCount: 6, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'MAT 101', slug: 'mat-101', title: 'Algebra & Trigonometry', level: '100L', programme: 'full_time', units: 3, pastPapersCount: 11, quizSetsCount: 7, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'PHY 101', slug: 'phy-101', title: 'General Physics I (Mechanics)', level: '100L', programme: 'full_time', units: 3, pastPapersCount: 8, quizSetsCount: 5, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },

  // 100L Part-Time
  { code: 'CSC 101 PT', slug: 'csc-101-pt', title: 'Introduction to Computer Science (PT)', level: '100L', programme: 'part_time', units: 3, pastPapersCount: 9, quizSetsCount: 6, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 111 PT', slug: 'csc-111-pt', title: 'Problem Solving & Algorithms (PT)', level: '100L', programme: 'part_time', units: 3, pastPapersCount: 8, quizSetsCount: 5, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'MAT 101 PT', slug: 'mat-101-pt', title: 'Foundational Mathematics I (PT)', level: '100L', programme: 'part_time', units: 3, pastPapersCount: 9, quizSetsCount: 6, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },

  // 200L Full-Time
  { code: 'CSC 201', slug: 'csc-201', title: 'Computer Programming I (C / Python)', level: '200L', programme: 'full_time', units: 3, pastPapersCount: 12, quizSetsCount: 8, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 205', slug: 'csc-205', title: 'Discrete Structures', level: '200L', programme: 'full_time', units: 3, pastPapersCount: 10, quizSetsCount: 7, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 211', slug: 'csc-211', title: 'Digital Logic Design', level: '200L', programme: 'full_time', units: 3, pastPapersCount: 9, quizSetsCount: 6, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 213', slug: 'csc-213', title: 'File Processing & Management', level: '200L', programme: 'full_time', units: 2, pastPapersCount: 7, quizSetsCount: 5, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },

  // 200L Part-Time
  { code: 'CSC 201 PT', slug: 'csc-201-pt', title: 'Structured Programming (PT)', level: '200L', programme: 'part_time', units: 3, pastPapersCount: 10, quizSetsCount: 7, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 205 PT', slug: 'csc-205-pt', title: 'Discrete Mathematics (PT)', level: '200L', programme: 'part_time', units: 3, pastPapersCount: 9, quizSetsCount: 6, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 211 PT', slug: 'csc-211-pt', title: 'Computer Architecture & Logic (PT)', level: '200L', programme: 'part_time', units: 3, pastPapersCount: 8, quizSetsCount: 5, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },

  // 300L Full-Time
  { code: 'CSC 301', slug: 'csc-301', title: 'Data Structures & Algorithms', level: '300L', programme: 'full_time', units: 3, pastPapersCount: 12, quizSetsCount: 8, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 305', slug: 'csc-305', title: 'Operating Systems', level: '300L', programme: 'full_time', units: 3, pastPapersCount: 10, quizSetsCount: 6, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 311', slug: 'csc-311', title: 'Design & Analysis of Algorithms', level: '300L', programme: 'full_time', units: 3, pastPapersCount: 9, quizSetsCount: 7, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 309', slug: 'csc-309', title: 'Systems Analysis & Design', level: '300L', programme: 'full_time', units: 3, pastPapersCount: 7, quizSetsCount: 5, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },

  // 300L Part-Time
  { code: 'CSC 301 PT', slug: 'csc-301-pt', title: 'Data Structures (Part-Time)', level: '300L', programme: 'part_time', units: 3, pastPapersCount: 11, quizSetsCount: 8, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 307 PT', slug: 'csc-307-pt', title: 'Database Management Systems', level: '300L', programme: 'part_time', units: 3, pastPapersCount: 8, quizSetsCount: 5, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 315 PT', slug: 'csc-315-pt', title: 'Software Engineering Practice', level: '300L', programme: 'part_time', units: 3, pastPapersCount: 7, quizSetsCount: 5, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },

  // 400L Full-Time
  { code: 'CSC 401', slug: 'csc-401', title: 'Organization of Programming Languages', level: '400L', programme: 'full_time', units: 3, pastPapersCount: 11, quizSetsCount: 7, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 405', slug: 'csc-405', title: 'Artificial Intelligence', level: '400L', programme: 'full_time', units: 3, pastPapersCount: 10, quizSetsCount: 7, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 411', slug: 'csc-411', title: 'Computer Networks & Security', level: '400L', programme: 'full_time', units: 3, pastPapersCount: 9, quizSetsCount: 6, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 415', slug: 'csc-415', title: 'Software Engineering & Project Management', level: '400L', programme: 'full_time', units: 3, pastPapersCount: 8, quizSetsCount: 6, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },

  // 400L Part-Time
  { code: 'CSC 401 PT', slug: 'csc-401-pt', title: 'Programming Languages & Compilers (PT)', level: '400L', programme: 'part_time', units: 3, pastPapersCount: 10, quizSetsCount: 6, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 405 PT', slug: 'csc-405-pt', title: 'Applied Artificial Intelligence (PT)', level: '400L', programme: 'part_time', units: 3, pastPapersCount: 9, quizSetsCount: 6, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 },
  { code: 'CSC 411 PT', slug: 'csc-411-pt', title: 'Distributed Systems & Networks (PT)', level: '400L', programme: 'part_time', units: 3, pastPapersCount: 8, quizSetsCount: 5, activePodsCount: 0, progressPct: 0, savedOfflineCount: 0 }
];

// Featured 300L + 400L sample subset for public landing preview
export const INITIAL_COURSES = COURSE_CATALOG.filter((c) => c.level === '300L' || c.level === '400L');

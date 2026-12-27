import {
  boolean,
  date,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid
} from 'drizzle-orm/pg-core';
import { academicSemesterEnum, programmeTypeEnum } from './enums';

// Mirrors public.institutions in supabase/migrations/0001_core_academic_schema.sql
export const institutions = pgTable('institutions', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  shortName: text('short_name').notNull(),
  isPilotActive: boolean('is_pilot_active').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.departments in supabase/migrations/0001_core_academic_schema.sql
export const departments = pgTable(
  'departments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    faculty: text('faculty'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [unique('departments_institution_id_slug_key').on(table.institutionId, table.slug)]
);

// Mirrors public.programmes in supabase/migrations/0001_core_academic_schema.sql
export const programmes = pgTable('programmes', {
  id: uuid('id').primaryKey().defaultRandom(),
  departmentId: uuid('department_id')
    .notNull()
    .references(() => departments.id, { onDelete: 'cascade' }),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  programmeType: programmeTypeEnum('programme_type').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.canonical_courses in supabase/migrations/0001_core_academic_schema.sql
export const canonicalCourses = pgTable('canonical_courses', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  description: text('description'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.course_offerings in supabase/migrations/0001_core_academic_schema.sql
export const courseOfferings = pgTable(
  'course_offerings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    programmeId: uuid('programme_id')
      .notNull()
      .references(() => programmes.id, { onDelete: 'cascade' }),
    canonicalCourseId: uuid('canonical_course_id')
      .notNull()
      .references(() => canonicalCourses.id),
    slug: text('slug').notNull(),
    courseCode: text('course_code').notNull(),
    title: text('title').notNull(),
    academicLevel: text('academic_level').notNull(),
    semester: academicSemesterEnum('semester').notNull(),
    academicSession: text('academic_session').notNull().default('2025/2026'),
    units: integer('units').notNull().default(3),
    isSuggestedWeekOne: boolean('is_suggested_week_one').notNull().default(true),
    isOfficialReleased: boolean('is_official_released').notNull().default(false),
    verificationStatus: text('verification_status')
      .$type<'official' | 'curated' | 'student_proposed'>()
      .notNull()
      .default('curated'),
    sourceName: text('source_name'),
    lastVerifiedAt: timestamp('last_verified_at', { withTimezone: true }),
    submittedBy: uuid('submitted_by'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [unique('course_offerings_programme_id_slug_key').on(table.programmeId, table.slug)]
);

// Mirrors public.course_topics in supabase/migrations/0001_core_academic_schema.sql
export const courseTopics = pgTable('course_topics', {
  id: uuid('id').primaryKey().defaultRandom(),
  canonicalCourseId: uuid('canonical_course_id')
    .notNull()
    .references(() => canonicalCourses.id, { onDelete: 'cascade' }),
  sortOrder: integer('sort_order').notNull(),
  title: text('title').notNull(),
  youtubeUrl: text('youtube_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.student_courses in supabase/migrations/0001_core_academic_schema.sql
export const studentCourses = pgTable(
  'student_courses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    courseOfferingId: uuid('course_offering_id')
      .notNull()
      .references(() => courseOfferings.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    unique('student_courses_user_id_course_offering_id_key').on(
      table.userId,
      table.courseOfferingId
    )
  ]
);

// Mirrors public.student_topic_progress in supabase/migrations/0001_core_academic_schema.sql
export const studentTopicProgress = pgTable(
  'student_topic_progress',
  {
    userId: uuid('user_id').notNull(),
    topicId: uuid('topic_id')
      .notNull()
      .references(() => courseTopics.id, { onDelete: 'cascade' }),
    completed: boolean('completed').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [primaryKey({ name: 'student_topic_progress_pkey', columns: [table.userId, table.topicId] })]
);

// Mirrors public.exam_timetable_entries in supabase/migrations/0002_library_quizzes_timers.sql
export const examTimetableEntries = pgTable(
  'exam_timetable_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    courseCode: text('course_code').notNull(),
    courseTitle: text('course_title').notNull(),
    examDate: date('exam_date', { mode: 'string' }).notNull(),
    examTime: text('exam_time').notNull().default('09:00 AM'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    unique('exam_timetable_entries_user_id_course_code_key').on(table.userId, table.courseCode)
  ]
);

// Mirrors public.course_offering_history in supabase/migrations/0018_adaptive_catalogue_notes_and_quizzes.sql
export const courseOfferingHistory = pgTable('course_offering_history', {
  id: uuid('id').primaryKey().defaultRandom(),
  canonicalCourseId: uuid('canonical_course_id')
    .notNull()
    .references(() => canonicalCourses.id),
  programmeId: uuid('programme_id')
    .notNull()
    .references(() => programmes.id, { onDelete: 'cascade' }),
  courseOfferingId: uuid('course_offering_id').references(() => courseOfferings.id, {
    onDelete: 'set null'
  }),
  academicSession: text('academic_session').notNull(),
  courseCode: text('course_code').notNull(),
  title: text('title').notNull(),
  academicLevel: text('academic_level').notNull(),
  semester: academicSemesterEnum('semester').notNull(),
  units: integer('units').notNull().default(3),
  verificationStatus: text('verification_status')
    .$type<'official' | 'curated' | 'student_proposed'>()
    .notNull(),
  sourceName: text('source_name'),
  recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.course_offering_confirmations in supabase/migrations/0018_adaptive_catalogue_notes_and_quizzes.sql
export const courseOfferingConfirmations = pgTable(
  'course_offering_confirmations',
  {
    courseOfferingId: uuid('course_offering_id')
      .notNull()
      .references(() => courseOfferings.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    academicSession: text('academic_session').notNull().default('2025/2026'),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    primaryKey({
      name: 'course_offering_confirmations_pkey',
      columns: [table.courseOfferingId, table.userId, table.academicSession]
    })
  ]
);

// Mirrors public.course_change_signals in supabase/migrations/0018_adaptive_catalogue_notes_and_quizzes.sql
export const courseChangeSignals = pgTable('course_change_signals', {
  id: uuid('id').primaryKey().defaultRandom(),
  canonicalCourseId: uuid('canonical_course_id').references(() => canonicalCourses.id, {
    onDelete: 'set null'
  }),
  courseOfferingId: uuid('course_offering_id').references(() => courseOfferings.id, {
    onDelete: 'set null'
  }),
  relatedOfferingId: uuid('related_offering_id').references(() => courseOfferings.id, {
    onDelete: 'set null'
  }),
  programmeId: uuid('programme_id')
    .notNull()
    .references(() => programmes.id, { onDelete: 'cascade' }),
  academicSession: text('academic_session').notNull(),
  signalType: text('signal_type')
    .$type<
      | 'missing_course'
      | 'code_change'
      | 'title_change'
      | 'semester_change'
      | 'level_change'
      | 'ft_pt_divergence'
      | 'potentially_discontinued'
      | 'potential_equivalence'
    >()
    .notNull(),
  evidenceSummary: jsonb('evidence_summary').$type<Record<string, unknown>>().notNull(),
  evidenceCount: integer('evidence_count').notNull().default(1),
  status: text('status').$type<'open' | 'reconciled' | 'dismissed'>().notNull().default('open'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.analytics_events in supabase/migrations/0003_pods_matching_messaging.sql
export const analyticsEvents = pgTable('analytics_events', {
  eventId: uuid('event_id').primaryKey().defaultRandom(),
  userId: uuid('user_id'),
  anonymousId: text('anonymous_id'),
  eventName: text('event_name').notNull(),
  properties: jsonb('properties').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

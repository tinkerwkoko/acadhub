import {
  boolean,
  date,
  integer,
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
    units: integer('units').notNull().default(3),
    isSuggestedWeekOne: boolean('is_suggested_week_one').notNull().default(true),
    isOfficialReleased: boolean('is_official_released').notNull().default(false),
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

import { bigint, boolean, integer, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { canonicalCourses, courseOfferings, courseTopics } from './academic';
import { materialKindEnum } from './enums';
import { profiles } from './profiles';

// Mirrors public.course_materials in supabase/migrations/0002_library_quizzes_timers.sql
export const courseMaterials = pgTable('course_materials', {
  id: uuid('id').primaryKey().defaultRandom(),
  canonicalCourseId: uuid('canonical_course_id')
    .notNull()
    .references(() => canonicalCourses.id, { onDelete: 'cascade' }),
  courseOfferingId: uuid('course_offering_id').references(() => courseOfferings.id, {
    onDelete: 'set null'
  }),
  topicId: uuid('topic_id').references(() => courseTopics.id, {
    onDelete: 'set null'
  }),
  title: text('title').notNull(),
  kind: materialKindEnum('kind').notNull(),
  academicSession: text('academic_session'),
  r2ObjectKey: text('r2_object_key').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSizeBytes: bigint('file_size_bytes', { mode: 'number' }).notNull(),
  uploadedBy: uuid('uploaded_by').references(() => profiles.id, { onDelete: 'set null' }),
  isPublished: boolean('is_published').notNull().default(true),
  offlineTtlDays: integer('offline_ttl_days').notNull().default(60),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.student_topic_bookmarks in supabase/migrations/0010_library_bookmarks_notes_and_pod_workspace.sql
export const studentTopicBookmarks = pgTable(
  'student_topic_bookmarks',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    topicId: uuid('topic_id')
      .notNull()
      .references(() => courseTopics.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    primaryKey({ name: 'student_topic_bookmarks_pkey', columns: [table.userId, table.topicId] })
  ]
);

// Mirrors public.student_topic_notes in supabase/migrations/0010 & 0018
export const studentTopicNotes = pgTable('student_topic_notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  canonicalCourseId: uuid('canonical_course_id')
    .notNull()
    .references(() => canonicalCourses.id, { onDelete: 'cascade' }),
  topicId: uuid('topic_id').references(() => courseTopics.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  content: text('content').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});


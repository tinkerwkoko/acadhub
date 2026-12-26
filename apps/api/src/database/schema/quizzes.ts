import {
  boolean,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid
} from 'drizzle-orm/pg-core';
import { canonicalCourses, courseTopics } from './academic';
import { profiles } from './profiles';

// Mirrors public.practice_quizzes in supabase/migrations/0018_adaptive_catalogue_notes_and_quizzes.sql
export const practiceQuizzes = pgTable('practice_quizzes', {
  id: uuid('id').primaryKey().defaultRandom(),
  canonicalCourseId: uuid('canonical_course_id')
    .notNull()
    .references(() => canonicalCourses.id, { onDelete: 'cascade' }),
  topicId: uuid('topic_id').references(() => courseTopics.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  instructions: text('instructions').notNull(),
  academicSession: text('academic_session'),
  sourceTag: text('source_tag').$type<'curated' | 'staging_fixture'>().notNull().default('curated'),
  isPublished: boolean('is_published').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.shared_quiz_questions in supabase/migrations/0002 & 0018
// NOTE: authenticated role has column-level SELECT ONLY on non-secret fields (never correct_index/explanation).
export const sharedQuizQuestions = pgTable('shared_quiz_questions', {
  id: uuid('id').primaryKey().defaultRandom(),
  canonicalCourseId: uuid('canonical_course_id')
    .notNull()
    .references(() => canonicalCourses.id, { onDelete: 'cascade' }),
  topicId: uuid('topic_id').references(() => courseTopics.id, { onDelete: 'set null' }),
  quizId: uuid('quiz_id').references(() => practiceQuizzes.id, { onDelete: 'set null' }),
  sortOrder: integer('sort_order').notNull().default(0),
  questionType: text('question_type').$type<'mcq' | 'true_false' | 'theory'>().notNull(),
  sourceCategory: text('source_category')
    .$type<'curriculum' | 'lecture_material' | 'past_question'>()
    .notNull(),
  prompt: text('prompt').notNull(),
  options: jsonb('options').$type<string[] | null>(),
  correctIndex: integer('correct_index'),
  referenceAnswer: text('reference_answer'),
  explanation: text('explanation').notNull(),
  isHidden: boolean('is_hidden').notNull().default(false),
  sourceTag: text('source_tag').$type<'curated' | 'staging_fixture'>().notNull().default('curated'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.quiz_question_flags in supabase/migrations/0002_library_quizzes_timers.sql
export const quizQuestionFlags = pgTable(
  'quiz_question_flags',
  {
    questionId: uuid('question_id')
      .notNull()
      .references(() => sharedQuizQuestions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    reason: text('reason')
      .$type<'wrong_answer' | 'unclear' | 'off_topic' | 'outdated'>()
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    primaryKey({ name: 'quiz_question_flags_pkey', columns: [table.questionId, table.userId] })
  ]
);

// Mirrors public.quiz_attempts in supabase/migrations/0018_adaptive_catalogue_notes_and_quizzes.sql
export const quizAttempts = pgTable('quiz_attempts', {
  id: uuid('id').primaryKey().defaultRandom(),
  quizId: uuid('quiz_id')
    .notNull()
    .references(() => practiceQuizzes.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  canonicalCourseId: uuid('canonical_course_id')
    .notNull()
    .references(() => canonicalCourses.id, { onDelete: 'cascade' }),
  status: text('status').$type<'in_progress' | 'submitted'>().notNull().default('in_progress'),
  score: integer('score'),
  totalQuestions: integer('total_questions').notNull().default(0),
  percentage: integer('percentage'),
  clientSubmissionId: text('client_submission_id'),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.quiz_attempt_answers in supabase/migrations/0018_adaptive_catalogue_notes_and_quizzes.sql
export const quizAttemptAnswers = pgTable(
  'quiz_attempt_answers',
  {
    attemptId: uuid('attempt_id')
      .notNull()
      .references(() => quizAttempts.id, { onDelete: 'cascade' }),
    questionId: uuid('question_id')
      .notNull()
      .references(() => sharedQuizQuestions.id, { onDelete: 'cascade' }),
    selectedIndex: integer('selected_index').notNull(),
    isCorrect: boolean('is_correct'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    primaryKey({ name: 'quiz_attempt_answers_pkey', columns: [table.attemptId, table.questionId] })
  ]
);

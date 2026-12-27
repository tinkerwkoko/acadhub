import { date, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { courseOfferings } from './academic';
import { profiles } from './profiles';

// Mirrors public.course_timers in supabase/migrations/0002_library_quizzes_timers.sql
// and 0012_study_timers_sessions_and_tier_sync.sql.
export const courseTimers = pgTable('course_timers', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  courseOfferingId: uuid('course_offering_id').references(() => courseOfferings.id, {
    onDelete: 'set null'
  }),
  courseCode: text('course_code').notNull(),
  courseTitle: text('course_title').notNull(),
  name: text('name'),
  scheduledDateWat: date('scheduled_date_wat'),
  scheduledStartTime: text('scheduled_start_time'),
  scheduledEndTime: text('scheduled_end_time'),
  scheduledStartMinute: integer('scheduled_start_minute'),
  scheduledEndMinute: integer('scheduled_end_minute'),
  timerMode: text('timer_mode').notNull().default('stopwatch'),
  allocatedMinutes: integer('allocated_minutes').notNull(),
  status: text('status').notNull().default('idle'),
  loggedSeconds: integer('logged_seconds').notNull().default(0),
  accumulatedSeconds: integer('accumulated_seconds').notNull().default(0),
  startedAt: timestamp('started_at', { withTimezone: true }),
  pausedAt: timestamp('paused_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  abandonedAt: timestamp('abandoned_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.study_sessions in supabase/migrations/0002_library_quizzes_timers.sql
// and 0012_study_timers_sessions_and_tier_sync.sql.
export const studySessions = pgTable('study_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  courseOfferingId: uuid('course_offering_id').references(() => courseOfferings.id, {
    onDelete: 'set null'
  }),
  courseCode: text('course_code').notNull().default('General Study'),
  courseTitle: text('course_title'),
  timerId: uuid('timer_id').references(() => courseTimers.id, { onDelete: 'set null' }),
  mode: text('mode').notNull(),
  status: text('status').notNull().default('completed'),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  durationSeconds: integer('duration_seconds').notNull(),
  studyDateWat: date('study_date_wat').notNull(),
  idempotencyKey: text('idempotency_key'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

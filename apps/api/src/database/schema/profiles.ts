import { sql, type SQL } from 'drizzle-orm';
import { boolean, integer, pgTable, text, time, timestamp, uuid } from 'drizzle-orm/pg-core';
import { departments, institutions, programmes } from './academic';
import { academicSemesterEnum, studyStyleEnum, studyTierEnum, userRoleEnum } from './enums';

// Mirrors public.profiles in supabase/migrations/0001_core_academic_schema.sql.
// Note: profiles.id references auth.users(id) on delete cascade in the authoritative SQL migration.
// Note: profiles.first_name is a PostgreSQL STORED generated column and is read-only.
export const profiles = pgTable('profiles', {
  id: uuid('id').primaryKey(),
  fullName: text('full_name').notNull(),
  firstName: text('first_name').generatedAlwaysAs(
    (): SQL => sql`split_part(${profiles.fullName}, ' ', 1)`
  ),
  role: userRoleEnum('role').notNull().default('student'),
  institutionId: uuid('institution_id').references(() => institutions.id),
  departmentId: uuid('department_id').references(() => departments.id),
  programmeId: uuid('programme_id').references(() => programmes.id),
  academicLevel: text('academic_level'),
  activeSemester: academicSemesterEnum('active_semester').default('first'),
  studyStyle: studyStyleEnum('study_style').default('mixed'),
  preferredSlot: text('preferred_slot').default('Weekday Evenings'),
  optInMatching: boolean('opt_in_matching').notNull().default(false),
  matchingCrossInstitution: boolean('matching_cross_institution').notNull().default(true),
  matchingPreferredCourses: text('matching_preferred_courses')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  contactHandle: text('contact_handle'),
  studyTier: studyTierEnum('study_tier').notNull().default('New'),
  onboardingCompletedSteps: integer('onboarding_completed_steps').notNull().default(0),
  onboardingTotalSteps: integer('onboarding_total_steps').notNull().default(6),
  courseSelectionStatus: text('course_selection_status')
    .$type<'not_started' | 'skipped' | 'confirmed'>()
    .notNull()
    .default('not_started'),
  accountStatus: text('account_status')
    .$type<'active' | 'suspended' | 'pending_deletion' | 'deleted'>()
    .notNull()
    .default('active'),
  suspendedAt: timestamp('suspended_at', { withTimezone: true }),
  suspendedReason: text('suspended_reason'),
  isTestAccount: boolean('is_test_account').notNull().default(false),
  ndpaAnalyticsConsent: boolean('ndpa_analytics_consent').notNull().default(true),
  quietHoursStart: time('quiet_hours_start').notNull().default('22:00'),
  quietHoursEnd: time('quiet_hours_end').notNull().default('06:00'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

import { pgEnum } from 'drizzle-orm/pg-core';

// Mirrors authoritative PostgreSQL enums in supabase/migrations/0001_core_academic_schema.sql
export const programmeTypeEnum = pgEnum('programme_type', ['full_time', 'part_time']);
export const academicSemesterEnum = pgEnum('academic_semester', ['first', 'second']);
export const studyStyleEnum = pgEnum('study_style', ['quiet', 'discussion', 'mixed']);
export const studyTierEnum = pgEnum('study_tier', ['New', 'Bronze', 'Silver', 'Gold']);
export const userRoleEnum = pgEnum('user_role', ['student', 'course_rep', 'owner']);
export const materialKindEnum = pgEnum('material_kind', [
  'past_question',
  'lecture_note',
  'handout',
  'media'
]);

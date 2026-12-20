import { integer, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { courseOfferings } from './academic';
import { profiles } from './profiles';

// Mirrors public.course_pods in supabase/migrations/0003_pods_matching_messaging.sql
export const coursePods = pgTable('course_pods', {
  id: uuid('id').primaryKey().defaultRandom(),
  courseOfferingId: uuid('course_offering_id')
    .notNull()
    .references(() => courseOfferings.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  checkInSlot: text('check_in_slot').notNull(),
  agenda: text('agenda'),
  joinPolicy: text('join_policy').$type<'open' | 'approval_required'>().notNull().default('open'),
  maxMembers: integer('max_members').notNull().default(5),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  status: text('status').$type<'active' | 'inactive'>().notNull().default('active'),
  lastActivityAt: timestamp('last_activity_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.course_pod_members in supabase/migrations/0003_pods_matching_messaging.sql
export const coursePodMembers = pgTable(
  'course_pod_members',
  {
    podId: uuid('pod_id')
      .notNull()
      .references(() => coursePods.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    role: text('role').$type<'leader' | 'member'>().notNull().default('member'),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [primaryKey({ name: 'course_pod_members_pkey', columns: [table.podId, table.userId] })]
);

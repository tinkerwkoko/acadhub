import { pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { courseOfferings } from './academic';
import { profiles } from './profiles';

// Mirrors public.partner_match_requests in supabase/migrations/0003_pods_matching_messaging.sql,
// 0005_security_hardening.sql, and 0016_partner_matching_and_dms.sql
export const partnerMatchRequests = pgTable('partner_match_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  requesterId: uuid('requester_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  recipientId: uuid('recipient_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  courseOfferingId: uuid('course_offering_id').references(() => courseOfferings.id, {
    onDelete: 'set null'
  }),
  introNote: text('intro_note'),
  status: text('status')
    .$type<'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired' | 'unmatched'>()
    .notNull()
    .default('pending'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull().defaultNow(),
  respondedAt: timestamp('responded_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

// Mirrors public.user_blocks in supabase/migrations/0003_pods_matching_messaging.sql
export const userBlocks = pgTable(
  'user_blocks',
  {
    blockerId: uuid('blocker_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    blockedId: uuid('blocked_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [primaryKey({ name: 'user_blocks_pkey', columns: [table.blockerId, table.blockedId] })]
);

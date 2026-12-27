import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid
} from 'drizzle-orm/pg-core';
import { departments, institutions, programmes } from './academic';
import { profiles } from './profiles';

export const adminRoleAssignments = pgTable('admin_role_assignments', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  roleKey: text('role_key')
    .$type<'course_rep' | 'moderator' | 'admin' | 'super_admin'>()
    .notNull(),
  permissions: text('permissions')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  scopeInstitutionId: uuid('scope_institution_id').references(() => institutions.id, {
    onDelete: 'set null'
  }),
  scopeDepartmentId: uuid('scope_department_id').references(() => departments.id, {
    onDelete: 'set null'
  }),
  scopeProgrammeId: uuid('scope_programme_id').references(() => programmes.id, {
    onDelete: 'set null'
  }),
  isActive: boolean('is_active').notNull().default(true),
  grantedBy: uuid('granted_by').references(() => profiles.id, { onDelete: 'set null' }),
  grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
  revokedBy: uuid('revoked_by').references(() => profiles.id, { onDelete: 'set null' }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  revokeReason: text('revoke_reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  actorId: uuid('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
  actorRole: text('actor_role'),
  action: text('action').notNull(),
  targetTable: text('target_table').notNull(),
  targetId: text('target_id'),
  environment: text('environment').notNull().default('staging'),
  beforeMetadata: jsonb('before_metadata').$type<Record<string, unknown> | null>(),
  afterMetadata: jsonb('after_metadata').$type<Record<string, unknown> | null>(),
  reason: text('reason'),
  outcome: text('outcome').$type<'success' | 'denied' | 'failed'>().notNull().default('success'),
  correlationId: text('correlation_id'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

export const analyticsDailyRollups = pgTable(
  'analytics_daily_rollups',
  {
    rollupDateWat: date('rollup_date_wat').notNull(),
    environment: text('environment').$type<'local' | 'staging' | 'production'>().notNull(),
    trafficClass: text('traffic_class')
      .$type<'real_student' | 'staging_fixture' | 'admin' | 'internal_test'>()
      .notNull(),
    eventName: text('event_name').notNull(),
    featureArea: text('feature_area').notNull(),
    eventCount: integer('event_count').notNull().default(0),
    uniqueActors: integer('unique_actors').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => ({
    pk: primaryKey({
      columns: [table.rollupDateWat, table.environment, table.trafficClass, table.eventName]
    })
  })
);

export const operationalTelemetryEvents = pgTable('operational_telemetry_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  environment: text('environment')
    .$type<'local' | 'staging' | 'production'>()
    .notNull()
    .default('staging'),
  appName: text('app_name').$type<'web' | 'admin' | 'api'>().notNull().default('api'),
  eventKind: text('event_kind').notNull(),
  routePattern: text('route_pattern'),
  httpMethod: text('http_method'),
  statusCode: integer('status_code'),
  errorCode: text('error_code'),
  featureArea: text('feature_area'),
  durationMs: integer('duration_ms'),
  appVersion: text('app_version'),
  deploymentVersion: text('deployment_version'),
  correlationId: text('correlation_id'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

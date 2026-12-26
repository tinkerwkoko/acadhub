import {
  ADMIN_PERMISSIONS,
  ADMIN_ROLE_KEYS,
  ANALYTICS_EVENT_NAMES,
  OPERATIONAL_TELEMETRY_KINDS,
  type AdminPermission,
  type AdminRoleKey,
  type AnalyticsEventName
} from '@acadhub/shared';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../auth/auth.types';

export interface VerifiedAdminAccess {
  userId: string;
  fullName: string;
  profileRole: string;
  accountStatus: string;
  isPlatformOwner: boolean;
  roles: AdminRoleKey[];
  permissions: AdminPermission[];
  scopeInstitutionIds: string[];
  scopeDepartmentIds: string[];
  scopeProgrammeIds: string[];
}

export interface AdminAuthenticatedRequest extends AuthenticatedRequest {
  adminAccess?: VerifiedAdminAccess;
}

const booleanQuerySchema = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .optional()
  .transform((v) => v === true || v === 'true' || v === '1');

export const adminWindowQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
  includeFixtures: booleanQuerySchema
});
export type AdminWindowQuery = z.infer<typeof adminWindowQuerySchema>;

export const adminFunnelQuerySchema = z.object({
  funnelId: z.string().trim().max(48).optional(),
  steps: z.string().trim().max(600).optional(),
  days: z.coerce.number().int().min(1).max(365).default(30),
  includeFixtures: booleanQuerySchema,
  institutionId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  programmeId: z.string().uuid().optional(),
  academicLevel: z.enum(['100L', '200L', '300L', '400L', '500L']).optional(),
  semester: z.enum(['first', 'second']).optional()
});
export type AdminFunnelQuery = z.infer<typeof adminFunnelQuerySchema>;

export const adminOperationsQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(90).default(7),
  eventKind: z.enum(OPERATIONAL_TELEMETRY_KINDS).optional(),
  correlationId: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50)
});
export type AdminOperationsQuery = z.infer<typeof adminOperationsQuerySchema>;

export const adminAuditLogsQuerySchema = z.object({
  action: z.string().trim().max(80).optional(),
  targetTable: z.string().trim().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0)
});
export type AdminAuditLogsQuery = z.infer<typeof adminAuditLogsQuerySchema>;

export const grantAdminRoleSchema = z
  .object({
    email: z.string().trim().email('Valid email address is required'),
    roleKey: z.enum(ADMIN_ROLE_KEYS),
    permissions: z
      .array(z.enum(ADMIN_PERMISSIONS as unknown as [AdminPermission, ...AdminPermission[]]))
      .max(ADMIN_PERMISSIONS.length)
      .optional(),
    reason: z
      .string()
      .trim()
      .min(5, 'Provide a clear reason (minimum 5 characters)')
      .max(300, 'Reason must be 300 characters or fewer')
  })
  .strict();
export type GrantAdminRoleInput = z.infer<typeof grantAdminRoleSchema>;

export const revokeAdminRoleSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(5, 'Provide a clear reason (minimum 5 characters)')
      .max(300, 'Reason must be 300 characters or fewer')
  })
  .strict();
export type RevokeAdminRoleInput = z.infer<typeof revokeAdminRoleSchema>;

export function parseFunnelStepNames(raw: string | undefined): AnalyticsEventName[] {
  if (!raw) return [];
  const valid = new Set<string>(ANALYTICS_EVENT_NAMES);
  const steps = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is AnalyticsEventName => valid.has(s));
  return steps.slice(0, 8);
}

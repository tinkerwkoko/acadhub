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

export const verifyCourseOfferingSchema = z
  .object({
    verificationStatus: z.enum(['official', 'curated', 'student_proposed']),
    sourceName: z.string().trim().max(160).optional(),
    reason: z
      .string()
      .trim()
      .min(5, 'Provide a verification reason (minimum 5 characters)')
      .max(300)
  })
  .strict();
export type VerifyCourseOfferingInput = z.infer<typeof verifyCourseOfferingSchema>;

export const resolveCourseSignalSchema = z
  .object({
    status: z.enum(['resolved', 'dismissed']),
    reason: z.string().trim().max(300).optional()
  })
  .strict();
export type ResolveCourseSignalInput = z.infer<typeof resolveCourseSignalSchema>;

export const reviewContributionSchema = z
  .object({
    decision: z.enum(['approved_published', 'rejected', 'correction_requested']),
    feedback: z.string().trim().max(500).optional()
  })
  .strict();
export type ReviewContributionInput = z.infer<typeof reviewContributionSchema>;

export const moderateReportSchema = z
  .object({
    status: z.enum(['in_review', 'resolved', 'dismissed', 'appealed']),
    enforcementAction: z
      .enum(['none', 'warning', 'content_hidden', 'content_removed', 'account_suspended'])
      .default('none'),
    notes: z.string().trim().max(500).optional()
  })
  .strict();
export type ModerateReportInput = z.infer<typeof moderateReportSchema>;

export const adminAccountsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'suspended', 'pending_deletion', 'deleted']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).default(0)
});
export type AdminAccountsQuery = z.infer<typeof adminAccountsQuerySchema>;

export const setAccountStatusSchema = z
  .object({
    status: z.enum(['active', 'suspended', 'pending_deletion']),
    reason: z
      .string()
      .trim()
      .min(5, 'Provide a clear reason (minimum 5 characters)')
      .max(300)
  })
  .strict();
export type SetAccountStatusInput = z.infer<typeof setAccountStatusSchema>;

export function parseFunnelStepNames(raw: string | undefined): AnalyticsEventName[] {
  if (!raw) return [];
  const valid = new Set<string>(ANALYTICS_EVENT_NAMES);
  const steps = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is AnalyticsEventName => valid.has(s));
  return steps.slice(0, 8);
}

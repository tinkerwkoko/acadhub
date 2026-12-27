import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { RequireAdminPermissions, RequireAdminReauth } from './admin.decorators';
import { AdminPermissionGuard } from './admin-permission.guard';
import { AdminService } from './admin.service';
import {
  adminAccountsQuerySchema,
  adminAuditLogsQuerySchema,
  adminFunnelQuerySchema,
  adminOperationsQuerySchema,
  adminWindowQuerySchema,
  grantAdminRoleSchema,
  moderateReportSchema,
  resolveCourseSignalSchema,
  reviewContributionSchema,
  revokeAdminRoleSchema,
  setAccountStatusSchema,
  verifyCourseOfferingSchema,
  type AdminAccountsQuery,
  type AdminAuditLogsQuery,
  type AdminAuthenticatedRequest,
  type AdminFunnelQuery,
  type AdminOperationsQuery,
  type AdminWindowQuery,
  type GrantAdminRoleInput,
  type ModerateReportInput,
  type ResolveCourseSignalInput,
  type ReviewContributionInput,
  type RevokeAdminRoleInput,
  type SetAccountStatusInput,
  type VerifyCourseOfferingInput
} from './admin.types';

@ApiTags('Admin & Intelligence')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, AdminPermissionGuard)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('me')
  @ApiOperation({ summary: 'Verify authenticated administrative identity, roles, and effective permissions' })
  @ApiResponse({ status: 200, description: 'Verified admin identity and permissions.' })
  @ApiResponse({ status: 403, description: 'Account does not hold administrative privileges.' })
  getMe(@Req() req: AdminAuthenticatedRequest) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.adminService.getMyAdminProfile(req.user!, req.adminAccess!, correlationId);
  }

  @Get('overview')
  @RequireAdminPermissions('analytics.read')
  @ApiOperation({ summary: 'Platform overview metrics, activity counts, operational snapshot, and daily trend' })
  getOverview(
    @Req() req: AdminAuthenticatedRequest,
    @Query(new ZodValidationPipe(adminWindowQuerySchema)) query: AdminWindowQuery
  ) {
    return this.adminService.getOverview(req.user!, query);
  }

  @Get('analytics/funnels')
  @RequireAdminPermissions('analytics.read')
  @ApiOperation({ summary: 'Predefined and custom ordered conversion & drop-off funnels with cohort suppression' })
  getFunnels(
    @Req() req: AdminAuthenticatedRequest,
    @Query(new ZodValidationPipe(adminFunnelQuerySchema)) query: AdminFunnelQuery
  ) {
    return this.adminService.getFunnelReport(req.user!, query);
  }

  @Get('analytics/retention')
  @RequireAdminPermissions('analytics.read')
  @ApiOperation({ summary: 'Cohort retention (D1/D7/D30), feature adoption, and evidence-backed product insights' })
  getRetention(
    @Req() req: AdminAuthenticatedRequest,
    @Query(new ZodValidationPipe(adminWindowQuerySchema)) query: AdminWindowQuery
  ) {
    return this.adminService.getRetentionAndInsights(req.user!, query);
  }

  @Get('analytics/features')
  @RequireAdminPermissions('analytics.read')
  @ApiOperation({ summary: 'Feature-level product analytics across catalogue, materials, notes, quizzes, timer, pods, and matching' })
  getFeatureAnalytics(
    @Req() req: AdminAuthenticatedRequest,
    @Query(new ZodValidationPipe(adminWindowQuerySchema)) query: AdminWindowQuery
  ) {
    return this.adminService.getFeatureAnalytics(req.user!, query);
  }

  @Get('operations')
  @RequireAdminPermissions('operations.read')
  @ApiOperation({ summary: 'Operational telemetry: API latency, failure rates, rate limits, and sanitized runtime errors' })
  getOperations(
    @Req() req: AdminAuthenticatedRequest,
    @Query(new ZodValidationPipe(adminOperationsQuerySchema)) query: AdminOperationsQuery
  ) {
    return this.adminService.getOperationalTelemetry(req.user!, query);
  }

  @Get('audit-logs')
  @RequireAdminPermissions('audit.read')
  @ApiOperation({ summary: 'Read-only explorer of immutable administrative audit logs' })
  listAuditLogs(
    @Req() req: AdminAuthenticatedRequest,
    @Query(new ZodValidationPipe(adminAuditLogsQuerySchema)) query: AdminAuditLogsQuery
  ) {
    return this.adminService.listAuditLogs(req.user!, query);
  }

  @Get('roles')
  @RequireAdminPermissions('roles.manage')
  @ApiOperation({ summary: 'List active and historical administrative role assignments' })
  listRoles(@Req() req: AdminAuthenticatedRequest) {
    return this.adminService.listRoleAssignments(req.user!);
  }

  @Post('roles')
  @RequireAdminPermissions('roles.manage')
  @RequireAdminReauth()
  @ApiOperation({ summary: 'Grant or update an administrative role assignment (requires confirmation & audited)' })
  grantRole(
    @Req() req: AdminAuthenticatedRequest,
    @Body(new ZodValidationPipe(grantAdminRoleSchema)) body: GrantAdminRoleInput
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.adminService.grantRole(req.user!, body, correlationId);
  }

  @Delete('roles/:id')
  @RequireAdminPermissions('roles.manage')
  @RequireAdminReauth()
  @ApiOperation({ summary: 'Revoke an administrative role assignment (requires confirmation & audited)' })
  revokeRole(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) assignmentId: string,
    @Body(new ZodValidationPipe(revokeAdminRoleSchema)) body: RevokeAdminRoleInput
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.adminService.revokeRole(req.user!, assignmentId, body, correlationId);
  }

  // --- Module 7 Slice 2 ---

  @Get('catalogue')
  @RequireAdminPermissions('catalogue.read')
  @ApiOperation({ summary: 'Catalogue quality overview: institutions, offerings, confirmation counts, and discrepancy signals' })
  getCatalogue(@Req() req: AdminAuthenticatedRequest) {
    return this.adminService.getCatalogueOverview(req.user!);
  }

  @Patch('catalogue/offerings/:id/verify')
  @RequireAdminPermissions('catalogue.verify')
  @RequireAdminReauth()
  @ApiOperation({ summary: 'Verify or reconcile course offering provenance (audited & preserves session history)' })
  verifyOffering(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) offeringId: string,
    @Body(new ZodValidationPipe(verifyCourseOfferingSchema)) body: VerifyCourseOfferingInput
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.adminService.verifyCourseOffering(req.user!, offeringId, body, correlationId);
  }

  @Patch('catalogue/signals/:id')
  @RequireAdminPermissions('catalogue.propose_review')
  @ApiOperation({ summary: 'Resolve or dismiss a student-reported course discrepancy signal (audited)' })
  resolveSignal(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) signalId: string,
    @Body(new ZodValidationPipe(resolveCourseSignalSchema)) body: ResolveCourseSignalInput
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.adminService.resolveCourseSignal(req.user!, signalId, body, correlationId);
  }

  @Get('moderation')
  @RequireAdminPermissions('moderation.read')
  @ApiOperation({ summary: 'Moderation queue: material contributions, content reports, and material reports' })
  getModerationQueue(@Req() req: AdminAuthenticatedRequest) {
    return this.adminService.getModerationQueue(req.user!);
  }

  @Patch('moderation/contributions/:id')
  @RequireAdminPermissions('contributions.review')
  @ApiOperation({ summary: 'Approve, reject, or request corrections for a student material contribution (audited)' })
  reviewContribution(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) contributionId: string,
    @Body(new ZodValidationPipe(reviewContributionSchema)) body: ReviewContributionInput
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.adminService.reviewContribution(req.user!, contributionId, body, correlationId);
  }

  @Patch('moderation/reports/:id')
  @RequireAdminPermissions('moderation.act')
  @ApiOperation({ summary: 'Update status and enforcement action for a content report (audited)' })
  moderateReport(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) reportId: string,
    @Body(new ZodValidationPipe(moderateReportSchema)) body: ModerateReportInput
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.adminService.moderateReport(req.user!, reportId, body, correlationId);
  }

  @Get('accounts')
  @RequireAdminPermissions('accounts.read')
  @ApiOperation({ summary: 'Search student accounts and onboarding/lifecycle status (separate from analytics.read)' })
  searchAccounts(
    @Req() req: AdminAuthenticatedRequest,
    @Query(new ZodValidationPipe(adminAccountsQuerySchema)) query: AdminAccountsQuery
  ) {
    return this.adminService.searchAccounts(req.user!, query);
  }

  @Patch('accounts/:id/status')
  @RequireAdminPermissions('accounts.manage')
  @RequireAdminReauth()
  @ApiOperation({ summary: 'Suspend, reinstate, or mark an account pending deletion (requires confirmation & audited)' })
  setAccountStatus(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) targetUserId: string,
    @Body(new ZodValidationPipe(setAccountStatusSchema)) body: SetAccountStatusInput
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.adminService.setAccountStatus(req.user!, targetUserId, body, correlationId);
  }

  @Get('billing')
  @RequireAdminPermissions('subscriptions.read')
  @ApiOperation({ summary: 'Post-pilot provider-neutral subscription plans, reward definitions, and ledger foundation' })
  getBillingFoundation(@Req() req: AdminAuthenticatedRequest) {
    return this.adminService.getBillingFoundation(req.user!);
  }
}

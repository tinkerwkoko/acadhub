import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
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
  adminAuditLogsQuerySchema,
  adminFunnelQuerySchema,
  adminOperationsQuerySchema,
  adminWindowQuerySchema,
  grantAdminRoleSchema,
  revokeAdminRoleSchema,
  type AdminAuditLogsQuery,
  type AdminAuthenticatedRequest,
  type AdminFunnelQuery,
  type AdminOperationsQuery,
  type AdminWindowQuery,
  type GrantAdminRoleInput,
  type RevokeAdminRoleInput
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
}

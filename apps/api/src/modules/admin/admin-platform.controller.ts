import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { RequireAdminPermissions, RequireAdminReauth } from './admin.decorators';
import { AdminPermissionGuard } from './admin-permission.guard';
import type { AdminAuthenticatedRequest } from './admin.types';
import { AdminPlatformService } from './admin-platform.service';

const testFlagSchema = z.object({
  isTestAccount: z.boolean(),
  reason: z.string().trim().min(5).max(300)
});

const createCalendarEventSchema = z.object({
  academicSession: z.string().trim().min(4).max(40),
  semester: z.string().trim().max(40).optional().nullable(),
  eventType: z.enum([
    'semester_start',
    'semester_end',
    'registration_deadline',
    'lecture_period',
    'exam_period',
    'break',
    'academic_deadline',
    'other'
  ]),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(600).optional().nullable(),
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  status: z.enum(['draft', 'published', 'archived']).default('draft'),
  sourceNote: z.string().trim().max(240).optional().nullable()
});

const statusSchema = z.object({ status: z.enum(['draft', 'published', 'archived']) });

const podStatusSchema = z.object({
  status: z.enum(['active', 'archived', 'closed']),
  reason: z.string().trim().min(5).max(300)
});

const campaignSchema = z.object({
  campaignCode: z.string().trim().min(3).max(60),
  name: z.string().trim().min(3).max(120),
  channel: z.string().trim().min(2).max(60),
  utmSource: z.string().trim().max(80).optional().nullable(),
  utmMedium: z.string().trim().max(80).optional().nullable(),
  utmCampaign: z.string().trim().max(120).optional().nullable()
});

const alertStatusSchema = z.object({
  status: z.enum(['acknowledged', 'resolved']),
  notes: z.string().trim().max(400).optional().nullable()
});

const createTicketSchema = z.object({
  category: z.enum(['account', 'catalogue', 'materials', 'quizzes', 'pods', 'matching', 'billing', 'bug', 'privacy', 'other']),
  subject: z.string().trim().min(4).max(160),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  body: z.string().trim().min(5).max(2000),
  targetUserId: z.string().uuid().optional().nullable()
});

const ticketMessageSchema = z.object({
  body: z.string().trim().min(1).max(2000),
  isInternal: z.boolean().default(false)
});

const createAnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(160),
  body: z.string().trim().min(5).max(2000),
  targetScope: z.enum(['platform', 'institution', 'programme', 'course', 'level']).default('platform'),
  severity: z.enum(['info', 'warning', 'important']).default('info'),
  status: z.enum(['draft', 'scheduled', 'published', 'expired', 'archived']).default('draft')
});

const updateSettingSchema = z.object({
  valueJson: z.unknown(),
  reason: z.string().trim().min(5).max(400)
});

const updatePrivacySchema = z.object({
  status: z.enum(['received', 'in_progress', 'completed', 'rejected']),
  resolutionNotes: z.string().trim().max(600).optional().nullable()
});

@ApiTags('Admin Platform Intelligence')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, AdminPermissionGuard)
@Controller('admin')
export class AdminPlatformController {
  constructor(private readonly platformService: AdminPlatformService) {}

  @Get('metrics/dictionary')
  @RequireAdminPermissions('analytics.read')
  @ApiOperation({ summary: 'Central Metric Dictionary with formulas, data sources, units, and exclusions' })
  getMetricsDictionary() {
    return this.platformService.getMetricDictionary();
  }

  @Get('users')
  @RequireAdminPermissions('accounts.read')
  @ApiOperation({ summary: 'Filterable, paginated student directory' })
  listUsers(
    @Req() req: AdminAuthenticatedRequest,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('isTest') isTest?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string
  ) {
    return this.platformService.listUsers(req.user!, {
      search,
      status,
      isTest,
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined
    });
  }

  @Get('users/:id')
  @RequireAdminPermissions('accounts.read')
  @ApiOperation({ summary: 'Student 360 profile & activity timeline (zero private notes/chat bodies)' })
  getStudent360(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) userId: string
  ) {
    return this.platformService.getStudentProfile360(req.user!, userId);
  }

  @Patch('users/:id/test-flag')
  @RequireAdminPermissions('accounts.manage')
  @RequireAdminReauth()
  @ApiOperation({ summary: 'Tag or untag a student account as a test/fixture account (audited)' })
  setUserTestFlag(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) userId: string,
    @Body(new ZodValidationPipe(testFlagSchema)) body: z.infer<typeof testFlagSchema>
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.platformService.setUserTestAccountFlag(
      req.user!,
      userId,
      body.isTestAccount,
      body.reason,
      correlationId
    );
  }

  @Get('calendar')
  @RequireAdminPermissions('catalogue.read')
  listCalendar(@Req() req: AdminAuthenticatedRequest) {
    return this.platformService.listCalendarEvents(req.user!);
  }

  @Post('calendar')
  @RequireAdminPermissions('calendar.manage')
  createCalendarEvent(
    @Req() req: AdminAuthenticatedRequest,
    @Body(new ZodValidationPipe(createCalendarEventSchema)) body: z.infer<typeof createCalendarEventSchema>
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.platformService.createCalendarEvent(req.user!, body, correlationId);
  }

  @Patch('calendar/:id/status')
  @RequireAdminPermissions('calendar.manage')
  updateCalendarStatus(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) eventId: string,
    @Body(new ZodValidationPipe(statusSchema)) body: z.infer<typeof statusSchema>
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.platformService.updateCalendarEventStatus(req.user!, eventId, body.status, correlationId);
  }

  @Get('pods')
  @RequireAdminPermissions('pods.read')
  listPods(@Req() req: AdminAuthenticatedRequest) {
    return this.platformService.listPods(req.user!);
  }

  @Patch('pods/:id/status')
  @RequireAdminPermissions('pods.manage')
  @RequireAdminReauth()
  setPodStatus(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) podId: string,
    @Body(new ZodValidationPipe(podStatusSchema)) body: z.infer<typeof podStatusSchema>
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.platformService.setPodStatus(req.user!, podId, body.status, body.reason, correlationId);
  }

  @Get('learning/overview')
  @RequireAdminPermissions('analytics.read')
  getLearningOverview(@Req() req: AdminAuthenticatedRequest) {
    return this.platformService.getLearningOverview(req.user!);
  }

  @Get('quizzes/:id/questions')
  @RequireAdminPermissions('quizzes.manage')
  listQuizQuestions(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) quizId: string
  ) {
    return this.platformService.listQuizQuestions(req.user!, quizId);
  }

  @Patch('quizzes/:id/status')
  @RequireAdminPermissions('quizzes.manage')
  setQuizPublished(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) quizId: string,
    @Body(new ZodValidationPipe(z.object({ isPublished: z.boolean() }))) body: { isPublished: boolean }
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.platformService.setQuizPublished(req.user!, quizId, body.isPublished, correlationId);
  }

  @Patch('quizzes/questions/:questionId/visibility')
  @RequireAdminPermissions('quizzes.manage')
  setQuizQuestionHidden(
    @Req() req: AdminAuthenticatedRequest,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body(new ZodValidationPipe(z.object({ isHidden: z.boolean() }))) body: { isHidden: boolean }
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.platformService.setQuizQuestionHidden(req.user!, questionId, body.isHidden, correlationId);
  }

  @Get('matching/overview')
  @RequireAdminPermissions('matching.read')
  getMatchingOverview(@Req() req: AdminAuthenticatedRequest) {
    return this.platformService.getMatchingOverview(req.user!);
  }

  @Get('growth/overview')
  @RequireAdminPermissions('analytics.read')
  getGrowthOverview(@Req() req: AdminAuthenticatedRequest) {
    return this.platformService.getGrowthOverview(req.user!);
  }

  @Post('growth/campaigns')
  @RequireAdminPermissions('system.config')
  createCampaign(
    @Req() req: AdminAuthenticatedRequest,
    @Body(new ZodValidationPipe(campaignSchema)) body: z.infer<typeof campaignSchema>
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.platformService.createCampaign(req.user!, body, correlationId);
  }

  @Get('infrastructure')
  @RequireAdminPermissions('infrastructure.read')
  getInfrastructure(@Req() req: AdminAuthenticatedRequest) {
    return this.platformService.getInfrastructureOverview(req.user!);
  }

  @Post('infrastructure/collect')
  @RequireAdminPermissions('infrastructure.read')
  collectInfrastructure(@Req() req: AdminAuthenticatedRequest) {
    return this.platformService.collectInfrastructureSnapshot(req.user!);
  }

  @Patch('alerts/:id')
  @RequireAdminPermissions('infrastructure.read')
  updateAlert(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) alertId: string,
    @Body(new ZodValidationPipe(alertStatusSchema)) body: z.infer<typeof alertStatusSchema>
  ) {
    return this.platformService.updateAlertStatus(req.user!, alertId, body.status, body.notes);
  }

  @Get('support/tickets')
  @RequireAdminPermissions('support.read')
  listTickets(@Req() req: AdminAuthenticatedRequest) {
    return this.platformService.listSupportTickets(req.user!);
  }

  @Post('support/tickets')
  @RequireAdminPermissions('support.manage')
  createTicket(
    @Req() req: AdminAuthenticatedRequest,
    @Body(new ZodValidationPipe(createTicketSchema)) body: z.infer<typeof createTicketSchema>
  ) {
    return this.platformService.createSupportTicket(req.user!, body);
  }

  @Get('support/tickets/:id')
  @RequireAdminPermissions('support.read')
  getTicketDetail(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) ticketId: string
  ) {
    return this.platformService.getSupportTicketDetail(req.user!, ticketId);
  }

  @Patch('support/tickets/:id/status')
  @RequireAdminPermissions('support.manage')
  updateTicketStatus(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) ticketId: string,
    @Body(
      new ZodValidationPipe(
        z.object({ status: z.enum(['open', 'in_progress', 'waiting_student', 'resolved', 'closed']) })
      )
    )
    body: { status: string }
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.platformService.updateSupportTicketStatus(req.user!, ticketId, body.status, correlationId);
  }

  @Post('support/tickets/:id/messages')
  @RequireAdminPermissions('support.manage')
  addTicketMessage(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) ticketId: string,
    @Body(new ZodValidationPipe(ticketMessageSchema)) body: z.infer<typeof ticketMessageSchema>
  ) {
    return this.platformService.addTicketMessage(req.user!, ticketId, body.body, body.isInternal);
  }

  @Get('announcements')
  @RequireAdminPermissions('announcements.manage')
  listAnnouncements(@Req() req: AdminAuthenticatedRequest) {
    return this.platformService.listAnnouncements(req.user!);
  }

  @Post('announcements')
  @RequireAdminPermissions('announcements.manage')
  createAnnouncement(
    @Req() req: AdminAuthenticatedRequest,
    @Body(new ZodValidationPipe(createAnnouncementSchema)) body: z.infer<typeof createAnnouncementSchema>
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.platformService.createAnnouncement(req.user!, body, correlationId);
  }

  @Patch('announcements/:id/status')
  @RequireAdminPermissions('announcements.manage')
  updateAnnouncementStatus(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) announcementId: string,
    @Body(
      new ZodValidationPipe(
        z.object({ status: z.enum(['draft', 'scheduled', 'published', 'expired', 'archived']) })
      )
    )
    body: { status: string }
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.platformService.updateAnnouncementStatus(
      req.user!,
      announcementId,
      body.status,
      correlationId
    );
  }

  @Get('notifications')
  @RequireAdminPermissions('notifications.manage')
  listNotifications(@Req() req: AdminAuthenticatedRequest) {
    return this.platformService.listNotificationsOverview(req.user!);
  }

  @Get('files')
  @RequireAdminPermissions('files.read')
  listFiles(@Req() req: AdminAuthenticatedRequest) {
    return this.platformService.listUnifiedFiles(req.user!);
  }

  @Get('settings')
  @RequireAdminPermissions('system.config')
  listSettings(@Req() req: AdminAuthenticatedRequest) {
    return this.platformService.listSettings(req.user!);
  }

  @Patch('settings/:key')
  @RequireAdminPermissions('system.config')
  @RequireAdminReauth()
  updateSetting(
    @Req() req: AdminAuthenticatedRequest,
    @Param('key') settingKey: string,
    @Body(new ZodValidationPipe(updateSettingSchema)) body: z.infer<typeof updateSettingSchema>
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.platformService.updateSetting(
      req.user!,
      settingKey,
      body.valueJson,
      body.reason,
      correlationId
    );
  }

  @Get('privacy/requests')
  @RequireAdminPermissions('privacy.manage')
  listPrivacyRequests(@Req() req: AdminAuthenticatedRequest) {
    return this.platformService.listPrivacyRequests(req.user!);
  }

  @Patch('privacy/requests/:id')
  @RequireAdminPermissions('privacy.manage')
  @RequireAdminReauth()
  updatePrivacyRequest(
    @Req() req: AdminAuthenticatedRequest,
    @Param('id', ParseUUIDPipe) requestId: string,
    @Body(new ZodValidationPipe(updatePrivacySchema)) body: z.infer<typeof updatePrivacySchema>
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.platformService.updatePrivacyRequest(
      req.user!,
      requestId,
      body.status,
      body.resolutionNotes,
      correlationId
    );
  }

  @Get('exports/:dataset')
  @RequireAdminPermissions('exports.create')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async exportCsv(
    @Req() req: AdminAuthenticatedRequest,
    @Param('dataset') dataset: string,
    @Res({ passthrough: true }) reply: FastifyReply
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    const { filename, csv } = await this.platformService.exportDatasetCsv(
      req.user!,
      dataset,
      correlationId
    );
    reply.header('Content-Disposition', `attachment; filename="${filename}"`);
    return csv;
  }
}

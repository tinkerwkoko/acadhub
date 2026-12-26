import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { DatabaseService } from '../../database/database.service';
import { AnalyticsService } from '../analytics/analytics.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';

const createReportSchema = z.object({
  targetType: z.enum([
    'pod_message',
    'partner_message',
    'pod_material',
    'course_material',
    'student_contribution',
    'quiz_question',
    'other'
  ]),
  targetId: z.string().trim().min(1).max(160),
  reason: z.string().trim().min(3).max(160),
  details: z.string().trim().max(1000).optional().nullable(),
  severity: z.enum(['low', 'medium', 'high', 'critical']).default('medium')
});

@ApiTags('Reports & Contributions')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly analyticsService: AnalyticsService
  ) {}

  @Post()
  @ApiOperation({ summary: 'Submit a content moderation report as an authenticated student' })
  async createReport(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: FastifyRequest,
    @Body(new ZodValidationPipe(createReportSchema)) body: z.infer<typeof createReportSchema>
  ) {
    const created = await this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        insert into public.content_reports (
          reporter_id,
          target_type,
          target_id,
          reason,
          details,
          severity,
          status,
          enforcement_action
        )
        values (
          ${user.id}::uuid,
          ${body.targetType}::text,
          ${body.targetId}::text,
          ${body.reason}::text,
          ${body.details ?? null}::text,
          ${body.severity}::text,
          'received',
          'none'
        )
        returning id, target_type, status, severity, created_at
      `);
      return res.rows[0] as Record<string, unknown>;
    });

    await this.analyticsService.trackServerEvent(user, {
      eventName: 'content_reported',
      properties: { targetType: body.targetType, severity: body.severity },
      correlationId: typeof req.id === 'string' ? req.id : null
    });

    return created;
  }

  @Get('mine')
  @ApiOperation({ summary: 'List content reports filed by the authenticated student' })
  async listMyReports(@CurrentUser() user: AuthenticatedUser) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        select id, target_type, target_id, reason, status, severity, created_at, resolved_at
        from public.content_reports
        where reporter_id = ${user.id}::uuid
        order by created_at desc
        limit 50
      `);
      return { reports: res.rows };
    });
  }
}

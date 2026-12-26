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

const createContributionSchema = z.object({
  canonicalCourseId: z.string().uuid(),
  courseOfferingId: z.string().uuid().optional().nullable(),
  topicId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(3).max(200),
  kind: z.enum(['past_question', 'lecture_note', 'handout', 'media']),
  academicSession: z.string().trim().max(40).optional().nullable(),
  sourceDescription: z.string().trim().max(400).optional().nullable(),
  r2QuarantineKey: z.string().trim().min(5).max(300),
  mimeType: z.string().trim().min(3).max(120),
  fileSizeBytes: z.number().int().positive().max(52_428_800),
  fileSha256: z.string().trim().min(32).max(128)
});

@ApiTags('Reports & Contributions')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('library/contributions')
export class ContributionsController {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly analyticsService: AnalyticsService
  ) {}

  @Post()
  @ApiOperation({ summary: 'Submit a material contribution into quarantine review queue' })
  async submitContribution(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: FastifyRequest,
    @Body(new ZodValidationPipe(createContributionSchema))
    body: z.infer<typeof createContributionSchema>
  ) {
    const created = await this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        insert into public.material_contributions (
          submitted_by,
          canonical_course_id,
          course_offering_id,
          topic_id,
          title,
          kind,
          academic_session,
          source_description,
          r2_quarantine_key,
          mime_type,
          file_size_bytes,
          file_sha256,
          status,
          quarantine_status,
          cleanup_status
        )
        values (
          ${user.id}::uuid,
          ${body.canonicalCourseId}::uuid,
          ${body.courseOfferingId ? sql`${body.courseOfferingId}::uuid` : sql`null`},
          ${body.topicId ? sql`${body.topicId}::uuid` : sql`null`},
          ${body.title}::text,
          ${body.kind}::public.material_kind,
          ${body.academicSession ?? null}::text,
          ${body.sourceDescription ?? null}::text,
          ${body.r2QuarantineKey}::text,
          ${body.mimeType}::text,
          ${body.fileSizeBytes}::bigint,
          ${body.fileSha256}::text,
          'pending_review',
          'quarantined',
          'pending'
        )
        returning id, title, kind::text as kind, status, quarantine_status, created_at
      `);
      return res.rows[0] as Record<string, unknown>;
    });

    await this.analyticsService.trackServerEvent(user, {
      eventName: 'material_contribution_submitted',
      properties: { kind: body.kind, mimeType: body.mimeType },
      correlationId: typeof req.id === 'string' ? req.id : null
    });

    return created;
  }

  @Get('mine')
  @ApiOperation({ summary: 'List the authenticated student own material contributions and review feedback' })
  async listMyContributions(@CurrentUser() user: AuthenticatedUser) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        select id, canonical_course_id, title, kind::text as kind, academic_session,
               status, quarantine_status, review_feedback, reviewed_at, created_at
        from public.material_contributions
        where submitted_by = ${user.id}::uuid
        order by created_at desc
        limit 50
      `);
      return { contributions: res.rows };
    });
  }
}

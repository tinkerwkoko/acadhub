import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  analyticsBatchInputSchema,
  operationalTelemetryInputSchema,
  type AnalyticsBatchInput,
  type OperationalTelemetryInput
} from '@acadhub/shared';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import type { AuthenticatedUser } from '../auth/auth.types';
import { SupabaseJwtService } from '../auth/supabase-jwt.service';
import { AnalyticsService } from './analytics.service';

const visitorEventInputSchema = z.object({
  eventId: z.string().uuid(),
  visitorSessionId: z.string().trim().min(4).max(120),
  eventName: z.enum([
    'page_view',
    'landing_view',
    'cta_click',
    'signup_page_view',
    'login_page_view',
    'exit'
  ]),
  path: z.string().trim().min(1).max(240),
  referrerDomain: z.string().trim().max(120).optional().nullable(),
  utmSource: z.string().trim().max(80).optional().nullable(),
  utmMedium: z.string().trim().max(80).optional().nullable(),
  utmCampaign: z.string().trim().max(120).optional().nullable(),
  utmTerm: z.string().trim().max(80).optional().nullable(),
  utmContent: z.string().trim().max(80).optional().nullable(),
  deviceCategory: z.enum(['desktop', 'mobile', 'tablet', 'unknown']).optional().nullable(),
  browserFamily: z.string().trim().max(40).optional().nullable(),
  osFamily: z.string().trim().max(40).optional().nullable(),
  countryCode: z.string().trim().max(8).optional().nullable()
});

@ApiTags('Analytics & Telemetry')
@Controller('analytics')
export class AnalyticsController {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly supabaseJwtService: SupabaseJwtService
  ) {}

  @Post('events')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Ingest allowlisted first-party product analytics events (authenticated or pre-auth)'
  })
  @ApiResponse({ status: 202, description: 'Batch processed idempotently.' })
  async ingestEvents(
    @Req() req: FastifyRequest,
    @Body(new ZodValidationPipe(analyticsBatchInputSchema)) body: AnalyticsBatchInput
  ): Promise<{ accepted: number; skipped: number }> {
    let user: AuthenticatedUser | null = null;
    if (req.headers.authorization) {
      try {
        user = await this.supabaseJwtService.verifyAuthorizationHeader(req.headers.authorization);
      } catch {
        // Fall back to anonymous pre-auth ingestion if token expired during logout/session edge
        user = null;
      }
    }
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.analyticsService.ingestClientBatch(user, body, correlationId);
  }

  @Post('telemetry')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Ingest sanitized client operational telemetry (frontend runtime / upload / offline errors)'
  })
  @ApiResponse({ status: 202, description: 'Operational telemetry accepted.' })
  async ingestTelemetry(
    @Req() req: FastifyRequest,
    @Body(new ZodValidationPipe(operationalTelemetryInputSchema)) body: OperationalTelemetryInput
  ): Promise<{ recorded: boolean }> {
    const correlationId = body.correlationId ?? (typeof req.id === 'string' ? req.id : null);
    await this.analyticsService.recordOperationalTelemetry({
      ...body,
      correlationId
    });
    return { recorded: true };
  }

  @Post('visitors')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Ingest privacy-safe public website visitor analytics event (no IP or fingerprinting)'
  })
  @ApiResponse({ status: 202, description: 'Visitor event accepted.' })
  async ingestVisitor(
    @Body(new ZodValidationPipe(visitorEventInputSchema)) body: z.infer<typeof visitorEventInputSchema>
  ): Promise<{ recorded: boolean }> {
    return this.analyticsService.ingestVisitorEvent(body);
  }
}

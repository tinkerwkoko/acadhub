import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ANALYTICS_EVENT_TAXONOMY,
  ANALYTICS_SCHEMA_VERSION,
  sanitizeAnalyticsProperties,
  type AnalyticsApp,
  type AnalyticsBatchInput,
  type AnalyticsEnvironment,
  type AnalyticsEventName,
  type AnalyticsFeatureArea,
  type OperationalTelemetryInput
} from '@acadhub/shared';
import { sql } from 'drizzle-orm';
import { API_ENV_CONFIG, type ApiEnvConfig } from '../../config/env';
import { DatabaseService } from '../../database/database.service';
import type { AuthenticatedUser } from '../auth/auth.types';

export function resolveAnalyticsEnvironment(config: ApiEnvConfig): AnalyticsEnvironment {
  const explicit = (process.env.ACADHUB_ENV ?? process.env.APP_ENV ?? '').trim().toLowerCase();
  if (explicit === 'production' || explicit === 'staging' || explicit === 'local') {
    return explicit;
  }
  if (config.supabaseUrl.includes('lqxesyrmsezglgfmjjoi')) {
    return 'staging';
  }
  if (config.nodeEnv === 'development' || config.nodeEnv === 'test') {
    return 'local';
  }
  return 'staging';
}

export interface ServerTrackEventInput {
  eventName: AnalyticsEventName;
  eventId?: string;
  sessionId?: string | null;
  appName?: AnalyticsApp;
  properties?: Record<string, unknown>;
  correlationId?: string | null;
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);
  private readonly environment: AnalyticsEnvironment;
  private readonly isTestEnv: boolean;
  private readonly deploymentVersion: string | null;

  constructor(
    private readonly databaseService: DatabaseService,
    @Inject(API_ENV_CONFIG) config: ApiEnvConfig
  ) {
    this.environment = resolveAnalyticsEnvironment(config);
    this.isTestEnv = config.nodeEnv === 'test';
    this.deploymentVersion =
      (process.env.RENDER_GIT_COMMIT ?? process.env.GIT_SHA ?? '').trim().slice(0, 12) || null;
  }

  getEnvironment(): AnalyticsEnvironment {
    return this.environment;
  }

  async ingestClientBatch(
    user: AuthenticatedUser | null,
    input: AnalyticsBatchInput,
    correlationId?: string | null
  ): Promise<{ accepted: number; skipped: number }> {
    let accepted = 0;
    let skipped = 0;

    const runInTx = async (
      exec: (fn: Parameters<DatabaseService['withAnonymousRpcContext']>[0]) => Promise<unknown>
    ) => {
      await exec(async (tx) => {
        for (const ev of input.events) {
          const def = ANALYTICS_EVENT_TAXONOMY[ev.eventName];
          const cleanProps = sanitizeAnalyticsProperties(ev.properties);
          const createdAt = ev.timestamp ? new Date(ev.timestamp) : new Date();
          const res = await tx.execute(sql`
            select public.ingest_analytics_event(
              ${ev.eventId}::uuid,
              ${ev.eventName}::text,
              ${ev.schemaVersion ?? ANALYTICS_SCHEMA_VERSION}::integer,
              ${ev.anonymousId ?? null}::text,
              ${ev.sessionId ?? null}::text,
              ${this.environment}::text,
              ${ev.appName ?? 'web'}::text,
              'client'::text,
              ${def.featureArea}::text,
              ${JSON.stringify(cleanProps)}::jsonb,
              ${correlationId ?? null}::text,
              ${createdAt.toISOString()}::timestamptz
            ) as stored
          `);
          const stored = Boolean((res.rows[0] as { stored?: unknown } | undefined)?.stored);
          if (stored) accepted += 1;
          else skipped += 1;
        }
      });
    };

    try {
      if (user) {
        await runInTx((fn) => this.databaseService.withUserContext(user, fn));
      } else {
        await runInTx((fn) => this.databaseService.withAnonymousRpcContext(fn));
      }
    } catch {
      // Analytics failures must never break normal student application workflows.
      this.logger.warn('Analytics batch ingestion skipped due to transient database error.');
      return { accepted, skipped: input.events.length - accepted };
    }

    return { accepted, skipped };
  }

  /**
   * Privacy-safe website visitor event ingestion (separate from authenticated
   * student analytics_events; stores zero IP addresses or fingerprinting data).
   */
  async ingestVisitorEvent(input: {
    eventId: string;
    visitorSessionId: string;
    eventName: string;
    path: string;
    referrerDomain?: string | null;
    utmSource?: string | null;
    utmMedium?: string | null;
    utmCampaign?: string | null;
    utmTerm?: string | null;
    utmContent?: string | null;
    deviceCategory?: string | null;
    browserFamily?: string | null;
    osFamily?: string | null;
    countryCode?: string | null;
  }): Promise<{ recorded: boolean }> {
    try {
      const res = await this.databaseService.withAnonymousRpcContext(async (tx) => {
        return tx.execute(sql`
          select public.ingest_visitor_event(
            ${input.eventId}::uuid,
            ${input.visitorSessionId}::text,
            ${input.eventName}::text,
            ${input.path}::text,
            ${input.referrerDomain ?? null}::text,
            ${input.utmSource ?? null}::text,
            ${input.utmMedium ?? null}::text,
            ${input.utmCampaign ?? null}::text,
            ${input.utmTerm ?? null}::text,
            ${input.utmContent ?? null}::text,
            ${input.deviceCategory ?? 'unknown'}::text,
            ${input.browserFamily ?? null}::text,
            ${input.osFamily ?? null}::text,
            ${input.countryCode ?? null}::text,
            ${this.environment}::text
          ) as stored
        `);
      });
      return { recorded: Boolean((res.rows[0] as { stored?: unknown } | undefined)?.stored) };
    } catch {
      this.logger.debug('Non-fatal visitor event ingestion skipped.');
      return { recorded: false };
    }
  }

  /**
   * Authoritative server-side event capture. Never throws so domain operations
   * (onboarding, course confirmations, quizzes, matching, pods) remain resilient.
   */
  async trackServerEvent(
    user: AuthenticatedUser,
    input: ServerTrackEventInput
  ): Promise<void> {
    if (this.isTestEnv) {
      return;
    }
    try {
      const def = ANALYTICS_EVENT_TAXONOMY[input.eventName];
      const cleanProps = sanitizeAnalyticsProperties(input.properties);
      const eventId = input.eventId ?? randomUUID();

      await this.databaseService.withUserContext(user, async (tx) => {
        await tx.execute(sql`
          select public.ingest_analytics_event(
            ${eventId}::uuid,
            ${input.eventName}::text,
            ${ANALYTICS_SCHEMA_VERSION}::integer,
            null::text,
            ${input.sessionId ?? null}::text,
            ${this.environment}::text,
            ${input.appName ?? 'api'}::text,
            'server'::text,
            ${def.featureArea}::text,
            ${JSON.stringify(cleanProps)}::jsonb,
            ${input.correlationId ?? null}::text,
            now()
          )
        `);
      });
    } catch {
      this.logger.debug(`Non-fatal server analytics capture skipped for ${input.eventName}.`);
    }
  }

  /**
   * Records sanitized operational telemetry strictly separated from product analytics.
   * Never throws and never records tokens, credentials, headers, or private bodies.
   */
  async recordOperationalTelemetry(
    input: OperationalTelemetryInput & {
      httpMethod?: string | null;
      deploymentVersion?: string | null;
    }
  ): Promise<void> {
    try {
      const cleanMeta = sanitizeAnalyticsProperties(input.metadata);
      await this.databaseService.withAnonymousRpcContext(async (tx) => {
        await tx.execute(sql`
          select public.ingest_operational_telemetry(
            ${this.environment}::text,
            ${input.appName ?? 'api'}::text,
            ${input.eventKind}::text,
            ${input.routePattern ?? null}::text,
            ${input.httpMethod ?? null}::text,
            ${input.statusCode ?? null}::integer,
            ${input.errorCode ?? null}::text,
            ${(input.featureArea as AnalyticsFeatureArea | null | undefined) ?? null}::text,
            ${input.durationMs ?? null}::integer,
            ${input.appVersion ?? null}::text,
            ${input.deploymentVersion ?? this.deploymentVersion}::text,
            ${input.correlationId ?? null}::text,
            ${JSON.stringify(cleanMeta)}::jsonb
          )
        `);
      });
    } catch {
      this.logger.debug('Non-fatal operational telemetry capture skipped.');
    }
  }
}

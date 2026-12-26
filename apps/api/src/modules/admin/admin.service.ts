import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import {
  DEFAULT_ROLE_PERMISSIONS,
  MIN_ANALYTICS_COHORT_SIZE,
  PREDEFINED_FUNNELS,
  type AnalyticsEventName
} from '@acadhub/shared';
import { sql } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { AnalyticsService } from '../analytics/analytics.service';
import {
  buildTransparentProductInsights,
  computeCohortRetention,
  computeFunnelMetrics,
  type FunnelRawEvent
} from './admin-analytics.engine';
import {
  parseFunnelStepNames,
  type AdminAccountsQuery,
  type AdminAuditLogsQuery,
  type AdminFunnelQuery,
  type AdminOperationsQuery,
  type AdminWindowQuery,
  type GrantAdminRoleInput,
  type ModerateReportInput,
  type ResolveCourseSignalInput,
  type ReviewContributionInput,
  type RevokeAdminRoleInput,
  type SetAccountStatusInput,
  type VerifiedAdminAccess,
  type VerifyCourseOfferingInput
} from './admin.types';

function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string' && val) return new Date(val).toISOString();
  return new Date().toISOString();
}

function getPgErrorInfo(err: unknown): { code?: string; message: string } {
  const e = err as { code?: string; message?: string; cause?: { code?: string; message?: string } };
  return {
    code: e?.code ?? e?.cause?.code,
    message: e?.cause?.message ?? e?.message ?? ''
  };
}

@Injectable()
export class AdminService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly analyticsService: AnalyticsService
  ) {}

  async getMyAdminProfile(
    user: AuthenticatedUser,
    access: VerifiedAdminAccess,
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    // Record admin session verification event in audit_logs (non-fatal if skipped)
    try {
      await this.databaseService.withUserContext(user, async (tx) => {
        await tx.execute(sql`
          select public.write_admin_audit_log(
            'admin_session_verified',
            'profiles',
            ${user.id}::text,
            ${access.roles[0] ?? 'admin'}::text,
            ${env}::text,
            null::jsonb,
            jsonb_build_object('roles', ${JSON.stringify(access.roles)}::jsonb),
            null::text,
            'success'::text,
            ${correlationId ?? null}::text,
            '{}'::jsonb
          )
        `);
      });
    } catch {
      // Non-fatal
    }

    return {
      ...access,
      environment: env,
      minAnalyticsCohortSize: MIN_ANALYTICS_COHORT_SIZE
    };
  }

  async getOverview(user: AuthenticatedUser, query: AdminWindowQuery) {
    const env = this.analyticsService.getEnvironment();

    return this.databaseService.withUserContext(user, async (tx) => {
      // Refresh recent daily rollups incrementally (bounded to query window, max 30d refresh)
      const refreshDays = Math.min(query.days, 30);
      try {
        await tx.execute(sql`
          select public.refresh_analytics_daily_rollups(
            ((now() at time zone 'Africa/Lagos')::date - ${refreshDays}::integer)
          )
        `);
      } catch {
        // Non-fatal; fallback to current rollup rows
      }

      const snapRes = await tx.execute(sql`
        select public.admin_get_platform_snapshot(
          ${query.days}::integer,
          ${query.includeFixtures}::boolean,
          ${env}::text
        ) as snapshot
      `);
      const snapshot = (snapRes.rows[0] as { snapshot?: Record<string, unknown> } | undefined)
        ?.snapshot ?? {
        windowDays: query.days,
        environment: env,
        includeFixtures: query.includeFixtures,
        platform: {},
        activity: {},
        operations: {}
      };

      const trafficFilter = query.includeFixtures
        ? sql`traffic_class in ('real_student', 'staging_fixture')`
        : sql`traffic_class = 'real_student'`;

      const trendRes = await tx.execute(sql`
        select
          rollup_date_wat::text as date,
          sum(event_count)::integer as total_events,
          max(unique_actors)::integer as peak_unique_actors
        from public.analytics_daily_rollups
        where environment = ${env}
          and ${trafficFilter}
          and rollup_date_wat >= ((now() at time zone 'Africa/Lagos')::date - ${Math.min(query.days, 30)}::integer)
        group by rollup_date_wat
        order by rollup_date_wat asc
      `);

      const dbReadiness = await this.databaseService.checkReadiness();

      return {
        ...snapshot,
        health: {
          apiStatus: 'ok',
          databaseStatus: dbReadiness.status,
          databaseLatencyMs: dbReadiness.latencyMs
        },
        dailyTrend: (trendRes.rows as Array<Record<string, unknown>>).map((r) => ({
          date: String(r.date),
          totalEvents: Number(r.total_events ?? 0),
          activeActors: Number(r.peak_unique_actors ?? 0)
        }))
      };
    });
  }

  async getFunnelReport(user: AuthenticatedUser, query: AdminFunnelQuery) {
    const env = this.analyticsService.getEnvironment();
    const customSteps = parseFunnelStepNames(query.steps);
    const predefined =
      PREDEFINED_FUNNELS.find((f) => f.id === query.funnelId) ?? PREDEFINED_FUNNELS[1]!;

    const steps: readonly AnalyticsEventName[] =
      customSteps.length >= 2 ? customSteps : predefined.steps;
    const funnelName = customSteps.length >= 2 ? 'Custom Funnel' : predefined.name;
    const funnelDescription =
      customSteps.length >= 2
        ? 'Administrator-selected ordered event progression.'
        : predefined.description;

    const hasCohortFilter = Boolean(
      query.institutionId ||
        query.departmentId ||
        query.programmeId ||
        query.academicLevel ||
        query.semester
    );

    const rows = await this.databaseService.withUserContext(user, async (tx) => {
      const trafficFilter = query.includeFixtures
        ? sql`ae.traffic_class in ('real_student', 'staging_fixture')`
        : sql`ae.traffic_class = 'real_student'`;

      const instFilter = query.institutionId
        ? sql`and ae.institution_id = ${query.institutionId}::uuid`
        : sql``;
      const deptFilter = query.departmentId
        ? sql`and ae.department_id = ${query.departmentId}::uuid`
        : sql``;
      const progFilter = query.programmeId
        ? sql`and ae.programme_id = ${query.programmeId}::uuid`
        : sql``;
      const lvlFilter = query.academicLevel
        ? sql`and ae.academic_level = ${query.academicLevel}`
        : sql``;
      const semFilter = query.semester ? sql`and ae.semester = ${query.semester}` : sql``;

      const arrayLiteral = `{${steps.join(',')}}`;

      const res = await tx.execute(sql`
        select
          coalesce(ae.user_id::text, ae.anonymous_id) as actor_key,
          ae.event_name,
          extract(epoch from ae.created_at) * 1000 as created_ms
        from public.analytics_events ae
        where ae.environment = ${env}
          and ${trafficFilter}
          and ae.event_name = any(${arrayLiteral}::text[])
          and ae.created_at >= now() - make_interval(days => ${query.days}::integer)
          and coalesce(ae.user_id::text, ae.anonymous_id) is not null
          ${instFilter}
          ${deptFilter}
          ${progFilter}
          ${lvlFilter}
          ${semFilter}
        order by ae.created_at asc
        limit 25000
      `);
      return res.rows as Array<Record<string, unknown>>;
    });

    const rawEvents: FunnelRawEvent[] = rows.map((r) => ({
      actorKey: String(r.actor_key),
      eventName: String(r.event_name),
      createdAtMs: Number(r.created_ms ?? 0)
    }));

    const computed = computeFunnelMetrics(rawEvents, steps, {
      enforceSmallCohortSuppression: hasCohortFilter,
      minCohortSize: MIN_ANALYTICS_COHORT_SIZE
    });

    return {
      funnelId: customSteps.length >= 2 ? 'custom' : predefined.id,
      name: funnelName,
      description: funnelDescription,
      windowDays: query.days,
      environment: env,
      includeFixtures: query.includeFixtures,
      cohortFiltered: hasCohortFilter,
      predefinedFunnels: PREDEFINED_FUNNELS.map((f) => ({
        id: f.id,
        name: f.name,
        description: f.description,
        steps: f.steps
      })),
      ...computed
    };
  }

  async getRetentionAndInsights(user: AuthenticatedUser, query: AdminWindowQuery) {
    const env = this.analyticsService.getEnvironment();

    return this.databaseService.withUserContext(user, async (tx) => {
      const trafficFilter = query.includeFixtures
        ? sql`ae.traffic_class in ('real_student', 'staging_fixture')`
        : sql`ae.traffic_class = 'real_student'`;

      // Weekly registration cohorts from analytics_events (registration / onboarding / first activity)
      const cohortEventsRes = await tx.execute(sql`
        select
          ae.user_id::text as user_id,
          ae.event_name,
          ae.feature_area,
          extract(epoch from ae.created_at) * 1000 as created_ms,
          to_char(date_trunc('week', ae.created_at at time zone 'Africa/Lagos'), 'IYYY-"W"IW') as cohort_week
        from public.analytics_events ae
        where ae.environment = ${env}
          and ${trafficFilter}
          and ae.user_id is not null
          and ae.created_at >= now() - make_interval(days => ${Math.max(query.days, 35)}::integer)
        order by ae.created_at asc
        limit 30000
      `);

      const rows = cohortEventsRes.rows as Array<Record<string, unknown>>;
      const firstSeenByUser = new Map<string, { registeredAtMs: number; cohortLabel: string }>();
      const activities: Array<{ userId: string; activityAtMs: number }> = [];
      const featureUsers = new Map<string, Set<string>>();
      const activeUsersInWindow = new Set<string>();
      const windowCutoffMs = Date.now() - query.days * 24 * 60 * 60 * 1000;

      const onboardingEvents: FunnelRawEvent[] = [];
      const onboardingStepSet = new Set([
        'onboarding_started',
        'onboarding_step_completed',
        'profile_completed',
        'course_confirmed'
      ]);

      for (const r of rows) {
        const uid = String(r.user_id);
        const ms = Number(r.created_ms ?? 0);
        const evName = String(r.event_name);
        const area = String(r.feature_area ?? 'navigation');
        const week = String(r.cohort_week ?? 'Unknown');

        if (!firstSeenByUser.has(uid)) {
          firstSeenByUser.set(uid, { registeredAtMs: ms, cohortLabel: week });
        }
        activities.push({ userId: uid, activityAtMs: ms });

        if (ms >= windowCutoffMs) {
          activeUsersInWindow.add(uid);
          let set = featureUsers.get(area);
          if (!set) {
            set = new Set();
            featureUsers.set(area, set);
          }
          set.add(uid);
          if (onboardingStepSet.has(evName)) {
            onboardingEvents.push({ actorKey: uid, eventName: evName, createdAtMs: ms });
          }
        }
      }

      const registrations = Array.from(firstSeenByUser.entries()).map(([userId, meta]) => ({
        userId,
        registeredAtMs: meta.registeredAtMs,
        cohortLabel: meta.cohortLabel
      }));

      const cohorts = computeCohortRetention(
        registrations,
        activities,
        MIN_ANALYTICS_COHORT_SIZE
      );

      const totalActive = activeUsersInWindow.size;
      const featureAdoption = Array.from(featureUsers.entries())
        .map(([featureArea, users]) => {
          let returningCount = 0;
          for (const uid of users) {
            const first = firstSeenByUser.get(uid);
            if (first && first.registeredAtMs < windowCutoffMs) {
              returningCount += 1;
            }
          }
          const adoptionRatePct =
            totalActive > 0 ? Math.round((users.size / totalActive) * 1000) / 10 : 0;
          const returningSharePct =
            users.size > 0 ? Math.round((returningCount / users.size) * 1000) / 10 : 0;
          return {
            featureArea,
            activeUsers: users.size,
            adoptionRatePct,
            returningUsers: returningCount,
            returningSharePct
          };
        })
        .sort((a, b) => b.activeUsers - a.activeUsers);

      const onboardingFunnel = computeFunnelMetrics(onboardingEvents, [
        'onboarding_started',
        'onboarding_step_completed',
        'profile_completed',
        'course_confirmed'
      ]);

      const errRes = await tx.execute(sql`
        select
          coalesce(route_pattern, event_kind) as target,
          count(*)::integer as cnt
        from public.operational_telemetry_events
        where environment = ${env}
          and event_kind <> 'api_request'
          and created_at >= now() - make_interval(days => ${query.days}::integer)
        group by 1
        order by 2 desc
        limit 5
      `);
      const topErrors = (errRes.rows as Array<Record<string, unknown>>).map((r) => ({
        routeOrKind: String(r.target),
        count: Number(r.cnt ?? 0)
      }));

      const insights = buildTransparentProductInsights({
        onboardingFunnel,
        featureAdoption,
        topErrors
      });

      return {
        windowDays: query.days,
        environment: env,
        includeFixtures: query.includeFixtures,
        minCohortSize: MIN_ANALYTICS_COHORT_SIZE,
        activeUsersInWindow: totalActive,
        cohorts,
        featureAdoption,
        insights
      };
    });
  }

  async getFeatureAnalytics(user: AuthenticatedUser, query: AdminWindowQuery) {
    const env = this.analyticsService.getEnvironment();

    return this.databaseService.withUserContext(user, async (tx) => {
      const trafficFilter = query.includeFixtures
        ? sql`ae.traffic_class in ('real_student', 'staging_fixture')`
        : sql`ae.traffic_class = 'real_student'`;

      const byEventRes = await tx.execute(sql`
        select
          ae.feature_area,
          ae.event_name,
          count(*)::integer as event_count,
          count(distinct coalesce(ae.user_id::text, ae.anonymous_id))::integer as unique_actors
        from public.analytics_events ae
        where ae.environment = ${env}
          and ${trafficFilter}
          and ae.created_at >= now() - make_interval(days => ${query.days}::integer)
        group by ae.feature_area, ae.event_name
        order by ae.feature_area asc, event_count desc
      `);

      const grouped: Record<
        string,
        Array<{ eventName: string; eventCount: number; uniqueActors: number }>
      > = {};

      for (const r of byEventRes.rows as Array<Record<string, unknown>>) {
        const area = String(r.feature_area ?? 'navigation');
        if (!grouped[area]) grouped[area] = [];
        grouped[area]!.push({
          eventName: String(r.event_name),
          eventCount: Number(r.event_count ?? 0),
          uniqueActors: Number(r.unique_actors ?? 0)
        });
      }

      // Catalogue provenance distribution (official vs curated vs student_proposed)
      const provRes = await tx.execute(sql`
        select verification_status, count(*)::integer as cnt
        from public.course_offerings
        group by verification_status
        order by verification_status
      `);

      return {
        windowDays: query.days,
        environment: env,
        includeFixtures: query.includeFixtures,
        byFeatureArea: grouped,
        catalogueProvenance: (provRes.rows as Array<Record<string, unknown>>).map((r) => ({
          status: String(r.verification_status ?? 'curated'),
          count: Number(r.cnt ?? 0)
        }))
      };
    });
  }

  async getOperationalTelemetry(user: AuthenticatedUser, query: AdminOperationsQuery) {
    const env = this.analyticsService.getEnvironment();

    return this.databaseService.withUserContext(user, async (tx) => {
      const kindFilter = query.eventKind ? sql`and event_kind = ${query.eventKind}` : sql``;
      const corrFilter = query.correlationId
        ? sql`and correlation_id = ${query.correlationId}`
        : sql``;

      const summaryRes = await tx.execute(sql`
        select
          event_kind,
          count(*)::integer as total_count,
          round(avg(duration_ms))::integer as avg_duration_ms,
          percentile_cont(0.95) within group (order by duration_ms) as p95_duration_ms
        from public.operational_telemetry_events
        where environment = ${env}
          and created_at >= now() - make_interval(days => ${query.days}::integer)
        group by event_kind
        order by total_count desc
      `);

      const routesRes = await tx.execute(sql`
        select
          coalesce(route_pattern, 'unknown') as route_pattern,
          coalesce(http_method, 'GET') as http_method,
          count(*)::integer as total_requests,
          count(*) filter (where status_code >= 400 or event_kind <> 'api_request')::integer as error_count,
          round(avg(duration_ms))::integer as avg_ms,
          percentile_cont(0.95) within group (order by duration_ms) as p95_ms
        from public.operational_telemetry_events
        where environment = ${env}
          and route_pattern is not null
          and created_at >= now() - make_interval(days => ${query.days}::integer)
        group by 1, 2
        order by error_count desc, total_requests desc
        limit 25
      `);

      const recentRes = await tx.execute(sql`
        select
          id,
          app_name,
          event_kind,
          route_pattern,
          http_method,
          status_code,
          error_code,
          feature_area,
          duration_ms,
          app_version,
          deployment_version,
          correlation_id,
          metadata,
          created_at
        from public.operational_telemetry_events
        where environment = ${env}
          and created_at >= now() - make_interval(days => ${query.days}::integer)
          ${kindFilter}
          ${corrFilter}
        order by created_at desc
        limit ${query.limit}::integer
      `);

      return {
        windowDays: query.days,
        environment: env,
        byKind: (summaryRes.rows as Array<Record<string, unknown>>).map((r) => ({
          eventKind: String(r.event_kind),
          count: Number(r.total_count ?? 0),
          avgDurationMs: r.avg_duration_ms !== null ? Number(r.avg_duration_ms) : null,
          p95DurationMs: r.p95_duration_ms !== null ? Math.round(Number(r.p95_duration_ms)) : null
        })),
        endpoints: (routesRes.rows as Array<Record<string, unknown>>).map((r) => {
          const total = Number(r.total_requests ?? 0);
          const errors = Number(r.error_count ?? 0);
          return {
            routePattern: String(r.route_pattern),
            httpMethod: String(r.http_method),
            totalRequests: total,
            errorCount: errors,
            errorRatePct: total > 0 ? Math.round((errors / total) * 1000) / 10 : 0,
            avgMs: r.avg_ms !== null ? Number(r.avg_ms) : null,
            p95Ms: r.p95_ms !== null ? Math.round(Number(r.p95_ms)) : null
          };
        }),
        recentEvents: (recentRes.rows as Array<Record<string, unknown>>).map((r) => ({
          id: String(r.id),
          appName: String(r.app_name),
          eventKind: String(r.event_kind),
          routePattern: r.route_pattern ? String(r.route_pattern) : null,
          httpMethod: r.http_method ? String(r.http_method) : null,
          statusCode: r.status_code !== null ? Number(r.status_code) : null,
          errorCode: r.error_code ? String(r.error_code) : null,
          featureArea: r.feature_area ? String(r.feature_area) : null,
          durationMs: r.duration_ms !== null ? Number(r.duration_ms) : null,
          appVersion: r.app_version ? String(r.app_version) : null,
          deploymentVersion: r.deployment_version ? String(r.deployment_version) : null,
          correlationId: r.correlation_id ? String(r.correlation_id) : null,
          metadata: (r.metadata as Record<string, unknown>) ?? {},
          createdAt: toIso(r.created_at)
        }))
      };
    });
  }

  async listAuditLogs(user: AuthenticatedUser, query: AdminAuditLogsQuery) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const actionFilter = query.action ? sql`and al.action = ${query.action}` : sql``;
      const tableFilter = query.targetTable
        ? sql`and al.target_table = ${query.targetTable}`
        : sql``;

      const res = await tx.execute(sql`
        select
          al.id,
          al.actor_id,
          al.actor_role,
          al.action,
          al.target_table,
          al.target_id,
          al.environment,
          al.before_metadata,
          al.after_metadata,
          al.reason,
          al.outcome,
          al.correlation_id,
          al.metadata,
          al.created_at
        from public.audit_logs al
        where true
          ${actionFilter}
          ${tableFilter}
        order by al.created_at desc
        limit ${query.limit}::integer
        offset ${query.offset}::integer
      `);

      return {
        items: (res.rows as Array<Record<string, unknown>>).map((r) => ({
          id: String(r.id),
          actorId: r.actor_id ? String(r.actor_id) : null,
          actorRole: r.actor_role ? String(r.actor_role) : null,
          action: String(r.action),
          targetTable: String(r.target_table),
          targetId: r.target_id ? String(r.target_id) : null,
          environment: String(r.environment ?? 'staging'),
          beforeMetadata: (r.before_metadata as Record<string, unknown> | null) ?? null,
          afterMetadata: (r.after_metadata as Record<string, unknown> | null) ?? null,
          reason: r.reason ? String(r.reason) : null,
          outcome: String(r.outcome ?? 'success'),
          correlationId: r.correlation_id ? String(r.correlation_id) : null,
          metadata: (r.metadata as Record<string, unknown>) ?? {},
          createdAt: toIso(r.created_at)
        }))
      };
    });
  }

  async listRoleAssignments(user: AuthenticatedUser) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`select * from public.admin_list_role_assignments()`);
      return {
        items: (res.rows as Array<Record<string, unknown>>).map((r) => ({
          id: String(r.id),
          userId: String(r.user_id),
          fullName: String(r.full_name ?? 'User'),
          email: r.email ? String(r.email) : null,
          roleKey: String(r.role_key),
          permissions: Array.isArray(r.permissions) ? r.permissions.map(String) : [],
          isActive: Boolean(r.is_active),
          grantedBy: r.granted_by ? String(r.granted_by) : null,
          grantedAt: toIso(r.granted_at),
          revokedAt: r.revoked_at ? toIso(r.revoked_at) : null,
          revokeReason: r.revoke_reason ? String(r.revoke_reason) : null
        }))
      };
    });
  }

  async grantRole(
    user: AuthenticatedUser,
    input: GrantAdminRoleInput,
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    const effectivePerms =
      input.permissions && input.permissions.length > 0
        ? input.permissions
        : [...DEFAULT_ROLE_PERMISSIONS[input.roleKey]];
    const arrayLiteral = `{${effectivePerms.join(',')}}`;

    try {
      return await this.databaseService.withUserContext(user, async (tx) => {
        const res = await tx.execute(sql`
          select public.admin_grant_role(
            ${input.email}::text,
            ${input.roleKey}::text,
            ${arrayLiteral}::text[],
            ${input.reason}::text,
            ${env}::text,
            ${correlationId ?? null}::text
          ) as assignment_id
        `);
        const assignmentId = String(
          (res.rows[0] as { assignment_id?: unknown } | undefined)?.assignment_id ?? ''
        );
        return {
          assignmentId,
          email: input.email,
          roleKey: input.roleKey,
          permissions: effectivePerms
        };
      });
    } catch (err) {
      const info = getPgErrorInfo(err);
      if (info.code === 'P0002' || info.message.includes('TARGET_USER_NOT_FOUND')) {
        throw new NotFoundException('No registered user found with that email address.');
      }
      if (info.code === '42501') {
        throw new ForbiddenException(info.message || 'Not permitted to grant this role.');
      }
      if (info.code === '22023') {
        throw new BadRequestException(info.message || 'Invalid role assignment payload.');
      }
      throw err;
    }
  }

  async revokeRole(
    user: AuthenticatedUser,
    assignmentId: string,
    input: RevokeAdminRoleInput,
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    try {
      await this.databaseService.withUserContext(user, async (tx) => {
        await tx.execute(sql`
          select public.admin_revoke_role(
            ${assignmentId}::uuid,
            ${input.reason}::text,
            ${env}::text,
            ${correlationId ?? null}::text
          )
        `);
      });
      return { revoked: true, assignmentId };
    } catch (err) {
      const info = getPgErrorInfo(err);
      if (info.code === 'P0002' || info.message.includes('ROLE_ASSIGNMENT_NOT_FOUND')) {
        throw new NotFoundException('Role assignment not found.');
      }
      if (info.code === '42501') {
        throw new ForbiddenException(info.message || 'Not permitted to revoke this role.');
      }
      if (info.code === '22023') {
        throw new BadRequestException(info.message || 'Invalid revocation payload.');
      }
      throw err;
    }
  }

  // --- Module 7 Slice 2: Catalogue Quality, Moderation, Accounts & Billing Foundation ---

  async getCatalogueOverview(user: AuthenticatedUser) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`select public.admin_get_catalogue_overview() as data`);
      return (
        (res.rows[0] as { data?: Record<string, unknown> } | undefined)?.data ?? {
          institutions: [],
          offerings: [],
          signals: []
        }
      );
    });
  }

  async verifyCourseOffering(
    user: AuthenticatedUser,
    offeringId: string,
    input: VerifyCourseOfferingInput,
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    try {
      await this.databaseService.withUserContext(user, async (tx) => {
        await tx.execute(sql`
          select public.admin_verify_course_offering(
            ${offeringId}::uuid,
            ${input.verificationStatus}::text,
            ${input.sourceName ?? null}::text,
            ${input.reason}::text,
            ${env}::text,
            ${correlationId ?? null}::text
          )
        `);
      });
      return { updated: true, courseOfferingId: offeringId, verificationStatus: input.verificationStatus };
    } catch (err) {
      const info = getPgErrorInfo(err);
      if (info.code === 'P0002') throw new NotFoundException('Course offering not found.');
      if (info.code === '42501') throw new ForbiddenException(info.message);
      if (info.code === '22023') throw new BadRequestException(info.message);
      throw err;
    }
  }

  async resolveCourseSignal(
    user: AuthenticatedUser,
    signalId: string,
    input: ResolveCourseSignalInput,
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    try {
      await this.databaseService.withUserContext(user, async (tx) => {
        await tx.execute(sql`
          select public.admin_resolve_course_signal(
            ${signalId}::uuid,
            ${input.status}::text,
            ${input.reason ?? 'Reviewed by catalogue admin'}::text,
            ${env}::text,
            ${correlationId ?? null}::text
          )
        `);
      });
      return { updated: true, signalId, status: input.status };
    } catch (err) {
      const info = getPgErrorInfo(err);
      if (info.code === 'P0002') throw new NotFoundException('Course discrepancy signal not found.');
      if (info.code === '42501') throw new ForbiddenException(info.message);
      if (info.code === '22023') throw new BadRequestException(info.message);
      throw err;
    }
  }

  async getModerationQueue(user: AuthenticatedUser) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const contribRes = await tx.execute(sql`
        select
          mc.id,
          mc.submitted_by,
          mc.title,
          mc.kind::text as kind,
          mc.academic_session,
          mc.source_description,
          mc.file_size_bytes,
          mc.file_sha256,
          mc.status,
          mc.review_feedback,
          mc.published_material_id,
          mc.created_at,
          cc.code as course_code
        from public.material_contributions mc
        join public.canonical_courses cc on cc.id = mc.canonical_course_id
        order by case when mc.status = 'pending_review' then 0 else 1 end, mc.created_at desc
        limit 100
      `);

      const reportsRes = await tx.execute(sql`
        select
          cr.id,
          cr.target_type,
          cr.target_id,
          cr.reason,
          cr.details,
          cr.status,
          cr.enforcement_action,
          cr.moderator_notes,
          cr.resolved_at,
          cr.created_at
        from public.content_reports cr
        order by case when cr.status in ('received', 'in_review', 'appealed') then 0 else 1 end, cr.created_at desc
        limit 100
      `);

      const matReportsRes = await tx.execute(sql`
        select
          mr.id,
          mr.material_id,
          mr.reason,
          mr.details,
          mr.status::text as status,
          mr.created_at,
          mr.resolved_at
        from public.material_reports mr
        order by case when mr.status in ('received', 'in_review') then 0 else 1 end, mr.created_at desc
        limit 100
      `);

      return {
        contributions: (contribRes.rows as Array<Record<string, unknown>>).map((r) => ({
          id: String(r.id),
          submittedBy: String(r.submitted_by),
          courseCode: String(r.course_code ?? ''),
          title: String(r.title),
          kind: String(r.kind),
          academicSession: r.academic_session ? String(r.academic_session) : null,
          sourceDescription: r.source_description ? String(r.source_description) : null,
          fileSizeBytes: Number(r.file_size_bytes ?? 0),
          fileSha256: String(r.file_sha256 ?? ''),
          status: String(r.status),
          reviewFeedback: r.review_feedback ? String(r.review_feedback) : null,
          publishedMaterialId: r.published_material_id ? String(r.published_material_id) : null,
          createdAt: toIso(r.created_at)
        })),
        contentReports: (reportsRes.rows as Array<Record<string, unknown>>).map((r) => ({
          id: String(r.id),
          targetType: String(r.target_type),
          targetId: String(r.target_id),
          reason: String(r.reason),
          details: r.details ? String(r.details) : null,
          status: String(r.status),
          enforcementAction: String(r.enforcement_action),
          moderatorNotes: r.moderator_notes ? String(r.moderator_notes) : null,
          resolvedAt: r.resolved_at ? toIso(r.resolved_at) : null,
          createdAt: toIso(r.created_at)
        })),
        materialReports: (matReportsRes.rows as Array<Record<string, unknown>>).map((r) => ({
          id: String(r.id),
          materialId: String(r.material_id),
          reason: String(r.reason),
          details: r.details ? String(r.details) : null,
          status: String(r.status),
          createdAt: toIso(r.created_at),
          resolvedAt: r.resolved_at ? toIso(r.resolved_at) : null
        }))
      };
    });
  }

  async reviewContribution(
    user: AuthenticatedUser,
    contributionId: string,
    input: ReviewContributionInput,
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    try {
      return await this.databaseService.withUserContext(user, async (tx) => {
        const res = await tx.execute(sql`
          select public.admin_review_material_contribution(
            ${contributionId}::uuid,
            ${input.decision}::text,
            ${input.feedback ?? null}::text,
            ${env}::text,
            ${correlationId ?? null}::text
          ) as result
        `);
        return (res.rows[0] as { result?: Record<string, unknown> } | undefined)?.result ?? {
          contributionId,
          status: input.decision
        };
      });
    } catch (err) {
      const info = getPgErrorInfo(err);
      if (info.code === 'P0002') throw new NotFoundException('Contribution not found.');
      if (info.code === '42501') throw new ForbiddenException(info.message);
      if (info.code === '22023') throw new BadRequestException(info.message);
      throw err;
    }
  }

  async moderateReport(
    user: AuthenticatedUser,
    reportId: string,
    input: ModerateReportInput,
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    try {
      await this.databaseService.withUserContext(user, async (tx) => {
        await tx.execute(sql`
          select public.admin_moderate_content_report(
            ${reportId}::uuid,
            ${input.status}::text,
            ${input.enforcementAction}::text,
            ${input.notes ?? null}::text,
            ${env}::text,
            ${correlationId ?? null}::text
          )
        `);
      });
      return { updated: true, reportId, status: input.status, enforcementAction: input.enforcementAction };
    } catch (err) {
      const info = getPgErrorInfo(err);
      if (info.code === 'P0002') throw new NotFoundException('Content report not found.');
      if (info.code === '42501') throw new ForbiddenException(info.message);
      if (info.code === '22023') throw new BadRequestException(info.message);
      throw err;
    }
  }

  async searchAccounts(user: AuthenticatedUser, query: AdminAccountsQuery) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        select * from public.admin_search_accounts(
          ${query.search ?? null}::text,
          ${query.status ?? null}::text,
          ${query.limit}::integer,
          ${query.offset}::integer
        )
      `);
      return {
        items: (res.rows as Array<Record<string, unknown>>).map((r) => ({
          id: String(r.id),
          fullName: String(r.full_name ?? 'Student'),
          email: r.email ? String(r.email) : null,
          role: String(r.role ?? 'student'),
          accountStatus: String(r.account_status ?? 'active'),
          suspendedReason: r.suspended_reason ? String(r.suspended_reason) : null,
          isTestAccount: Boolean(r.is_test_account),
          academicLevel: r.academic_level ? String(r.academic_level) : null,
          onboardingCompletedSteps: Number(r.onboarding_completed_steps ?? 0),
          onboardingTotalSteps: Number(r.onboarding_total_steps ?? 6),
          courseSelectionStatus: String(r.course_selection_status ?? 'not_started'),
          enrolledCourseCount: Number(r.enrolled_course_count ?? 0),
          institutionShortName: r.institution_short_name ? String(r.institution_short_name) : null,
          programmeName: r.programme_name ? String(r.programme_name) : null,
          createdAt: toIso(r.created_at)
        }))
      };
    });
  }

  async setAccountStatus(
    user: AuthenticatedUser,
    targetUserId: string,
    input: SetAccountStatusInput,
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    try {
      await this.databaseService.withUserContext(user, async (tx) => {
        await tx.execute(sql`
          select public.admin_set_account_status(
            ${targetUserId}::uuid,
            ${input.status}::text,
            ${input.reason}::text,
            ${env}::text,
            ${correlationId ?? null}::text
          )
        `);
      });
      return { updated: true, userId: targetUserId, accountStatus: input.status };
    } catch (err) {
      const info = getPgErrorInfo(err);
      if (info.code === 'P0002') throw new NotFoundException('Account not found.');
      if (info.code === '42501') throw new ForbiddenException(info.message);
      if (info.code === '22023') throw new BadRequestException(info.message);
      throw err;
    }
  }

  async getBillingFoundation(user: AuthenticatedUser) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`select public.admin_get_billing_foundation() as data`);
      return (
        (res.rows[0] as { data?: Record<string, unknown> } | undefined)?.data ?? {
          paymentsActivated: false,
          provider: 'provider_neutral',
          plans: [],
          rewardDefinitions: [],
          subscriptionCounts: { active: 0, cancelled: 0, expired: 0, total: 0 },
          recentLedger: []
        }
      );
    });
  }
}

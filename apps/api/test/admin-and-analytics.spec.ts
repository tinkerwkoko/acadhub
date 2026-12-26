import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type KeyLike } from 'jose';
import type { Pool, PoolClient } from 'pg';
import { AppModule } from '../src/app.module';
import { configureApiApp } from '../src/app.factory';
import {
  DEFAULT_API_HOST,
  DEFAULT_API_PORT,
  DEFAULT_CORS_ORIGIN,
  DEFAULT_DATABASE_POOL_MAX,
  DEFAULT_SUPABASE_JWT_AUDIENCE,
  type ApiEnvConfig
} from '../src/config/env';
import { DATABASE_POOL } from '../src/database/database.service';
import { SUPABASE_JWKS_RESOLVER } from '../src/modules/auth/auth.types';
import {
  buildTransparentProductInsights,
  computeCohortRetention,
  computeFunnelMetrics
} from '../src/modules/admin/admin-analytics.engine';

const TEST_SUPABASE_URL = 'https://admin-test.supabase.co';
const TEST_ISSUER = `${TEST_SUPABASE_URL}/auth/v1`;
const STUDENT_ID = '11111111-1111-4111-8111-111111111111';
const MODERATOR_ID = '22222222-2222-4222-8222-222222222222';
const OWNER_ID = '33333333-3333-4333-8333-333333333333';

const TEST_CONFIG: ApiEnvConfig = {
  nodeEnv: 'test',
  host: DEFAULT_API_HOST,
  port: DEFAULT_API_PORT,
  corsOrigins: [DEFAULT_CORS_ORIGIN],
  enableApiDocs: true,
  supabaseUrl: TEST_SUPABASE_URL,
  supabaseIssuer: TEST_ISSUER,
  supabaseJwksUrl: `${TEST_SUPABASE_URL}/auth/v1/.well-known/jwks.json`,
  supabaseJwtAudience: DEFAULT_SUPABASE_JWT_AUDIENCE,
  database: {
    host: '127.0.0.1',
    port: 5432,
    database: 'postgres',
    user: 'postgres',
    password: 'test-only-admin-password',
    poolMax: DEFAULT_DATABASE_POOL_MAX,
    sslMode: 'disable'
  }
};

describe('Module 7 Analytics Engine (Funnels, Retention, Suppression & Insights)', () => {
  it('computes ordered step-by-step funnel conversion, drop-off, median durations, and k>=5 cohort suppression', () => {
    const base = Date.UTC(2026, 11, 20, 10, 0, 0);
    const events = [
      // Actor 1: completes all 3 steps (60s, 120s)
      { actorKey: 'u1', eventName: 'onboarding_started', createdAtMs: base },
      { actorKey: 'u1', eventName: 'profile_completed', createdAtMs: base + 60_000 },
      { actorKey: 'u1', eventName: 'course_confirmed', createdAtMs: base + 180_000 },
      // Actor 2: completes steps 1 & 2, drops before 3
      { actorKey: 'u2', eventName: 'onboarding_started', createdAtMs: base },
      { actorKey: 'u2', eventName: 'profile_completed', createdAtMs: base + 120_000 },
      // Actor 3: out-of-order (confirmed BEFORE starting) -> only counts at step 1
      { actorKey: 'u3', eventName: 'course_confirmed', createdAtMs: base - 10_000 },
      { actorKey: 'u3', eventName: 'onboarding_started', createdAtMs: base },
      // Actor 4, 5: complete step 1 only
      { actorKey: 'u4', eventName: 'onboarding_started', createdAtMs: base },
      { actorKey: 'u5', eventName: 'onboarding_started', createdAtMs: base }
    ];

    const res = computeFunnelMetrics(events, [
      'onboarding_started',
      'profile_completed',
      'course_confirmed'
    ]);

    expect(res.suppressed).toBe(false);
    expect(res.totalEntered).toBe(5);
    expect(res.totalCompleted).toBe(1);
    expect(res.overallConversionPct).toBe(20);
    expect(res.steps[1]).toMatchObject({
      entered: 5,
      completed: 2,
      droppedOff: 3,
      stepConversionPct: 40,
      dropOffPct: 60,
      medianSecondsFromPrev: 90
    });

    // Small cohort (< 5 unique students) with suppression enabled must mask counts
    const suppressed = computeFunnelMetrics(
      events.slice(0, 3),
      ['onboarding_started', 'profile_completed', 'course_confirmed'],
      { enforceSmallCohortSuppression: true, minCohortSize: 5 }
    );
    expect(suppressed.suppressed).toBe(true);
    expect(suppressed.totalEntered).toBe(0);
    expect(suppressed.suppressionReason).toContain('fewer than 5');
  });

  it('computes D1/D7/D30 cohort retention and suppresses cohorts smaller than 5', () => {
    const dayMs = 24 * 60 * 60 * 1000;
    const t0 = Date.UTC(2026, 10, 1, 9, 0, 0);

    const regs = [
      // 5 students in 2026-W44 (meets k>=5)
      { userId: 'a1', registeredAtMs: t0, cohortLabel: '2026-W44' },
      { userId: 'a2', registeredAtMs: t0, cohortLabel: '2026-W44' },
      { userId: 'a3', registeredAtMs: t0, cohortLabel: '2026-W44' },
      { userId: 'a4', registeredAtMs: t0, cohortLabel: '2026-W44' },
      { userId: 'a5', registeredAtMs: t0, cohortLabel: '2026-W44' },
      // 2 students in 2026-W45 (<5 -> suppressed)
      { userId: 'b1', registeredAtMs: t0 + 7 * dayMs, cohortLabel: '2026-W45' },
      { userId: 'b2', registeredAtMs: t0 + 7 * dayMs, cohortLabel: '2026-W45' }
    ];

    const acts = [
      { userId: 'a1', activityAtMs: t0 + 1.5 * dayMs },
      { userId: 'a1', activityAtMs: t0 + 7 * dayMs },
      { userId: 'a2', activityAtMs: t0 + 1.2 * dayMs },
      { userId: 'a3', activityAtMs: t0 + 29 * dayMs }
    ];

    const rows = computeCohortRetention(regs, acts, 5);
    const w44 = rows.find((r) => r.cohortLabel === '2026-W44')!;
    const w45 = rows.find((r) => r.cohortLabel === '2026-W45')!;

    expect(w44.suppressed).toBe(false);
    expect(w44.day1Retained).toBe(2);
    expect(w44.day1Pct).toBe(40);
    expect(w44.day7Retained).toBe(1);
    expect(w44.day30Retained).toBe(1);

    expect(w45.suppressed).toBe(true);
    expect(w45.day1Retained).toBeNull();
    expect(w45.day7Pct).toBeNull();
  });

  it('produces transparent evidence-backed insights without claiming causation', () => {
    const funnel = computeFunnelMetrics(
      [
        { actorKey: 'u1', eventName: 'onboarding_started', createdAtMs: 1000 },
        { actorKey: 'u2', eventName: 'onboarding_started', createdAtMs: 1000 },
        { actorKey: 'u1', eventName: 'course_confirmed', createdAtMs: 2000 }
      ],
      ['onboarding_started', 'course_confirmed']
    );

    const insights = buildTransparentProductInsights({
      onboardingFunnel: funnel,
      featureAdoption: [
        { featureArea: 'quizzes', activeUsers: 1, adoptionRatePct: 10, returningSharePct: 50 },
        { featureArea: 'study_timer', activeUsers: 8, adoptionRatePct: 80, returningSharePct: 75 }
      ],
      topErrors: [{ routeOrKind: '/api/v1/matching/requests', count: 12 }]
    });

    expect(insights.some((i) => i.category === 'drop_off')).toBe(true);
    expect(insights.some((i) => i.category === 'low_adoption')).toBe(true);
    const corr = insights.find((i) => i.category === 'retention_correlation');
    expect(corr?.summary).toContain('not proven causation');
    expect(insights.some((i) => i.category === 'operational_friction')).toBe(true);
  });
});

describe('Module 7 Admin RBAC, Analytics Ingestion & Migration 0022 Security Invariants', () => {
  let app: NestFastifyApplication;
  let privateKey: KeyLike;
  let recordedIngestCalls: Array<{ eventName: string; properties: string }> = [];

  const signToken = async (sub: string) => {
    const nowSec = Math.floor(Date.now() / 1000);
    return new SignJWT({
      email: sub === OWNER_ID ? 'owner@acadhub.study' : 'user@acadhub.study',
      role: 'authenticated',
      amr: [{ method: 'password', timestamp: nowSec }]
    })
      .setProtectedHeader({ alg: 'ES256', typ: 'JWT', kid: 'admin-k1' })
      .setSubject(sub)
      .setIssuer(TEST_ISSUER)
      .setAudience(DEFAULT_SUPABASE_JWT_AUDIENCE)
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 300)
      .sign(privateKey);
  };

  beforeAll(async () => {
    const pair = await generateKeyPair('ES256');
    privateKey = pair.privateKey;
    const pubJwk = await exportJWK(pair.publicKey);
    const jwks = createLocalJWKSet({
      keys: [{ ...pubJwk, kid: 'admin-k1', alg: 'ES256', use: 'sig' }]
    });

    const fakePool = {
      connect: vi.fn(async () => {
        let activeSub = '';
        const client = {
          query: vi.fn(async (sqlOrConfig: unknown, params?: unknown[]) => {
            const text =
              typeof sqlOrConfig === 'string'
                ? sqlOrConfig
                : typeof sqlOrConfig === 'object' && sqlOrConfig !== null && 'text' in sqlOrConfig
                  ? String((sqlOrConfig as { text: unknown }).text)
                  : '';
            const values =
              typeof sqlOrConfig === 'object' && sqlOrConfig !== null && 'values' in sqlOrConfig
                ? ((sqlOrConfig as { values?: unknown[] }).values ?? [])
                : (params ?? []);

            const lower = text.toLowerCase();
            if (lower.includes("set_config('request.jwt.claims'")) {
              activeSub = String(values[1] ?? '');
              return { rows: [] };
            }
            if (lower.includes('get_my_admin_access')) {
              if (activeSub === STUDENT_ID) {
                return {
                  rows: [
                    {
                      user_id: STUDENT_ID,
                      full_name: 'Ordinary Student',
                      profile_role: 'student',
                      account_status: 'active',
                      is_platform_owner: false,
                      roles: [],
                      permissions: [],
                      scope_institution_ids: [],
                      scope_department_ids: [],
                      scope_programme_ids: []
                    }
                  ]
                };
              }
              if (activeSub === MODERATOR_ID) {
                return {
                  rows: [
                    {
                      user_id: MODERATOR_ID,
                      full_name: 'Mod User',
                      profile_role: 'student',
                      account_status: 'active',
                      is_platform_owner: false,
                      roles: ['moderator'],
                      permissions: ['analytics.read', 'moderation.read'],
                      scope_institution_ids: [],
                      scope_department_ids: [],
                      scope_programme_ids: []
                    }
                  ]
                };
              }
              if (activeSub === OWNER_ID) {
                return {
                  rows: [
                    {
                      user_id: OWNER_ID,
                      full_name: 'Platform Owner',
                      profile_role: 'owner',
                      account_status: 'active',
                      is_platform_owner: true,
                      roles: ['super_admin'],
                      permissions: [],
                      scope_institution_ids: [],
                      scope_department_ids: [],
                      scope_programme_ids: []
                    }
                  ]
                };
              }
              return { rows: [] };
            }
            if (lower.includes('ingest_analytics_event')) {
              recordedIngestCalls.push({
                eventName: String(values[1] ?? ''),
                properties: String(values[8] ?? '{}')
              });
              return { rows: [{ stored: true }] };
            }
            if (lower.includes('admin_grant_role')) {
              return { rows: [{ assignment_id: '99999999-9999-4999-8999-999999999999' }] };
            }
            if (lower.includes('admin_get_platform_snapshot')) {
              return {
                rows: [
                  {
                    snapshot: {
                      windowDays: 30,
                      environment: 'local',
                      includeFixtures: false,
                      platform: { totalAccounts: 10 },
                      activity: { courseConfirmations: 12 },
                      operations: { pendingCourseProposals: 1 }
                    }
                  }
                ]
              };
            }
            return { rows: [] };
          }),
          release: vi.fn()
        };
        return client as unknown as PoolClient;
      }),
      end: vi.fn(async () => undefined),
      on: vi.fn()
    } as unknown as Pool;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.forRoot(TEST_CONFIG)]
    })
      .overrideProvider(SUPABASE_JWKS_RESOLVER)
      .useValue(jwks)
      .overrideProvider(DATABASE_POOL)
      .useValue(fakePool)
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApiApp(app, TEST_CONFIG);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  beforeEach(() => {
    recordedIngestCalls = [];
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('blocks unauthenticated callers (401) and ordinary students (403) from all admin routes', async () => {
    const unauth = await app.inject({ method: 'GET', url: '/api/v1/admin/me' });
    expect(unauth.statusCode).toBe(401);

    const studentToken = await signToken(STUDENT_ID);
    const studentMe = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/me',
      headers: { authorization: `Bearer ${studentToken}` }
    });
    expect(studentMe.statusCode).toBe(403);

    const studentOverview = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/overview',
      headers: { authorization: `Bearer ${studentToken}` }
    });
    expect(studentOverview.statusCode).toBe(403);
  });

  it('enforces granular permissions and mandatory reauth confirmation on high-risk role mutations', async () => {
    const modToken = await signToken(MODERATOR_ID);

    // Moderator can view analytics overview
    const modOverview = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/overview',
      headers: { authorization: `Bearer ${modToken}` }
    });
    expect(modOverview.statusCode).toBe(200);

    // Moderator CANNOT access roles or audit logs
    const modRoles = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/roles',
      headers: { authorization: `Bearer ${modToken}` }
    });
    expect(modRoles.statusCode).toBe(403);

    const modAudit = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/audit-logs',
      headers: { authorization: `Bearer ${modToken}` }
    });
    expect(modAudit.statusCode).toBe(403);

    // Owner attempting POST /api/v1/admin/roles without X-Admin-Reauth-Confirmed header -> 403
    const ownerToken = await signToken(OWNER_ID);
    const noReauth = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/roles',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        email: 'mod@acadhub.study',
        roleKey: 'moderator',
        reason: 'Assigning staging moderator'
      }
    });
    expect(noReauth.statusCode).toBe(403);

    // With explicit reauth confirmation header -> 201
    const withReauth = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/roles',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-admin-reauth-confirmed': 'true'
      },
      payload: {
        email: 'mod@acadhub.study',
        roleKey: 'moderator',
        reason: 'Assigning staging moderator'
      }
    });
    expect(withReauth.statusCode).toBe(201);
  });

  it('validates analytics events against allowlist and strips private content/secrets before DB ingestion', async () => {
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/analytics/events',
      payload: {
        events: [
          {
            eventId: '11111111-1111-4111-8111-111111111111',
            eventName: 'fake_unlisted_event'
          }
        ]
      }
    });
    expect(bad.statusCode).toBe(400);

    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/analytics/events',
      payload: {
        events: [
          {
            eventId: '22222222-2222-4222-8222-222222222222',
            eventName: 'note_created',
            properties: {
              hasTopic: true,
              content_markdown: '# Secret private note body',
              body: 'Private chat text',
              password: 'leaked',
              email: 'student@lasu.edu.ng'
            }
          }
        ]
      }
    });
    expect(ok.statusCode).toBe(202);
    expect(recordedIngestCalls).toHaveLength(1);
    const props = JSON.parse(recordedIngestCalls[0]!.properties) as Record<string, unknown>;
    expect(props).toEqual({ hasTopic: true });
  });

  it('verifies migration 0022 audit immutability, RLS hardening, and search_path protection', () => {
    const sql0022 = readFileSync(
      resolve(process.cwd(), '../../supabase/migrations/0022_admin_rbac_analytics_and_audit.sql'),
      'utf8'
    );
    expect(sql0022).toContain('trg_audit_logs_immutable');
    expect(sql0022).toContain('before update or delete on public.audit_logs');
    expect(sql0022).toContain('private.has_admin_permission');
    expect(sql0022).toContain('public.get_my_admin_access()');
    expect(sql0022).toContain('public.analytics_daily_rollups');
    expect(sql0022).toContain('public.operational_telemetry_events');
    expect(sql0022).toContain("set search_path = ''");
    expect(sql0022).toContain('Cannot modify account lifecycle fields directly');
  });

  it('enforces Slice 2 permission boundaries (moderator cannot view accounts or billing) and validates migration 0023 invariants', async () => {
    const modToken = await signToken(MODERATOR_ID);

    const modAccounts = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/accounts',
      headers: { authorization: `Bearer ${modToken}` }
    });
    expect(modAccounts.statusCode).toBe(403);

    const modBilling = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/billing',
      headers: { authorization: `Bearer ${modToken}` }
    });
    expect(modBilling.statusCode).toBe(403);

    const ownerToken = await signToken(OWNER_ID);
    const suspendNoReauth = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/accounts/${STUDENT_ID}/status`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { status: 'suspended', reason: 'Repeated policy violation' }
    });
    expect(suspendNoReauth.statusCode).toBe(403);

    const sql0023 = readFileSync(
      resolve(
        process.cwd(),
        '../../supabase/migrations/0023_module7_catalogue_moderation_lifecycle_billing.sql'
      ),
      'utf8'
    );
    expect(sql0023).toContain('public.material_contributions');
    expect(sql0023).toContain('public.content_reports');
    expect(sql0023).toContain('public.contribution_reward_ledger');
    expect(sql0023).toContain('public.admin_verify_course_offering');
    expect(sql0023).toContain('public.admin_review_material_contribution');
    expect(sql0023).toContain('public.admin_set_account_status');
    expect(sql0023).toContain("'provider_neutral'");
    expect(sql0023).toContain("set search_path = ''");
  });
});

import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { OpenAPIObject } from '@nestjs/swagger';
import { AppModule } from '../src/app.module';
import { configureApiApp } from '../src/app.factory';
import {
  DEFAULT_API_HOST,
  DEFAULT_API_PORT,
  DEFAULT_CORS_ORIGIN,
  DEFAULT_DATABASE_POOL_MAX,
  DEFAULT_SUPABASE_JWT_AUDIENCE,
  parseApiEnv,
  type ApiEnvConfig
} from '../src/config/env';
import { DATABASE_POOL } from '../src/database/database.service';
import { SUPABASE_BEARER_AUTH_NAME } from '../src/docs/openapi';

const TEST_SENTINEL_SUPABASE_HOST = 'sentinel-supabase-project.supabase.co';
const TEST_SENTINEL_DB_PASSWORD = 'sentinel-db-password-never-expose';
const TEST_SENTINEL_LEGACY_SECRET = 'sentinel-legacy-jwt-secret-never-expose';
const TEST_LOCAL_DB_URL = 'postgresql://postgres:testpass@127.0.0.1:5432/postgres';
const TEST_REMOTE_DB_URL =
  'postgresql://postgres.devref:testpass@aws-1-eu-central-1.pooler.supabase.com:6543/postgres';
const SYNTHETIC_PEM =
  '-----BEGIN CERTIFICATE-----\nMIIBtestSyntheticCertificateOnly\n-----END CERTIFICATE-----';

function buildDocsTestConfig(enableApiDocs: boolean): ApiEnvConfig {
  return {
    nodeEnv: 'test',
    host: DEFAULT_API_HOST,
    port: DEFAULT_API_PORT,
    corsOrigins: [DEFAULT_CORS_ORIGIN],
    enableApiDocs,
    supabaseUrl: `https://${TEST_SENTINEL_SUPABASE_HOST}`,
    supabaseIssuer: `https://${TEST_SENTINEL_SUPABASE_HOST}/auth/v1`,
    supabaseJwksUrl: `https://${TEST_SENTINEL_SUPABASE_HOST}/auth/v1/.well-known/jwks.json`,
    supabaseJwtAudience: DEFAULT_SUPABASE_JWT_AUDIENCE,
    supabaseJwtLegacySecret: TEST_SENTINEL_LEGACY_SECRET,
    database: {
      host: '127.0.0.1',
      port: 5432,
      database: 'postgres',
      user: 'postgres',
      password: TEST_SENTINEL_DB_PASSWORD,
      poolMax: DEFAULT_DATABASE_POOL_MAX,
      sslMode: 'disable'
    }
  };
}

async function createTestApp(config: ApiEnvConfig): Promise<NestFastifyApplication> {
  const noopPool = {
    connect: vi.fn(),
    end: vi.fn().mockResolvedValue(undefined),
    on: vi.fn()
  };

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.forRoot(config)]
  })
    .overrideProvider(DATABASE_POOL)
    .useValue(noopPool)
    .compile();

  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
  configureApiApp(app, config);

  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

describe('AcadHub OpenAPI / Swagger documentation (enabled)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp(buildDocsTestConfig(true));
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('serves Swagger UI at /docs outside the /api/v1 global prefix', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/docs'
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.body).toContain('AcadHub API Documentation');
    expect(response.body).toContain('swagger-ui');

    const initScript = await app.inject({
      method: 'GET',
      url: '/docs/swagger-ui-init.js'
    });
    expect(initScript.statusCode).toBe(200);
    expect(initScript.headers['content-type']).toContain('javascript');
    expect(initScript.body).toContain('/api/v1/health');

    const stylesheet = await app.inject({
      method: 'GET',
      url: '/docs/swagger-ui.css'
    });
    expect(stylesheet.statusCode).toBe(200);

    const prefixedDocs = await app.inject({
      method: 'GET',
      url: '/api/v1/docs'
    });
    expect(prefixedDocs.statusCode).toBe(404);
  });

  it('serves a valid OpenAPI JSON specification at /openapi.json documenting all v1 endpoints and Bearer JWT auth', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/openapi.json'
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');

    const spec = response.json() as OpenAPIObject;
    expect(spec.openapi).toMatch(/^3\./);
    expect(spec.info.title).toBe('AcadHub API');
    expect(spec.info.version).toBe('1.0.0');

    // Global api/v1 prefix is preserved in documented paths
    const documentedPaths = Object.keys(spec.paths ?? {}).sort();
    expect(documentedPaths).toEqual([
      '/api/v1/academic/course-offerings',
      '/api/v1/academic/departments',
      '/api/v1/academic/institutions',
      '/api/v1/academic/programmes',
      '/api/v1/admin/accounts',
      '/api/v1/admin/accounts/{id}/status',
      '/api/v1/admin/alerts/{id}',
      '/api/v1/admin/analytics/features',
      '/api/v1/admin/analytics/funnels',
      '/api/v1/admin/analytics/retention',
      '/api/v1/admin/announcements',
      '/api/v1/admin/announcements/{id}/status',
      '/api/v1/admin/audit-logs',
      '/api/v1/admin/billing',
      '/api/v1/admin/calendar',
      '/api/v1/admin/calendar/{id}/status',
      '/api/v1/admin/catalogue',
      '/api/v1/admin/catalogue/offerings/{id}/verify',
      '/api/v1/admin/catalogue/signals/{id}',
      '/api/v1/admin/exports/{dataset}',
      '/api/v1/admin/files',
      '/api/v1/admin/finance/disputes-refunds',
      '/api/v1/admin/finance/overview',
      '/api/v1/admin/finance/refunds',
      '/api/v1/admin/finance/transactions',
      '/api/v1/admin/growth/campaigns',
      '/api/v1/admin/growth/overview',
      '/api/v1/admin/infrastructure',
      '/api/v1/admin/infrastructure/collect',
      '/api/v1/admin/learning/overview',
      '/api/v1/admin/matching/overview',
      '/api/v1/admin/me',
      '/api/v1/admin/metrics/dictionary',
      '/api/v1/admin/moderation',
      '/api/v1/admin/moderation/contributions/{id}',
      '/api/v1/admin/moderation/reports/{id}',
      '/api/v1/admin/notifications',
      '/api/v1/admin/operations',
      '/api/v1/admin/overview',
      '/api/v1/admin/pods',
      '/api/v1/admin/pods/{id}/status',
      '/api/v1/admin/privacy/requests',
      '/api/v1/admin/privacy/requests/{id}',
      '/api/v1/admin/quizzes/questions/{questionId}/visibility',
      '/api/v1/admin/quizzes/{id}/questions',
      '/api/v1/admin/quizzes/{id}/status',
      '/api/v1/admin/roles',
      '/api/v1/admin/roles/{id}',
      '/api/v1/admin/settings',
      '/api/v1/admin/settings/{key}',
      '/api/v1/admin/support/tickets',
      '/api/v1/admin/support/tickets/{id}',
      '/api/v1/admin/support/tickets/{id}/messages',
      '/api/v1/admin/support/tickets/{id}/status',
      '/api/v1/admin/users',
      '/api/v1/admin/users/{id}',
      '/api/v1/admin/users/{id}/test-flag',
      '/api/v1/analytics/events',
      '/api/v1/analytics/telemetry',
      '/api/v1/analytics/visitors',
      '/api/v1/auth/me',
      '/api/v1/courses/confirm',
      '/api/v1/courses/enrollments',
      '/api/v1/courses/enrollments/{courseOfferingId}',
      '/api/v1/courses/proposals',
      '/api/v1/courses/suggestions',
      '/api/v1/courses/{courseOfferingId}/flag',
      '/api/v1/courses/{slug}',
      '/api/v1/courses/{slug}/history',
      '/api/v1/courses/{slug}/topics',
      '/api/v1/courses/{slug}/topics/{topicId}/progress',
      '/api/v1/exams',
      '/api/v1/exams/{id}',
      '/api/v1/health',
      '/api/v1/health/live',
      '/api/v1/health/ready',
      '/api/v1/library/bank',
      '/api/v1/library/bookmarks',
      '/api/v1/library/bookmarks/{topicId}',
      '/api/v1/library/contributions',
      '/api/v1/library/contributions/mine',
      '/api/v1/library/materials/{materialId}/access',
      '/api/v1/library/materials/{materialId}/download',
      '/api/v1/library/materials/{materialId}/offline',
      '/api/v1/library/materials/{materialId}/view',
      '/api/v1/library/notes',
      '/api/v1/library/notes/{noteId}',
      '/api/v1/library/overview',
      '/api/v1/matching/blocks',
      '/api/v1/matching/blocks/{blockedUserId}',
      '/api/v1/matching/partners/{requestId}/remove',
      '/api/v1/matching/preferences',
      '/api/v1/matching/requests',
      '/api/v1/matching/requests/{requestId}/accept',
      '/api/v1/matching/requests/{requestId}/cancel',
      '/api/v1/matching/requests/{requestId}/decline',
      '/api/v1/matching/suggestions',
      '/api/v1/matching/threads',
      '/api/v1/matching/threads/{threadId}/messages',
      '/api/v1/matching/threads/{threadId}/messages/{messageId}',
      '/api/v1/payments/webhooks/{provider}',
      '/api/v1/pods',
      '/api/v1/pods/{podId}',
      '/api/v1/pods/{podId}/files',
      '/api/v1/pods/{podId}/files/{fileId}',
      '/api/v1/pods/{podId}/files/{fileId}/access',
      '/api/v1/pods/{podId}/files/{fileId}/download',
      '/api/v1/pods/{podId}/files/{fileId}/offline',
      '/api/v1/pods/{podId}/files/{fileId}/view',
      '/api/v1/pods/{podId}/join',
      '/api/v1/pods/{podId}/links',
      '/api/v1/pods/{podId}/links/{linkId}',
      '/api/v1/pods/{podId}/materials',
      '/api/v1/pods/{podId}/materials/{sharedMaterialId}',
      '/api/v1/pods/{podId}/members/me',
      '/api/v1/pods/{podId}/members/{memberUserId}',
      '/api/v1/pods/{podId}/messages',
      '/api/v1/pods/{podId}/messages/media',
      '/api/v1/pods/{podId}/messages/media/{attachmentId}',
      '/api/v1/pods/{podId}/messages/media/{attachmentId}/stream',
      '/api/v1/pods/{podId}/messages/{messageId}',
      '/api/v1/pods/{podId}/notes',
      '/api/v1/pods/{podId}/notes/{noteId}',
      '/api/v1/profile/me',
      '/api/v1/profile/onboarding',
      '/api/v1/quizzes',
      '/api/v1/quizzes/attempts/{attemptId}',
      '/api/v1/quizzes/attempts/{attemptId}/answers',
      '/api/v1/quizzes/attempts/{attemptId}/submit',
      '/api/v1/quizzes/progress',
      '/api/v1/quizzes/questions/{questionId}/flags',
      '/api/v1/quizzes/{quizId}',
      '/api/v1/quizzes/{quizId}/attempts',
      '/api/v1/reports',
      '/api/v1/reports/mine',
      '/api/v1/study/analytics',
      '/api/v1/study/sessions',
      '/api/v1/study/timers',
      '/api/v1/study/timers/{timerId}',
      '/api/v1/study/timers/{timerId}/abandon',
      '/api/v1/study/timers/{timerId}/complete',
      '/api/v1/study/timers/{timerId}/pause',
      '/api/v1/study/timers/{timerId}/reset',
      '/api/v1/study/timers/{timerId}/resume',
      '/api/v1/study/timers/{timerId}/segments',
      '/api/v1/study/timers/{timerId}/start',
      '/api/v1/support/contact'
    ]);

    // Supabase JWT Bearer security scheme
    const securitySchemes = spec.components?.securitySchemes ?? {};
    expect(securitySchemes[SUPABASE_BEARER_AUTH_NAME]).toMatchObject({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT'
    });

    // Public endpoints require no auth; protected endpoints require supabase-jwt
    expect(spec.paths['/api/v1/health']?.get?.security).toBeUndefined();
    expect(spec.paths['/api/v1/health/live']?.get?.security).toBeUndefined();
    expect(spec.paths['/api/v1/health/ready']?.get?.security).toBeUndefined();
    expect(spec.paths['/api/v1/academic/institutions']?.get?.security).toBeUndefined();
    expect(spec.paths['/api/v1/academic/departments']?.get?.security).toBeUndefined();
    expect(spec.paths['/api/v1/academic/programmes']?.get?.security).toBeUndefined();
    expect(spec.paths['/api/v1/academic/course-offerings']?.get?.security).toBeUndefined();

    expect(spec.paths['/api/v1/auth/me']?.get?.security).toEqual([
      { [SUPABASE_BEARER_AUTH_NAME]: [] }
    ]);
    expect(spec.paths['/api/v1/profile/me']?.get?.security).toEqual([
      { [SUPABASE_BEARER_AUTH_NAME]: [] }
    ]);
    expect(spec.paths['/api/v1/profile/me']?.patch?.security).toEqual([
      { [SUPABASE_BEARER_AUTH_NAME]: [] }
    ]);
    expect(spec.paths['/api/v1/profile/onboarding']?.put?.security).toEqual([
      { [SUPABASE_BEARER_AUTH_NAME]: [] }
    ]);
    expect(spec.paths['/api/v1/pods']?.get?.security).toEqual([
      { [SUPABASE_BEARER_AUTH_NAME]: [] }
    ]);
    expect(spec.paths['/api/v1/pods']?.post?.security).toEqual([
      { [SUPABASE_BEARER_AUTH_NAME]: [] }
    ]);
    expect(spec.paths['/api/v1/pods/{podId}']?.get?.security).toEqual([
      { [SUPABASE_BEARER_AUTH_NAME]: [] }
    ]);
    expect(spec.paths['/api/v1/pods/{podId}']?.patch?.security).toEqual([
      { [SUPABASE_BEARER_AUTH_NAME]: [] }
    ]);
    expect(spec.paths['/api/v1/pods/{podId}/join']?.post?.security).toEqual([
      { [SUPABASE_BEARER_AUTH_NAME]: [] }
    ]);
    expect(spec.paths['/api/v1/pods/{podId}/members/me']?.delete?.security).toEqual([
      { [SUPABASE_BEARER_AUTH_NAME]: [] }
    ]);
    expect(spec.paths['/api/v1/pods/{podId}/members/{memberUserId}']?.delete?.security).toEqual([
      { [SUPABASE_BEARER_AUTH_NAME]: [] }
    ]);

    // Response & request schemas are registered
    const schemas = spec.components?.schemas ?? {};
    expect(schemas).toHaveProperty('HealthResponseDto');
    expect(schemas).toHaveProperty('AuthMeResponseDto');
    expect(schemas).toHaveProperty('StudentProfileResponseDto');
    expect(schemas).toHaveProperty('UpdateProfileRequestDto');
    expect(schemas).toHaveProperty('CompleteOnboardingRequestDto');
    expect(schemas).toHaveProperty('AcademicInstitutionListResponseDto');
    expect(schemas).toHaveProperty('AcademicDepartmentListResponseDto');
    expect(schemas).toHaveProperty('AcademicProgrammeListResponseDto');
    expect(schemas).toHaveProperty('AcademicCourseOfferingListResponseDto');
    expect(schemas).toHaveProperty('StudentInstitutionSummaryDto');
    expect(schemas).toHaveProperty('StudentDepartmentSummaryDto');
    expect(schemas).toHaveProperty('StudentProgrammeSummaryDto');
    expect(schemas).toHaveProperty('StudentEnrolledCourseDto');
    expect(schemas).toHaveProperty('ApiErrorResponseDto');

    // Public catalog endpoints document optional bounded limit query parameter
    for (const catalogPath of [
      '/api/v1/academic/institutions',
      '/api/v1/academic/departments',
      '/api/v1/academic/programmes',
      '/api/v1/academic/course-offerings'
    ]) {
      const params = (spec.paths[catalogPath]?.get?.parameters ?? []) as Array<{
        name?: string;
        in?: string;
        required?: boolean;
      }>;
      const limitParam = params.find((p) => p.name === 'limit' && p.in === 'query');
      expect(limitParam).toBeDefined();
      expect(limitParam?.required).toBe(false);
    }

    // CompleteOnboardingRequestDto documents non-empty courseOfferingIds array constraint
    const onboardingSchema = schemas.CompleteOnboardingRequestDto as {
      properties?: {
        courseOfferingIds?: { minItems?: number; description?: string };
      };
    };
    expect(onboardingSchema?.properties?.courseOfferingIds?.minItems).toBe(1);
  });

  it('does not leak environment variables, secrets, or database credentials in /openapi.json or Swagger UI', async () => {
    const [jsonRes, htmlRes, initRes] = await Promise.all([
      app.inject({ method: 'GET', url: '/openapi.json' }),
      app.inject({ method: 'GET', url: '/docs' }),
      app.inject({ method: 'GET', url: '/docs/swagger-ui-init.js' })
    ]);

    const combined = `${jsonRes.body}\n${htmlRes.body}\n${initRes.body}`;
    expect(combined).not.toContain(TEST_SENTINEL_SUPABASE_HOST);
    expect(combined).not.toContain(TEST_SENTINEL_DB_PASSWORD);
    expect(combined).not.toContain(TEST_SENTINEL_LEGACY_SECRET);
    expect(combined).not.toContain('DATABASE_URL');
    expect(combined).not.toContain('SUPABASE_JWT_LEGACY_SECRET');
    expect(combined).not.toContain('postgresql://');
  });

  it('preserves existing endpoint behaviour alongside documentation routes', async () => {
    const health = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toMatchObject({
      status: 'ok',
      service: 'acadhub-api',
      version: 'v1'
    });

    const authMe = await app.inject({ method: 'GET', url: '/api/v1/auth/me' });
    expect(authMe.statusCode).toBe(401);

    const profileMe = await app.inject({ method: 'GET', url: '/api/v1/profile/me' });
    expect(profileMe.statusCode).toBe(401);
  });
});

describe('AcadHub OpenAPI / Swagger documentation (disabled & env defaults)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp(buildDocsTestConfig(false));
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('returns 404 for /docs, static docs assets, and /openapi.json when disabled while API routes stay active', async () => {
    const [docsRes, initRes, cssRes, jsonRes] = await Promise.all([
      app.inject({ method: 'GET', url: '/docs' }),
      app.inject({ method: 'GET', url: '/docs/swagger-ui-init.js' }),
      app.inject({ method: 'GET', url: '/docs/swagger-ui.css' }),
      app.inject({ method: 'GET', url: '/openapi.json' })
    ]);

    expect(docsRes.statusCode).toBe(404);
    expect(initRes.statusCode).toBe(404);
    expect(cssRes.statusCode).toBe(404);
    expect(jsonRes.statusCode).toBe(404);

    // Core API endpoints remain unaffected
    const health = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(health.statusCode).toBe(200);

    const authMe = await app.inject({ method: 'GET', url: '/api/v1/auth/me' });
    expect(authMe.statusCode).toBe(401);

    const profileMe = await app.inject({ method: 'GET', url: '/api/v1/profile/me' });
    expect(profileMe.statusCode).toBe(401);
  });

  it('enforces safe ENABLE_API_DOCS defaults and strict boolean validation', () => {
    // Production defaults to false when ENABLE_API_DOCS is unset
    const prodDefault = parseApiEnv({
      NODE_ENV: 'production',
      SUPABASE_URL: 'https://prod-example.supabase.co',
      DATABASE_URL: TEST_REMOTE_DB_URL,
      DATABASE_SSL_MODE: 'verify-full',
      DATABASE_SSL_CA: SYNTHETIC_PEM
    });
    expect(prodDefault.enableApiDocs).toBe(false);

    // Production can still opt in explicitly when desired (e.g. staging running NODE_ENV=production)
    const prodExplicitTrue = parseApiEnv({
      NODE_ENV: 'production',
      ENABLE_API_DOCS: 'true',
      SUPABASE_URL: 'https://staging-example.supabase.co',
      DATABASE_URL: TEST_REMOTE_DB_URL,
      DATABASE_SSL_MODE: 'verify-full',
      DATABASE_SSL_CA: SYNTHETIC_PEM
    });
    expect(prodExplicitTrue.enableApiDocs).toBe(true);

    // Non-production defaults to true and honours explicit false
    const devDefault = parseApiEnv({
      NODE_ENV: 'development',
      SUPABASE_URL: 'https://dev-example.supabase.co',
      DATABASE_URL: TEST_LOCAL_DB_URL
    });
    expect(devDefault.enableApiDocs).toBe(true);

    const devExplicitFalse = parseApiEnv({
      NODE_ENV: 'development',
      ENABLE_API_DOCS: 'false',
      SUPABASE_URL: 'https://dev-example.supabase.co',
      DATABASE_URL: TEST_LOCAL_DB_URL
    });
    expect(devExplicitFalse.enableApiDocs).toBe(false);

    // Invalid values are rejected
    expect(() =>
      parseApiEnv({
        ENABLE_API_DOCS: 'yes',
        SUPABASE_URL: 'https://dev-example.supabase.co',
        DATABASE_URL: TEST_LOCAL_DB_URL
      })
    ).toThrow(/Invalid ENABLE_API_DOCS/i);
  });
});

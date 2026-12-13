import 'reflect-metadata';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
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

const TEST_CONFIG: ApiEnvConfig = {
  nodeEnv: 'test',
  host: DEFAULT_API_HOST,
  port: DEFAULT_API_PORT,
  corsOrigins: [DEFAULT_CORS_ORIGIN],
  enableApiDocs: false,
  supabaseUrl: 'https://academic-test.supabase.co',
  supabaseIssuer: 'https://academic-test.supabase.co/auth/v1',
  supabaseJwksUrl: 'https://academic-test.supabase.co/auth/v1/.well-known/jwks.json',
  supabaseJwtAudience: DEFAULT_SUPABASE_JWT_AUDIENCE,
  database: {
    host: '127.0.0.1',
    port: 5432,
    database: 'postgres',
    user: 'postgres',
    password: 'test-only-password',
    poolMax: DEFAULT_DATABASE_POOL_MAX,
    sslMode: 'disable'
  }
};

const INST_ID = '22222222-2222-4222-8222-222222222222';
const DEPT_ID = '33333333-3333-4333-8333-333333333333';
const PROG_ID = '44444444-4444-4444-8444-444444444444';
const OFFERING_ID = '55555555-5555-4555-8555-555555555555';
const CANONICAL_ID = '66666666-6666-4666-8666-666666666666';

interface RecordedQuery {
  text: string;
  values?: unknown[];
}

describe('AcademicModule public read-only catalog endpoints', () => {
  let app: NestFastifyApplication;
  let recordedQueries: RecordedQuery[] = [];
  let releaseSpy: ReturnType<typeof vi.fn>;

  beforeAll(async () => {
    releaseSpy = vi.fn();

    const fakePool = {
      connect: vi.fn(async () => {
        const fakeClient = {
          query: vi.fn(
            async (
              queryOrConfig: string | { text: string; values?: unknown[] },
              values?: unknown[]
            ) => {
              const text = typeof queryOrConfig === 'string' ? queryOrConfig : queryOrConfig.text;
              const params =
                typeof queryOrConfig === 'string' ? values : (queryOrConfig.values ?? values);
              recordedQueries.push({ text, values: params });

              const lower = text.toLowerCase();
              if (lower.includes('from "institutions"')) {
                return {
                  rows: [[INST_ID, 'lasu', 'Lagos State University', 'LASU', true]]
                };
              }
              if (lower.includes('from "departments"')) {
                return {
                  rows: [[DEPT_ID, INST_ID, 'computer-science', 'Computer Science']]
                };
              }
              if (lower.includes('from "programmes"')) {
                return {
                  rows: [[PROG_ID, DEPT_ID, 'lasu-csc-ft', 'B.Sc. Computer Science', 'full_time']]
                };
              }
              if (lower.includes('from "course_offerings"')) {
                return {
                  rows: [
                    [
                      OFFERING_ID,
                      PROG_ID,
                      CANONICAL_ID,
                      'csc-301',
                      'CSC 301',
                      'Data Structures',
                      '300L',
                      'first',
                      3,
                      true,
                      true
                    ]
                  ]
                };
              }
              return { rows: [] };
            }
          ),
          release: releaseSpy
        };
        return fakeClient as unknown as PoolClient;
      }),
      end: vi.fn(async () => undefined),
      on: vi.fn()
    } as unknown as Pool;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.forRoot(TEST_CONFIG)]
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(fakePool)
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApiApp(app, TEST_CONFIG);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  beforeEach(() => {
    recordedQueries = [];
    releaseSpy.mockClear();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('serves GET /api/v1/academic/institutions publicly inside a read-only anon transaction with allowlisted fields', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/academic/institutions?pilotOnly=true'
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      items: [
        {
          id: INST_ID,
          slug: 'lasu',
          name: 'Lagos State University',
          shortName: 'LASU',
          isPilotActive: true
        }
      ]
    });

    expect(recordedQueries[0]?.text).toBe('BEGIN READ ONLY');
    expect(recordedQueries[1]?.text).toBe('SET LOCAL ROLE anon');
    expect(recordedQueries[2]?.text).toContain("set_config('statement_timeout'");
    expect(recordedQueries[3]?.text).toContain('from "institutions"');
    expect(recordedQueries[3]?.text).toContain('"is_pilot_active" = $1');
    expect(recordedQueries[4]?.text).toBe('COMMIT');
    expect(releaseSpy).toHaveBeenCalledTimes(1);
  });

  it('serves GET /api/v1/academic/departments, programmes, and course-offerings publicly with filters', async () => {
    const deptRes = await app.inject({
      method: 'GET',
      url: `/api/v1/academic/departments?institutionId=${INST_ID}`
    });
    expect(deptRes.statusCode).toBe(200);
    expect(deptRes.json()).toEqual({
      items: [
        {
          id: DEPT_ID,
          institutionId: INST_ID,
          slug: 'computer-science',
          name: 'Computer Science'
        }
      ]
    });

    const progRes = await app.inject({
      method: 'GET',
      url: `/api/v1/academic/programmes?departmentId=${DEPT_ID}&programmeType=full_time`
    });
    expect(progRes.statusCode).toBe(200);
    expect(progRes.json()).toEqual({
      items: [
        {
          id: PROG_ID,
          departmentId: DEPT_ID,
          slug: 'lasu-csc-ft',
          name: 'B.Sc. Computer Science',
          programmeType: 'full_time'
        }
      ]
    });

    const offeringRes = await app.inject({
      method: 'GET',
      url: `/api/v1/academic/course-offerings?programmeId=${PROG_ID}&academicLevel=300L&semester=first&suggestedWeekOneOnly=true`
    });
    expect(offeringRes.statusCode).toBe(200);
    expect(offeringRes.json()).toEqual({
      items: [
        {
          id: OFFERING_ID,
          programmeId: PROG_ID,
          canonicalCourseId: CANONICAL_ID,
          slug: 'csc-301',
          courseCode: 'CSC 301',
          title: 'Data Structures',
          academicLevel: '300L',
          semester: 'first',
          units: 3,
          isSuggestedWeekOne: true,
          isOfficialReleased: true
        }
      ]
    });
  });

  it('rejects invalid UUIDs, enum values, and unknown query params with 400 before touching the database', async () => {
    const invalidUrls = [
      '/api/v1/academic/institutions?pilotOnly=yes',
      '/api/v1/academic/institutions?unknownParam=1',
      '/api/v1/academic/departments?institutionId=not-a-uuid',
      '/api/v1/academic/programmes?departmentId=12345',
      '/api/v1/academic/programmes?programmeType=weekend',
      '/api/v1/academic/course-offerings?programmeId=bad-uuid',
      '/api/v1/academic/course-offerings?academicLevel=900L',
      '/api/v1/academic/course-offerings?semester=third'
    ];

    for (const url of invalidUrls) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(400);
      const body = res.json() as { statusCode: number; error: string; message: string[] };
      expect(body.statusCode).toBe(400);
      expect(body.error).toBe('Bad Request');
      expect(Array.isArray(body.message)).toBe(true);
    }

    expect(recordedQueries).toHaveLength(0);
  });

  it('applies default limit 100 and explicit limit values directly in Drizzle SQL across all four catalog endpoints', async () => {
    const endpoints = [
      { url: '/api/v1/academic/institutions', table: 'from "institutions"' },
      { url: '/api/v1/academic/departments', table: 'from "departments"' },
      { url: '/api/v1/academic/programmes', table: 'from "programmes"' },
      { url: '/api/v1/academic/course-offerings', table: 'from "course_offerings"' }
    ];

    for (const endpoint of endpoints) {
      recordedQueries = [];
      const defaultRes = await app.inject({ method: 'GET', url: endpoint.url });
      expect(defaultRes.statusCode).toBe(200);
      const defaultSelect = recordedQueries.find((q) => q.text.toLowerCase().includes(endpoint.table));
      expect(defaultSelect).toBeDefined();
      expect(defaultSelect?.text.toLowerCase()).toContain('limit $');
      expect(defaultSelect?.values).toContain(100);

      recordedQueries = [];
      const customRes = await app.inject({ method: 'GET', url: `${endpoint.url}?limit=25` });
      expect(customRes.statusCode).toBe(200);
      const customSelect = recordedQueries.find((q) => q.text.toLowerCase().includes(endpoint.table));
      expect(customSelect).toBeDefined();
      expect(customSelect?.text.toLowerCase()).toContain('limit $');
      expect(customSelect?.values).toContain(25);
    }

    // Maximum allowed boundary (200) succeeds while preserving existing filters
    recordedQueries = [];
    const maxRes = await app.inject({
      method: 'GET',
      url: `/api/v1/academic/course-offerings?programmeId=${PROG_ID}&limit=200`
    });
    expect(maxRes.statusCode).toBe(200);
    const maxSelect = recordedQueries.find((q) => q.text.toLowerCase().includes('from "course_offerings"'));
    expect(maxSelect?.text.toLowerCase()).toContain('order by');
    expect(maxSelect?.text.toLowerCase()).toContain('limit $');
    expect(maxSelect?.values).toContain(PROG_ID);
    expect(maxSelect?.values).toContain(200);
  });

  it('rejects zero, negative, non-integer, >200, and non-numeric limit values with 400 before touching the database', async () => {
    const basePaths = [
      '/api/v1/academic/institutions',
      '/api/v1/academic/departments',
      '/api/v1/academic/programmes',
      '/api/v1/academic/course-offerings'
    ];
    const invalidLimits = ['0', '-1', '1.5', '201', 'abc', '', '01'];

    for (const basePath of basePaths) {
      for (const badLimit of invalidLimits) {
        const res = await app.inject({
          method: 'GET',
          url: `${basePath}?limit=${encodeURIComponent(badLimit)}`
        });
        expect(res.statusCode).toBe(400);
        const body = res.json() as { statusCode: number; error: string; message: string[] };
        expect(body.statusCode).toBe(400);
        expect(body.error).toBe('Bad Request');
        expect(Array.isArray(body.message)).toBe(true);
      }
    }

    expect(recordedQueries).toHaveLength(0);
  });
});

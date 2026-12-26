import 'reflect-metadata';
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

const TEST_SUPABASE_URL = 'https://profile-test.supabase.co';
const TEST_ISSUER = `${TEST_SUPABASE_URL}/auth/v1`;
const TEST_USER_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const OTHER_USER_ID = '99999999-8888-4777-8666-555555555555';

const TEST_CONFIG: ApiEnvConfig = {
  nodeEnv: 'test',
  host: DEFAULT_API_HOST,
  port: DEFAULT_API_PORT,
  corsOrigins: [DEFAULT_CORS_ORIGIN],
  enableApiDocs: false,
  supabaseUrl: TEST_SUPABASE_URL,
  supabaseIssuer: TEST_ISSUER,
  supabaseJwksUrl: `${TEST_SUPABASE_URL}/auth/v1/.well-known/jwks.json`,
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

interface RecordedDbQuery {
  text: string;
  values?: unknown[];
  rowMode?: string;
}

describe('GET /api/v1/profile/me (authenticated Drizzle + RLS endpoint)', () => {
  let app: NestFastifyApplication;
  let es256PrivateKey: KeyLike;

  let nextSelectRows: unknown[][] = [];
  let nextEnrolledCourseRows: unknown[][] = [];
  let nextUpdateReturningRows: unknown[][] = [[TEST_USER_ID]];
  let nextHierarchyRows: unknown[][] = [];
  let nextOfferingValidationRows: unknown[][] = [];
  let recordedQueries: RecordedDbQuery[] = [];
  let releaseSpy: ReturnType<typeof vi.fn>;
  let endSpy: ReturnType<typeof vi.fn>;

  const signToken = async (options?: { sub?: string; amr?: unknown }) => {
    const nowSec = Math.floor(Date.now() / 1000);
    return new SignJWT({
      email: 'ada@acadhub.study',
      role: 'authenticated',
      amr: options?.amr ?? [{ method: 'password', timestamp: nowSec }]
    })
      .setProtectedHeader({ alg: 'ES256', typ: 'JWT', kid: 'profile-es256-1' })
      .setSubject(options?.sub ?? TEST_USER_ID)
      .setIssuer(TEST_ISSUER)
      .setAudience(DEFAULT_SUPABASE_JWT_AUDIENCE)
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 300)
      .sign(es256PrivateKey);
  };

  beforeAll(async () => {
    const keyPair = await generateKeyPair('ES256');
    es256PrivateKey = keyPair.privateKey;
    const publicJwk = await exportJWK(keyPair.publicKey);
    const localJwks = createLocalJWKSet({
      keys: [{ ...publicJwk, kid: 'profile-es256-1', alg: 'ES256', use: 'sig' }]
    });

    releaseSpy = vi.fn();
    endSpy = vi.fn(async () => undefined);

    const fakePool = {
      connect: vi.fn(async () => {
        const fakeClient = {
          query: vi.fn(
            async (
              queryOrConfig: string | { text: string; values?: unknown[]; rowMode?: string },
              values?: unknown[]
            ) => {
              const text = typeof queryOrConfig === 'string' ? queryOrConfig : queryOrConfig.text;
              const params =
                typeof queryOrConfig === 'string' ? values : (queryOrConfig.values ?? values);
              const rowMode = typeof queryOrConfig === 'string' ? undefined : queryOrConfig.rowMode;
              recordedQueries.push({ text, values: params, rowMode });

              const lower = text.toLowerCase();
              if (lower.startsWith('update "profiles"')) {
                return { rows: nextUpdateReturningRows };
              }
              if (lower.includes('from "programmes"') && lower.includes('inner join "departments"')) {
                return { rows: nextHierarchyRows };
              }
              if (lower.includes('from "student_courses"') && lower.includes('inner join "course_offerings"')) {
                return { rows: nextEnrolledCourseRows };
              }
              if (lower.includes('from "course_offerings"')) {
                return { rows: nextOfferingValidationRows };
              }
              if (lower.includes('from "profiles"')) {
                return { rows: nextSelectRows };
              }
              return { rows: [] };
            }
          ),
          release: releaseSpy
        };
        return fakeClient as unknown as PoolClient;
      }),
      end: endSpy,
      on: vi.fn()
    } as unknown as Pool;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.forRoot(TEST_CONFIG)]
    })
      .overrideProvider(SUPABASE_JWKS_RESOLVER)
      .useValue(localJwks)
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
    nextSelectRows = [];
    nextEnrolledCourseRows = [];
    nextUpdateReturningRows = [[TEST_USER_ID]];
    nextHierarchyRows = [];
    nextOfferingValidationRows = [];
    releaseSpy.mockClear();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    expect(endSpy).toHaveBeenCalledTimes(1);
  });

  it('rejects unauthenticated requests and password-recovery tokens with 401 before touching the database', async () => {
    const unauth = await app.inject({
      method: 'GET',
      url: '/api/v1/profile/me'
    });
    expect(unauth.statusCode).toBe(401);
    expect(recordedQueries).toHaveLength(0);

    const recoveryToken = await signToken({
      amr: [{ method: 'recovery', timestamp: Math.floor(Date.now() / 1000) }]
    });
    const recoveryRes = await app.inject({
      method: 'GET',
      url: '/api/v1/profile/me',
      headers: { authorization: `Bearer ${recoveryToken}` }
    });
    expect(recoveryRes.statusCode).toBe(401);
    expect(recordedQueries).toHaveLength(0);
  });

  it('returns 200 with the authenticated student profile and joined academic hierarchy, enforcing RLS context and explicit user ID filter', async () => {
    const createdAt = new Date('2026-09-01T10:00:00.000Z');
    const updatedAt = new Date('2026-10-01T12:30:00.000Z');
    // Column order matches ProfileService select projection
    nextSelectRows = [
      [
        TEST_USER_ID,
        'Ada Lovelace',
        'Ada',
        'student',
        '300L',
        'first',
        'mixed',
        'Weekday Evenings',
        true,
        '@ada_csc',
        'Silver',
        5,
        7,
        true,
        '22:00:00',
        '06:00:00',
        createdAt,
        updatedAt,
        'inst-1',
        'unilag',
        'University of Lagos',
        'UNILAG',
        'dept-1',
        'computer-science',
        'Computer Science',
        'prog-1',
        'bsc-csc-ft',
        'B.Sc. Computer Science',
        'full_time'
      ]
    ];

    const token = await signToken({ sub: TEST_USER_ID });
    // Even if a caller attempts to pass another userId in query params, it MUST be ignored
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/profile/me?userId=${OTHER_USER_ID}`,
      headers: { authorization: `Bearer ${token}` }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      id: TEST_USER_ID,
      fullName: 'Ada Lovelace',
      firstName: 'Ada',
      role: 'student',
      academicLevel: '300L',
      activeSemester: 'first',
      studyStyle: 'mixed',
      preferredSlot: 'Weekday Evenings',
      optInMatching: true,
      contactHandle: '@ada_csc',
      studyTier: 'Silver',
      onboardingCompletedSteps: 5,
      onboardingTotalSteps: 7,
      courseSelectionStatus: 'not_started',
      ndpaAnalyticsConsent: true,
      quietHoursStart: '22:00:00',
      quietHoursEnd: '06:00:00',
      institution: {
        id: 'inst-1',
        slug: 'unilag',
        name: 'University of Lagos',
        shortName: 'UNILAG'
      },
      department: {
        id: 'dept-1',
        slug: 'computer-science',
        name: 'Computer Science'
      },
      programme: {
        id: 'prog-1',
        slug: 'bsc-csc-ft',
        name: 'B.Sc. Computer Science',
        programmeType: 'full_time'
      },
      enrolledCourses: [],
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString()
    });

    // Verify transaction-scoped RLS setup + explicit WHERE profiles.id = $1 with verified user ID
    expect(recordedQueries[0]?.text).toBe('BEGIN');
    expect(recordedQueries[1]?.text).toBe('SET LOCAL ROLE authenticated');
    expect(recordedQueries[2]?.text).toContain("set_config('request.jwt.claims', $1, true)");
    expect(recordedQueries[2]?.values?.[1]).toBe(TEST_USER_ID);

    const selectQuery = recordedQueries[3];
    expect(selectQuery?.text).toContain('from "profiles"');
    expect(selectQuery?.text).toContain('left join "institutions"');
    expect(selectQuery?.text).toContain('left join "departments"');
    expect(selectQuery?.text).toContain('left join "programmes"');
    expect(selectQuery?.text).toContain('where "profiles"."id" = $1');
    expect(selectQuery?.values).toContain(TEST_USER_ID);
    expect(selectQuery?.values).not.toContain(OTHER_USER_ID);

    const enrolledQuery = recordedQueries[4];
    expect(enrolledQuery?.text).toContain('from "student_courses"');
    expect(enrolledQuery?.text).toContain('inner join "course_offerings"');
    expect(enrolledQuery?.text).toContain('where "student_courses"."user_id" = $1');
    expect(enrolledQuery?.values).toEqual([TEST_USER_ID]);
    expect(enrolledQuery?.values).not.toContain(OTHER_USER_ID);

    expect(recordedQueries[5]?.text).toBe('COMMIT');
    expect(releaseSpy).toHaveBeenCalledTimes(1);
  });

  it('returns RLS-scoped enrolledCourses in GET /api/v1/profile/me strictly for the authenticated user', async () => {
    const now = new Date('2026-12-14T08:00:00.000Z');
    const offering1 = '55555555-5555-4555-8555-555555555555';
    const canonical1 = '66666666-6666-4666-8666-666666666666';
    const offering2 = '77777777-7777-4777-8777-777777777777';
    const canonical2 = '88888888-8888-4888-8888-888888888888';

    nextSelectRows = [
      [
        TEST_USER_ID,
        'Ada Lovelace',
        'Ada',
        'student',
        '300L',
        'first',
        'mixed',
        'Weekday Evenings',
        true,
        '@ada_csc',
        'Silver',
        6,
        6,
        true,
        '22:00:00',
        '06:00:00',
        now,
        now,
        'inst-1',
        'lasu',
        'Lagos State University',
        'LASU',
        'dept-1',
        'computer-science',
        'Computer Science',
        'prog-1',
        'lasu-cs-full-time',
        'B.Sc. Computer Science (Full-Time)',
        'full_time'
      ]
    ];
    nextEnrolledCourseRows = [
      [offering1, canonical1, 'csc-301', 'CSC 301', 'Data Structures & Algorithms', '300L', 'first', 3],
      [offering2, canonical2, 'csc-305', 'CSC 305', 'Operating Systems', '300L', 'first', 3]
    ];

    const token = await signToken({ sub: TEST_USER_ID });
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/profile/me?userId=${OTHER_USER_ID}`,
      headers: { authorization: `Bearer ${token}` }
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      id: string;
      enrolledCourses: Array<{
        courseOfferingId: string;
        canonicalCourseId: string;
        slug: string;
        courseCode: string;
        title: string;
        academicLevel: string;
        semester: string;
        units: number;
      }>;
    };
    expect(body.id).toBe(TEST_USER_ID);
    expect(body.enrolledCourses).toEqual([
      {
        courseOfferingId: offering1,
        canonicalCourseId: canonical1,
        slug: 'csc-301',
        courseCode: 'CSC 301',
        title: 'Data Structures & Algorithms',
        academicLevel: '300L',
        semester: 'first',
        units: 3
      },
      {
        courseOfferingId: offering2,
        canonicalCourseId: canonical2,
        slug: 'csc-305',
        courseCode: 'CSC 305',
        title: 'Operating Systems',
        academicLevel: '300L',
        semester: 'first',
        units: 3
      }
    ]);

    const enrolledQuery = recordedQueries.find(
      (q) =>
        q.text.toLowerCase().includes('from "student_courses"') &&
        q.text.toLowerCase().includes('inner join "course_offerings"')
    );
    expect(enrolledQuery).toBeDefined();
    expect(enrolledQuery?.values).toEqual([TEST_USER_ID]);
    expect(enrolledQuery?.values).not.toContain(OTHER_USER_ID);
    expect(recordedQueries[recordedQueries.length - 1]?.text).toBe('COMMIT');
  });

  it('returns null institution, department, and programme when optional profile FKs are unset', async () => {
    const now = new Date('2026-10-15T08:00:00.000Z');
    nextSelectRows = [
      [
        TEST_USER_ID,
        'Chidi Okafor',
        'Chidi',
        'student',
        null,
        'first',
        'mixed',
        'Weekday Evenings',
        false,
        null,
        'New',
        0,
        7,
        true,
        '22:00:00',
        '06:00:00',
        now,
        now,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null
      ]
    ];

    const token = await signToken({ sub: TEST_USER_ID });
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/profile/me',
      headers: { authorization: `Bearer ${token}` }
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as Record<string, unknown>;
    expect(body.id).toBe(TEST_USER_ID);
    expect(body.institution).toBeNull();
    expect(body.department).toBeNull();
    expect(body.programme).toBeNull();
    expect(releaseSpy).toHaveBeenCalledTimes(1);
  });

  it('returns 404 when no profile exists for the authenticated user and cleanly rolls back and releases the connection', async () => {
    nextSelectRows = [];
    const token = await signToken({ sub: TEST_USER_ID });

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/profile/me',
      headers: { authorization: `Bearer ${token}` }
    });

    expect(response.statusCode).toBe(404);
    expect((response.json() as { message: string }).message).toBe('Profile not found.');
    expect(recordedQueries[recordedQueries.length - 1]?.text).toBe('ROLLBACK');
    expect(releaseSpy).toHaveBeenCalledTimes(1);
  });

  it('PATCH /api/v1/profile/me rejects unauthenticated/recovery tokens and rejects privileged or unknown fields with 400', async () => {
    const unauth = await app.inject({
      method: 'PATCH',
      url: '/api/v1/profile/me',
      payload: { fullName: 'Ada Updated' }
    });
    expect(unauth.statusCode).toBe(401);

    const recoveryToken = await signToken({
      amr: [{ method: 'recovery', timestamp: Math.floor(Date.now() / 1000) }]
    });
    const recoveryRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/profile/me',
      headers: { authorization: `Bearer ${recoveryToken}` },
      payload: { fullName: 'Ada Updated' }
    });
    expect(recoveryRes.statusCode).toBe(401);

    const token = await signToken({ sub: TEST_USER_ID });
    const rejectedPayloads: Record<string, unknown>[] = [
      {},
      { role: 'owner' },
      { studyTier: 'Gold' },
      { id: OTHER_USER_ID, fullName: 'Spoof' },
      { userId: OTHER_USER_ID, fullName: 'Spoof' },
      { firstName: 'GeneratedCol' },
      { quietHoursStart: '25:99' },
      { academicLevel: '600L' }
    ];

    for (const payload of rejectedPayloads) {
      const res = await app.inject({
        method: 'PATCH',
        url: '/api/v1/profile/me',
        headers: { authorization: `Bearer ${token}` },
        payload
      });
      expect(res.statusCode).toBe(400);
    }

    expect(recordedQueries).toHaveLength(0);
  });

  it('PATCH /api/v1/profile/me updates allowlisted fields strictly for the verified JWT user under RLS', async () => {
    const now = new Date('2026-12-12T10:00:00.000Z');
    nextUpdateReturningRows = [[TEST_USER_ID]];
    nextSelectRows = [
      [
        TEST_USER_ID,
        'Adaeze Okafor',
        'Adaeze',
        'student',
        '400L',
        'second',
        'quiet',
        'Morning',
        true,
        '@adaeze',
        'Silver',
        6,
        6,
        false,
        '21:30:00',
        '06:30:00',
        now,
        now,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null
      ]
    ];

    const token = await signToken({ sub: TEST_USER_ID });
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/profile/me?userId=${OTHER_USER_ID}`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fullName: 'Adaeze Okafor',
        academicLevel: '400L',
        activeSemester: 'second',
        studyStyle: 'quiet',
        preferredSlot: 'Morning',
        optInMatching: true,
        contactHandle: '@adaeze',
        ndpaAnalyticsConsent: false,
        quietHoursStart: '21:30',
        quietHoursEnd: '06:30'
      }
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { id: string; fullName: string; academicLevel: string };
    expect(body.id).toBe(TEST_USER_ID);
    expect(body.fullName).toBe('Adaeze Okafor');
    expect(body.academicLevel).toBe('400L');

    const updateQuery = recordedQueries.find((q) => q.text.toLowerCase().startsWith('update "profiles"'));
    expect(updateQuery).toBeDefined();
    expect(updateQuery?.values).toContain(TEST_USER_ID);
    expect(updateQuery?.values).not.toContain(OTHER_USER_ID);
    expect(recordedQueries[recordedQueries.length - 1]?.text).toBe('COMMIT');
    expect(releaseSpy).toHaveBeenCalledTimes(1);
  });

  it('PUT /api/v1/profile/onboarding validates auth, required fields, catalog UUIDs, hierarchy, and offerings', async () => {
    const instId = '22222222-2222-4222-8222-222222222222';
    const deptId = '33333333-3333-4333-8333-333333333333';
    const progId = '44444444-4444-4444-8444-444444444444';
    const off1 = '55555555-5555-4555-8555-555555555555';
    const off2 = '66666666-6666-4666-8666-666666666666';

    const unauth = await app.inject({
      method: 'PUT',
      url: '/api/v1/profile/onboarding',
      payload: {
        institutionId: instId,
        departmentId: deptId,
        programmeId: progId,
        academicLevel: '300L',
        activeSemester: 'first'
      }
    });
    expect(unauth.statusCode).toBe(401);

    const token = await signToken({ sub: TEST_USER_ID });

    // Missing required fields & malformed UUIDs & spoofed ownership rejected before DB
    for (const badBody of [
      {},
      { institutionId: instId, academicLevel: '300L', activeSemester: 'first' },
      {
        institutionId: 'not-a-uuid',
        departmentId: deptId,
        programmeId: progId,
        academicLevel: '300L',
        activeSemester: 'first'
      },
      {
        institutionId: instId,
        departmentId: deptId,
        programmeId: progId,
        academicLevel: '300L',
        activeSemester: 'first',
        userId: OTHER_USER_ID
      }
    ]) {
      const badRes = await app.inject({
        method: 'PUT',
        url: '/api/v1/profile/onboarding',
        headers: { authorization: `Bearer ${token}` },
        payload: badBody
      });
      expect(badRes.statusCode).toBe(400);
    }
    expect(recordedQueries).toHaveLength(0);

    // Nonexistent / mismatched hierarchy rolls back with 400 before updating profiles
    nextHierarchyRows = [];
    const badHierarchyRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/profile/onboarding',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        institutionId: instId,
        departmentId: deptId,
        programmeId: progId,
        academicLevel: '300L',
        activeSemester: 'first'
      }
    });
    expect(badHierarchyRes.statusCode).toBe(400);
    expect(recordedQueries.some((q) => q.text.toLowerCase().startsWith('update "profiles"'))).toBe(false);
    expect(recordedQueries[recordedQueries.length - 1]?.text).toBe('ROLLBACK');

    // Invalid courseOfferingIds (only 1 of 2 valid) rolls back with 400
    recordedQueries = [];
    nextHierarchyRows = [[progId, deptId, instId]];
    nextOfferingValidationRows = [[off1]];
    const badOfferingsRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/profile/onboarding',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        institutionId: instId,
        departmentId: deptId,
        programmeId: progId,
        academicLevel: '300L',
        activeSemester: 'first',
        courseOfferingIds: [off1, off2]
      }
    });
    expect(badOfferingsRes.statusCode).toBe(400);
    expect(recordedQueries.some((q) => q.text.toLowerCase().startsWith('update "profiles"'))).toBe(false);
    expect(recordedQueries[recordedQueries.length - 1]?.text).toBe('ROLLBACK');

    // Valid onboarding persists FKs, aligns onboardingTotalSteps to 6, and syncs student_courses
    recordedQueries = [];
    const now = new Date('2026-12-13T10:00:00.000Z');
    nextHierarchyRows = [[progId, deptId, instId]];
    nextOfferingValidationRows = [[off1], [off2]];
    nextUpdateReturningRows = [[TEST_USER_ID]];
    nextSelectRows = [
      [
        TEST_USER_ID,
        'Ada Lovelace',
        'Ada',
        'student',
        '300L',
        'first',
        'mixed',
        'Weekday Evenings',
        true,
        null,
        'New',
        6,
        6,
        true,
        '22:00:00',
        '06:00:00',
        now,
        now,
        instId,
        'lasu',
        'Lagos State University',
        'LASU',
        deptId,
        'computer-science',
        'Computer Science',
        progId,
        'lasu-csc-ft',
        'B.Sc. Computer Science',
        'full_time'
      ]
    ];

    const okRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/profile/onboarding',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        institutionId: instId,
        departmentId: deptId,
        programmeId: progId,
        academicLevel: '300L',
        activeSemester: 'first',
        optInMatching: true,
        courseOfferingIds: [off1, off2]
      }
    });

    expect(okRes.statusCode).toBe(200);
    const okBody = okRes.json() as {
      id: string;
      onboardingCompletedSteps: number;
      onboardingTotalSteps: number;
      institution: { id: string } | null;
      department: { id: string } | null;
      programme: { id: string } | null;
    };
    expect(okBody.id).toBe(TEST_USER_ID);
    expect(okBody.onboardingCompletedSteps).toBe(6);
    expect(okBody.onboardingTotalSteps).toBe(6);
    expect(okBody.institution?.id).toBe(instId);
    expect(okBody.department?.id).toBe(deptId);
    expect(okBody.programme?.id).toBe(progId);

    const updateQuery = recordedQueries.find((q) => q.text.toLowerCase().startsWith('update "profiles"'));
    expect(updateQuery?.values).toContain(instId);
    expect(updateQuery?.values).toContain(deptId);
    expect(updateQuery?.values).toContain(progId);
    expect(updateQuery?.values).toContain(TEST_USER_ID);

    expect(recordedQueries.some((q) => q.text.toLowerCase().includes('delete from "student_courses"'))).toBe(true);
    expect(recordedQueries.some((q) => q.text.toLowerCase().includes('insert into "student_courses"'))).toBe(true);
    expect(recordedQueries[recordedQueries.length - 1]?.text).toBe('COMMIT');
  });

  it('PUT /api/v1/profile/onboarding preserves existing optional preferences and student_courses when omitted', async () => {
    const instId = '22222222-2222-4222-8222-222222222222';
    const deptId = '33333333-3333-4333-8333-333333333333';
    const progId = '44444444-4444-4444-8444-444444444444';
    const now = new Date('2026-12-13T11:00:00.000Z');

    nextHierarchyRows = [[progId, deptId, instId]];
    nextUpdateReturningRows = [[TEST_USER_ID]];
    // Existing saved preferences returned after UPDATE: quiet / Morning / optInMatching=true
    nextSelectRows = [
      [
        TEST_USER_ID,
        'Ada Lovelace',
        'Ada',
        'student',
        '300L',
        'first',
        'quiet',
        'Morning',
        true,
        '@ada_csc',
        'Silver',
        6,
        6,
        true,
        '22:00:00',
        '06:00:00',
        now,
        now,
        instId,
        'lasu',
        'Lagos State University',
        'LASU',
        deptId,
        'computer-science',
        'Computer Science',
        progId,
        'lasu-csc-ft',
        'B.Sc. Computer Science',
        'full_time'
      ]
    ];

    const token = await signToken({ sub: TEST_USER_ID });
    const res = await app.inject({
      method: 'PUT',
      url: '/api/v1/profile/onboarding',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        institutionId: instId,
        departmentId: deptId,
        programmeId: progId,
        academicLevel: '300L',
        activeSemester: 'first'
      }
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      studyStyle: string;
      preferredSlot: string;
      optInMatching: boolean;
    };
    expect(body.studyStyle).toBe('quiet');
    expect(body.preferredSlot).toBe('Morning');
    expect(body.optInMatching).toBe(true);

    const updateQuery = recordedQueries.find((q) => q.text.toLowerCase().startsWith('update "profiles"'));
    expect(updateQuery).toBeDefined();
    expect(updateQuery?.text.toLowerCase()).not.toContain('"study_style"');
    expect(updateQuery?.text.toLowerCase()).not.toContain('"preferred_slot"');
    expect(updateQuery?.text.toLowerCase()).not.toContain('"opt_in_matching"');

    // Existing enrollments are untouched when courseOfferingIds is omitted
    expect(recordedQueries.some((q) => q.text.toLowerCase().includes('delete from "student_courses"'))).toBe(false);
    expect(recordedQueries.some((q) => q.text.toLowerCase().includes('insert into "student_courses"'))).toBe(false);
    expect(recordedQueries[recordedQueries.length - 1]?.text).toBe('COMMIT');
    expect(releaseSpy).toHaveBeenCalledTimes(1);
  });

  it('PUT /api/v1/profile/onboarding persists explicitly supplied studyStyle, preferredSlot, and optInMatching', async () => {
    const instId = '22222222-2222-4222-8222-222222222222';
    const deptId = '33333333-3333-4333-8333-333333333333';
    const progId = '44444444-4444-4444-8444-444444444444';
    const now = new Date('2026-12-13T11:15:00.000Z');

    nextHierarchyRows = [[progId, deptId, instId]];
    nextUpdateReturningRows = [[TEST_USER_ID]];
    nextSelectRows = [
      [
        TEST_USER_ID,
        'Ada Lovelace',
        'Ada',
        'student',
        '300L',
        'first',
        'discussion',
        'Weekend Afternoons',
        false,
        null,
        'New',
        6,
        6,
        true,
        '22:00:00',
        '06:00:00',
        now,
        now,
        instId,
        'lasu',
        'Lagos State University',
        'LASU',
        deptId,
        'computer-science',
        'Computer Science',
        progId,
        'lasu-csc-ft',
        'B.Sc. Computer Science',
        'full_time'
      ]
    ];

    const token = await signToken({ sub: TEST_USER_ID });
    const res = await app.inject({
      method: 'PUT',
      url: '/api/v1/profile/onboarding',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        institutionId: instId,
        departmentId: deptId,
        programmeId: progId,
        academicLevel: '300L',
        activeSemester: 'first',
        studyStyle: 'discussion',
        preferredSlot: 'Weekend Afternoons',
        optInMatching: false
      }
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      studyStyle: string;
      preferredSlot: string;
      optInMatching: boolean;
    };
    expect(body.studyStyle).toBe('discussion');
    expect(body.preferredSlot).toBe('Weekend Afternoons');
    expect(body.optInMatching).toBe(false);

    const updateQuery = recordedQueries.find((q) => q.text.toLowerCase().startsWith('update "profiles"'));
    expect(updateQuery).toBeDefined();
    expect(updateQuery?.text.toLowerCase()).toContain('"study_style"');
    expect(updateQuery?.text.toLowerCase()).toContain('"preferred_slot"');
    expect(updateQuery?.text.toLowerCase()).toContain('"opt_in_matching"');
    expect(updateQuery?.values).toContain('discussion');
    expect(updateQuery?.values).toContain('Weekend Afternoons');
    expect(updateQuery?.values).toContain(false);
    expect(recordedQueries[recordedQueries.length - 1]?.text).toBe('COMMIT');
  });

  it('PUT /api/v1/profile/onboarding rejects empty courseOfferingIds with 400 and deduplicates valid courseOfferingIds', async () => {
    const instId = '22222222-2222-4222-8222-222222222222';
    const deptId = '33333333-3333-4333-8333-333333333333';
    const progId = '44444444-4444-4444-8444-444444444444';
    const off1 = '55555555-5555-4555-8555-555555555555';
    const now = new Date('2026-12-13T11:30:00.000Z');
    const token = await signToken({ sub: TEST_USER_ID });

    // Empty array must be rejected with 400 before touching the database
    const emptyRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/profile/onboarding',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        institutionId: instId,
        departmentId: deptId,
        programmeId: progId,
        academicLevel: '300L',
        activeSemester: 'first',
        courseOfferingIds: []
      }
    });
    expect(emptyRes.statusCode).toBe(400);
    expect(recordedQueries).toHaveLength(0);

    // Duplicate IDs are deduplicated before programme validation and student_courses insert
    nextHierarchyRows = [[progId, deptId, instId]];
    nextOfferingValidationRows = [[off1]];
    nextUpdateReturningRows = [[TEST_USER_ID]];
    nextSelectRows = [
      [
        TEST_USER_ID,
        'Ada Lovelace',
        'Ada',
        'student',
        '300L',
        'first',
        'mixed',
        'Weekday Evenings',
        false,
        null,
        'New',
        6,
        6,
        true,
        '22:00:00',
        '06:00:00',
        now,
        now,
        instId,
        'lasu',
        'Lagos State University',
        'LASU',
        deptId,
        'computer-science',
        'Computer Science',
        progId,
        'lasu-csc-ft',
        'B.Sc. Computer Science',
        'full_time'
      ]
    ];

    const dedupRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/profile/onboarding',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        institutionId: instId,
        departmentId: deptId,
        programmeId: progId,
        academicLevel: '300L',
        activeSemester: 'first',
        courseOfferingIds: [off1, off1]
      }
    });

    expect(dedupRes.statusCode).toBe(200);
    const insertQuery = recordedQueries.find((q) =>
      q.text.toLowerCase().includes('insert into "student_courses"')
    );
    expect(insertQuery).toBeDefined();
    expect(insertQuery?.values).toEqual([TEST_USER_ID, off1]);
    expect(recordedQueries[recordedQueries.length - 1]?.text).toBe('COMMIT');
  });
});

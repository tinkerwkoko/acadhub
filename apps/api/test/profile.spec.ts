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

              if (text.toLowerCase().includes('from "profiles"')) {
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

    expect(recordedQueries[4]?.text).toBe('COMMIT');
    expect(releaseSpy).toHaveBeenCalledTimes(1);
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
});

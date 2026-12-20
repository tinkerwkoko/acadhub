import 'reflect-metadata';
import type { IncomingHttpHeaders } from 'node:http';
import { Writable } from 'node:stream';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpException, HttpStatus, Logger, type ArgumentsHost } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import Fastify from 'fastify';
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type JWTVerifyGetKey,
  type KeyLike
} from 'jose';
import type { Pool, PoolClient } from 'pg';
import { AppModule } from '../src/app.module';
import {
  configureApiApp,
  createFastifyLoggerOptions,
  resolveRequestId
} from '../src/app.factory';
import { API_ERROR_CODES } from '../src/common/api-errors';
import { GlobalExceptionFilter } from '../src/common/global-exception.filter';
import {
  DEFAULT_API_HOST,
  DEFAULT_API_PORT,
  DEFAULT_CORS_ORIGIN,
  DEFAULT_DATABASE_POOL_MAX,
  DEFAULT_SUPABASE_JWT_AUDIENCE,
  type ApiEnvConfig
} from '../src/config/env';
import { DATABASE_POOL, DatabaseService } from '../src/database/database.service';
import { SUPABASE_JWKS_RESOLVER } from '../src/modules/auth/auth.types';

const TEST_SUPABASE_URL = 'https://reliability-test.supabase.co';
const TEST_ISSUER = `${TEST_SUPABASE_URL}/auth/v1`;
const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const POD_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const COURSE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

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
    password: 'sentinel-reliability-db-secret',
    poolMax: DEFAULT_DATABASE_POOL_MAX,
    sslMode: 'disable'
  }
};

function makeProfileRow(userId: string): unknown[] {
  const now = new Date('2026-12-14T10:00:00.000Z');
  return [
    userId,
    'Adaeze Okafor',
    'Adaeze',
    'student',
    '300L',
    'first',
    'mixed',
    'Weekday Evenings',
    true,
    '@adaeze',
    'Silver',
    6,
    6,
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
  ];
}

describe('AcadHub API Reliability, Dependency Resilience, and Health Probes', () => {
  let app: NestFastifyApplication;
  let dbService: DatabaseService;
  let es256PrivateKey: KeyLike;
  let localJwks: JWTVerifyGetKey;

  let jwksFailure: Error | null = null;
  let connectFailure: Error | null = null;
  let connectHang = false;
  let queryFailure: Error | null = null;
  let podCreatorId = OTHER_USER_ID;
  let releaseArgs: unknown[] = [];

  const signToken = async (options?: {
    sub?: string;
    expOffsetSec?: number;
    alg?: 'ES256' | 'HS256';
  }) => {
    const nowSec = Math.floor(Date.now() / 1000);
    return new SignJWT({
      email: 'ada@acadhub.study',
      role: 'authenticated',
      amr: [{ method: 'password', timestamp: nowSec }]
    })
      .setProtectedHeader({ alg: options?.alg ?? 'ES256', typ: 'JWT', kid: 'rel-es256-1' })
      .setSubject(options?.sub ?? USER_ID)
      .setIssuer(TEST_ISSUER)
      .setAudience(DEFAULT_SUPABASE_JWT_AUDIENCE)
      .setIssuedAt(nowSec - 60)
      .setExpirationTime(nowSec + (options?.expOffsetSec ?? 300))
      .sign(es256PrivateKey);
  };

  beforeAll(async () => {
    const keyPair = await generateKeyPair('ES256');
    es256PrivateKey = keyPair.privateKey;
    const publicJwk = await exportJWK(keyPair.publicKey);
    localJwks = createLocalJWKSet({
      keys: [{ ...publicJwk, kid: 'rel-es256-1', alg: 'ES256', use: 'sig' }]
    });

    const controllableJwks: JWTVerifyGetKey = async (protectedHeader, token) => {
      if (jwksFailure) {
        throw jwksFailure;
      }
      return localJwks(protectedHeader, token);
    };

    const fakePool = {
      connect: vi.fn(async () => {
        if (connectHang) {
          return new Promise<PoolClient>(() => {
            // intentionally hangs until readiness timeout fires
          });
        }
        if (connectFailure) {
          throw connectFailure;
        }

        const fakeClient = {
          query: vi.fn(
            async (
              queryOrConfig: string | { text: string; values?: unknown[] }
            ) => {
              const text = typeof queryOrConfig === 'string' ? queryOrConfig : queryOrConfig.text;
              const lower = text.toLowerCase();

              if (
                lower === 'begin' ||
                lower === 'begin read only' ||
                lower === 'commit' ||
                lower === 'rollback' ||
                lower.startsWith('set local role') ||
                lower.includes('set_config')
              ) {
                return { rows: [] };
              }

              if (queryFailure) {
                throw queryFailure;
              }

              if (lower === 'select 1') {
                return { rows: [[1]] };
              }

              if (lower.includes('from "profiles"')) {
                return { rows: [makeProfileRow(USER_ID)] };
              }

              if (lower.includes('from "student_courses"')) {
                return { rows: [] };
              }

              if (
                lower.includes('from "course_pods"') &&
                lower.includes('inner join "course_offerings"')
              ) {
                const now = new Date('2026-12-14T10:00:00.000Z');
                return {
                  rows: [
                    [
                      POD_ID,
                      COURSE_ID,
                      'CSC 301 Pod',
                      'Algorithms',
                      'Tue 7pm',
                      'open',
                      5,
                      podCreatorId,
                      'active',
                      now,
                      now,
                      'CSC 301',
                      'Data Structures & Algorithms',
                      '300L',
                      'first'
                    ]
                  ]
                };
              }

              return { rows: [] };
            }
          ),
          release: vi.fn((arg?: unknown) => {
            releaseArgs.push(arg);
          })
        };

        return fakeClient as unknown as PoolClient;
      }),
      end: vi.fn(async () => undefined),
      on: vi.fn()
    } as unknown as Pool;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.forRoot(TEST_CONFIG)]
    })
      .overrideProvider(SUPABASE_JWKS_RESOLVER)
      .useValue(controllableJwks)
      .overrideProvider(DATABASE_POOL)
      .useValue(fakePool)
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter({
        genReqId: (req: { headers: IncomingHttpHeaders }) =>
          resolveRequestId(req.headers['x-request-id'])
      })
    );
    configureApiApp(app, TEST_CONFIG);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    dbService = moduleRef.get(DatabaseService);
  });

  beforeEach(() => {
    jwksFailure = null;
    connectFailure = null;
    connectHang = false;
    queryFailure = null;
    podCreatorId = OTHER_USER_ID;
    releaseArgs = [];
  });

  afterAll(async () => {
    await app.close();
  });

  it('propagates valid X-Request-Id headers, replaces unsafe ones, and standardises 4xx error codes', async () => {
    // Valid correlation ID echoed in header and JSON body
    const missingAuth = await app.inject({
      method: 'GET',
      url: '/api/v1/profile/me',
      headers: { 'x-request-id': 'trace-staging-001' }
    });
    expect(missingAuth.statusCode).toBe(401);
    expect(missingAuth.headers['x-request-id']).toBe('trace-staging-001');
    expect(missingAuth.json()).toEqual({
      statusCode: 401,
      error: 'Unauthorized',
      code: API_ERROR_CODES.AUTH_MISSING_TOKEN,
      message: 'Missing authentication token.',
      requestId: 'trace-staging-001'
    });

    // Malformed auth header -> AUTH_INVALID_HEADER
    const badHeader = await app.inject({
      method: 'GET',
      url: '/api/v1/profile/me',
      headers: {
        authorization: 'Token abc123',
        'x-request-id': 'invalid id with spaces\r\n'
      }
    });
    expect(badHeader.statusCode).toBe(401);
    const badHeaderBody = badHeader.json() as Record<string, unknown>;
    expect(badHeaderBody.code).toBe(API_ERROR_CODES.AUTH_INVALID_HEADER);
    expect(badHeaderBody.requestId).not.toContain('invalid id');
    expect(badHeader.headers['x-request-id']).toBe(badHeaderBody.requestId);

    // Expired JWT -> AUTH_TOKEN_EXPIRED
    const expiredToken = await signToken({ expOffsetSec: -10 });
    const expiredRes = await app.inject({
      method: 'GET',
      url: '/api/v1/profile/me',
      headers: { authorization: `Bearer ${expiredToken}` }
    });
    expect(expiredRes.statusCode).toBe(401);
    expect(expiredRes.json()).toMatchObject({
      statusCode: 401,
      code: API_ERROR_CODES.AUTH_TOKEN_EXPIRED
    });

    // Cross-user forbidden edit -> 403 AUTH_FORBIDDEN
    const validToken = await signToken();
    const forbiddenRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/pods/${POD_ID}`,
      headers: { authorization: `Bearer ${validToken}` },
      payload: { name: 'Unauthorized Edit' }
    });
    expect(forbiddenRes.statusCode).toBe(403);
    expect(forbiddenRes.json()).toMatchObject({
      statusCode: 403,
      error: 'Forbidden',
      code: API_ERROR_CODES.AUTH_FORBIDDEN
    });

    // Validation error -> 400 VALIDATION_ERROR
    const invalidRes = await app.inject({
      method: 'GET',
      url: '/api/v1/academic/institutions?limit=0'
    });
    expect(invalidRes.statusCode).toBe(400);
    expect(invalidRes.json()).toMatchObject({
      statusCode: 400,
      error: 'Bad Request',
      code: API_ERROR_CODES.VALIDATION_ERROR
    });

    // Rate-limit HttpException (429) -> RATE_LIMITED
    const filter = new GlobalExceptionFilter();
    const statusSpy = vi.fn().mockReturnThis();
    const sendSpy = vi.fn();
    const headerSpy = vi.fn();
    const fakeHost = {
      switchToHttp: () => ({
        getRequest: () => ({ method: 'GET', url: '/api/v1/profile/me', id: 'req-429' }),
        getResponse: () => ({ sent: false, status: statusSpy, send: sendSpy, header: headerSpy })
      })
    } as unknown as ArgumentsHost;
    filter.catch(new HttpException('Too many requests.', HttpStatus.TOO_MANY_REQUESTS), fakeHost);
    expect(statusSpy).toHaveBeenCalledWith(429);
    expect(sendSpy).toHaveBeenCalledWith({
      statusCode: 429,
      error: 'Too Many Requests',
      code: API_ERROR_CODES.RATE_LIMITED,
      message: 'Too many requests.',
      requestId: 'req-429'
    });
  });

  it('distinguishes Supabase JWKS outages/timeouts (503) from invalid credentials (401) and recovers once JWKS returns', async () => {
    const validToken = await signToken();
    const loggerSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    try {
      // 1. JWKS timeout -> 503 AUTH_PROVIDER_UNAVAILABLE
      jwksFailure = Object.assign(new Error('request timed out'), {
        name: 'JWKSTimeout',
        code: 'ERR_JWKS_TIMEOUT'
      });
      const timeoutRes = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { authorization: `Bearer ${validToken}` }
      });
      expect(timeoutRes.statusCode).toBe(503);
      expect(timeoutRes.json()).toMatchObject({
        statusCode: 503,
        error: 'Service Unavailable',
        code: API_ERROR_CODES.AUTH_PROVIDER_UNAVAILABLE
      });

      // 2. JWKS network failure -> 503 AUTH_PROVIDER_UNAVAILABLE
      jwksFailure = Object.assign(new TypeError('fetch failed'), {
        cause: Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:443'), {
          code: 'ECONNREFUSED'
        })
      });
      const outageRes = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { authorization: `Bearer ${validToken}` }
      });
      expect(outageRes.statusCode).toBe(503);
      expect(outageRes.body).not.toContain('10.0.0.1');
      expect(outageRes.body).not.toContain('ECONNREFUSED');

      // 3. Recovery: JWKS comes back online -> same JWT succeeds with 200 OK
      jwksFailure = null;
      const recoveredRes = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { authorization: `Bearer ${validToken}` }
      });
      expect(recoveredRes.statusCode).toBe(200);
      expect(recoveredRes.json()).toMatchObject({ id: USER_ID });
    } finally {
      loggerSpy.mockRestore();
    }
  });

  it('classifies database unavailability (503), pool exhaustion (503), dropped connections (503), and query timeouts (504), destroys broken clients, and recovers cleanly', async () => {
    const validToken = await signToken();
    const loggerSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    try {
      // 1. DB connection refused -> 503 DATABASE_UNAVAILABLE
      connectFailure = Object.assign(
        new Error('connect ECONNREFUSED 127.0.0.1:5432 sentinel-reliability-db-secret'),
        { code: 'ECONNREFUSED' }
      );
      const downRes = await app.inject({
        method: 'GET',
        url: '/api/v1/profile/me',
        headers: { authorization: `Bearer ${validToken}` }
      });
      expect(downRes.statusCode).toBe(503);
      expect(downRes.json()).toMatchObject({
        statusCode: 503,
        error: 'Service Unavailable',
        code: API_ERROR_CODES.DATABASE_UNAVAILABLE
      });
      expect(downRes.body).not.toContain('sentinel-reliability-db-secret');
      expect(downRes.body).not.toContain('ECONNREFUSED');

      // 2. Pool exhaustion / connect timeout -> 503 DATABASE_UNAVAILABLE
      connectFailure = new Error('timeout exceeded when trying to connect');
      const poolExhaustedRes = await app.inject({
        method: 'GET',
        url: '/api/v1/profile/me',
        headers: { authorization: `Bearer ${validToken}` }
      });
      expect(poolExhaustedRes.statusCode).toBe(503);
      expect(poolExhaustedRes.json()).toMatchObject({
        code: API_ERROR_CODES.DATABASE_UNAVAILABLE
      });

      // 3. Dropped connection mid-query -> 503 DATABASE_UNAVAILABLE and client destroyed
      connectFailure = null;
      releaseArgs = [];
      queryFailure = Object.assign(new Error('Connection terminated unexpectedly'), {
        code: '08006'
      });
      const droppedRes = await app.inject({
        method: 'GET',
        url: '/api/v1/profile/me',
        headers: { authorization: `Bearer ${validToken}` }
      });
      expect(droppedRes.statusCode).toBe(503);
      expect(droppedRes.json()).toMatchObject({
        code: API_ERROR_CODES.DATABASE_UNAVAILABLE
      });
      expect(releaseArgs[0]).toBeInstanceOf(Error);

      // 4. Query read timeout -> 504 DATABASE_TIMEOUT and client destroyed
      releaseArgs = [];
      queryFailure = new Error('Query read timeout');
      const queryTimeoutRes = await app.inject({
        method: 'GET',
        url: '/api/v1/profile/me',
        headers: { authorization: `Bearer ${validToken}` }
      });
      expect(queryTimeoutRes.statusCode).toBe(504);
      expect(queryTimeoutRes.json()).toMatchObject({
        statusCode: 504,
        error: 'Gateway Timeout',
        code: API_ERROR_CODES.DATABASE_TIMEOUT
      });
      expect(releaseArgs[0]).toBeInstanceOf(Error);

      // 5. Generic unexpected bug -> 500 INTERNAL_ERROR without leaking details
      queryFailure = new Error('Unexpected null pointer at /srv/acadhub/secret.ts');
      const bugRes = await app.inject({
        method: 'GET',
        url: '/api/v1/profile/me',
        headers: { authorization: `Bearer ${validToken}` }
      });
      expect(bugRes.statusCode).toBe(500);
      expect(bugRes.json()).toMatchObject({
        statusCode: 500,
        error: 'Internal Server Error',
        code: API_ERROR_CODES.INTERNAL_ERROR,
        message: 'Internal server error.'
      });
      expect(bugRes.body).not.toContain('/srv/acadhub');

      // 6. Recovery after temporary DB failures -> 200 OK
      queryFailure = null;
      const recoveredRes = await app.inject({
        method: 'GET',
        url: '/api/v1/profile/me',
        headers: { authorization: `Bearer ${validToken}` }
      });
      expect(recoveredRes.statusCode).toBe(200);
      expect(recoveredRes.json()).toMatchObject({ id: USER_ID });
    } finally {
      loggerSpy.mockRestore();
    }
  });

  it('distinguishes liveness (/health, /health/live) from readiness (/health/ready), bounds hung readiness probes, and recovers when DB returns', async () => {
    const loggerSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    try {
      // 1. Healthy state -> liveness and readiness both 200 OK
      const liveOk = await app.inject({ method: 'GET', url: '/api/v1/health/live' });
      expect(liveOk.statusCode).toBe(200);
      expect(liveOk.json()).toMatchObject({ status: 'ok', service: 'acadhub-api', version: 'v1' });

      const readyOk = await app.inject({ method: 'GET', url: '/api/v1/health/ready' });
      expect(readyOk.statusCode).toBe(200);
      expect(readyOk.json()).toMatchObject({
        status: 'ok',
        service: 'acadhub-api',
        version: 'v1',
        checks: { database: 'ok' }
      });

      // 2. Database unavailable -> liveness stays 200, readiness returns safe 503
      connectFailure = Object.assign(
        new Error('connect ECONNREFUSED postgres.dev:6543 sentinel-reliability-db-secret'),
        { code: 'ECONNREFUSED' }
      );
      const livenessWhileDbDown = await app.inject({ method: 'GET', url: '/api/v1/health' });
      expect(livenessWhileDbDown.statusCode).toBe(200);

      const readyWhileDbDown = await app.inject({ method: 'GET', url: '/api/v1/health/ready' });
      expect(readyWhileDbDown.statusCode).toBe(503);
      expect(readyWhileDbDown.json()).toMatchObject({
        statusCode: 503,
        error: 'Service Unavailable',
        code: API_ERROR_CODES.DATABASE_UNAVAILABLE,
        message: 'Service dependencies are not ready.'
      });
      expect(readyWhileDbDown.body).not.toContain('postgres.dev');
      expect(readyWhileDbDown.body).not.toContain('sentinel-reliability-db-secret');

      // 3. Hung database connect -> bounded checkReadiness times out cleanly
      connectFailure = null;
      connectHang = true;
      const hungResult = await dbService.checkReadiness(40);
      expect(hungResult.status).toBe('unavailable');

      // 4. Recovery -> readiness returns 200 OK again
      connectHang = false;
      const readyRecovered = await app.inject({ method: 'GET', url: '/api/v1/health/ready' });
      expect(readyRecovered.statusCode).toBe(200);
      expect(readyRecovered.json()).toMatchObject({
        status: 'ok',
        checks: { database: 'ok' }
      });
    } finally {
      loggerSpy.mockRestore();
    }
  });

  it('strips query parameters and redacts API keys/secrets in serialized Pino request logs', async () => {
    const chunks: string[] = [];
    const captureStream = new Writable({
      write(chunk, _enc, cb) {
        chunks.push(chunk.toString());
        cb();
      }
    });

    const loggerConfig = createFastifyLoggerOptions('production');
    expect(loggerConfig).not.toBe(false);

    const fastify = Fastify({
      logger: {
        ...(loggerConfig as Record<string, unknown>),
        stream: captureStream
      }
    });

    fastify.get('/api/v1/probe', async (req) => {
      req.log.info(
        {
          headers: req.headers,
          nested: { password: 'plain-password-secret', access_token: 'nested-jwt-secret' }
        },
        'probe log'
      );
      return { ok: true };
    });

    await fastify.ready();
    try {
      const res = await fastify.inject({
        method: 'GET',
        url: '/api/v1/probe?token=secret-query-jwt&email=student@acadhub.study',
        headers: {
          authorization: 'Bearer header-jwt-secret',
          'x-api-key': 'secret-api-key-value',
          cookie: 'sb-token=secret-cookie-value'
        }
      });
      expect(res.statusCode).toBe(200);

      const serialized = chunks.join('');
      expect(serialized).toContain('/api/v1/probe');
      expect(serialized).toContain('[REDACTED]');
      expect(serialized).not.toContain('secret-query-jwt');
      expect(serialized).not.toContain('student@acadhub.study');
      expect(serialized).not.toContain('header-jwt-secret');
      expect(serialized).not.toContain('secret-api-key-value');
      expect(serialized).not.toContain('secret-cookie-value');
      expect(serialized).not.toContain('plain-password-secret');
      expect(serialized).not.toContain('nested-jwt-secret');
    } finally {
      await fastify.close();
    }
  });
});

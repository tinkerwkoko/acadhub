import 'reflect-metadata';
import { Writable } from 'node:stream';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException, Logger, type ArgumentsHost } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import Fastify from 'fastify';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type KeyLike } from 'jose';
import type { Pool, PoolClient } from 'pg';
import { AppModule } from '../src/app.module';
import {
  ALLOWED_CORS_HEADERS,
  configureApiApp,
  createFastifyLoggerOptions,
  JSON_BODY_LIMIT_BYTES,
  LOG_REDACT_PATHS
} from '../src/app.factory';
import { API_ERROR_CODES } from '../src/common/api-errors';
import { formatSafeBootstrapError } from '../src/common/bootstrap-error';
import { GlobalExceptionFilter } from '../src/common/global-exception.filter';
import {
  buildPgPoolConfig,
  DEFAULT_API_HOST,
  DEFAULT_API_PORT,
  DEFAULT_DATABASE_POOL_MAX,
  DEFAULT_DATABASE_QUERY_TIMEOUT_MS,
  DEFAULT_DATABASE_STATEMENT_TIMEOUT_MS,
  DEFAULT_SUPABASE_JWT_AUDIENCE,
  type ApiEnvConfig
} from '../src/config/env';
import { DATABASE_POOL, DatabaseService } from '../src/database/database.service';
import { SUPABASE_JWKS_RESOLVER, type AuthenticatedUser } from '../src/modules/auth/auth.types';

const TEST_SUPABASE_URL = 'https://security-test.supabase.co';
const TEST_ISSUER = `${TEST_SUPABASE_URL}/auth/v1`;
const STAGING_ORIGIN = 'https://staging.acadhub.study';
const UNAPPROVED_ORIGIN = 'https://evil.example';

const USER_A_ID = '11111111-1111-4111-8111-111111111111';
const USER_B_ID = '22222222-2222-4222-8222-222222222222';

const TEST_CONFIG: ApiEnvConfig = {
  nodeEnv: 'test',
  host: DEFAULT_API_HOST,
  port: DEFAULT_API_PORT,
  corsOrigins: [STAGING_ORIGIN],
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
    password: 'sentinel-pool-password-never-expose',
    poolMax: DEFAULT_DATABASE_POOL_MAX,
    sslMode: 'disable'
  }
};

function makeProfileRow(userId: string, fullName: string, handle: string): unknown[] {
  const now = new Date('2026-12-10T10:00:00.000Z');
  const firstName = fullName.split(' ')[0] ?? fullName;
  return [
    userId,
    fullName,
    firstName,
    'student',
    '300L',
    'first',
    'mixed',
    'Weekday Evenings',
    true,
    handle,
    'Silver',
    5,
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

describe('AcadHub API Security & Reliability Hardening', () => {
  let app: NestFastifyApplication;
  let es256PrivateKey: KeyLike;
  let dbService: DatabaseService;

  let simulateDbError: Error | null = null;
  let failBeginWith: unknown = null;
  let failRollbackWith: Error | null = null;
  let failCommitWith: Error | null = null;
  let transactionLog: Array<{ txId: number; text: string; values?: unknown[] }> = [];
  let releaseCalls: Array<{ txId: number; arg: unknown }> = [];
  let nextTxId = 1;

  const signToken = async (userId: string, email: string) => {
    const nowSec = Math.floor(Date.now() / 1000);
    return new SignJWT({
      email,
      role: 'authenticated',
      amr: [{ method: 'password', timestamp: nowSec }]
    })
      .setProtectedHeader({ alg: 'ES256', typ: 'JWT', kid: 'sec-es256-1' })
      .setSubject(userId)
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
      keys: [{ ...publicJwk, kid: 'sec-es256-1', alg: 'ES256', use: 'sig' }]
    });

    const fakePool = {
      connect: vi.fn(async () => {
        const txId = nextTxId++;
        let txClaimSub: string | null = null;

        const fakeClient = {
          query: vi.fn(
            async (
              queryOrConfig: string | { text: string; values?: unknown[] },
              values?: unknown[]
            ) => {
              const text = typeof queryOrConfig === 'string' ? queryOrConfig : queryOrConfig.text;
              const params =
                typeof queryOrConfig === 'string' ? values : (queryOrConfig.values ?? values);
              transactionLog.push({ txId, text, values: params });

              if (text === 'BEGIN' && failBeginWith !== null) {
                throw failBeginWith;
              }

              if (text.includes("set_config('request.jwt.claims'")) {
                txClaimSub = typeof params?.[1] === 'string' ? params[1] : null;
                return { rows: [] };
              }

              if (text === 'COMMIT') {
                if (failCommitWith) {
                  throw failCommitWith;
                }
                return { rows: [] };
              }

              if (text === 'ROLLBACK') {
                if (failRollbackWith) {
                  throw failRollbackWith;
                }
                return { rows: [] };
              }

              if (text.toLowerCase().includes('from "profiles"')) {
                if (simulateDbError) {
                  throw simulateDbError;
                }
                // Simulate PostgreSQL RLS: only return a row when transaction-local sub matches queried ID
                const queriedId = params?.[0];
                if (queriedId !== txClaimSub) {
                  return { rows: [] };
                }
                if (queriedId === USER_A_ID) {
                  // Slight async delay to interleave concurrent requests
                  await new Promise((resolve) => setTimeout(resolve, 15));
                  return { rows: [makeProfileRow(USER_A_ID, 'Ada UserA', '@ada_a')] };
                }
                if (queriedId === USER_B_ID) {
                  await new Promise((resolve) => setTimeout(resolve, 5));
                  return { rows: [makeProfileRow(USER_B_ID, 'Bola UserB', '@bola_b')] };
                }
                return { rows: [] };
              }

              return { rows: [] };
            }
          ),
          release: vi.fn((err?: unknown) => {
            releaseCalls.push({ txId, arg: err });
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
      .useValue(localJwks)
      .overrideProvider(DATABASE_POOL)
      .useValue(fakePool)
      .compile();

    dbService = moduleRef.get(DatabaseService);
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApiApp(app, TEST_CONFIG);

    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  beforeEach(() => {
    simulateDbError = null;
    failBeginWith = null;
    failRollbackWith = null;
    failCommitWith = null;
    transactionLog = [];
    releaseCalls = [];
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('handles allowed and disallowed CORS OPTIONS preflight requests with explicit allowedHeaders', async () => {
    const allowedPreflight = await app.inject({
      method: 'OPTIONS',
      url: '/api/v1/profile/me',
      headers: {
        origin: STAGING_ORIGIN,
        'access-control-request-method': 'GET',
        'access-control-request-headers': 'Authorization, Content-Type, X-Unapproved-Header'
      }
    });

    expect(allowedPreflight.statusCode).toBe(204);
    expect(allowedPreflight.headers['access-control-allow-origin']).toBe(STAGING_ORIGIN);
    expect(allowedPreflight.headers['access-control-allow-credentials']).toBe('true');

    const allowHeaders = String(allowedPreflight.headers['access-control-allow-headers'] ?? '');
    for (const required of ALLOWED_CORS_HEADERS) {
      expect(allowHeaders).toContain(required);
    }
    // Must not blindly reflect unapproved request headers
    expect(allowHeaders.toLowerCase()).not.toContain('x-unapproved-header');

    const disallowedPreflight = await app.inject({
      method: 'OPTIONS',
      url: '/api/v1/profile/me',
      headers: {
        origin: UNAPPROVED_ORIGIN,
        'access-control-request-method': 'GET',
        'access-control-request-headers': 'Authorization'
      }
    });

    expect(disallowedPreflight.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sets HTTP security headers on API routes and preserves Swagger UI functionality', async () => {
    const health = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(health.statusCode).toBe(200);
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['x-frame-options']).toBe('DENY');
    expect(health.headers['referrer-policy']).toBe('no-referrer');
    expect(health.headers['permissions-policy']).toContain('camera=()');
    expect(health.headers['content-security-policy']).toBe(
      "default-src 'none'; frame-ancestors 'none'"
    );
    expect(health.headers['cache-control']).toBe('no-store');
    // HSTS is intentionally left to Cloudflare edge
    expect(health.headers['strict-transport-security']).toBeUndefined();

    // Swagger UI remains functional with tailored CSP
    const docs = await app.inject({ method: 'GET', url: '/docs' });
    expect(docs.statusCode).toBe(200);
    expect(docs.headers['x-content-type-options']).toBe('nosniff');
    expect(docs.headers['x-frame-options']).toBe('DENY');
    expect(docs.headers['content-security-policy']).toContain("script-src 'self' 'unsafe-inline'");
    expect(docs.headers['content-security-policy']).toContain("frame-ancestors 'none'");

    const swaggerCss = await app.inject({ method: 'GET', url: '/docs/swagger-ui.css' });
    expect(swaggerCss.statusCode).toBe(200);

    const openApi = await app.inject({ method: 'GET', url: '/openapi.json' });
    expect(openApi.statusCode).toBe(200);
    expect(openApi.headers['x-content-type-options']).toBe('nosniff');
  });

  it('configures structured Fastify logger to redact Authorization and Cookie headers', () => {
    expect(createFastifyLoggerOptions('test')).toBe(false);

    const prodLogger = createFastifyLoggerOptions('production');
    expect(prodLogger).toMatchObject({
      redact: {
        paths: LOG_REDACT_PATHS,
        censor: '[REDACTED]'
      }
    });
    expect(prodLogger && typeof prodLogger === 'object' ? prodLogger.serializers?.req : undefined).toBeTypeOf('function');
    expect(LOG_REDACT_PATHS).toContain('req.headers.authorization');
    expect(LOG_REDACT_PATHS).toContain('req.headers.cookie');
  });

  it('sanitizes malformed JSON, unexpected Content-Type, and 404 errors without stack traces or internal paths', async () => {
    const badJson = await app.inject({
      method: 'POST',
      url: '/api/v1/health',
      headers: { 'content-type': 'application/json' },
      payload: '{broken-json'
    });
    expect(badJson.statusCode).toBe(400);
    const badJsonBody = badJson.json() as Record<string, unknown>;
    expect(badJsonBody.statusCode).toBe(400);
    expect(badJsonBody.error).toBe('Bad Request');
    expect(typeof badJsonBody.message).toBe('string');
    expect(String(badJsonBody.message).toLowerCase()).toContain('json');
    expect(badJson.body).not.toMatch(/at\s+\w+|node_modules|C:\\|\/src\//i);

    const badContentType = await app.inject({
      method: 'POST',
      url: '/api/v1/health',
      headers: { 'content-type': 'application/xml' },
      payload: '<root/>'
    });
    expect([404, 415]).toContain(badContentType.statusCode);
    expect(badContentType.body).not.toMatch(/stack|node_modules|C:\\/i);
  });

  it('sanitizes simulated PostgreSQL/internal exceptions so SQL, credentials, tokens, paths, and stack traces never leak', async () => {
    const token = await signToken(USER_A_ID, 'ada@acadhub.study');
    const sentinelSql = 'SELECT secret_col FROM public.profiles WHERE id = $1';
    const sentinelSecret = 'postgres://postgres:top-secret-password@pooler.supabase.com:6543/postgres';
    const sentinelPath = 'C:\\Users\\Admin\\Documents\\acadhub\\apps\\api\\src\\database\\database.service.ts';

    const pgErr = Object.assign(
      new Error(`Query failed: ${sentinelSql} using ${sentinelSecret} at ${sentinelPath}`),
      {
        code: '57014',
        detail: 'Key (id)=(11111111) cancelled due to statement timeout'
      }
    );
    simulateDbError = pgErr;

    const loggerSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    try {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/profile/me?debugToken=secret-query-param',
        headers: { authorization: `Bearer ${token}` }
      });

      // PostgreSQL 57014 (statement timeout) is classified as safe 504 DATABASE_TIMEOUT
      expect(response.statusCode).toBe(504);
      const timeoutBody = response.json() as Record<string, unknown>;
      expect(timeoutBody).toMatchObject({
        statusCode: 504,
        error: 'Gateway Timeout',
        code: 'DATABASE_TIMEOUT',
        message: 'The request timed out while waiting for the database. Please try again.'
      });
      expect(typeof timeoutBody.requestId).toBe('string');
      expect(response.headers['x-request-id']).toBe(timeoutBody.requestId);

      const responseRaw = response.body;
      expect(responseRaw).not.toContain(sentinelSql);
      expect(responseRaw).not.toContain(sentinelSecret);
      expect(responseRaw).not.toContain(sentinelPath);
      expect(responseRaw).not.toContain(token);
      expect(responseRaw).not.toContain('57014');
      expect(responseRaw).not.toContain('statement timeout');
      expect(responseRaw).not.toContain('debugToken');

      // Safe diagnostics logged: includes safe SQLSTATE code & route path, never SQL/secrets/query params
      const loggedOutput = loggerSpy.mock.calls.map((c) => c.join(' ')).join('\n');
      expect(loggedOutput).toContain('code=57014');
      expect(loggedOutput).toContain('/api/v1/profile/me');
      expect(loggedOutput).not.toContain(sentinelSql);
      expect(loggedOutput).not.toContain(sentinelSecret);
      expect(loggedOutput).not.toContain(token);
      expect(loggedOutput).not.toContain('secret-query-param');
    } finally {
      loggerSpy.mockRestore();
    }
  });

  it('destroys the pooled database client when ROLLBACK fails and configures Supavisor-safe query/statement timeouts', async () => {
    const poolCfg = buildPgPoolConfig(TEST_CONFIG.database);
    expect(poolCfg.query_timeout).toBe(DEFAULT_DATABASE_QUERY_TIMEOUT_MS);
    expect(poolCfg.connectionTimeoutMillis).toBe(10_000);
    expect(poolCfg.idleTimeoutMillis).toBe(30_000);

    const sampleUser: AuthenticatedUser = {
      id: USER_A_ID,
      email: 'ada@acadhub.study',
      role: 'authenticated',
      algorithm: 'ES256',
      expiresAt: Math.floor(Date.now() / 1000) + 300
    };

    const rollbackFailure = new Error('Connection terminated unexpectedly during ROLLBACK');
    failRollbackWith = rollbackFailure;

    const loggerSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      await expect(
        dbService.withUserContext(sampleUser, async () => {
          throw new Error('simulated query error');
        })
      ).rejects.toThrow('simulated query error');

      // Must pass rollback Error to client.release(err) so pg.Pool destroys the broken connection
      expect(releaseCalls).toHaveLength(1);
      expect(releaseCalls[0]?.arg).toBe(rollbackFailure);

      // Verify transaction-local statement_timeout was applied
      const setConfigCall = transactionLog.find((q) => q.text.includes("set_config('statement_timeout'"));
      expect(setConfigCall?.values?.[2]).toBe(String(DEFAULT_DATABASE_STATEMENT_TIMEOUT_MS));
    } finally {
      loggerSpy.mockRestore();
    }

    // Also test COMMIT failure followed by failed ROLLBACK
    releaseCalls = [];
    failCommitWith = new Error('Commit failed');
    failRollbackWith = new Error('Rollback after failed commit also failed');
    const loggerSpy2 = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      await expect(dbService.withUserContext(sampleUser, async () => 'ok')).rejects.toThrow(
        'Commit failed'
      );
      expect(releaseCalls).toHaveLength(1);
      expect(releaseCalls[0]?.arg).toBeInstanceOf(Error);
    } finally {
      loggerSpy2.mockRestore();
    }
  });

  it('isolates sequential and concurrent User A and User B transactions without cross-request context leakage', async () => {
    const tokenA = await signToken(USER_A_ID, 'ada@acadhub.study');
    const tokenB = await signToken(USER_B_ID, 'bola@acadhub.study');

    // 1. Sequential alternating requests: A -> B -> A
    const seqA1 = await app.inject({
      method: 'GET',
      url: `/api/v1/profile/me?userId=${USER_B_ID}`,
      headers: { authorization: `Bearer ${tokenA}` }
    });
    const seqB1 = await app.inject({
      method: 'GET',
      url: `/api/v1/profile/me?userId=${USER_A_ID}`,
      headers: { authorization: `Bearer ${tokenB}` }
    });
    const seqA2 = await app.inject({
      method: 'GET',
      url: '/api/v1/profile/me',
      headers: { authorization: `Bearer ${tokenA}` }
    });

    expect(seqA1.statusCode).toBe(200);
    expect(seqB1.statusCode).toBe(200);
    expect(seqA2.statusCode).toBe(200);

    expect((seqA1.json() as { id: string; contactHandle: string }).id).toBe(USER_A_ID);
    expect((seqA1.json() as { contactHandle: string }).contactHandle).toBe('@ada_a');
    expect((seqB1.json() as { id: string; contactHandle: string }).id).toBe(USER_B_ID);
    expect((seqB1.json() as { contactHandle: string }).contactHandle).toBe('@bola_b');
    expect((seqA2.json() as { id: string }).id).toBe(USER_A_ID);

    // 2. Concurrent interleaved requests: A, B, A, B in flight simultaneously
    transactionLog = [];
    releaseCalls = [];

    const [conA1, conB1, conA2, conB2] = await Promise.all([
      app.inject({
        method: 'GET',
        url: '/api/v1/profile/me',
        headers: { authorization: `Bearer ${tokenA}` }
      }),
      app.inject({
        method: 'GET',
        url: '/api/v1/profile/me',
        headers: { authorization: `Bearer ${tokenB}` }
      }),
      app.inject({
        method: 'GET',
        url: '/api/v1/profile/me',
        headers: { authorization: `Bearer ${tokenA}` }
      }),
      app.inject({
        method: 'GET',
        url: '/api/v1/profile/me',
        headers: { authorization: `Bearer ${tokenB}` }
      })
    ]);

    expect(conA1.statusCode).toBe(200);
    expect(conB1.statusCode).toBe(200);
    expect(conA2.statusCode).toBe(200);
    expect(conB2.statusCode).toBe(200);

    expect((conA1.json() as { id: string }).id).toBe(USER_A_ID);
    expect((conB1.json() as { id: string }).id).toBe(USER_B_ID);
    expect((conA2.json() as { id: string }).id).toBe(USER_A_ID);
    expect((conB2.json() as { id: string }).id).toBe(USER_B_ID);

    // Every concurrent request got its own transaction and clean release() with no error
    expect(releaseCalls).toHaveLength(4);
    for (const call of releaseCalls) {
      expect(call.arg).toBeUndefined();
    }
  });

  it('destroys the pooled client when BEGIN fails without masking the original error or running ROLLBACK', async () => {
    const sampleUser: AuthenticatedUser = {
      id: USER_A_ID,
      email: 'ada@acadhub.study',
      role: 'authenticated',
      algorithm: 'ES256',
      expiresAt: Math.floor(Date.now() / 1000) + 300
    };

    const beginFailure = new Error('ECONNRESET during BEGIN');
    failBeginWith = beginFailure;

    const loggerSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      await expect(dbService.withUserContext(sampleUser, async () => 'never')).rejects.toBe(
        beginFailure
      );

      expect(transactionLog.map((q) => q.text)).toEqual(['BEGIN']);
      expect(releaseCalls).toHaveLength(1);
      expect(releaseCalls[0]?.arg).toBe(beginFailure);

      // Non-Error rejection during BEGIN still wraps into an Error for pg.Pool destruction
      transactionLog = [];
      releaseCalls = [];
      failBeginWith = 'raw-socket-failure';
      await expect(dbService.withUserContext(sampleUser, async () => 'never')).rejects.toBe(
        'raw-socket-failure'
      );
      expect(releaseCalls).toHaveLength(1);
      expect(releaseCalls[0]?.arg).toBeInstanceOf(Error);
    } finally {
      loggerSpy.mockRestore();
    }
  });

  it('GlobalExceptionFilter handles Fastify-shaped 4xx errors, preserves validation arrays, and skips already-sent replies', () => {
    const filter = new GlobalExceptionFilter();

    const makeHost = (sent: boolean) => {
      const sendSpy = vi.fn();
      const statusSpy = vi.fn(() => ({ send: sendSpy }));
      const reply = { sent, status: statusSpy, send: sendSpy };
      const request = { method: 'POST', url: '/api/v1/test?secret=1', id: 'req-42' };
      const host = {
        switchToHttp: () => ({
          getRequest: () => request,
          getResponse: () => reply
        })
      } as unknown as ArgumentsHost;
      return { host, statusSpy, sendSpy };
    };

    // Fastify-shaped 4xx errors
    const cases = [
      {
        err: { statusCode: 400, code: 'FST_ERR_CTP_INVALID_JSON_BODY', message: 'raw parser msg' },
        expected: {
          statusCode: 400,
          error: 'Bad Request',
          code: 'INVALID_JSON_BODY',
          message: 'Invalid JSON request body.',
          requestId: 'req-42'
        }
      },
      {
        err: { statusCode: 415, code: 'FST_ERR_CTP_INVALID_MEDIA_TYPE', message: 'raw xml msg' },
        expected: {
          statusCode: 415,
          error: 'Unsupported Media Type',
          code: 'UNSUPPORTED_MEDIA_TYPE',
          message: 'Unsupported Content-Type header.',
          requestId: 'req-42'
        }
      },
      {
        err: { statusCode: 413, code: 'FST_ERR_CTP_BODY_TOO_LARGE', message: 'raw size msg' },
        expected: {
          statusCode: 413,
          error: 'Payload Too Large',
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request body is too large.',
          requestId: 'req-42'
        }
      },
      {
        err: { statusCode: 400, code: 'UNKNOWN_FASTIFY_CODE', message: 'internal detail' },
        expected: {
          statusCode: 400,
          error: 'Bad Request',
          code: 'BAD_REQUEST',
          message: 'Bad Request',
          requestId: 'req-42'
        }
      }
    ];

    for (const c of cases) {
      const { host, statusSpy, sendSpy } = makeHost(false);
      filter.catch(c.err, host);
      expect(statusSpy).toHaveBeenCalledWith(c.expected.statusCode);
      expect(sendSpy).toHaveBeenCalledWith(c.expected);
    }

    // Preserves NestJS validation string[] payloads
    {
      const { host, statusSpy, sendSpy } = makeHost(false);
      filter.catch(
        new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          message: ['email must be valid', 'fullName is required']
        }),
        host
      );
      expect(statusSpy).toHaveBeenCalledWith(400);
      expect(sendSpy).toHaveBeenCalledWith({
        statusCode: 400,
        error: 'Bad Request',
        code: 'VALIDATION_ERROR',
        message: ['email must be valid', 'fullName is required'],
        requestId: 'req-42'
      });
    }

    // Already-sent reply: never attempts double reply.status().send()
    const loggerSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      const sentHost4xx = makeHost(true);
      filter.catch(new BadRequestException('too late'), sentHost4xx.host);
      expect(sentHost4xx.statusSpy).not.toHaveBeenCalled();
      expect(sentHost4xx.sendSpy).not.toHaveBeenCalled();

      const sentHost5xx = makeHost(true);
      filter.catch(new Error('unexpected failure after send'), sentHost5xx.host);
      expect(sentHost5xx.statusSpy).not.toHaveBeenCalled();
      expect(sentHost5xx.sendSpy).not.toHaveBeenCalled();
      expect(loggerSpy).toHaveBeenCalledTimes(1);
    } finally {
      loggerSpy.mockRestore();
    }
  });

  it('redacts Authorization, Proxy-Authorization, and Cookie headers in actual serialized Pino log output', async () => {
    const logLines: string[] = [];
    const captureStream = new Writable({
      write(chunk, _encoding, callback) {
        logLines.push(chunk.toString('utf8'));
        callback();
      }
    });

    const prodLoggerOpts = createFastifyLoggerOptions('production');
    expect(prodLoggerOpts).not.toBe(false);

    const fastify = Fastify({
      logger: {
        ...(prodLoggerOpts as Record<string, unknown>),
        stream: captureStream
      }
    });

    const sentinelBearer = 'Bearer eyJ_SENTINEL_JWT_MUST_NOT_APPEAR';
    const sentinelProxyAuth = 'Basic U0VOVElORUxfUFJPWFlfQVVUSA==';
    const sentinelCookie = 'sb-access-token=SENTINEL_COOKIE_MUST_NOT_APPEAR';

    fastify.get('/redact-check', async (request) => {
      request.log.info(
        {
          req: { headers: request.headers },
          upstream: {
            headers: {
              authorization: sentinelBearer,
              'proxy-authorization': sentinelProxyAuth,
              cookie: sentinelCookie
            }
          }
        },
        'redaction audit log'
      );
      return { ok: true };
    });

    try {
      const res = await fastify.inject({
        method: 'GET',
        url: '/redact-check',
        headers: {
          authorization: sentinelBearer,
          'proxy-authorization': sentinelProxyAuth,
          cookie: sentinelCookie
        }
      });
      expect(res.statusCode).toBe(200);

      const serialized = logLines.join('\n');
      expect(serialized).toContain('redaction audit log');
      expect(serialized).toContain('[REDACTED]');
      expect(serialized).not.toContain(sentinelBearer);
      expect(serialized).not.toContain(sentinelProxyAuth);
      expect(serialized).not.toContain(sentinelCookie);
    } finally {
      await fastify.close();
    }
  });

  it('formatSafeBootstrapError redacts credentialed database and HTTP URLs and handles non-Error rejections', () => {
    const dbErr = new Error(
      'Unable to connect to postgresql://postgres.ref:SuperSecretPass123@aws-1-eu-central-1.pooler.supabase.com:6543/postgres'
    );
    const formattedDb = formatSafeBootstrapError(dbErr);
    expect(formattedDb).toBe('Unable to connect to postgresql://[REDACTED]');
    expect(formattedDb).not.toContain('SuperSecretPass123');
    expect(formattedDb).not.toContain('pooler.supabase.com');

    const postgresShortErr = new Error('Bad URL postgres://admin:pw@db.internal:5432/prod failed');
    const formattedShort = formatSafeBootstrapError(postgresShortErr);
    expect(formattedShort).toBe('Bad URL postgres://[REDACTED] failed');
    expect(formattedShort).not.toContain('pw');

    const httpErr = new Error(
      'JWKS fetch failed for https://user:secret-token@project.supabase.co/auth/v1/jwks?api_key=abc and http://internal:4000/secret'
    );
    const formattedHttp = formatSafeBootstrapError(httpErr);
    expect(formattedHttp).toBe('JWKS fetch failed for https://[REDACTED] and http://[REDACTED]');
    expect(formattedHttp).not.toContain('secret-token');
    expect(formattedHttp).not.toContain('api_key=abc');

    expect(formatSafeBootstrapError(null)).toBe('Unknown startup error');
    expect(formatSafeBootstrapError(undefined)).toBe('Unknown startup error');
    expect(formatSafeBootstrapError('raw-secret-rejection')).toBe('Unknown startup error');
    expect(formatSafeBootstrapError({ password: 'secret' })).toBe('Unknown startup error');
    expect(formatSafeBootstrapError(new Error('   '))).toBe('Unknown startup error');
  });

  it('enforces a scoped 128 KiB JSON body limit before Zod validation without shrinking the global non-JSON limit', async () => {
    expect(JSON_BODY_LIMIT_BYTES).toBe(128 * 1024);

    // Fastify global bodyLimit remains default (1 MiB) so future multipart/file parsers are unaffected.
    const fastifyInstance = app.getHttpAdapter().getInstance();
    expect(fastifyInstance.initialConfig.bodyLimit).toBe(1024 * 1024);

    const token = await signToken(USER_A_ID, 'ada@acadhub.study');

    // 1. Oversized onboarding JSON payload (> 128 KiB, e.g. thousands of invalid array elements)
    //    is rejected with standardized 413 PAYLOAD_TOO_LARGE before Zod runs.
    const oversizedArrayPayload = JSON.stringify({
      institutionId: '22222222-2222-4222-8222-222222222222',
      departmentId: '33333333-3333-4333-8333-333333333333',
      programmeId: '44444444-4444-4444-8444-444444444444',
      academicLevel: '300L',
      activeSemester: 'first',
      courseOfferingIds: Array.from({ length: 20_000 }, () => 'not-a-uuid')
    });
    expect(Buffer.byteLength(oversizedArrayPayload, 'utf8')).toBeGreaterThan(
      JSON_BODY_LIMIT_BYTES
    );

    const oversizedOnboardingRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/profile/onboarding',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json'
      },
      payload: oversizedArrayPayload
    });
    expect(oversizedOnboardingRes.statusCode).toBe(413);
    const onboardingReqId = oversizedOnboardingRes.headers['x-request-id'];
    expect(typeof onboardingReqId).toBe('string');
    expect(String(onboardingReqId).length).toBeGreaterThan(0);
    expect(oversizedOnboardingRes.json()).toEqual({
      statusCode: 413,
      error: 'Payload Too Large',
      code: API_ERROR_CODES.PAYLOAD_TOO_LARGE,
      message: 'Request body is too large',
      requestId: onboardingReqId
    });

    // 2. Oversized JSON on PATCH /api/v1/profile/me (with charset parameter on Content-Type)
    //    is also rejected with 413 PAYLOAD_TOO_LARGE.
    const oversizedProfilePayload = JSON.stringify({
      fullName: 'A'.repeat(JSON_BODY_LIMIT_BYTES + 1024)
    });
    const oversizedProfileRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/profile/me',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json; charset=utf-8'
      },
      payload: oversizedProfilePayload
    });
    expect(oversizedProfileRes.statusCode).toBe(413);
    expect(oversizedProfileRes.json()).toMatchObject({
      statusCode: 413,
      code: API_ERROR_CODES.PAYLOAD_TOO_LARGE,
      requestId: oversizedProfileRes.headers['x-request-id']
    });

    // 3. Smaller invalid onboarding array (21 UUIDs, well under 128 KiB) still reaches Zod
    //    and returns standardized 400 VALIDATION_ERROR.
    const twentyOneUuids = Array.from(
      { length: 21 },
      (_, idx) => `55555555-5555-4555-8555-${String(idx + 1).padStart(12, '0')}`
    );
    const overMaxZodRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/profile/onboarding',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json'
      },
      payload: {
        institutionId: '22222222-2222-4222-8222-222222222222',
        departmentId: '33333333-3333-4333-8333-333333333333',
        programmeId: '44444444-4444-4444-8444-444444444444',
        academicLevel: '300L',
        activeSemester: 'first',
        courseOfferingIds: twentyOneUuids
      }
    });
    expect(overMaxZodRes.statusCode).toBe(400);
    expect(overMaxZodRes.json()).toMatchObject({
      statusCode: 400,
      code: API_ERROR_CODES.VALIDATION_ERROR
    });

    // 4. Legitimate JSON payload within 128 KiB (e.g. valid PATCH /api/v1/profile/me with
    //    normal fields) is NOT blocked by the 128 KiB parser limit.
    const validSmallPayload = JSON.stringify({
      fullName: 'Adaeze Okafor',
      preferredSlot: 'Weekday Evenings'
    });
    expect(Buffer.byteLength(validSmallPayload, 'utf8')).toBeLessThan(JSON_BODY_LIMIT_BYTES);
    const validRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/profile/me',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json'
      },
      payload: validSmallPayload
    });
    expect(validRes.statusCode).not.toBe(413);
  });
});

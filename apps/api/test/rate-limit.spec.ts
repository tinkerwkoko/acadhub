import 'reflect-metadata';
import type { IncomingHttpHeaders } from 'node:http';
import { Writable } from 'node:stream';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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
import {
  CLOUDFLARE_PROXY_SECRET_HEADER,
  extractClientIp,
  InMemoryRateLimitStore,
  resolveClientIp,
  type CloudflareProxyAuthConfig,
  type RateLimitEnvConfig
} from '../src/common/rate-limiter';
import {
  DEFAULT_API_HOST,
  DEFAULT_API_PORT,
  DEFAULT_DATABASE_POOL_MAX,
  DEFAULT_SUPABASE_JWT_AUDIENCE,
  type ApiEnvConfig
} from '../src/config/env';
import { DATABASE_POOL } from '../src/database/database.service';
import { SUPABASE_JWKS_RESOLVER } from '../src/modules/auth/auth.types';

const TEST_SUPABASE_URL = 'https://rate-limit-test.supabase.co';
const TEST_ISSUER = `${TEST_SUPABASE_URL}/auth/v1`;
const STAGING_ORIGIN = 'https://staging.acadhub.study';
const USER_ID = '11111111-1111-4111-8111-111111111111';

function buildConfig(overrides?: {
  trustProxyHops?: number;
  cloudflareProxy?: CloudflareProxyAuthConfig;
  rateLimit?: Partial<RateLimitEnvConfig>;
}): ApiEnvConfig {
  return {
    nodeEnv: 'test',
    host: DEFAULT_API_HOST,
    port: DEFAULT_API_PORT,
    corsOrigins: [STAGING_ORIGIN],
    enableApiDocs: true,
    trustProxyHops: overrides?.trustProxyHops ?? 0,
    ...(overrides?.cloudflareProxy ? { cloudflareProxy: overrides.cloudflareProxy } : {}),
    rateLimit: {
      enabled: true,
      windowMs: 60_000,
      readMax: 5,
      writeMax: 2,
      authMax: 2,
      unauthenticatedMax: 3,
      readinessMax: 4,
      maxKeys: 100,
      ...(overrides?.rateLimit ?? {})
    },
    supabaseUrl: TEST_SUPABASE_URL,
    supabaseIssuer: TEST_ISSUER,
    supabaseJwksUrl: `${TEST_SUPABASE_URL}/auth/v1/.well-known/jwks.json`,
    supabaseJwtAudience: DEFAULT_SUPABASE_JWT_AUDIENCE,
    database: {
      host: '127.0.0.1',
      port: 5432,
      database: 'postgres',
      user: 'postgres',
      password: 'sentinel-rate-limit-db-secret',
      poolMax: DEFAULT_DATABASE_POOL_MAX,
      sslMode: 'disable'
    }
  };
}

async function createTestApp(
  config: ApiEnvConfig,
  localJwks: JWTVerifyGetKey,
  clock: { nowMs: number }
): Promise<{ app: NestFastifyApplication; store: InMemoryRateLimitStore }> {
  const store = new InMemoryRateLimitStore({
    maxKeys: config.rateLimit?.maxKeys ?? 100,
    now: () => clock.nowMs
  });

  const mockPool = {
    connect: vi.fn(async () => {
      const client = {
        query: vi.fn(async (sqlOrConfig: unknown) => {
          const text =
            typeof sqlOrConfig === 'string'
              ? sqlOrConfig
              : typeof sqlOrConfig === 'object' && sqlOrConfig !== null && 'text' in sqlOrConfig
                ? String((sqlOrConfig as { text: unknown }).text)
                : '';

          if (/^BEGIN\b|^COMMIT\b|^ROLLBACK\b|^SET LOCAL\b/i.test(text.trim())) {
            return { rows: [], rowCount: 0 };
          }
          if (/SELECT\s+1/i.test(text)) {
            return { rows: [{ '?column?': 1 }], rowCount: 1 };
          }
          if (/FROM\s+"institutions"/i.test(text)) {
            return {
              rows: [
                [
                  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                  'Lagos State University',
                  'LASU',
                  'Nigeria',
                  'Lagos',
                  true
                ]
              ],
              rowCount: 1
            };
          }
          return { rows: [], rowCount: 0 };
        }),
        release: vi.fn()
      };
      return client as unknown as PoolClient;
    }),
    end: vi.fn(async () => undefined)
  } as unknown as Pool;

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.forRoot(config)]
  })
    .overrideProvider(DATABASE_POOL)
    .useValue(mockPool)
    .overrideProvider(SUPABASE_JWKS_RESOLVER)
    .useValue(localJwks)
    .compile();

  const app = moduleRef.createNestApplication<NestFastifyApplication>(
    new FastifyAdapter({
      logger: false,
      genReqId: (req: { headers: IncomingHttpHeaders }) =>
        resolveRequestId(req.headers['x-request-id'])
    })
  );
  configureApiApp(app, config, {
    rateLimit: {
      store,
      now: () => clock.nowMs
    }
  });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return { app, store };
}

describe('AcadHub API Runtime Rate Limiting & Proxy-Safe IP Extraction', () => {
  let es256PrivateKey: KeyLike;
  let localJwks: JWTVerifyGetKey;
  let app: NestFastifyApplication;
  let store: InMemoryRateLimitStore;
  const clock = { nowMs: 1_700_000_000_000 };

  const signToken = async (sub = USER_ID) => {
    const nowSec = Math.floor(Date.now() / 1000);
    return new SignJWT({
      email: 'student@acadhub.study',
      role: 'authenticated',
      amr: [{ method: 'password', timestamp: nowSec }]
    })
      .setProtectedHeader({ alg: 'ES256', typ: 'JWT', kid: 'rl-es256-1' })
      .setSubject(sub)
      .setIssuer(TEST_ISSUER)
      .setAudience(DEFAULT_SUPABASE_JWT_AUDIENCE)
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 300)
      .sign(es256PrivateKey);
  };

  beforeAll(async () => {
    const pair = await generateKeyPair('ES256');
    es256PrivateKey = pair.privateKey;
    const publicJwk = await exportJWK(pair.publicKey);
    localJwks = createLocalJWKSet({
      keys: [{ ...publicJwk, kid: 'rl-es256-1', alg: 'ES256', use: 'sig' }]
    });

    const created = await createTestApp(buildConfig({ trustProxyHops: 0 }), localJwks, clock);
    app = created.app;
    store = created.store;
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    clock.nowMs = 1_700_000_000_000;
    store.clear();
  });

  it('allows requests below the limit with standard headers and returns standardized 429 RATE_LIMITED above the limit', async () => {
    const token = await signToken();

    // authMax is 2 in test config
    const first = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: {
        authorization: `Bearer ${token}`,
        origin: STAGING_ORIGIN
      }
    });
    expect(first.statusCode).toBe(200);
    expect(first.headers['ratelimit-limit']).toBe('2');
    expect(first.headers['ratelimit-remaining']).toBe('1');
    expect(first.headers['x-ratelimit-limit']).toBe('2');
    expect(first.headers['x-ratelimit-remaining']).toBe('1');

    const second = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: {
        authorization: `Bearer ${token}`,
        origin: STAGING_ORIGIN
      }
    });
    expect(second.statusCode).toBe(200);
    expect(second.headers['ratelimit-remaining']).toBe('0');

    const third = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: {
        authorization: `Bearer ${token}`,
        origin: STAGING_ORIGIN,
        'x-request-id': 'rate-limit-check-001'
      }
    });
    expect(third.statusCode).toBe(429);
    expect(third.headers['x-request-id']).toBe('rate-limit-check-001');
    expect(third.headers['retry-after']).toBe('60');
    expect(third.headers['ratelimit-limit']).toBe('2');
    expect(third.headers['ratelimit-remaining']).toBe('0');
    expect(third.headers['access-control-allow-origin']).toBe(STAGING_ORIGIN);
    expect(String(third.headers['access-control-expose-headers'] ?? '')).toContain('Retry-After');

    const body = third.json();
    expect(body).toEqual({
      statusCode: 429,
      error: 'Too Many Requests',
      code: API_ERROR_CODES.RATE_LIMITED,
      message: 'Too many requests. Please wait before trying again.',
      requestId: 'rate-limit-check-001',
      retryAfterSeconds: 60
    });
    expect(third.body).not.toContain('sentinel-rate-limit-db-secret');
    expect(third.body).not.toContain('SELECT');
  });

  it('resets the bucket after the window elapses and allows subsequent requests', async () => {
    const token = await signToken();

    await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${token}` }
    });
    await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${token}` }
    });

    const blocked = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${token}` }
    });
    expect(blocked.statusCode).toBe(429);

    // Advance half the window: still blocked, Retry-After reflects remaining window (~30s)
    clock.nowMs += 30_000;
    const stillBlocked = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${token}` }
    });
    expect(stillBlocked.statusCode).toBe(429);
    expect(stillBlocked.headers['retry-after']).toBe('30');
    expect(stillBlocked.json().retryAfterSeconds).toBe(30);

    // Advance past window reset
    clock.nowMs += 30_001;
    const recovered = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${token}` }
    });
    expect(recovered.statusCode).toBe(200);
    expect(recovered.headers['ratelimit-remaining']).toBe('1');
  });

  it('applies stricter limits to auth and mutations without prematurely restricting ordinary catalog reads', async () => {
    // Public academic catalog uses readMax (5) rather than unauthenticatedMax (3) or authMax (2)
    for (let i = 0; i < 5; i += 1) {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/academic/institutions'
      });
      expect(res.statusCode).toBe(200);
      expect(res.headers['ratelimit-limit']).toBe('5');
    }

    const sixthRead = await app.inject({
      method: 'GET',
      url: '/api/v1/academic/institutions'
    });
    expect(sixthRead.statusCode).toBe(429);
    expect(sixthRead.json().code).toBe(API_ERROR_CODES.RATE_LIMITED);

    // Write mutations have their own bucket (writeMax=2), isolated from exhausted read bucket
    const write1 = await app.inject({
      method: 'PATCH',
      url: '/api/v1/profile/me',
      payload: {}
    });
    expect(write1.statusCode).toBe(401);
    expect(write1.headers['ratelimit-limit']).toBe('2');

    const write2 = await app.inject({
      method: 'PATCH',
      url: '/api/v1/profile/me',
      payload: {}
    });
    expect(write2.statusCode).toBe(401);

    const write3 = await app.inject({
      method: 'PATCH',
      url: '/api/v1/profile/me',
      payload: {}
    });
    expect(write3.statusCode).toBe(429);
    expect(write3.json().code).toBe(API_ERROR_CODES.RATE_LIMITED);
  });

  it('exempts liveness probes, OpenAPI docs, and CORS preflights while keeping a high ceiling on readiness', async () => {
    for (let i = 0; i < 10; i += 1) {
      const health = await app.inject({ method: 'GET', url: '/api/v1/health' });
      expect(health.statusCode).toBe(200);
      expect(health.headers['ratelimit-limit']).toBeUndefined();

      const live = await app.inject({ method: 'GET', url: '/api/v1/health/live' });
      expect(live.statusCode).toBe(200);
      expect(live.headers['ratelimit-limit']).toBeUndefined();

      const openapi = await app.inject({ method: 'GET', url: '/openapi.json' });
      expect(openapi.statusCode).toBe(200);
      expect(openapi.headers['ratelimit-limit']).toBeUndefined();

      const preflight = await app.inject({
        method: 'OPTIONS',
        url: '/api/v1/profile/me',
        headers: {
          origin: STAGING_ORIGIN,
          'access-control-request-method': 'PATCH',
          'access-control-request-headers': 'Authorization, Content-Type'
        }
      });
      expect(preflight.statusCode).toBe(204);
    }

    // Readiness probe uses readinessMax (4 in test config)
    for (let i = 0; i < 4; i += 1) {
      const ready = await app.inject({ method: 'GET', url: '/api/v1/health/ready' });
      expect(ready.statusCode).toBe(200);
      expect(ready.headers['ratelimit-limit']).toBe('4');
    }
    const fifthReady = await app.inject({ method: 'GET', url: '/api/v1/health/ready' });
    expect(fifthReady.statusCode).toBe(429);
    expect(fifthReady.json().code).toBe(API_ERROR_CODES.RATE_LIMITED);
  });

  it('ignores spoofed X-Forwarded-For and CF-Connecting-IP headers when trustProxyHops is 0', async () => {
    // unauthenticatedMax is 3 in test config
    for (let i = 1; i <= 3; i += 1) {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/profile/me',
        headers: {
          'x-forwarded-for': `198.51.100.${i}`,
          'cf-connecting-ip': `203.0.113.${i}`,
          'x-real-ip': `192.0.2.${i}`
        }
      });
      expect(res.statusCode).toBe(401);
    }

    const fourthSpoofed = await app.inject({
      method: 'GET',
      url: '/api/v1/profile/me',
      headers: {
        'x-forwarded-for': '198.51.100.99',
        'cf-connecting-ip': '203.0.113.99',
        'x-real-ip': '192.0.2.99'
      }
    });
    expect(fourthSpoofed.statusCode).toBe(429);
    expect(fourthSpoofed.json().code).toBe(API_ERROR_CODES.RATE_LIMITED);
  });

  it('isolates different clients and blocks left-side X-Forwarded-For spoofing behind 2 trusted proxies (Cloudflare -> Render)', async () => {
    const proxyClock = { nowMs: 1_700_000_000_000 };
    const { app: proxyApp } = await createTestApp(
      buildConfig({
        trustProxyHops: 2,
        rateLimit: { unauthenticatedMax: 2 }
      }),
      localJwks,
      proxyClock
    );

    try {
      // Attacker (real IP 203.0.113.10) behind Cloudflare edge (172.70.10.5)
      // rotates spoofed left-side X-Forwarded-For values on every request.
      const r1 = await proxyApp.inject({
        method: 'GET',
        url: '/api/v1/profile/me',
        headers: { 'x-forwarded-for': '10.0.0.1, 203.0.113.10, 172.70.10.5' }
      });
      expect(r1.statusCode).toBe(401);

      const r2 = await proxyApp.inject({
        method: 'GET',
        url: '/api/v1/profile/me',
        headers: { 'x-forwarded-for': '10.0.0.2, 10.0.0.3, 203.0.113.10, 172.70.10.5' }
      });
      expect(r2.statusCode).toBe(401);

      const r3 = await proxyApp.inject({
        method: 'GET',
        url: '/api/v1/profile/me',
        headers: { 'x-forwarded-for': '10.0.0.99, 203.0.113.10, 172.70.10.5' }
      });
      expect(r3.statusCode).toBe(429);
      expect(r3.json().code).toBe(API_ERROR_CODES.RATE_LIMITED);

      // Different legitimate student (198.51.100.77) traversing the same Cloudflare edge IP
      // has an independent bucket and is NOT blocked by the attacker.
      const otherClient = await proxyApp.inject({
        method: 'GET',
        url: '/api/v1/profile/me',
        headers: { 'x-forwarded-for': '198.51.100.77, 172.70.10.5' }
      });
      expect(otherClient.statusCode).toBe(401);
      expect(otherClient.headers['ratelimit-remaining']).toBe('1');
    } finally {
      await proxyApp.close();
    }
  });

  it('extractClientIp falls back to socket peer address when X-Forwarded-For has fewer entries than trustProxyHops', () => {
    expect(
      extractClientIp(
        {
          headers: { 'x-forwarded-for': '198.51.100.42' },
          socket: { remoteAddress: '::ffff:127.0.0.1' }
        },
        0
      )
    ).toBe('127.0.0.1');

    expect(
      extractClientIp(
        {
          headers: { 'x-forwarded-for': '1.1.1.1, 203.0.113.55' },
          socket: { remoteAddress: '10.0.0.5' }
        },
        1
      )
    ).toBe('203.0.113.55');

    // Only 1 entry present when 2 trusted hops are required: fall back to direct socket peer
    expect(
      extractClientIp(
        {
          headers: { 'x-forwarded-for': '198.51.100.42' },
          socket: { remoteAddress: '10.0.0.9' }
        },
        2
      )
    ).toBe('10.0.0.9');

    // Malformed entry in target slot: fall back safely to direct socket peer
    expect(
      extractClientIp(
        {
          headers: { 'x-forwarded-for': 'not an ip; DROP TABLE, 172.70.10.5' },
          socket: { remoteAddress: '10.0.0.9' }
        },
        2
      )
    ).toBe('10.0.0.9');
  });

  it('bounds InMemoryRateLimitStore memory usage by pruning expired keys and evicting oldest active entries', () => {
    let now = 1_000_000;
    const boundedStore = new InMemoryRateLimitStore({
      maxKeys: 3,
      now: () => now
    });

    boundedStore.consume('read:1.1.1.1', 10, 10_000);
    boundedStore.consume('read:2.2.2.2', 10, 10_000);
    boundedStore.consume('read:3.3.3.3', 10, 10_000);
    expect(boundedStore.size()).toBe(3);

    // Adding a 4th active key evicts the oldest key rather than exceeding maxKeys
    boundedStore.consume('read:4.4.4.4', 10, 10_000);
    expect(boundedStore.size()).toBe(3);

    // After expiration, pruning clears stale keys cleanly
    now += 15_000;
    boundedStore.consume('read:5.5.5.5', 10, 10_000);
    expect(boundedStore.size()).toBe(1);
  });

  describe('Authenticated Cloudflare client-IP resolution & trust boundary', () => {
    const PRIMARY_SECRET = 'cf-origin-primary-secret-0123456789abcdef';
    const PREVIOUS_SECRET = 'cf-origin-previous-secret-fedcba9876543210';

    it('isolates distinct clients behind authenticated Cloudflare proxy and ignores spoofed X-Forwarded-For', async () => {
      const cfClock = { nowMs: 1_700_000_000_000 };
      const { app: cfApp } = await createTestApp(
        buildConfig({
          trustProxyHops: 0,
          cloudflareProxy: {
            trustCloudflareClientIp: true,
            originSecret: PRIMARY_SECRET,
            previousOriginSecret: PREVIOUS_SECRET
          },
          rateLimit: { unauthenticatedMax: 2 }
        }),
        localJwks,
        cfClock
      );

      try {
        // Client A (203.0.113.10) exhausts their bucket even while rotating spoofed X-Forwarded-For
        const a1 = await cfApp.inject({
          method: 'GET',
          url: '/api/v1/profile/me',
          headers: {
            [CLOUDFLARE_PROXY_SECRET_HEADER]: PRIMARY_SECRET,
            'cf-connecting-ip': '203.0.113.10',
            'x-forwarded-for': '1.1.1.1, 203.0.113.10, 162.158.79.68, 10.226.0.196'
          }
        });
        expect(a1.statusCode).toBe(401);
        expect(a1.headers['ratelimit-remaining']).toBe('1');

        const a2 = await cfApp.inject({
          method: 'GET',
          url: '/api/v1/profile/me',
          headers: {
            [CLOUDFLARE_PROXY_SECRET_HEADER]: PRIMARY_SECRET,
            'cf-connecting-ip': '203.0.113.10',
            'x-forwarded-for': '9.9.9.9, 8.8.8.8, 203.0.113.10, 162.158.79.68, 10.226.0.196'
          }
        });
        expect(a2.statusCode).toBe(401);
        expect(a2.headers['ratelimit-remaining']).toBe('0');

        const a3 = await cfApp.inject({
          method: 'GET',
          url: '/api/v1/profile/me',
          headers: {
            [CLOUDFLARE_PROXY_SECRET_HEADER]: PRIMARY_SECRET,
            'cf-connecting-ip': '203.0.113.10',
            'x-forwarded-for': '7.7.7.7, 203.0.113.10'
          }
        });
        expect(a3.statusCode).toBe(429);
        expect(a3.json().code).toBe(API_ERROR_CODES.RATE_LIMITED);
        expect(a3.body).not.toContain(PRIMARY_SECRET);

        // Distinct Client B (198.51.100.77) arriving over the SAME socket IP gets an independent bucket
        const b1 = await cfApp.inject({
          method: 'GET',
          url: '/api/v1/profile/me',
          headers: {
            [CLOUDFLARE_PROXY_SECRET_HEADER]: PRIMARY_SECRET,
            'cf-connecting-ip': '198.51.100.77'
          }
        });
        expect(b1.statusCode).toBe(401);
        expect(b1.headers['ratelimit-remaining']).toBe('1');

        // Secret rotation: previousOriginSecret is also accepted for authenticated Cloudflare traffic
        const b2 = await cfApp.inject({
          method: 'GET',
          url: '/api/v1/profile/me',
          headers: {
            [CLOUDFLARE_PROXY_SECRET_HEADER]: PREVIOUS_SECRET,
            'cf-connecting-ip': '198.51.100.77'
          }
        });
        expect(b2.statusCode).toBe(401);
        expect(b2.headers['ratelimit-remaining']).toBe('0');
      } finally {
        await cfApp.close();
      }
    });

    it('fails closed on direct-origin access and proxy bypass without leaking into authenticated Cloudflare buckets', async () => {
      const cfClock = { nowMs: 1_700_000_000_000 };
      const { app: cfApp } = await createTestApp(
        buildConfig({
          trustProxyHops: 0,
          cloudflareProxy: {
            trustCloudflareClientIp: true,
            originSecret: PRIMARY_SECRET
          },
          rateLimit: { unauthenticatedMax: 2 }
        }),
        localJwks,
        cfClock
      );

      try {
        // Attacker hitting direct origin (e.g. *.onrender.com) without secret or with wrong secret
        // tries to spoof victim IP (198.51.100.55) and rotate CF-Connecting-IP to evade limits.
        const bypass1 = await cfApp.inject({
          method: 'GET',
          url: '/api/v1/profile/me',
          headers: {
            'cf-connecting-ip': '198.51.100.55',
            'x-forwarded-for': '198.51.100.55'
          }
        });
        expect(bypass1.statusCode).toBe(401);
        expect(bypass1.headers['ratelimit-remaining']).toBe('1');

        const bypass2 = await cfApp.inject({
          method: 'GET',
          url: '/api/v1/profile/me',
          headers: {
            [CLOUDFLARE_PROXY_SECRET_HEADER]: 'wrong-secret-0123456789abcdef0123456789',
            'cf-connecting-ip': '203.0.113.99',
            'x-forwarded-for': '203.0.113.99'
          }
        });
        expect(bypass2.statusCode).toBe(401);
        expect(bypass2.headers['ratelimit-remaining']).toBe('0');

        // 3rd direct-origin request hits 429 even with another forged CF-Connecting-IP
        const bypass3 = await cfApp.inject({
          method: 'GET',
          url: '/api/v1/profile/me',
          headers: {
            'cf-connecting-ip': '192.0.2.200'
          }
        });
        expect(bypass3.statusCode).toBe(429);
        expect(bypass3.json().code).toBe(API_ERROR_CODES.RATE_LIMITED);

        // Legitimate authenticated Cloudflare client (198.51.100.55) is completely unaffected
        // by the direct-origin attacker because `cf:` and `direct:` namespaces are isolated.
        const legit = await cfApp.inject({
          method: 'GET',
          url: '/api/v1/profile/me',
          headers: {
            [CLOUDFLARE_PROXY_SECRET_HEADER]: PRIMARY_SECRET,
            'cf-connecting-ip': '198.51.100.55'
          }
        });
        expect(legit.statusCode).toBe(401);
        expect(legit.headers['ratelimit-remaining']).toBe('1');
      } finally {
        await cfApp.close();
      }
    });

    it('resolveClientIp fails closed on missing, malformed, or duplicate headers and preserves TRUST_PROXY_HOPS fallback', () => {
      const cfConfig: CloudflareProxyAuthConfig = {
        trustCloudflareClientIp: true,
        originSecret: PRIMARY_SECRET
      };

      // Valid Cloudflare secret + valid CF-Connecting-IP -> cf namespace
      expect(
        resolveClientIp(
          {
            headers: {
              [CLOUDFLARE_PROXY_SECRET_HEADER]: PRIMARY_SECRET,
              'cf-connecting-ip': '203.0.113.10',
              'x-forwarded-for': '9.9.9.9, 10.0.0.1'
            },
            socket: { remoteAddress: '10.226.0.196' }
          },
          { trustProxyHops: 0, cloudflare: cfConfig }
        )
      ).toEqual({
        ip: '203.0.113.10',
        source: 'cloudflare',
        bucketNamespace: 'cf'
      });

      // Private socket IP alone NEVER grants Cloudflare trust when secret is absent
      expect(
        resolveClientIp(
          {
            headers: { 'cf-connecting-ip': '203.0.113.10' },
            socket: { remoteAddress: '10.226.0.196' }
          },
          { trustProxyHops: 0, cloudflare: cfConfig }
        )
      ).toEqual({
        ip: '10.226.0.196',
        source: 'socket',
        bucketNamespace: 'direct'
      });

      // Duplicate secret header array -> rejected (fails closed)
      expect(
        resolveClientIp(
          {
            headers: {
              [CLOUDFLARE_PROXY_SECRET_HEADER]: [PRIMARY_SECRET, 'other'],
              'cf-connecting-ip': '203.0.113.10'
            },
            socket: { remoteAddress: '10.226.0.196' }
          },
          { trustProxyHops: 0, cloudflare: cfConfig }
        )
      ).toEqual({
        ip: '10.226.0.196',
        source: 'socket',
        bucketNamespace: 'direct'
      });

      // Valid secret but malformed or duplicate CF-Connecting-IP -> falls back safely
      expect(
        resolveClientIp(
          {
            headers: {
              [CLOUDFLARE_PROXY_SECRET_HEADER]: PRIMARY_SECRET,
              'cf-connecting-ip': 'invalid-ip; DROP TABLE'
            },
            socket: { remoteAddress: '10.226.0.196' }
          },
          { trustProxyHops: 0, cloudflare: cfConfig }
        )
      ).toEqual({
        ip: '10.226.0.196',
        source: 'socket',
        bucketNamespace: 'direct'
      });

      expect(
        resolveClientIp(
          {
            headers: {
              [CLOUDFLARE_PROXY_SECRET_HEADER]: PRIMARY_SECRET,
              'cf-connecting-ip': ['203.0.113.10', '198.51.100.77']
            },
            socket: { remoteAddress: '10.226.0.196' }
          },
          { trustProxyHops: 0, cloudflare: cfConfig }
        )
      ).toEqual({
        ip: '10.226.0.196',
        source: 'socket',
        bucketNamespace: 'direct'
      });

      // Fallback preserves TRUST_PROXY_HOPS when configured and Cloudflare secret is absent
      expect(
        resolveClientIp(
          {
            headers: {
              'cf-connecting-ip': '1.2.3.4',
              'x-forwarded-for': '9.9.9.9, 198.51.100.44, 172.70.10.5'
            },
            socket: { remoteAddress: '10.226.0.196' }
          },
          { trustProxyHops: 2, cloudflare: cfConfig }
        )
      ).toEqual({
        ip: '198.51.100.44',
        source: 'proxy_hops',
        bucketNamespace: 'direct'
      });
    });

    it('redacts x-acadhub-proxy-secret in serialized Pino logs', async () => {
      const logLines: string[] = [];
      const stream = new Writable({
        write(chunk, _encoding, callback) {
          logLines.push(chunk.toString('utf8'));
          callback();
        }
      });

      const loggerOptions = createFastifyLoggerOptions('production');
      expect(loggerOptions).not.toBe(false);

      const server = Fastify({
        logger: {
          ...(loggerOptions as Record<string, unknown>),
          stream
        }
      });

      server.get('/probe', async (req) => {
        req.log.info({ headers: req.headers }, 'proxy-secret-redaction-probe');
        return { ok: true };
      });

      await server.ready();
      try {
        await server.inject({
          method: 'GET',
          url: '/probe',
          headers: {
            [CLOUDFLARE_PROXY_SECRET_HEADER]: PRIMARY_SECRET
          }
        });
      } finally {
        await server.close();
      }

      const combinedLogs = logLines.join('\n');
      expect(combinedLogs).toContain('[REDACTED]');
      expect(combinedLogs).not.toContain(PRIMARY_SECRET);
    });
  });
});

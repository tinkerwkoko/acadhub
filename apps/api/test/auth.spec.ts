import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type JWTVerifyGetKey,
  type KeyLike
} from 'jose';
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

const TEST_SUPABASE_URL = 'https://unit-test.supabase.co';
const TEST_ISSUER = `${TEST_SUPABASE_URL}/auth/v1`;
const TEST_AUDIENCE = DEFAULT_SUPABASE_JWT_AUDIENCE;
const TEST_USER_ID = '11111111-2222-4333-8444-555555555555';
const TEST_LEGACY_SECRET = 'unit-test-only-synthetic-hs256-secret-value-0001';

function buildTestConfig(overrides?: Partial<ApiEnvConfig>): ApiEnvConfig {
  return {
    nodeEnv: 'test',
    host: DEFAULT_API_HOST,
    port: DEFAULT_API_PORT,
    corsOrigins: [DEFAULT_CORS_ORIGIN],
    enableApiDocs: false,
    supabaseUrl: TEST_SUPABASE_URL,
    supabaseIssuer: TEST_ISSUER,
    supabaseJwksUrl: `${TEST_SUPABASE_URL}/auth/v1/.well-known/jwks.json`,
    supabaseJwtAudience: TEST_AUDIENCE,
    database: {
      host: '127.0.0.1',
      port: 5432,
      database: 'postgres',
      user: 'postgres',
      password: 'test-only-password',
      poolMax: DEFAULT_DATABASE_POOL_MAX,
      sslMode: 'disable'
    },
    ...overrides
  };
}

async function createTestApi(
  config: ApiEnvConfig,
  jwksResolver: JWTVerifyGetKey
): Promise<NestFastifyApplication> {
  const noopPool = {
    connect: vi.fn(),
    end: vi.fn().mockResolvedValue(undefined),
    on: vi.fn()
  };

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.forRoot(config)]
  })
    .overrideProvider(SUPABASE_JWKS_RESOLVER)
    .useValue(jwksResolver)
    .overrideProvider(DATABASE_POOL)
    .useValue(noopPool)
    .compile();

  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
  configureApiApp(app, config);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

describe('Supabase JWT authentication (ES256 JWKS primary + opt-in legacy HS256)', () => {
  let primaryEs256PrivateKey: KeyLike;
  let rogueEs256PrivateKey: KeyLike;
  let rs256PrivateKey: KeyLike;
  let es384PrivateKey: KeyLike;
  let localJwksResolver: JWTVerifyGetKey;

  let appEs256Only: NestFastifyApplication;
  let appWithLegacyHs256: NestFastifyApplication;

  const signEs256Token = async (
    key: KeyLike,
    options?: {
      kid?: string;
      sub?: string;
      iss?: string;
      aud?: string;
      expOffsetSeconds?: number;
      nbfOffsetSeconds?: number;
      extraClaims?: Record<string, unknown>;
    }
  ): Promise<string> => {
    const nowSec = Math.floor(Date.now() / 1000);
    const jwt = new SignJWT({
      email: 'student@acadhub.study',
      role: 'authenticated',
      aal: 'aal1',
      is_anonymous: false,
      app_metadata: { internal_flag: 'do-not-leak' },
      ...options?.extraClaims
    })
      .setProtectedHeader({ alg: 'ES256', typ: 'JWT', kid: options?.kid ?? 'es256-key-1' })
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + (options?.expOffsetSeconds ?? 300));

    if (options?.sub !== undefined) {
      if (options.sub.length > 0) jwt.setSubject(options.sub);
    } else {
      jwt.setSubject(TEST_USER_ID);
    }
    jwt.setIssuer(options?.iss ?? TEST_ISSUER);
    jwt.setAudience(options?.aud ?? TEST_AUDIENCE);
    if (options?.nbfOffsetSeconds !== undefined) {
      jwt.setNotBefore(nowSec + options.nbfOffsetSeconds);
    }
    return jwt.sign(key);
  };

  const signHs256Token = async (
    secret: string,
    options?: {
      sub?: string;
      iss?: string;
      aud?: string;
      expOffsetSeconds?: number;
    }
  ): Promise<string> => {
    const nowSec = Math.floor(Date.now() / 1000);
    return new SignJWT({
      email: 'legacy@acadhub.study',
      role: 'authenticated',
      aal: 'aal1',
      is_anonymous: false
    })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(options?.sub ?? TEST_USER_ID)
      .setIssuer(options?.iss ?? TEST_ISSUER)
      .setAudience(options?.aud ?? TEST_AUDIENCE)
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + (options?.expOffsetSeconds ?? 300))
      .sign(new TextEncoder().encode(secret));
  };

  beforeAll(async () => {
    const primaryEs256 = await generateKeyPair('ES256');
    const rogueEs256 = await generateKeyPair('ES256');
    const rs256 = await generateKeyPair('RS256');
    const es384 = await generateKeyPair('ES384');

    primaryEs256PrivateKey = primaryEs256.privateKey;
    rogueEs256PrivateKey = rogueEs256.privateKey;
    rs256PrivateKey = rs256.privateKey;
    es384PrivateKey = es384.privateKey;

    const publicEs256Jwk = await exportJWK(primaryEs256.publicKey);
    const publicRs256Jwk = await exportJWK(rs256.publicKey);
    const publicEs384Jwk = await exportJWK(es384.publicKey);

    // Include valid ES256, RS256, and ES384 public keys in local JWKS so tests prove
    // that RS256 and ES384 are rejected strictly by the explicit algorithm allowlist.
    localJwksResolver = createLocalJWKSet({
      keys: [
        { ...publicEs256Jwk, kid: 'es256-key-1', alg: 'ES256', use: 'sig' },
        { ...publicRs256Jwk, kid: 'rs256-key-1', alg: 'RS256', use: 'sig' },
        { ...publicEs384Jwk, kid: 'es384-key-1', alg: 'ES384', use: 'sig' }
      ]
    });

    appEs256Only = await createTestApi(buildTestConfig(), localJwksResolver);
    appWithLegacyHs256 = await createTestApi(
      buildTestConfig({ supabaseJwtLegacySecret: TEST_LEGACY_SECRET }),
      localJwksResolver
    );
  });

  afterAll(async () => {
    if (appEs256Only) await appEs256Only.close();
    if (appWithLegacyHs256) await appWithLegacyHs256.close();
  });

  it('1. accepts a valid ES256 token and returns minimal safe claims without leaking raw JWT', async () => {
    const token = await signEs256Token(primaryEs256PrivateKey);

    const response = await appEs256Only.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: {
        authorization: `Bearer ${token}`
      }
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as Record<string, unknown>;
    expect(body).toEqual({
      id: TEST_USER_ID,
      email: 'student@acadhub.study',
      role: 'authenticated',
      aal: 'aal1',
      isAnonymous: false
    });
    expect(JSON.stringify(body)).not.toContain(token);
    expect(body).not.toHaveProperty('app_metadata');
  });

  it('2. rejects missing Authorization header with 401', async () => {
    const response = await appEs256Only.inject({
      method: 'GET',
      url: '/api/v1/auth/me'
    });

    expect(response.statusCode).toBe(401);
  });

  it('3. rejects malformed Authorization headers and malformed JWT strings with 401', async () => {
    const badHeaders = [
      'Basic dXNlcjpwYXNz',
      'Bearer',
      'Bearer ',
      'Bearer not-a-jwt',
      'Bearer a.b',
      'Bearer a..c',
      'Bearer not.valid.base64.extra'
    ];

    for (const authorization of badHeaders) {
      const response = await appEs256Only.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { authorization }
      });
      expect(response.statusCode).toBe(401);
    }
  });

  it('4. rejects an ES256 token signed with an invalid/untrusted key with 401', async () => {
    const forgedToken = await signEs256Token(rogueEs256PrivateKey, { kid: 'es256-key-1' });

    const response = await appEs256Only.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${forgedToken}` }
    });

    expect(response.statusCode).toBe(401);
  });

  it('5. rejects an expired ES256 token and a future not-before (nbf) token with 401', async () => {
    const expiredToken = await signEs256Token(primaryEs256PrivateKey, { expOffsetSeconds: -30 });
    const expiredRes = await appEs256Only.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${expiredToken}` }
    });
    expect(expiredRes.statusCode).toBe(401);

    const futureNbfToken = await signEs256Token(primaryEs256PrivateKey, { nbfOffsetSeconds: 120 });
    const futureNbfRes = await appEs256Only.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${futureNbfToken}` }
    });
    expect(futureNbfRes.statusCode).toBe(401);
  });

  it('6. rejects a token with an incorrect issuer with 401', async () => {
    const wrongIssuerToken = await signEs256Token(primaryEs256PrivateKey, {
      iss: 'https://other-project.supabase.co/auth/v1'
    });

    const response = await appEs256Only.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${wrongIssuerToken}` }
    });

    expect(response.statusCode).toBe(401);
  });

  it('7. rejects a token with an incorrect audience with 401', async () => {
    const wrongAudToken = await signEs256Token(primaryEs256PrivateKey, {
      aud: 'anon'
    });

    const response = await appEs256Only.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${wrongAudToken}` }
    });

    expect(response.statusCode).toBe(401);
  });

  it('8. rejects unsupported signing algorithms (RS256, ES384, alg=none) even if key is in JWKS', async () => {
    const nowSec = Math.floor(Date.now() / 1000);

    const rs256Token = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT', kid: 'rs256-key-1' })
      .setSubject(TEST_USER_ID)
      .setIssuer(TEST_ISSUER)
      .setAudience(TEST_AUDIENCE)
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 300)
      .sign(rs256PrivateKey);

    const es384Token = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES384', typ: 'JWT', kid: 'es384-key-1' })
      .setSubject(TEST_USER_ID)
      .setIssuer(TEST_ISSUER)
      .setAudience(TEST_AUDIENCE)
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 300)
      .sign(es384PrivateKey);

    const noneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const nonePayload = Buffer.from(
      JSON.stringify({
        sub: TEST_USER_ID,
        iss: TEST_ISSUER,
        aud: TEST_AUDIENCE,
        exp: nowSec + 300
      })
    ).toString('base64url');
    const algNoneToken = `${noneHeader}.${nonePayload}.`;

    for (const token of [rs256Token, es384Token, algNoneToken]) {
      const response = await appWithLegacyHs256.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { authorization: `Bearer ${token}` }
      });
      expect(response.statusCode).toBe(401);
    }
  });

  it('9. rejects HS256 tokens when SUPABASE_JWT_LEGACY_SECRET is not configured', async () => {
    const hs256Token = await signHs256Token(TEST_LEGACY_SECRET);

    const response = await appEs256Only.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${hs256Token}` }
    });

    expect(response.statusCode).toBe(401);
  });

  it('10. accepts HS256 ONLY when SUPABASE_JWT_LEGACY_SECRET is explicitly configured with matching secret', async () => {
    const validHs256 = await signHs256Token(TEST_LEGACY_SECRET);
    const validRes = await appWithLegacyHs256.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${validHs256}` }
    });

    expect(validRes.statusCode).toBe(200);
    expect(validRes.json()).toEqual({
      id: TEST_USER_ID,
      email: 'legacy@acadhub.study',
      role: 'authenticated',
      aal: 'aal1',
      isAnonymous: false
    });

    // Wrong HS256 secret is rejected
    const wrongSecretHs256 = await signHs256Token('wrong-secret-value');
    const wrongSecretRes = await appWithLegacyHs256.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${wrongSecretHs256}` }
    });
    expect(wrongSecretRes.statusCode).toBe(401);

    // ES256 still works when legacy HS256 is also enabled
    const validEs256 = await signEs256Token(primaryEs256PrivateKey);
    const es256Res = await appWithLegacyHs256.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${validEs256}` }
    });
    expect(es256Res.statusCode).toBe(200);
    expect((es256Res.json() as { id: string }).id).toBe(TEST_USER_ID);
  });

  it('11. rejects tokens missing a valid sub claim and keeps GET /api/v1/health public', async () => {
    const noSubToken = await signEs256Token(primaryEs256PrivateKey, { sub: '' });
    const noSubRes = await appEs256Only.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${noSubToken}` }
    });
    expect(noSubRes.statusCode).toBe(401);

    const healthRes = await appEs256Only.inject({
      method: 'GET',
      url: '/api/v1/health'
    });
    expect(healthRes.statusCode).toBe(200);
  });

  it('12. accepts a valid ordinary ES256 access token with password amr', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const token = await signEs256Token(primaryEs256PrivateKey, {
      extraClaims: {
        amr: [{ method: 'password', timestamp: nowSec }]
      }
    });

    const response = await appEs256Only.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${token}` }
    });

    expect(response.statusCode).toBe(200);
    expect((response.json() as { id: string }).id).toBe(TEST_USER_ID);
  });

  it('13. rejects valid ES256 tokens whose amr identifies the session as recovery with generic 401', async () => {
    const nowSec = Math.floor(Date.now() / 1000);

    const recoveryOnly = await signEs256Token(primaryEs256PrivateKey, {
      extraClaims: {
        amr: [{ method: 'recovery', timestamp: nowSec }]
      }
    });
    const passwordThenRecovery = await signEs256Token(primaryEs256PrivateKey, {
      extraClaims: {
        amr: [
          { method: 'password', timestamp: nowSec - 120 },
          { method: 'recovery', timestamp: nowSec }
        ]
      }
    });
    const stringRecoveryAmr = await signEs256Token(primaryEs256PrivateKey, {
      extraClaims: {
        amr: ['recovery']
      }
    });

    for (const token of [recoveryOnly, passwordThenRecovery, stringRecoveryAmr]) {
      const response = await appEs256Only.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { authorization: `Bearer ${token}` }
      });
      expect(response.statusCode).toBe(401);
      expect((response.json() as { message: string }).message).toBe(
        'Invalid or expired authentication token.'
      );
    }
  });

  it('14. accepts tokens with other legitimate amr methods (oauth, otp, totp, or password after earlier recovery)', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const legitimateAmrClaims = [
      [{ method: 'oauth', timestamp: nowSec }],
      [{ method: 'otp', timestamp: nowSec }],
      [
        { method: 'password', timestamp: nowSec - 10 },
        { method: 'totp', timestamp: nowSec }
      ],
      [
        { method: 'recovery', timestamp: nowSec - 600 },
        { method: 'password', timestamp: nowSec }
      ]
    ];

    for (const amr of legitimateAmrClaims) {
      const token = await signEs256Token(primaryEs256PrivateKey, {
        extraClaims: { amr }
      });
      const response = await appEs256Only.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { authorization: `Bearer ${token}` }
      });
      expect(response.statusCode).toBe(200);
      expect((response.json() as { id: string }).id).toBe(TEST_USER_ID);
    }
  });

  it('15. handles missing or malformed optional amr claims safely without crashing or false rejections', async () => {
    const malformedOrEmptyAmrClaims: unknown[] = [
      undefined,
      null,
      [],
      'not-an-array',
      42,
      [null, 123, {}, { method: 456 }, { method: '   ' }]
    ];

    for (const amr of malformedOrEmptyAmrClaims) {
      const token = await signEs256Token(primaryEs256PrivateKey, {
        extraClaims: amr === undefined ? {} : { amr }
      });
      const response = await appEs256Only.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { authorization: `Bearer ${token}` }
      });
      expect(response.statusCode).toBe(200);
      expect((response.json() as { id: string }).id).toBe(TEST_USER_ID);
    }
  });
});

import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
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

const TEST_SUPABASE_URL = 'https://test-project.supabase.co';
const TEST_LOCAL_DB_URL = 'postgresql://postgres:testpass@127.0.0.1:5432/postgres';
const TEST_REMOTE_DB_URL =
  'postgresql://postgres.devref:testpass@aws-1-eu-central-1.pooler.supabase.com:6543/postgres';
const SYNTHETIC_PEM =
  '-----BEGIN CERTIFICATE-----\nMIIBtestSyntheticCertificateOnly\n-----END CERTIFICATE-----';

const TEST_ENV_CONFIG: ApiEnvConfig = {
  nodeEnv: 'test',
  host: DEFAULT_API_HOST,
  port: DEFAULT_API_PORT,
  corsOrigins: [DEFAULT_CORS_ORIGIN],
  enableApiDocs: true,
  supabaseUrl: TEST_SUPABASE_URL,
  supabaseIssuer: `${TEST_SUPABASE_URL}/auth/v1`,
  supabaseJwksUrl: `${TEST_SUPABASE_URL}/auth/v1/.well-known/jwks.json`,
  supabaseJwtAudience: DEFAULT_SUPABASE_JWT_AUDIENCE,
  database: {
    host: '127.0.0.1',
    port: 5432,
    database: 'postgres',
    user: 'postgres',
    password: 'testpass',
    poolMax: DEFAULT_DATABASE_POOL_MAX,
    sslMode: 'disable'
  }
};

describe('AcadHub API bootstrap and health endpoint', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const noopPool = {
      connect: vi.fn(),
      end: vi.fn().mockResolvedValue(undefined),
      on: vi.fn()
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.forRoot(TEST_ENV_CONFIG)]
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(noopPool)
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApiApp(app, TEST_ENV_CONFIG);

    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /api/v1/health stays public, returns 200, and returns expected JSON payload', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/health'
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as {
      status: string;
      service: string;
      version: string;
      timestamp: string;
    };
    expect(body.status).toBe('ok');
    expect(body.service).toBe('acadhub-api');
    expect(body.version).toBe('v1');
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  it('enforces the /api/v1 global prefix (unprefixed /health returns 404)', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health'
    });

    expect(response.statusCode).toBe(404);
  });

  it('allows CORS for the configured local web origin and rejects disallowed origins', async () => {
    const allowed = await app.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: {
        origin: 'http://localhost:5173'
      }
    });
    expect(allowed.statusCode).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const disallowed = await app.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: {
        origin: 'https://evil.example'
      }
    });
    expect(disallowed.statusCode).toBe(200);
    expect(disallowed.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('parses API, Supabase JWT, and database environment defaults and rejects invalid configuration', () => {
    expect(
      parseApiEnv({
        SUPABASE_URL: 'https://dev-example.supabase.co/',
        DATABASE_URL: TEST_LOCAL_DB_URL
      })
    ).toEqual({
      nodeEnv: 'development',
      host: '127.0.0.1',
      port: 4000,
      corsOrigins: ['http://localhost:5173'],
      enableApiDocs: true,
      trustProxyHops: 0,
      cloudflareProxy: {
        trustCloudflareClientIp: false
      },
      rateLimit: {
        enabled: true,
        windowMs: 60_000,
        readMax: 120,
        writeMax: 30,
        authMax: 30,
        unauthenticatedMax: 60,
        readinessMax: 300,
        maxKeys: 10_000
      },
      supabaseUrl: 'https://dev-example.supabase.co',
      supabaseIssuer: 'https://dev-example.supabase.co/auth/v1',
      supabaseJwksUrl: 'https://dev-example.supabase.co/auth/v1/.well-known/jwks.json',
      supabaseJwtAudience: 'authenticated',
      database: {
        host: '127.0.0.1',
        port: 5432,
        database: 'postgres',
        user: 'postgres',
        password: 'testpass',
        poolMax: 10,
        sslMode: 'disable'
      }
    });

    expect(
      parseApiEnv({
        NODE_ENV: 'production',
        HOST: '0.0.0.0',
        PORT: '8080',
        CORS_ORIGIN: 'https://acadhub.study, https://admin.acadhub.study',
        SUPABASE_URL: 'https://dev-example.supabase.co',
        SUPABASE_JWT_AUDIENCE: 'custom-aud',
        SUPABASE_JWT_LEGACY_SECRET: 'test-only-synthetic-secret',
        DATABASE_URL: TEST_REMOTE_DB_URL,
        DATABASE_POOL_MAX: '20',
        DATABASE_SSL_MODE: 'verify-full',
        DATABASE_SSL_CA: SYNTHETIC_PEM
      })
    ).toEqual({
      nodeEnv: 'production',
      host: '0.0.0.0',
      port: 8080,
      corsOrigins: ['https://acadhub.study', 'https://admin.acadhub.study'],
      enableApiDocs: false,
      trustProxyHops: 0,
      cloudflareProxy: {
        trustCloudflareClientIp: false
      },
      rateLimit: {
        enabled: true,
        windowMs: 60_000,
        readMax: 120,
        writeMax: 30,
        authMax: 30,
        unauthenticatedMax: 60,
        readinessMax: 300,
        maxKeys: 10_000
      },
      supabaseUrl: 'https://dev-example.supabase.co',
      supabaseIssuer: 'https://dev-example.supabase.co/auth/v1',
      supabaseJwksUrl: 'https://dev-example.supabase.co/auth/v1/.well-known/jwks.json',
      supabaseJwtAudience: 'custom-aud',
      supabaseJwtLegacySecret: 'test-only-synthetic-secret',
      database: {
        host: 'aws-1-eu-central-1.pooler.supabase.com',
        port: 6543,
        database: 'postgres',
        user: 'postgres.devref',
        password: 'testpass',
        poolMax: 20,
        sslMode: 'verify-full',
        sslCa: SYNTHETIC_PEM
      }
    });

    expect(
      parseApiEnv({
        SUPABASE_URL: 'https://dev-example.supabase.co',
        SUPABASE_JWT_LEGACY_SECRET: '   ',
        DATABASE_URL: TEST_LOCAL_DB_URL
      }).supabaseJwtLegacySecret
    ).toBeUndefined();

    expect(() => parseApiEnv({ DATABASE_URL: TEST_LOCAL_DB_URL })).toThrow(/Missing SUPABASE_URL/i);
    expect(() =>
      parseApiEnv({ SUPABASE_URL: 'http://remote.example.com', DATABASE_URL: TEST_LOCAL_DB_URL })
    ).toThrow(/Invalid SUPABASE_URL/i);
    expect(() =>
      parseApiEnv({ SUPABASE_URL: 'not-a-url', DATABASE_URL: TEST_LOCAL_DB_URL })
    ).toThrow(/Invalid SUPABASE_URL/i);
    expect(() =>
      parseApiEnv({
        SUPABASE_URL: 'https://dev-example.supabase.co',
        DATABASE_URL: TEST_LOCAL_DB_URL,
        PORT: 'not-a-port'
      })
    ).toThrow(/Invalid API PORT/i);
    expect(() =>
      parseApiEnv({
        SUPABASE_URL: 'https://dev-example.supabase.co',
        DATABASE_URL: TEST_LOCAL_DB_URL,
        TRUST_PROXY_HOPS: '5'
      })
    ).toThrow(/Invalid TRUST_PROXY_HOPS/i);
    expect(() =>
      parseApiEnv({
        SUPABASE_URL: 'https://dev-example.supabase.co',
        DATABASE_URL: TEST_LOCAL_DB_URL,
        RATE_LIMIT_ENABLED: 'maybe'
      })
    ).toThrow(/Invalid RATE_LIMIT_ENABLED/i);
    expect(() =>
      parseApiEnv({
        SUPABASE_URL: 'https://dev-example.supabase.co',
        DATABASE_URL: TEST_LOCAL_DB_URL,
        RATE_LIMIT_WINDOW_MS: '100'
      })
    ).toThrow(/Invalid RATE_LIMIT_WINDOW_MS/i);
    expect(() =>
      parseApiEnv({
        SUPABASE_URL: 'https://dev-example.supabase.co',
        DATABASE_URL: TEST_LOCAL_DB_URL,
        TRUST_CLOUDFLARE_CLIENT_IP: 'true'
      })
    ).toThrow(/Missing CLOUDFLARE_ORIGIN_SECRET/i);
    expect(() =>
      parseApiEnv({
        SUPABASE_URL: 'https://dev-example.supabase.co',
        DATABASE_URL: TEST_LOCAL_DB_URL,
        TRUST_CLOUDFLARE_CLIENT_IP: 'true',
        CLOUDFLARE_ORIGIN_SECRET: 'too-short-secret'
      })
    ).toThrow(/Invalid CLOUDFLARE_ORIGIN_SECRET/i);
    expect(() =>
      parseApiEnv({
        SUPABASE_URL: 'https://dev-example.supabase.co',
        DATABASE_URL: TEST_LOCAL_DB_URL,
        TRUST_CLOUDFLARE_CLIENT_IP: 'true',
        CLOUDFLARE_ORIGIN_SECRET: 'a'.repeat(32) + ' has-space'
      })
    ).toThrow(/Invalid CLOUDFLARE_ORIGIN_SECRET/i);
    expect(() =>
      parseApiEnv({
        SUPABASE_URL: 'https://dev-example.supabase.co',
        DATABASE_URL: TEST_LOCAL_DB_URL,
        TRUST_CLOUDFLARE_CLIENT_IP: 'true',
        CLOUDFLARE_ORIGIN_SECRET: 'a'.repeat(40),
        CLOUDFLARE_ORIGIN_SECRET_PREVIOUS: 'short'
      })
    ).toThrow(/Invalid CLOUDFLARE_ORIGIN_SECRET_PREVIOUS/i);
    expect(
      parseApiEnv({
        SUPABASE_URL: 'https://dev-example.supabase.co',
        DATABASE_URL: TEST_LOCAL_DB_URL,
        TRUST_CLOUDFLARE_CLIENT_IP: 'true',
        CLOUDFLARE_ORIGIN_SECRET: 'a'.repeat(40),
        CLOUDFLARE_ORIGIN_SECRET_PREVIOUS: 'b'.repeat(40)
      }).cloudflareProxy
    ).toEqual({
      trustCloudflareClientIp: true,
      originSecret: 'a'.repeat(40),
      previousOriginSecret: 'b'.repeat(40)
    });
    expect(() =>
      parseApiEnv({
        SUPABASE_URL: 'https://dev-example.supabase.co',
        DATABASE_URL: TEST_LOCAL_DB_URL,
        PORT: '70000'
      })
    ).toThrow(/Invalid API PORT/i);
  });
});

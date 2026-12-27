import * as fs from 'node:fs';
import * as path from 'node:path';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureApiApp } from '../src/app.factory';
import { AppModule } from '../src/app.module';
import {
  DEFAULT_API_HOST,
  DEFAULT_API_PORT,
  DEFAULT_CORS_ORIGIN,
  DEFAULT_DATABASE_POOL_MAX,
  DEFAULT_SUPABASE_JWT_AUDIENCE,
  type ApiEnvConfig
} from '../src/config/env';
import { DATABASE_POOL } from '../src/database/database.service';

const SUPABASE_URL = 'https://contact-test.supabase.co';
const TEST_CONFIG: ApiEnvConfig = {
  nodeEnv: 'test',
  host: DEFAULT_API_HOST,
  port: DEFAULT_API_PORT,
  corsOrigins: [DEFAULT_CORS_ORIGIN],
  enableApiDocs: false,
  supabaseUrl: SUPABASE_URL,
  supabaseIssuer: `${SUPABASE_URL}/auth/v1`,
  supabaseJwksUrl: `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`,
  supabaseJwtAudience: DEFAULT_SUPABASE_JWT_AUDIENCE,
  database: {
    host: '127.0.0.1',
    port: 5432,
    database: 'postgres',
    user: 'postgres',
    password: 'test-only-contact-password',
    poolMax: DEFAULT_DATABASE_POOL_MAX,
    sslMode: 'disable'
  }
};

const PAYLOAD = {
  requestId: '11111111-1111-4111-8111-111111111111',
  name: ' Test Sender ',
  email: 'sender@example.com',
  message: 'How do I change my programme?'
};

describe('POST /api/v1/support/contact', () => {
  let app: NestFastifyApplication;
  let statements: string[] = [];
  let rpcValues: unknown[] | null = null;
  let rpcError: Error | null = null;

  beforeAll(async () => {
    const pool = {
      connect: vi.fn(async () => ({
        query: vi.fn(async (query: string | { text: string; values?: unknown[] }, params?: unknown[]) => {
          const text = typeof query === 'string' ? query : query.text;
          statements.push(text);
          if (text.includes('submit_contact_message')) {
            rpcValues = (typeof query === 'string' ? undefined : query.values) ?? params ?? [];
            if (rpcError) throw rpcError;
            return { rows: [{ reference: 'ACH-0123456789' }] };
          }
          return { rows: [] };
        }),
        release: vi.fn()
      })),
      end: vi.fn(async () => undefined),
      on: vi.fn()
    } as unknown as Pool;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(TEST_CONFIG)] })
      .overrideProvider(DATABASE_POOL)
      .useValue(pool)
      .compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApiApp(app, TEST_CONFIG);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    statements = [];
    rpcValues = null;
    rpcError = null;
  });

  const post = (payload: object) => app.inject({ method: 'POST', url: '/api/v1/support/contact', payload });

  it('saves a signed-out visitor message as the anon role and returns its reference', async () => {
    const res = await post(PAYLOAD);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ reference: 'ACH-0123456789' });
    expect(statements).toContain('SET LOCAL ROLE anon');
    expect(rpcValues).toEqual([PAYLOAD.requestId, 'Test Sender', PAYLOAD.email, PAYLOAD.message]);
  });

  it.each([
    ['blank name', { name: '  ' }],
    ['bad email', { email: 'nope' }],
    ['blank message', { message: ' ' }],
    ['oversized message', { message: 'x'.repeat(4001) }],
    ['bad request id', { requestId: 'nope' }]
  ])('rejects a %s before touching the database', async (_label, change) => {
    const res = await post({ ...PAYLOAD, ...change });
    expect(res.statusCode).toBe(400);
    expect(rpcValues).toBeNull();
  });

  it('returns 429 when the database limit is reached', async () => {
    rpcError = new Error('CONTACT_RATE_LIMITED');
    const res = await post(PAYLOAD);
    expect(res.statusCode).toBe(429);
    expect(res.json()).toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('never reports success when saving fails', async () => {
    rpcError = new Error('relation does not exist');
    const res = await post(PAYLOAD);
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('relation');
  });
});

describe('Migration 0026', () => {
  it('lets anon create contact tickets only through the locked-down function', () => {
    const sql = fs.readFileSync(
      path.resolve(__dirname, '../../../supabase/migrations/0026_public_contact_messages.sql'),
      'utf8'
    );
    const signature = 'public.submit_contact_message(uuid, text, text, text)';
    expect(sql).toContain('security definer');
    expect(sql).toContain("set search_path = ''");
    expect(sql).toContain(`revoke all on function ${signature} from public, anon, authenticated;`);
    expect(sql).not.toMatch(/grant [^;]* on (table )?public\.support_ticket/i);
  });
});

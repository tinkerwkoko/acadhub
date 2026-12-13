import 'reflect-metadata';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { sql } from 'drizzle-orm';
import type { Pool, PoolClient } from 'pg';
import { AppConfigModule } from '../src/config/config.module';
import {
  buildPgPoolConfig,
  parseApiEnv,
  type ApiEnvConfig
} from '../src/config/env';
import { DatabaseModule } from '../src/database/database.module';
import { DATABASE_POOL, DatabaseService } from '../src/database/database.service';
import type { AuthenticatedUser } from '../src/modules/auth/auth.types';

const BASE_ENV: NodeJS.ProcessEnv = {
  SUPABASE_URL: 'https://unit-test.supabase.co',
  DATABASE_URL:
    'postgresql://postgres.unitref:super-secret-do-not-leak@aws-1-eu-central-1.pooler.supabase.com:6543/postgres'
};

const SYNTHETIC_CA_PEM =
  '-----BEGIN CERTIFICATE-----\nMIIBsyntheticTestRootCaOnly\n-----END CERTIFICATE-----';

interface RecordedQuery {
  text: string;
  values?: unknown[];
}

function createFakePool(options?: {
  onQuery?: (text: string, values?: unknown[]) => { rows: unknown[] } | Promise<{ rows: unknown[] }>;
}) {
  const queries: RecordedQuery[] = [];
  const release = vi.fn();

  const fakeClient = {
    query: vi.fn(async (queryOrConfig: string | { text: string; values?: unknown[] }, values?: unknown[]) => {
      const text = typeof queryOrConfig === 'string' ? queryOrConfig : queryOrConfig.text;
      const params =
        typeof queryOrConfig === 'string' ? values : (queryOrConfig.values ?? values);
      queries.push({ text, values: params });
      if (options?.onQuery) {
        return options.onQuery(text, params);
      }
      return { rows: [] };
    }),
    release
  };

  const connect = vi.fn(async () => fakeClient as unknown as PoolClient);
  const end = vi.fn(async () => undefined);
  const on = vi.fn();

  return {
    pool: { connect, end, on } as unknown as Pool,
    client: fakeClient,
    queries,
    mocks: { connect, end, on, release }
  };
}

describe('Database configuration validation and TLS hardening', () => {
  it('validates DATABASE_URL, DATABASE_POOL_MAX, and DATABASE_SSL_MODE without exposing secrets', () => {
    expect(() => parseApiEnv({ SUPABASE_URL: BASE_ENV.SUPABASE_URL })).toThrow(/Missing DATABASE_URL/i);

    expect(() =>
      parseApiEnv({
        SUPABASE_URL: BASE_ENV.SUPABASE_URL,
        DATABASE_URL: 'mysql://user:secret-password@db.example.com:3306/acadhub'
      })
    ).toThrow(/Protocol must be postgres: or postgresql:/i);

    // Ensure raw password is never leaked in invalid URL error messages
    try {
      parseApiEnv({
        SUPABASE_URL: BASE_ENV.SUPABASE_URL,
        DATABASE_URL: 'http://user:top-secret-pw-999@bad-host/db'
      });
      expect.unreachable('Expected parseApiEnv to throw');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      expect(message).not.toContain('top-secret-pw-999');
    }

    expect(() =>
      parseApiEnv({
        ...BASE_ENV,
        DATABASE_POOL_MAX: '0'
      })
    ).toThrow(/Invalid DATABASE_POOL_MAX/i);

    expect(() =>
      parseApiEnv({
        ...BASE_ENV,
        DATABASE_SSL_MODE: 'allow'
      })
    ).toThrow(/Invalid DATABASE_SSL_MODE/i);
  });

  it('enforces TLS for remote hosts and requires strict verify-full with CA in production', () => {
    // Remote host cannot disable TLS even in development
    expect(() =>
      parseApiEnv({
        ...BASE_ENV,
        NODE_ENV: 'development',
        DATABASE_SSL_MODE: 'disable'
      })
    ).toThrow(/permitted only for local development on localhost/i);

    // Production rejects disable and require, and refuses verify-full without a CA
    expect(() =>
      parseApiEnv({
        ...BASE_ENV,
        NODE_ENV: 'production',
        DATABASE_SSL_MODE: 'disable'
      })
    ).toThrow(/permitted only for local development/i);

    expect(() =>
      parseApiEnv({
        ...BASE_ENV,
        NODE_ENV: 'production',
        DATABASE_SSL_MODE: 'require'
      })
    ).toThrow(/Production requires DATABASE_SSL_MODE="verify-full"/i);

    expect(() =>
      parseApiEnv({
        ...BASE_ENV,
        NODE_ENV: 'production',
        DATABASE_SSL_MODE: 'verify-full'
      })
    ).toThrow(/Production requires DATABASE_SSL_CA or DATABASE_SSL_CA_PATH/i);

    // Production succeeds with verify-full + inline CA (escaped \n normalized)
    const prodInline = parseApiEnv({
      ...BASE_ENV,
      NODE_ENV: 'production',
      DATABASE_SSL_MODE: 'verify-full',
      DATABASE_SSL_CA: '-----BEGIN CERTIFICATE-----\\nMIIBtest\\n-----END CERTIFICATE-----'
    });
    expect(prodInline.database.sslMode).toBe('verify-full');
    expect(prodInline.database.sslCa).toContain('\nMIIBtest\n');

    const poolCfg = buildPgPoolConfig(prodInline.database);
    expect(poolCfg.ssl).toEqual({
      rejectUnauthorized: true,
      servername: 'aws-1-eu-central-1.pooler.supabase.com',
      ca: prodInline.database.sslCa
    });
    expect('connectionString' in poolCfg).toBe(false);
  });

  it('loads trusted CA from DATABASE_SSL_CA_PATH, rejects conflicting/invalid CA config, and prevents URL sslmode override', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'acadhub-ca-test-'));
    const caPath = path.join(tmpDir, 'supabase-root-ca.crt');
    fs.writeFileSync(caPath, SYNTHETIC_CA_PEM, 'utf8');

    try {
      // Connection string attempts ?sslmode=disable, but explicit PoolConfig ignores URL query params
      const parsed = parseApiEnv({
        SUPABASE_URL: BASE_ENV.SUPABASE_URL,
        NODE_ENV: 'production',
        DATABASE_URL: `${BASE_ENV.DATABASE_URL}?sslmode=disable&ssl=false`,
        DATABASE_SSL_MODE: 'verify-full',
        DATABASE_SSL_CA_PATH: caPath
      });
      const poolCfg = buildPgPoolConfig(parsed.database);
      expect(poolCfg.ssl).toEqual({
        rejectUnauthorized: true,
        servername: 'aws-1-eu-central-1.pooler.supabase.com',
        ca: SYNTHETIC_CA_PEM
      });
      expect(poolCfg.host).toBe('aws-1-eu-central-1.pooler.supabase.com');
      expect(poolCfg.port).toBe(6543);
      expect('connectionString' in poolCfg).toBe(false);

      // Specifying both CA env vars is rejected
      expect(() =>
        parseApiEnv({
          ...BASE_ENV,
          DATABASE_SSL_CA: SYNTHETIC_CA_PEM,
          DATABASE_SSL_CA_PATH: caPath
        })
      ).toThrow(/not both/i);

      // Missing CA file fails clearly
      expect(() =>
        parseApiEnv({
          ...BASE_ENV,
          DATABASE_SSL_CA_PATH: path.join(tmpDir, 'missing.crt')
        })
      ).toThrow(/Unable to read DATABASE_SSL_CA_PATH/i);

      // Non-PEM content fails clearly
      expect(() =>
        parseApiEnv({
          ...BASE_ENV,
          DATABASE_SSL_CA: 'not-a-pem-cert'
        })
      ).toThrow(/PEM-encoded certificate/i);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports dev require mode (encrypted without server-cert check) and local localhost disable mode', () => {
    const devRequire = parseApiEnv({
      ...BASE_ENV,
      NODE_ENV: 'development'
    });
    expect(devRequire.database.sslMode).toBe('require');
    expect(buildPgPoolConfig(devRequire.database).ssl).toEqual({
      rejectUnauthorized: false,
      servername: 'aws-1-eu-central-1.pooler.supabase.com'
    });

    const localDisable = parseApiEnv({
      SUPABASE_URL: BASE_ENV.SUPABASE_URL,
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
    });
    expect(localDisable.database.sslMode).toBe('disable');
    expect(buildPgPoolConfig(localDisable.database).ssl).toBe(false);
  });
});

describe('DatabaseModule and DatabaseService.withUserContext', () => {
  const testConfig: ApiEnvConfig = parseApiEnv({
    SUPABASE_URL: 'https://unit-test.supabase.co',
    DATABASE_URL: 'postgresql://postgres:test@127.0.0.1:5432/postgres'
  });

  const sampleUser: AuthenticatedUser = {
    id: '11111111-2222-4333-8444-555555555555',
    email: 'ada@acadhub.study',
    role: 'authenticated',
    algorithm: 'ES256',
    expiresAt: Math.floor(Date.now() / 1000) + 300
  };

  it('initializes DatabaseService, applies SET LOCAL ROLE authenticated + JWT claims, commits, and releases connection', async () => {
    const fake = createFakePool({
      onQuery: (text) => {
        if (text.includes('SELECT 1')) {
          return { rows: [{ ok: 1 }] };
        }
        return { rows: [] };
      }
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule.forRoot(testConfig), DatabaseModule]
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(fake.pool)
      .compile();

    const dbService = moduleRef.get(DatabaseService);
    // Ensure no raw privileged db handle is publicly exposed
    expect('db' in dbService).toBe(false);

    const output = await dbService.withUserContext(sampleUser, async (tx) => {
      await tx.execute(sql`SELECT 1`);
      return 'done';
    });

    expect(output).toBe('done');
    expect(fake.mocks.connect).toHaveBeenCalledTimes(1);
    expect(fake.mocks.release).toHaveBeenCalledTimes(1);

    expect(fake.queries[0]?.text).toBe('BEGIN');
    expect(fake.queries[1]?.text).toBe('SET LOCAL ROLE authenticated');
    expect(fake.queries[2]?.text).toContain("set_config('request.jwt.claims', $1, true)");
    expect(fake.queries[2]?.text).toContain("set_config('request.jwt.claim.sub', $2, true)");
    expect(fake.queries[2]?.text).toContain("set_config('statement_timeout', $3, true)");
    expect(fake.queries[2]?.values).toEqual([
      JSON.stringify({
        sub: sampleUser.id,
        role: 'authenticated',
        aud: 'authenticated',
        email: 'ada@acadhub.study'
      }),
      sampleUser.id,
      '10000'
    ]);
    expect(fake.queries[3]?.text).toBe('SELECT 1');
    expect(fake.queries[4]?.text).toBe('COMMIT');

    await moduleRef.close();
    expect(fake.mocks.end).toHaveBeenCalledTimes(1);
  });

  it('omits email from request.jwt.claims when the verified user has no email claim', async () => {
    const fake = createFakePool();
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule.forRoot(testConfig), DatabaseModule]
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(fake.pool)
      .compile();

    const dbService = moduleRef.get(DatabaseService);
    const userWithoutEmail: AuthenticatedUser = {
      id: '22222222-3333-4444-8555-666666666666',
      role: 'authenticated',
      algorithm: 'ES256',
      expiresAt: Math.floor(Date.now() / 1000) + 300
    };

    await dbService.withUserContext(userWithoutEmail, async () => true);

    expect(fake.queries[2]?.values).toEqual([
      JSON.stringify({
        sub: userWithoutEmail.id,
        role: 'authenticated',
        aud: 'authenticated'
      }),
      userWithoutEmail.id,
      '10000'
    ]);

    await moduleRef.close();
  });

  it('rolls back the transaction and releases the connection when the callback throws', async () => {
    const fake = createFakePool();
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule.forRoot(testConfig), DatabaseModule]
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(fake.pool)
      .compile();

    const dbService = moduleRef.get(DatabaseService);

    await expect(
      dbService.withUserContext(sampleUser, async () => {
        throw new Error('simulated query failure');
      })
    ).rejects.toThrow('simulated query failure');

    expect(fake.queries.map((q) => q.text)).toEqual([
      'BEGIN',
      'SET LOCAL ROLE authenticated',
      "SELECT set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true), set_config('statement_timeout', $3, true)",
      'ROLLBACK'
    ]);
    expect(fake.mocks.release).toHaveBeenCalledTimes(1);

    await moduleRef.close();
    expect(fake.mocks.end).toHaveBeenCalledTimes(1);
  });

  it('discards pooled client when BEGIN fails in withUserContext (Error and non-Error) without masking original error', async () => {
    const beginError = new Error('connection terminated unexpectedly during BEGIN');
    const fakeErrorCase = createFakePool({
      onQuery: (text) => {
        if (text === 'BEGIN') {
          throw beginError;
        }
        return { rows: [] };
      }
    });

    const moduleRef1 = await Test.createTestingModule({
      imports: [AppConfigModule.forRoot(testConfig), DatabaseModule]
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(fakeErrorCase.pool)
      .compile();

    const dbService1 = moduleRef1.get(DatabaseService);
    await expect(
      dbService1.withUserContext(sampleUser, async () => 'unreachable')
    ).rejects.toBe(beginError);

    expect(fakeErrorCase.queries.map((q) => q.text)).toEqual(['BEGIN']);
    expect(fakeErrorCase.mocks.release).toHaveBeenCalledTimes(1);
    expect(fakeErrorCase.mocks.release).toHaveBeenCalledWith(beginError);
    await moduleRef1.close();

    // Non-Error rejection on BEGIN is still preserved while releasing with an Error instance
    const fakeNonErrorCase = createFakePool({
      onQuery: (text) => {
        if (text === 'BEGIN') {
          throw 'string-begin-failure';
        }
        return { rows: [] };
      }
    });

    const moduleRef2 = await Test.createTestingModule({
      imports: [AppConfigModule.forRoot(testConfig), DatabaseModule]
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(fakeNonErrorCase.pool)
      .compile();

    const dbService2 = moduleRef2.get(DatabaseService);
    await expect(
      dbService2.withUserContext(sampleUser, async () => 'unreachable')
    ).rejects.toBe('string-begin-failure');

    expect(fakeNonErrorCase.queries.map((q) => q.text)).toEqual(['BEGIN']);
    expect(fakeNonErrorCase.mocks.release).toHaveBeenCalledTimes(1);
    expect(fakeNonErrorCase.mocks.release.mock.calls[0]?.[0]).toBeInstanceOf(Error);
    await moduleRef2.close();
  });
});

describe('DatabaseService.withAnonymousContext', () => {
  const testConfig: ApiEnvConfig = parseApiEnv({
    SUPABASE_URL: 'https://unit-test.supabase.co',
    DATABASE_URL: 'postgresql://postgres:test@127.0.0.1:5432/postgres'
  });

  it('executes BEGIN READ ONLY, SET LOCAL ROLE anon, statement_timeout, commits, and releases client', async () => {
    const fake = createFakePool({
      onQuery: (text) => {
        if (text.includes('SELECT 1')) {
          return { rows: [{ ok: 1 }] };
        }
        return { rows: [] };
      }
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule.forRoot(testConfig), DatabaseModule]
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(fake.pool)
      .compile();

    const dbService = moduleRef.get(DatabaseService);
    const result = await dbService.withAnonymousContext(async (tx) => {
      await tx.execute(sql`SELECT 1`);
      return 'catalog-ok';
    });

    expect(result).toBe('catalog-ok');
    expect(fake.queries.map((q) => q.text)).toEqual([
      'BEGIN READ ONLY',
      'SET LOCAL ROLE anon',
      "SELECT set_config('statement_timeout', $1, true)",
      'SELECT 1',
      'COMMIT'
    ]);
    expect(fake.queries[2]?.values).toEqual(['10000']);
    expect(fake.mocks.release).toHaveBeenCalledTimes(1);
    expect(fake.mocks.release).toHaveBeenCalledWith();
    await moduleRef.close();
  });

  it('rolls back and releases client cleanly when callback throws in withAnonymousContext', async () => {
    const fake = createFakePool();
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule.forRoot(testConfig), DatabaseModule]
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(fake.pool)
      .compile();

    const dbService = moduleRef.get(DatabaseService);
    await expect(
      dbService.withAnonymousContext(async () => {
        throw new Error('catalog query failure');
      })
    ).rejects.toThrow('catalog query failure');

    expect(fake.queries.map((q) => q.text)).toEqual([
      'BEGIN READ ONLY',
      'SET LOCAL ROLE anon',
      "SELECT set_config('statement_timeout', $1, true)",
      'ROLLBACK'
    ]);
    expect(fake.mocks.release).toHaveBeenCalledTimes(1);
    expect(fake.mocks.release).toHaveBeenCalledWith();
    await moduleRef.close();
  });

  it('discards pooled client when BEGIN READ ONLY fails (Error and non-Error) without masking original error', async () => {
    const beginError = new Error('pooler reset during BEGIN READ ONLY');
    const fakeErrorCase = createFakePool({
      onQuery: (text) => {
        if (text === 'BEGIN READ ONLY') {
          throw beginError;
        }
        return { rows: [] };
      }
    });

    const moduleRef1 = await Test.createTestingModule({
      imports: [AppConfigModule.forRoot(testConfig), DatabaseModule]
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(fakeErrorCase.pool)
      .compile();

    const dbService1 = moduleRef1.get(DatabaseService);
    await expect(
      dbService1.withAnonymousContext(async () => 'unreachable')
    ).rejects.toBe(beginError);

    expect(fakeErrorCase.queries.map((q) => q.text)).toEqual(['BEGIN READ ONLY']);
    expect(fakeErrorCase.mocks.release).toHaveBeenCalledTimes(1);
    expect(fakeErrorCase.mocks.release).toHaveBeenCalledWith(beginError);
    await moduleRef1.close();

    const fakeNonErrorCase = createFakePool({
      onQuery: (text) => {
        if (text === 'BEGIN READ ONLY') {
          throw 'string-anon-begin-failure';
        }
        return { rows: [] };
      }
    });

    const moduleRef2 = await Test.createTestingModule({
      imports: [AppConfigModule.forRoot(testConfig), DatabaseModule]
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(fakeNonErrorCase.pool)
      .compile();

    const dbService2 = moduleRef2.get(DatabaseService);
    await expect(
      dbService2.withAnonymousContext(async () => 'unreachable')
    ).rejects.toBe('string-anon-begin-failure');

    expect(fakeNonErrorCase.queries.map((q) => q.text)).toEqual(['BEGIN READ ONLY']);
    expect(fakeNonErrorCase.mocks.release).toHaveBeenCalledTimes(1);
    expect(fakeNonErrorCase.mocks.release.mock.calls[0]?.[0]).toBeInstanceOf(Error);
    await moduleRef2.close();
  });

  it('discards pooled client when ROLLBACK fails in withAnonymousContext without masking original callback error', async () => {
    const callbackError = new Error('original catalog failure');
    const rollbackError = new Error('socket closed during ROLLBACK');
    const fake = createFakePool({
      onQuery: (text) => {
        if (text === 'ROLLBACK') {
          throw rollbackError;
        }
        return { rows: [] };
      }
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule.forRoot(testConfig), DatabaseModule]
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(fake.pool)
      .compile();

    const dbService = moduleRef.get(DatabaseService);
    await expect(
      dbService.withAnonymousContext(async () => {
        throw callbackError;
      })
    ).rejects.toBe(callbackError);

    expect(fake.queries.map((q) => q.text)).toEqual([
      'BEGIN READ ONLY',
      'SET LOCAL ROLE anon',
      "SELECT set_config('statement_timeout', $1, true)",
      'ROLLBACK'
    ]);
    expect(fake.mocks.release).toHaveBeenCalledTimes(1);
    expect(fake.mocks.release).toHaveBeenCalledWith(rollbackError);
    await moduleRef.close();
  });
});

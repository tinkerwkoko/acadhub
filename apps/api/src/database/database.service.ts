import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool, PoolClient } from 'pg';
import { isFatalConnectionError } from '../common/api-errors';
import {
  API_ENV_CONFIG,
  DEFAULT_DATABASE_STATEMENT_TIMEOUT_MS,
  type ApiEnvConfig
} from '../config/env';
import type { AuthenticatedUser } from '../modules/auth/auth.types';
import { databaseSchema, type DatabaseSchema } from './schema';

export const DATABASE_POOL = Symbol('DATABASE_POOL');
export const DEFAULT_READINESS_TIMEOUT_MS = 3_000;

export interface DatabaseReadinessResult {
  status: 'ok' | 'unavailable';
  latencyMs: number;
}

export type UserScopedDatabase = NodePgDatabase<DatabaseSchema>;

export interface PgPoolLike {
  connect: () => Promise<PoolClient>;
  end: () => Promise<void>;
  on?: (event: string, listener: (err: Error) => void) => unknown;
}

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly internalDrizzle: NodePgDatabase<DatabaseSchema>;
  private closed = false;

  constructor(
    @Inject(DATABASE_POOL) private readonly pool: Pool & PgPoolLike,
    @Inject(API_ENV_CONFIG) private readonly config: ApiEnvConfig
  ) {
    // Kept private so student-facing feature modules cannot bypass `withUserContext`.
    this.internalDrizzle = drizzle(this.pool, { schema: databaseSchema });
    void this.internalDrizzle;
  }

  /**
   * Executes a callback inside a PostgreSQL transaction scoped to the verified
   * Supabase user using `SET LOCAL ROLE authenticated` and transaction-local
   * `request.jwt.claims` / `request.jwt.claim.sub`.
   *
   * The supplied Drizzle instance wraps ONLY the checked-out `PoolClient` for
   * this transaction, preventing accidental queries outside the transaction.
   */
  async withUserContext<T>(
    user: AuthenticatedUser,
    callback: (tx: UserScopedDatabase) => Promise<T>
  ): Promise<T> {
    const userId = user?.id?.trim();
    if (!userId) {
      throw new Error('Authenticated user ID is required for database user context.');
    }

    const client = await this.pool.connect();
    let inTransaction = false;
    let releaseError: Error | undefined;

    try {
      await client.query('BEGIN');
      inTransaction = true;

      await client.query('SET LOCAL ROLE authenticated');

      const claims: Record<string, string> = {
        sub: userId,
        role: 'authenticated',
        aud: this.config.supabaseJwtAudience
      };
      if (user.email) {
        claims.email = user.email;
      }

      // Apply JWT claims and bounded statement_timeout transaction-locally (is_local=true)
      // so settings are strictly scoped to this transaction and safe with Supavisor port 6543.
      await client.query(
        "SELECT set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true), set_config('statement_timeout', $3, true)",
        [JSON.stringify(claims), userId, String(DEFAULT_DATABASE_STATEMENT_TIMEOUT_MS)]
      );

      const txDb = drizzle(client, { schema: databaseSchema });
      const result = await callback(txDb);

      await client.query('COMMIT');
      inTransaction = false;
      return result;
    } catch (err) {
      if (inTransaction) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackErr) {
          // Passing an Error to client.release(err) instructs pg.Pool to destroy the
          // connection instead of returning a broken/aborted client back to the pool.
          releaseError =
            rollbackErr instanceof Error
              ? rollbackErr
              : new Error('Transaction rollback failed.');
          this.logger.error(
            'Failed to roll back user-scoped database transaction; destroying pooled connection.'
          );
        }
        if (!releaseError && isFatalConnectionError(err)) {
          releaseError =
            err instanceof Error
              ? err
              : new Error('User-scoped transaction failed with a connection or timeout error.');
        }
      } else {
        // BEGIN itself failed (e.g. broken socket or timeout); discard the pooled client
        // rather than returning a potentially unhealthy connection to the pool.
        releaseError =
          err instanceof Error
            ? err
            : new Error('Failed to start user-scoped database transaction.');
        this.logger.error(
          'Failed to begin user-scoped database transaction; destroying pooled connection.'
        );
      }
      throw err;
    } finally {
      if (releaseError) {
        client.release(releaseError);
      } else {
        client.release();
      }
    }
  }

  /**
   * Executes a strictly read-only callback inside a PostgreSQL transaction scoped to
   * the least-privilege `anon` role (`BEGIN READ ONLY` + `SET LOCAL ROLE anon`) with a
   * transaction-local `statement_timeout`.
   *
   * Used exclusively for public read-only catalog queries whose tables explicitly grant
   * `SELECT` to `anon` under RLS.
   */
  async withAnonymousContext<T>(
    callback: (tx: UserScopedDatabase) => Promise<T>
  ): Promise<T> {
    const client = await this.pool.connect();
    let inTransaction = false;
    let releaseError: Error | undefined;

    try {
      await client.query('BEGIN READ ONLY');
      inTransaction = true;

      await client.query('SET LOCAL ROLE anon');
      await client.query("SELECT set_config('statement_timeout', $1, true)", [
        String(DEFAULT_DATABASE_STATEMENT_TIMEOUT_MS)
      ]);

      const txDb = drizzle(client, { schema: databaseSchema });
      const result = await callback(txDb);

      await client.query('COMMIT');
      inTransaction = false;
      return result;
    } catch (err) {
      if (inTransaction) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackErr) {
          releaseError =
            rollbackErr instanceof Error
              ? rollbackErr
              : new Error('Anonymous transaction rollback failed.');
          this.logger.error(
            'Failed to roll back anonymous read-only transaction; destroying pooled connection.'
          );
        }
        if (!releaseError && isFatalConnectionError(err)) {
          releaseError =
            err instanceof Error
              ? err
              : new Error('Anonymous transaction failed with a connection or timeout error.');
        }
      } else {
        // BEGIN READ ONLY itself failed before the transaction started; destroy the pooled client.
        releaseError =
          err instanceof Error
            ? err
            : new Error('Failed to start anonymous read-only transaction.');
        this.logger.error(
          'Failed to begin anonymous read-only transaction; destroying pooled connection.'
        );
      }
      throw err;
    } finally {
      if (releaseError) {
        client.release(releaseError);
      } else {
        client.release();
      }
    }
  }

  /**
   * Executes a bounded transaction scoped to the least-privilege `anon` role (`SET LOCAL ROLE anon`)
   * exclusively for invoking controlled `SECURITY DEFINER` ingestion RPCs (`ingest_analytics_event`,
   * `ingest_operational_telemetry`) for pre-authentication flows.
   */
  async withAnonymousRpcContext<T>(
    callback: (tx: UserScopedDatabase) => Promise<T>
  ): Promise<T> {
    return this.runRpcTransaction('anon', callback);
  }

  /**
   * Executes a bounded transaction as `service_role`, which bypasses RLS.
   *
   * Exclusively for recording a payment webhook whose provider signature has ALREADY been verified:
   * `process_payment_webhook_event` trusts its caller, so it is not executable by `anon` or
   * `authenticated`. Never use this for student-facing or unverified requests.
   */
  async withPaymentWebhookContext<T>(
    callback: (tx: UserScopedDatabase) => Promise<T>
  ): Promise<T> {
    return this.runRpcTransaction('service_role', callback);
  }

  private async runRpcTransaction<T>(
    role: 'anon' | 'service_role',
    callback: (tx: UserScopedDatabase) => Promise<T>
  ): Promise<T> {
    const client = await this.pool.connect();
    let inTransaction = false;
    let releaseError: Error | undefined;

    try {
      await client.query('BEGIN');
      inTransaction = true;

      await client.query(`SET LOCAL ROLE ${role}`);
      await client.query("SELECT set_config('statement_timeout', $1, true)", [
        String(DEFAULT_DATABASE_STATEMENT_TIMEOUT_MS)
      ]);

      const txDb = drizzle(client, { schema: databaseSchema });
      const result = await callback(txDb);

      await client.query('COMMIT');
      inTransaction = false;
      return result;
    } catch (err) {
      if (inTransaction) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackErr) {
          releaseError =
            rollbackErr instanceof Error
              ? rollbackErr
              : new Error('RPC transaction rollback failed.');
        }
        if (!releaseError && isFatalConnectionError(err)) {
          releaseError =
            err instanceof Error
              ? err
              : new Error('RPC transaction failed with a connection or timeout error.');
        }
      } else {
        releaseError =
          err instanceof Error ? err : new Error('Failed to start RPC transaction.');
      }
      throw err;
    } finally {
      if (releaseError) {
        client.release(releaseError);
      } else {
        client.release();
      }
    }
  }

  /**
   * Bounded, least-privilege readiness probe (`BEGIN READ ONLY` + `SET LOCAL ROLE anon`
   * + `SELECT 1`) used by `GET /api/v1/health/ready`. Never hangs past `timeoutMs` and
   * never exposes raw PostgreSQL errors, hostnames, or credentials.
   */
  async checkReadiness(
    timeoutMs: number = DEFAULT_READINESS_TIMEOUT_MS
  ): Promise<DatabaseReadinessResult> {
    const startedAt = Date.now();
    if (this.closed) {
      return { status: 'unavailable', latencyMs: 0 };
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;

    const probePromise = (async (): Promise<DatabaseReadinessResult> => {
      let client: PoolClient | undefined;
      let inTransaction = false;
      let releaseError: Error | undefined;

      try {
        client = await this.pool.connect();
        if (timedOut) {
          releaseError = new Error('Database readiness probe timed out before query execution.');
          return { status: 'unavailable', latencyMs: Date.now() - startedAt };
        }

        await client.query('BEGIN READ ONLY');
        inTransaction = true;
        await client.query('SET LOCAL ROLE anon');
        await client.query("SELECT set_config('statement_timeout', $1, true)", [
          String(timeoutMs)
        ]);
        await client.query('SELECT 1');
        await client.query('COMMIT');
        inTransaction = false;

        return { status: 'ok', latencyMs: Date.now() - startedAt };
      } catch (err) {
        if (client && inTransaction) {
          try {
            await client.query('ROLLBACK');
          } catch (rollbackErr) {
            releaseError =
              rollbackErr instanceof Error
                ? rollbackErr
                : new Error('Readiness probe rollback failed.');
          }
        }
        if (client && (!inTransaction || isFatalConnectionError(err))) {
          releaseError =
            releaseError ??
            (err instanceof Error ? err : new Error('Database readiness probe failed.'));
        }
        const safeCode =
          err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
            ? err.code
            : 'UNKNOWN';
        this.logger.error(`Database readiness check failed (code=${safeCode}).`);
        return { status: 'unavailable', latencyMs: Date.now() - startedAt };
      } finally {
        if (client) {
          if (releaseError) {
            client.release(releaseError);
          } else {
            client.release();
          }
        }
      }
    })();

    const timeoutPromise = new Promise<DatabaseReadinessResult>((resolve) => {
      timer = setTimeout(() => {
        timedOut = true;
        this.logger.error(`Database readiness check timed out after ${timeoutMs}ms.`);
        resolve({ status: 'unavailable', latencyMs: Date.now() - startedAt });
      }, timeoutMs);
      if (typeof timer.unref === 'function') {
        timer.unref();
      }
    });

    try {
      return await Promise.race([probePromise, timeoutPromise]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.pool.end();
  }
}

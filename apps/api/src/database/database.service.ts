import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool, PoolClient } from 'pg';
import { API_ENV_CONFIG, type ApiEnvConfig } from '../config/env';
import type { AuthenticatedUser } from '../modules/auth/auth.types';
import { databaseSchema, type DatabaseSchema } from './schema';

export const DATABASE_POOL = Symbol('DATABASE_POOL');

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

      await client.query(
        "SELECT set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)",
        [JSON.stringify(claims), userId]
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
        } catch {
          this.logger.error('Failed to roll back user-scoped database transaction.');
        }
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.pool.end();
  }
}

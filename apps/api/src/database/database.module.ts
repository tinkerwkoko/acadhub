import { Global, Logger, Module } from '@nestjs/common';
import { Pool } from 'pg';
import { API_ENV_CONFIG, buildPgPoolConfig, type ApiEnvConfig } from '../config/env';
import { DATABASE_POOL, DatabaseService } from './database.service';

const poolLogger = new Logger('DatabasePool');

@Global()
@Module({
  providers: [
    {
      provide: DATABASE_POOL,
      inject: [API_ENV_CONFIG],
      useFactory: (config: ApiEnvConfig): Pool => {
        const pool = new Pool(buildPgPoolConfig(config.database));
        pool.on('error', (err: Error & { code?: string }) => {
          // Never log connection strings, credentials, or raw error objects containing secrets.
          const code = typeof err?.code === 'string' ? err.code : 'UNKNOWN';
          poolLogger.error(`Idle PostgreSQL pool client error (code=${code}).`);
        });
        return pool;
      }
    },
    DatabaseService
  ],
  exports: [DatabaseService]
})
export class DatabaseModule {}

import { Module } from '@nestjs/common';
import { createRemoteJWKSet } from 'jose';
import { API_ENV_CONFIG, type ApiEnvConfig } from '../../config/env';
import { AuthController } from './auth.controller';
import { SUPABASE_JWKS_RESOLVER } from './auth.types';
import { SupabaseAuthGuard } from './supabase-auth.guard';
import { SupabaseJwtService } from './supabase-jwt.service';

@Module({
  controllers: [AuthController],
  providers: [
    {
      provide: SUPABASE_JWKS_RESOLVER,
      inject: [API_ENV_CONFIG],
      useFactory: (config: ApiEnvConfig) => createRemoteJWKSet(new URL(config.supabaseJwksUrl))
    },
    SupabaseJwtService,
    SupabaseAuthGuard
  ],
  exports: [SupabaseJwtService, SupabaseAuthGuard]
})
export class AuthModule {}

import { ApiProperty } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';

export type AllowedJwtAlgorithm = 'ES256' | 'HS256';

export const SUPABASE_JWKS_RESOLVER = Symbol('SUPABASE_JWKS_RESOLVER');

export interface AuthenticatedUser {
  id: string;
  email?: string;
  role?: string;
  aal?: string;
  sessionId?: string;
  isAnonymous?: boolean;
  algorithm: AllowedJwtAlgorithm;
  expiresAt: number;
  issuedAt?: number;
}

export interface AuthMeResponse {
  id: string;
  email: string | null;
  role: string | null;
  aal: string | null;
  isAnonymous: boolean;
}

export class AuthMeResponseDto implements AuthMeResponse {
  @ApiProperty({
    format: 'uuid',
    example: '11111111-2222-4333-8444-555555555555',
    description: 'Authenticated Supabase user ID (`sub` claim).'
  })
  id!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'student@acadhub.study',
    description: 'Authenticated user email address, when present in the token.'
  })
  email!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'authenticated',
    description: 'Supabase JWT role claim.'
  })
  role!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'aal1',
    description: 'Authenticator Assurance Level claim.'
  })
  aal!: string | null;

  @ApiProperty({
    example: false,
    description: 'Whether the authenticated session is anonymous.'
  })
  isAnonymous!: boolean;
}

export interface AuthenticatedRequest extends FastifyRequest {
  user?: AuthenticatedUser;
}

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

export interface AuthenticatedRequest extends FastifyRequest {
  user?: AuthenticatedUser;
}

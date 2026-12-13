import { Inject, Injectable, Optional, UnauthorizedException } from '@nestjs/common';
import {
  createRemoteJWKSet,
  decodeProtectedHeader,
  jwtVerify,
  type JWTPayload,
  type JWTVerifyGetKey
} from 'jose';
import { API_ENV_CONFIG, type ApiEnvConfig } from '../../config/env';
import {
  SUPABASE_JWKS_RESOLVER,
  type AllowedJwtAlgorithm,
  type AuthenticatedUser
} from './auth.types';

const MAX_JWT_LENGTH = 16_384;
const BEARER_HEADER_PATTERN = /^Bearer\s+(\S+)$/i;

function readOptionalNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Inspects Supabase GoTrue's optional `amr` (Authentication Methods References) claim
 * and returns true when the latest authentication method is `recovery` (password reset).
 * Handles both `{ method, timestamp }` objects and string entries defensively; absent or
 * malformed optional `amr` values return false without throwing.
 */
export function isRecoveryAmrClaim(amr: unknown): boolean {
  if (!Array.isArray(amr) || amr.length === 0) {
    return false;
  }

  type ParsedAmrEntry = { method: string; timestamp?: number };
  const entries: ParsedAmrEntry[] = [];

  for (const item of amr) {
    if (typeof item === 'string') {
      const normalized = item.trim().toLowerCase();
      if (normalized) {
        entries.push({ method: normalized });
      }
    } else if (item && typeof item === 'object') {
      const candidate = item as { method?: unknown; timestamp?: unknown };
      if (typeof candidate.method === 'string') {
        const normalized = candidate.method.trim().toLowerCase();
        if (normalized) {
          const timestamp =
            typeof candidate.timestamp === 'number' && Number.isFinite(candidate.timestamp)
              ? candidate.timestamp
              : undefined;
          entries.push({ method: normalized, timestamp });
        }
      }
    }
  }

  if (entries.length === 0) {
    return false;
  }

  const timestamped = entries.filter(
    (entry): entry is { method: string; timestamp: number } => typeof entry.timestamp === 'number'
  );
  if (timestamped.length > 0) {
    let maxTimestamp = -Infinity;
    for (const entry of timestamped) {
      if (entry.timestamp > maxTimestamp) {
        maxTimestamp = entry.timestamp;
      }
    }
    return timestamped.some(
      (entry) => entry.timestamp === maxTimestamp && entry.method === 'recovery'
    );
  }

  return entries[entries.length - 1]?.method === 'recovery';
}

@Injectable()
export class SupabaseJwtService {
  private readonly jwksResolver: JWTVerifyGetKey;
  private readonly legacySecretBytes: Uint8Array | null;

  constructor(
    @Inject(API_ENV_CONFIG) private readonly config: ApiEnvConfig,
    @Optional() @Inject(SUPABASE_JWKS_RESOLVER) injectedJwksResolver?: JWTVerifyGetKey
  ) {
    this.jwksResolver =
      injectedJwksResolver ?? createRemoteJWKSet(new URL(this.config.supabaseJwksUrl));
    this.legacySecretBytes = this.config.supabaseJwtLegacySecret
      ? new TextEncoder().encode(this.config.supabaseJwtLegacySecret)
      : null;
  }

  extractBearerToken(authorizationHeader: string | string[] | undefined): string {
    if (typeof authorizationHeader !== 'string') {
      throw new UnauthorizedException('Missing authentication token.');
    }
    const trimmed = authorizationHeader.trim();
    if (!trimmed) {
      throw new UnauthorizedException('Missing authentication token.');
    }
    const match = BEARER_HEADER_PATTERN.exec(trimmed);
    const token = match?.[1];
    if (!token) {
      throw new UnauthorizedException('Invalid authentication header format.');
    }
    return token;
  }

  async verifyAuthorizationHeader(
    authorizationHeader: string | string[] | undefined
  ): Promise<AuthenticatedUser> {
    const token = this.extractBearerToken(authorizationHeader);
    return this.verifyAccessToken(token);
  }

  async verifyAccessToken(token: string): Promise<AuthenticatedUser> {
    if (!token || token.length > MAX_JWT_LENGTH) {
      throw new UnauthorizedException('Invalid or expired authentication token.');
    }

    const segments = token.split('.');
    if (segments.length !== 3 || segments.some((segment) => segment.length === 0)) {
      throw new UnauthorizedException('Invalid or expired authentication token.');
    }

    let declaredAlg: unknown;
    try {
      const header = decodeProtectedHeader(token);
      declaredAlg = header.alg;
    } catch {
      throw new UnauthorizedException('Invalid or expired authentication token.');
    }

    const algorithm = this.resolveAllowedAlgorithm(declaredAlg);
    const verifyOptions = {
      algorithms: [algorithm],
      issuer: this.config.supabaseIssuer,
      audience: this.config.supabaseJwtAudience,
      requiredClaims: ['sub', 'exp', 'iss', 'aud']
    };

    let payload: JWTPayload;
    try {
      if (algorithm === 'ES256') {
        const verified = await jwtVerify(token, this.jwksResolver, verifyOptions);
        payload = verified.payload;
      } else {
        if (!this.legacySecretBytes) {
          throw new UnauthorizedException('Invalid or expired authentication token.');
        }
        const verified = await jwtVerify(token, this.legacySecretBytes, verifyOptions);
        payload = verified.payload;
      }
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        throw err;
      }
      throw new UnauthorizedException('Invalid or expired authentication token.');
    }

    if (isRecoveryAmrClaim(payload.amr)) {
      throw new UnauthorizedException('Invalid or expired authentication token.');
    }

    return this.mapVerifiedPayload(payload, algorithm);
  }

  private resolveAllowedAlgorithm(declaredAlg: unknown): AllowedJwtAlgorithm {
    if (declaredAlg === 'ES256') {
      return 'ES256';
    }
    if (declaredAlg === 'HS256' && this.legacySecretBytes !== null) {
      return 'HS256';
    }
    throw new UnauthorizedException('Invalid or expired authentication token.');
  }

  private mapVerifiedPayload(
    payload: JWTPayload,
    algorithm: AllowedJwtAlgorithm
  ): AuthenticatedUser {
    const userId = readOptionalNonEmptyString(payload.sub);
    if (!userId || typeof payload.exp !== 'number') {
      throw new UnauthorizedException('Invalid or expired authentication token.');
    }

    const email = readOptionalNonEmptyString(payload.email);
    const role = readOptionalNonEmptyString(payload.role);
    const aal = readOptionalNonEmptyString(payload.aal);
    const sessionId = readOptionalNonEmptyString(payload.session_id);
    const isAnonymous = typeof payload.is_anonymous === 'boolean' ? payload.is_anonymous : undefined;
    const issuedAt = typeof payload.iat === 'number' ? payload.iat : undefined;

    return {
      id: userId,
      ...(email ? { email } : {}),
      ...(role ? { role } : {}),
      ...(aal ? { aal } : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(isAnonymous !== undefined ? { isAnonymous } : {}),
      algorithm,
      expiresAt: payload.exp,
      ...(issuedAt !== undefined ? { issuedAt } : {})
    };
  }
}

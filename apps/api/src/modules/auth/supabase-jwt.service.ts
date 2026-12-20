import {
  Inject,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException
} from '@nestjs/common';
import {
  createRemoteJWKSet,
  decodeProtectedHeader,
  jwtVerify,
  type JWTPayload,
  type JWTVerifyGetKey
} from 'jose';
import { API_ERROR_CODES } from '../../common/api-errors';
import { API_ENV_CONFIG, type ApiEnvConfig } from '../../config/env';
import {
  SUPABASE_JWKS_RESOLVER,
  type AllowedJwtAlgorithm,
  type AuthenticatedUser
} from './auth.types';

const MAX_JWT_LENGTH = 16_384;
const BEARER_HEADER_PATTERN = /^Bearer\s+(\S+)$/i;

export const DEFAULT_JWKS_TIMEOUT_MS = 5_000;
export const DEFAULT_JWKS_COOLDOWN_MS = 30_000;
export const DEFAULT_JWKS_CACHE_MAX_AGE_MS = 600_000;

const CLIENT_JWT_ERROR_CODES = new Set([
  'ERR_JWT_EXPIRED',
  'ERR_JWT_CLAIM_VALIDATION_FAILED',
  'ERR_JWT_INVALID',
  'ERR_JWS_INVALID',
  'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
  'ERR_JOSE_ALG_NOT_ALLOWED',
  'ERR_JOSE_NOT_SUPPORTED',
  'ERR_JWKS_NO_MATCHING_KEY',
  'ERR_JWKS_MULTIPLE_MATCHING_KEYS'
]);

const JWKS_DEPENDENCY_ERROR_CODES = new Set([
  'ERR_JWKS_TIMEOUT',
  'ERR_JWKS_INVALID',
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_SOCKET'
]);

function extractErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') {
    return err.code.trim();
  }
  return '';
}

function isJwksDependencyFailure(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; current && depth < 3; depth += 1) {
    const code = extractErrorCode(current);
    if (CLIENT_JWT_ERROR_CODES.has(code)) {
      return false;
    }
    if (JWKS_DEPENDENCY_ERROR_CODES.has(code)) {
      return true;
    }

    const name = current instanceof Error ? current.name : '';
    const message = current instanceof Error ? current.message : '';

    if (
      name === 'JWKSTimeout' ||
      name === 'AbortError' ||
      name === 'TimeoutError' ||
      name === 'TypeError' ||
      /expected 200 ok from the json web key set/i.test(message) ||
      /jwks.*(timeout|failed|unavailable)/i.test(message) ||
      /fetch failed/i.test(message) ||
      /network error/i.test(message) ||
      /socket hang up/i.test(message)
    ) {
      return true;
    }

    current =
      typeof current === 'object' && 'cause' in current
        ? (current as { cause?: unknown }).cause
        : null;
  }
  return false;
}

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
  private readonly logger = new Logger(SupabaseJwtService.name);
  private readonly jwksResolver: JWTVerifyGetKey;
  private readonly legacySecretBytes: Uint8Array | null;

  constructor(
    @Inject(API_ENV_CONFIG) private readonly config: ApiEnvConfig,
    @Optional() @Inject(SUPABASE_JWKS_RESOLVER) injectedJwksResolver?: JWTVerifyGetKey
  ) {
    this.jwksResolver =
      injectedJwksResolver ??
      createRemoteJWKSet(new URL(this.config.supabaseJwksUrl), {
        timeoutDuration: DEFAULT_JWKS_TIMEOUT_MS,
        cooldownDuration: DEFAULT_JWKS_COOLDOWN_MS,
        cacheMaxAge: DEFAULT_JWKS_CACHE_MAX_AGE_MS
      });
    this.legacySecretBytes = this.config.supabaseJwtLegacySecret
      ? new TextEncoder().encode(this.config.supabaseJwtLegacySecret)
      : null;
  }

  extractBearerToken(authorizationHeader: string | string[] | undefined): string {
    if (typeof authorizationHeader !== 'string') {
      throw new UnauthorizedException({
        statusCode: 401,
        error: 'Unauthorized',
        code: API_ERROR_CODES.AUTH_MISSING_TOKEN,
        message: 'Missing authentication token.'
      });
    }
    const trimmed = authorizationHeader.trim();
    if (!trimmed) {
      throw new UnauthorizedException({
        statusCode: 401,
        error: 'Unauthorized',
        code: API_ERROR_CODES.AUTH_MISSING_TOKEN,
        message: 'Missing authentication token.'
      });
    }
    const match = BEARER_HEADER_PATTERN.exec(trimmed);
    const token = match?.[1];
    if (!token) {
      throw new UnauthorizedException({
        statusCode: 401,
        error: 'Unauthorized',
        code: API_ERROR_CODES.AUTH_INVALID_HEADER,
        message: 'Invalid authentication header format.'
      });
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
      if (err instanceof UnauthorizedException || err instanceof ServiceUnavailableException) {
        throw err;
      }

      if (algorithm === 'ES256' && isJwksDependencyFailure(err)) {
        const safeCode = extractErrorCode(err) || (err instanceof Error ? err.name : 'UNKNOWN');
        this.logger.error(`Supabase JWKS verification dependency failure (code=${safeCode}).`);
        throw new ServiceUnavailableException({
          statusCode: 503,
          error: 'Service Unavailable',
          code: API_ERROR_CODES.AUTH_PROVIDER_UNAVAILABLE,
          message: 'Authentication service is temporarily unavailable. Please try again shortly.'
        });
      }

      const code = extractErrorCode(err);
      if (code === 'ERR_JWT_EXPIRED') {
        throw new UnauthorizedException({
          statusCode: 401,
          error: 'Unauthorized',
          code: API_ERROR_CODES.AUTH_TOKEN_EXPIRED,
          message: 'Invalid or expired authentication token.'
        });
      }

      throw new UnauthorizedException({
        statusCode: 401,
        error: 'Unauthorized',
        code: API_ERROR_CODES.AUTH_INVALID_TOKEN,
        message: 'Invalid or expired authentication token.'
      });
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

import { createHash, timingSafeEqual } from 'node:crypto';
import { HttpStatus, Logger } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { API_ERROR_CODES, type StandardApiErrorResponse } from './api-errors';
import { sanitizeRequestPath } from './global-exception.filter';
import type { ApiEnvConfig } from '../config/env';
import { API_DOCS_PATH, OPENAPI_JSON_PATH } from '../docs/openapi';

export const CLOUDFLARE_PROXY_SECRET_HEADER = 'x-acadhub-proxy-secret';
export const MIN_CLOUDFLARE_ORIGIN_SECRET_LENGTH = 32;

export interface CloudflareProxyAuthConfig {
  trustCloudflareClientIp: boolean;
  originSecret?: string;
  previousOriginSecret?: string;
}

export interface ClientIpResolution {
  ip: string;
  source: 'cloudflare' | 'proxy_hops' | 'socket';
  bucketNamespace: 'cf' | 'direct';
}

export type RateLimitTier =
  | 'exempt'
  | 'readiness'
  | 'auth'
  | 'write'
  | 'read'
  | 'unauthenticated';

export interface RateLimitEnvConfig {
  enabled: boolean;
  windowMs: number;
  readMax: number;
  writeMax: number;
  authMax: number;
  unauthenticatedMax: number;
  readinessMax: number;
  maxKeys: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
}

/**
 * Pluggable rate-limit state store.
 *
 * Current deployment uses `InMemoryRateLimitStore`, which is appropriate for
 * single-instance Render services. When AcadHub scales horizontally across
 * multiple API instances, swap this store for a Redis-backed implementation
 * (or complement it with Cloudflare edge rate-limiting rules) without changing
 * the HTTP contract or Fastify hook.
 */
export interface RateLimitStore {
  consume(
    key: string,
    limit: number,
    windowMs: number
  ): RateLimitDecision | Promise<RateLimitDecision>;
  size?(): number;
  clear?(): void;
}

export interface RateLimitHookOptions {
  store?: RateLimitStore;
  now?: () => number;
}

export const DEFAULT_TRUST_PROXY_HOPS = 0;
export const MAX_TRUST_PROXY_HOPS = 3;
export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
export const DEFAULT_RATE_LIMIT_READ_MAX = 120;
export const DEFAULT_RATE_LIMIT_WRITE_MAX = 30;
export const DEFAULT_RATE_LIMIT_AUTH_MAX = 30;
export const DEFAULT_RATE_LIMIT_UNAUTHENTICATED_MAX = 60;
export const DEFAULT_RATE_LIMIT_READINESS_MAX = 300;
export const DEFAULT_RATE_LIMIT_MAX_KEYS = 10_000;

export function resolveRateLimitConfig(
  overrides?: Partial<RateLimitEnvConfig>
): RateLimitEnvConfig {
  return {
    enabled: overrides?.enabled ?? true,
    windowMs: overrides?.windowMs ?? DEFAULT_RATE_LIMIT_WINDOW_MS,
    readMax: overrides?.readMax ?? DEFAULT_RATE_LIMIT_READ_MAX,
    writeMax: overrides?.writeMax ?? DEFAULT_RATE_LIMIT_WRITE_MAX,
    authMax: overrides?.authMax ?? DEFAULT_RATE_LIMIT_AUTH_MAX,
    unauthenticatedMax: overrides?.unauthenticatedMax ?? DEFAULT_RATE_LIMIT_UNAUTHENTICATED_MAX,
    readinessMax: overrides?.readinessMax ?? DEFAULT_RATE_LIMIT_READINESS_MAX,
    maxKeys: overrides?.maxKeys ?? DEFAULT_RATE_LIMIT_MAX_KEYS
  };
}

interface BucketEntry {
  count: number;
  resetAtMs: number;
}

/**
 * Memory-bounded fixed-window in-memory rate-limit store.
 *
 * Prunes expired buckets and evicts oldest entries if `maxKeys` is reached so
 * high-cardinality IP floods cannot cause unbounded heap growth.
 */
export class InMemoryRateLimitStore implements RateLimitStore {
  private readonly buckets = new Map<string, BucketEntry>();
  private readonly maxKeys: number;
  private readonly now: () => number;

  constructor(options?: { maxKeys?: number; now?: () => number }) {
    this.maxKeys = Math.max(1, options?.maxKeys ?? DEFAULT_RATE_LIMIT_MAX_KEYS);
    this.now = options?.now ?? (() => Date.now());
  }

  consume(key: string, limit: number, windowMs: number): RateLimitDecision {
    const currentMs = this.now();
    const existing = this.buckets.get(key);

    if (existing && existing.resetAtMs > currentMs) {
      existing.count += 1;
      const allowed = existing.count <= limit;
      const remaining = Math.max(0, limit - existing.count);
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - currentMs) / 1000));
      return {
        allowed,
        limit,
        remaining,
        resetAtMs: existing.resetAtMs,
        retryAfterSeconds
      };
    }

    if (existing) {
      this.buckets.delete(key);
    }

    if (this.buckets.size >= this.maxKeys) {
      this.pruneExpired(currentMs);
    }

    while (this.buckets.size >= this.maxKeys) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      this.buckets.delete(oldestKey);
    }

    const resetAtMs = currentMs + windowMs;
    this.buckets.set(key, { count: 1, resetAtMs });

    return {
      allowed: 1 <= limit,
      limit,
      remaining: Math.max(0, limit - 1),
      resetAtMs,
      retryAfterSeconds: Math.max(1, Math.ceil(windowMs / 1000))
    };
  }

  size(): number {
    return this.buckets.size;
  }

  clear(): void {
    this.buckets.clear();
  }

  private pruneExpired(currentMs: number): void {
    for (const [key, entry] of this.buckets.entries()) {
      if (entry.resetAtMs <= currentMs) {
        this.buckets.delete(key);
      }
    }
  }
}

const SAFE_IP_PATTERN = /^[0-9a-fA-F:.]+$/;

export function normalizeClientIp(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) {
    return null;
  }
  const unmapped = trimmed.toLowerCase().startsWith('::ffff:')
    ? trimmed.slice(7)
    : trimmed;
  if (!unmapped || !SAFE_IP_PATTERN.test(unmapped)) {
    return null;
  }
  return unmapped;
}

/**
 * Extracts the client IP safely based on an explicit trusted proxy hop count.
 *
 * - `trustProxyHops === 0` (default): ignores all forwarding headers
 *   (`X-Forwarded-For`, `CF-Connecting-IP`, `X-Real-IP`) and uses the direct
 *   socket peer address so spoofed headers can never bypass rate limits.
 * - `trustProxyHops >= 1`: selects `entries[entries.length - trustProxyHops]`
 *   from `X-Forwarded-For` (right-most-minus-N). Because trusted reverse
 *   proxies append to the right, client-spoofed left-side entries are ignored.
 *   If fewer than `trustProxyHops` entries are present, falls back to the
 *   direct socket peer address.
 */
export function extractClientIp(
  request: {
    headers: Record<string, string | string[] | undefined>;
    ip?: string;
    socket?: { remoteAddress?: string };
  },
  trustProxyHops: number
): string {
  const directIp =
    normalizeClientIp(request.socket?.remoteAddress) ??
    normalizeClientIp(request.ip) ??
    'unknown';

  if (!Number.isInteger(trustProxyHops) || trustProxyHops <= 0) {
    return directIp;
  }

  const rawXff = request.headers['x-forwarded-for'];
  const joinedXff = Array.isArray(rawXff)
    ? rawXff.join(',')
    : typeof rawXff === 'string'
      ? rawXff
      : '';

  if (!joinedXff.trim()) {
    return directIp;
  }

  const entries = joinedXff
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  if (entries.length < trustProxyHops) {
    return directIp;
  }

  const targetEntry = entries[entries.length - trustProxyHops];
  return normalizeClientIp(targetEntry) ?? directIp;
}

const MAX_PROXY_SECRET_HEADER_LENGTH = 512;

function constantTimeSecretEquals(provided: string, expected: string): boolean {
  const providedDigest = createHash('sha256').update(provided, 'utf8').digest();
  const expectedDigest = createHash('sha256').update(expected, 'utf8').digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

export function isTrustedCloudflareProxyRequest(
  headers: Record<string, string | string[] | undefined>,
  cloudflare?: CloudflareProxyAuthConfig
): boolean {
  if (!cloudflare?.trustCloudflareClientIp || !cloudflare.originSecret) {
    return false;
  }

  const rawSecret = headers[CLOUDFLARE_PROXY_SECRET_HEADER];
  // Reject missing, empty, oversized, or duplicate header arrays.
  if (
    typeof rawSecret !== 'string' ||
    rawSecret.length < MIN_CLOUDFLARE_ORIGIN_SECRET_LENGTH ||
    rawSecret.length > MAX_PROXY_SECRET_HEADER_LENGTH
  ) {
    return false;
  }

  if (constantTimeSecretEquals(rawSecret, cloudflare.originSecret)) {
    return true;
  }

  if (
    cloudflare.previousOriginSecret &&
    constantTimeSecretEquals(rawSecret, cloudflare.previousOriginSecret)
  ) {
    return true;
  }

  return false;
}

/**
 * Resolves the client IP and rate-limit bucket namespace with explicit trust boundaries:
 *
 * 1. Authenticated Cloudflare edge (`TRUST_CLOUDFLARE_CLIENT_IP=true` AND valid
 *    constant-time `X-AcadHub-Proxy-Secret` injected by Cloudflare Transform Rules):
 *    trusts a single normalized `CF-Connecting-IP` header and assigns the `cf`
 *    bucket namespace so distinct clients behind Cloudflare are isolated even
 *    when Render's internal `X-Forwarded-For` hop depth varies.
 * 2. Fallback / direct-origin / unauthenticated proxy path (including direct
 *    requests to `*.onrender.com`, local development, missing/wrong secret, or
 *    missing/malformed `CF-Connecting-IP`): fails closed, never trusts
 *    `CF-Connecting-IP`, applies `TRUST_PROXY_HOPS` (`0` = socket peer address),
 *    and uses the separate `direct` bucket namespace so direct-origin traffic
 *    cannot collide with or exhaust authenticated Cloudflare client buckets.
 */
export function resolveClientIp(
  request: {
    headers: Record<string, string | string[] | undefined>;
    ip?: string;
    socket?: { remoteAddress?: string };
  },
  options: {
    trustProxyHops: number;
    cloudflare?: CloudflareProxyAuthConfig;
  }
): ClientIpResolution {
  if (isTrustedCloudflareProxyRequest(request.headers, options.cloudflare)) {
    const rawCfIp = request.headers['cf-connecting-ip'];
    // Reject duplicate CF-Connecting-IP header arrays or malformed IP values.
    if (typeof rawCfIp === 'string') {
      const normalizedCfIp = normalizeClientIp(rawCfIp);
      if (normalizedCfIp) {
        return {
          ip: normalizedCfIp,
          source: 'cloudflare',
          bucketNamespace: 'cf'
        };
      }
    }
  }

  const directIp =
    normalizeClientIp(request.socket?.remoteAddress) ??
    normalizeClientIp(request.ip) ??
    'unknown';
  const fallbackIp = extractClientIp(request, options.trustProxyHops);

  return {
    ip: fallbackIp,
    source:
      Number.isInteger(options.trustProxyHops) &&
      options.trustProxyHops > 0 &&
      fallbackIp !== directIp
        ? 'proxy_hops'
        : 'socket',
    bucketNamespace: 'direct'
  };
}

function normalizePath(rawUrl: string | undefined): string {
  const pathOnly = sanitizeRequestPath(rawUrl);
  if (pathOnly.length > 1 && pathOnly.endsWith('/')) {
    return pathOnly.replace(/\/+$/, '') || '/';
  }
  return pathOnly;
}

function hasBearerAuthorization(
  headers: Record<string, string | string[] | undefined>
): boolean {
  const rawAuth = headers.authorization;
  const candidate = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
  if (typeof candidate !== 'string') {
    return false;
  }
  return /^Bearer\s+\S+/i.test(candidate.trim());
}

/**
 * Classifies each incoming HTTP request into a rate-limit tier:
 * - `exempt`: CORS preflights, liveness probes, and OpenAPI/Swagger UI assets.
 * - `readiness`: DB readiness probe (high ceiling so monitors never self-block
 *   while still preventing abusive DB probe flooding).
 * - `auth`: authentication endpoints (`/api/v1/auth/*`).
 * - `write`: state-changing mutations (`POST`, `PUT`, `PATCH`, `DELETE`).
 * - `read`: public academic catalog reads and authenticated `GET`/`HEAD` reads.
 * - `unauthenticated`: non-catalog `GET`/`HEAD` requests without a Bearer header.
 */
export function classifyRateLimitTier(
  request: {
    method?: string;
    url?: string;
    headers: Record<string, string | string[] | undefined>;
  },
  enableApiDocs: boolean
): RateLimitTier {
  const method = (request.method ?? 'GET').toUpperCase();
  const path = normalizePath(request.url);

  if (method === 'OPTIONS') {
    return 'exempt';
  }

  if (path === '/api/v1/health' || path === '/api/v1/health/live') {
    return 'exempt';
  }

  if (
    enableApiDocs &&
    (path === `/${API_DOCS_PATH}` ||
      path.startsWith(`/${API_DOCS_PATH}/`) ||
      path === `/${OPENAPI_JSON_PATH}`)
  ) {
    return 'exempt';
  }

  if (path === '/api/v1/health/ready') {
    return 'readiness';
  }

  if (path === '/api/v1/auth' || path.startsWith('/api/v1/auth/')) {
    return 'auth';
  }

  if (method !== 'GET' && method !== 'HEAD') {
    return 'write';
  }

  if (path === '/api/v1/academic' || path.startsWith('/api/v1/academic/')) {
    return 'read';
  }

  if (hasBearerAuthorization(request.headers)) {
    return 'read';
  }

  return 'unauthenticated';
}

function getTierLimit(tier: Exclude<RateLimitTier, 'exempt'>, config: RateLimitEnvConfig): number {
  switch (tier) {
    case 'readiness':
      return config.readinessMax;
    case 'auth':
      return config.authMax;
    case 'write':
      return config.writeMax;
    case 'read':
      return config.readMax;
    case 'unauthenticated':
      return config.unauthenticatedMax;
  }
}

export function registerRateLimitHook(
  app: NestFastifyApplication,
  config: ApiEnvConfig,
  options?: RateLimitHookOptions
): void {
  const rateLimitConfig = resolveRateLimitConfig(config.rateLimit);
  if (!rateLimitConfig.enabled) {
    return;
  }

  const now = options?.now ?? (() => Date.now());
  const store =
    options?.store ??
    new InMemoryRateLimitStore({
      maxKeys: rateLimitConfig.maxKeys,
      now
    });
  const trustProxyHops = config.trustProxyHops ?? DEFAULT_TRUST_PROXY_HOPS;
  const logger = new Logger('RateLimiter');
  const fastify = app.getHttpAdapter().getInstance();

  fastify.addHook('onRequest', async (request, reply) => {
    const tier = classifyRateLimitTier(request, config.enableApiDocs);
    if (tier === 'exempt') {
      return;
    }

    const resolvedClient = resolveClientIp(request, {
      trustProxyHops,
      cloudflare: config.cloudflareProxy
    });
    const limit = getTierLimit(tier, rateLimitConfig);
    const bucketKey = `${tier}:${resolvedClient.bucketNamespace}:${resolvedClient.ip}`;
    const decision = await store.consume(bucketKey, limit, rateLimitConfig.windowMs);

    const currentMs = now();
    const resetWindowSeconds = Math.max(1, Math.ceil((decision.resetAtMs - currentMs) / 1000));
    const resetEpochSeconds = Math.ceil(decision.resetAtMs / 1000);

    reply.header('RateLimit-Limit', String(decision.limit));
    reply.header('RateLimit-Remaining', String(decision.remaining));
    reply.header('RateLimit-Reset', String(resetWindowSeconds));
    reply.header('X-RateLimit-Limit', String(decision.limit));
    reply.header('X-RateLimit-Remaining', String(decision.remaining));
    reply.header('X-RateLimit-Reset', String(resetEpochSeconds));

    if (!decision.allowed) {
      const requestId =
        typeof request.id === 'string' && request.id.trim() ? request.id : 'unknown';

      reply.header('Retry-After', String(decision.retryAfterSeconds));
      reply.header('X-Request-Id', requestId);

      logger.warn(
        `Rate limit exceeded (tier=${tier}, method=${request.method}, path=${sanitizeRequestPath(request.url)}, reqId=${requestId}, retryAfter=${decision.retryAfterSeconds}s)`
      );

      const body: StandardApiErrorResponse = {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        error: 'Too Many Requests',
        code: API_ERROR_CODES.RATE_LIMITED,
        message: 'Too many requests. Please wait before trying again.',
        requestId,
        retryAfterSeconds: decision.retryAfterSeconds
      };

      reply.status(HttpStatus.TOO_MANY_REQUESTS).send(body);
      return reply;
    }
  });
}

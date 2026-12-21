import * as fs from 'node:fs';
import * as path from 'node:path';
import type { PoolConfig } from 'pg';
import { config as loadDotenv } from 'dotenv';
import {
  DEFAULT_RATE_LIMIT_AUTH_MAX,
  DEFAULT_RATE_LIMIT_MAX_KEYS,
  DEFAULT_RATE_LIMIT_READ_MAX,
  DEFAULT_RATE_LIMIT_READINESS_MAX,
  DEFAULT_RATE_LIMIT_UNAUTHENTICATED_MAX,
  DEFAULT_RATE_LIMIT_WINDOW_MS,
  DEFAULT_RATE_LIMIT_WRITE_MAX,
  DEFAULT_TRUST_PROXY_HOPS,
  MAX_TRUST_PROXY_HOPS,
  MIN_CLOUDFLARE_ORIGIN_SECRET_LENGTH,
  type CloudflareProxyAuthConfig,
  type RateLimitEnvConfig
} from '../common/rate-limiter';

export type DatabaseSslMode = 'verify-full' | 'require' | 'disable';

export interface DatabaseEnvConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  poolMax: number;
  sslMode: DatabaseSslMode;
  sslCa?: string;
}

export interface MediaStorageEnvConfig {
  baseUrl: string;
  signingSecret: string;
}

export interface ApiEnvConfig {
  nodeEnv: string;
  host: string;
  port: number;
  corsOrigins: string[];
  enableApiDocs: boolean;
  trustProxyHops?: number;
  cloudflareProxy?: CloudflareProxyAuthConfig;
  rateLimit?: RateLimitEnvConfig;
  mediaStorage?: MediaStorageEnvConfig;
  supabaseUrl: string;
  supabaseIssuer: string;
  supabaseJwksUrl: string;
  supabaseJwtAudience: string;
  supabaseJwtLegacySecret?: string;
  database: DatabaseEnvConfig;
}

export const API_ENV_CONFIG = Symbol('API_ENV_CONFIG');

export const DEFAULT_API_HOST = '127.0.0.1';
export const DEFAULT_API_PORT = 4000;
export const DEFAULT_CORS_ORIGIN = 'http://localhost:5173';
export const DEFAULT_SUPABASE_JWT_AUDIENCE = 'authenticated';
export const DEFAULT_DATABASE_POOL_MAX = 10;
export const DEFAULT_DATABASE_QUERY_TIMEOUT_MS = 15_000;
export const DEFAULT_DATABASE_STATEMENT_TIMEOUT_MS = 10_000;

const MIN_DATABASE_POOL_MAX = 1;
const MAX_DATABASE_POOL_MAX = 100;

/**
 * Loads environment variables strictly from `apps/api/.env` (when present) without
 * overriding already-set process environment variables. Never reads `apps/web/.env.local`.
 */
export function loadApiDotenv(envFilePath: string = path.resolve(__dirname, '../../.env')): void {
  loadDotenv({ path: envFilePath, override: false });
}

function isLocalHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '::1';
}

function parseSupabaseUrl(rawValue: string | undefined): string {
  const trimmed = (rawValue ?? '').trim();
  if (!trimmed) {
    throw new Error('Missing SUPABASE_URL. Set SUPABASE_URL in apps/api/.env or process environment.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid SUPABASE_URL. Expected a valid http(s) URL.');
  }

  const isLocalHttp = parsed.protocol === 'http:' && isLocalHostname(parsed.hostname);

  if (parsed.protocol !== 'https:' && !isLocalHttp) {
    throw new Error('Invalid SUPABASE_URL. Must use https: (or http: only for localhost/127.0.0.1).');
  }

  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error('Invalid SUPABASE_URL. Must not contain credentials, query parameters, or fragments.');
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${normalizedPath}`;
}

function safeDecodeUriComponent(value: string, label: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new Error(`Invalid URL encoding in DATABASE_URL ${label}.`);
  }
}

function loadDatabaseSslCa(
  env: NodeJS.ProcessEnv,
  baseDir: string = path.resolve(__dirname, '../..')
): string | undefined {
  const rawInline = (env.DATABASE_SSL_CA ?? '').trim();
  const rawPath = (env.DATABASE_SSL_CA_PATH ?? '').trim();

  if (rawInline && rawPath) {
    throw new Error(
      'Specify either DATABASE_SSL_CA or DATABASE_SSL_CA_PATH, not both.'
    );
  }

  let pem: string | undefined;
  if (rawInline) {
    pem = rawInline.replace(/\\n/g, '\n').trim();
  } else if (rawPath) {
    const resolvedPath = path.isAbsolute(rawPath) ? rawPath : path.resolve(baseDir, rawPath);
    try {
      pem = fs.readFileSync(resolvedPath, 'utf8').trim();
    } catch {
      throw new Error('Unable to read DATABASE_SSL_CA_PATH certificate file.');
    }
  }

  if (pem !== undefined && !pem.includes('-----BEGIN CERTIFICATE-----')) {
    throw new Error('Invalid database CA certificate. Expected PEM-encoded certificate content.');
  }

  return pem;
}

function parseDatabaseEnv(
  env: NodeJS.ProcessEnv,
  nodeEnv: string
): DatabaseEnvConfig {
  const rawUrl = (env.DATABASE_URL ?? '').trim();
  if (!rawUrl) {
    throw new Error('Missing DATABASE_URL. Set DATABASE_URL in apps/api/.env or process environment.');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid DATABASE_URL. Expected a valid PostgreSQL connection URL.');
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('Invalid DATABASE_URL. Protocol must be postgres: or postgresql:.');
  }

  const host = parsed.hostname.trim();
  if (!host) {
    throw new Error('Invalid DATABASE_URL. Hostname is required.');
  }

  const rawPort = parsed.port || '5432';
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid DATABASE_URL. Port must be an integer between 1 and 65535.');
  }

  const database = parsed.pathname.replace(/^\/+/, '').trim();
  if (!database) {
    throw new Error('Invalid DATABASE_URL. Database name is required.');
  }

  const user = safeDecodeUriComponent(parsed.username, 'username');
  const password = safeDecodeUriComponent(parsed.password, 'password');

  const rawPoolMax = (env.DATABASE_POOL_MAX ?? String(DEFAULT_DATABASE_POOL_MAX)).trim();
  const poolMax = Number(rawPoolMax);
  if (
    !Number.isInteger(poolMax) ||
    poolMax < MIN_DATABASE_POOL_MAX ||
    poolMax > MAX_DATABASE_POOL_MAX
  ) {
    throw new Error(
      `Invalid DATABASE_POOL_MAX "${rawPoolMax}". Expected an integer between ${MIN_DATABASE_POOL_MAX} and ${MAX_DATABASE_POOL_MAX}.`
    );
  }

  const sslCa = loadDatabaseSslCa(env);
  const isProd = nodeEnv.toLowerCase() === 'production';
  const isLocalHost = isLocalHostname(host);

  const rawSslMode = (env.DATABASE_SSL_MODE ?? '').trim().toLowerCase();
  let sslMode: DatabaseSslMode;
  if (!rawSslMode) {
    if (isProd) {
      sslMode = 'verify-full';
    } else if (isLocalHost) {
      sslMode = 'disable';
    } else {
      sslMode = sslCa ? 'verify-full' : 'require';
    }
  } else if (rawSslMode === 'verify-full' || rawSslMode === 'require' || rawSslMode === 'disable') {
    sslMode = rawSslMode;
  } else {
    throw new Error(
      'Invalid DATABASE_SSL_MODE. Allowed values are "verify-full", "require", or "disable".'
    );
  }

  if (sslMode === 'disable') {
    if (isProd || !isLocalHost) {
      throw new Error(
        'DATABASE_SSL_MODE="disable" is permitted only for local development on localhost/127.0.0.1.'
      );
    }
  }

  if (isProd && sslMode !== 'verify-full') {
    throw new Error(
      'Production requires DATABASE_SSL_MODE="verify-full" with a trusted CA certificate.'
    );
  }

  if (isProd && !sslCa) {
    throw new Error(
      'Production requires DATABASE_SSL_CA or DATABASE_SSL_CA_PATH with the trusted Supabase root CA certificate.'
    );
  }

  return {
    host,
    port,
    database,
    user,
    password,
    poolMax,
    sslMode,
    ...(sslCa ? { sslCa } : {})
  };
}

/**
 * Builds an explicit node-postgres `PoolConfig` without passing `connectionString`
 * so query parameters in `DATABASE_URL` (such as `?sslmode=disable`) can never
 * override the validated TLS configuration.
 */
export function buildPgPoolConfig(database: DatabaseEnvConfig): PoolConfig {
  const ssl: PoolConfig['ssl'] =
    database.sslMode === 'disable'
      ? false
      : database.sslMode === 'verify-full'
        ? {
            rejectUnauthorized: true,
            servername: database.host,
            ...(database.sslCa ? { ca: database.sslCa } : {})
          }
        : {
            // Local development convenience only: encrypts transport without verifying
            // the server certificate. Explicitly rejected when NODE_ENV=production.
            rejectUnauthorized: false,
            servername: database.host
          };

  return {
    host: database.host,
    port: database.port,
    database: database.database,
    user: database.user,
    password: database.password,
    max: database.poolMax,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    // Client-side query timeout safe with Supavisor transaction pooling (port 6543).
    // Paired with transaction-local `statement_timeout` inside DatabaseService.withUserContext.
    query_timeout: DEFAULT_DATABASE_QUERY_TIMEOUT_MS,
    ssl
  };
}

function parseEnableApiDocs(rawValue: string | undefined, nodeEnv: string): boolean {
  const normalized = (rawValue ?? '').trim().toLowerCase();
  if (!normalized) {
    // Safe default: disabled in production unless explicitly opted in.
    return nodeEnv.toLowerCase() !== 'production';
  }
  if (normalized === 'true') {
    return true;
  }
  if (normalized === 'false') {
    return false;
  }
  throw new Error(
    `Invalid ENABLE_API_DOCS "${rawValue}". Expected "true" or "false".`
  );
}

function parseBooleanEnv(
  rawValue: string | undefined,
  envName: string,
  defaultValue: boolean
): boolean {
  const normalized = (rawValue ?? '').trim().toLowerCase();
  if (!normalized) {
    return defaultValue;
  }
  if (normalized === 'true') {
    return true;
  }
  if (normalized === 'false') {
    return false;
  }
  throw new Error(`Invalid ${envName} "${rawValue}". Expected "true" or "false".`);
}

function parseIntegerEnv(
  rawValue: string | undefined,
  envName: string,
  defaultValue: number,
  min: number,
  max: number
): number {
  const trimmed = (rawValue ?? '').trim();
  if (!trimmed) {
    return defaultValue;
  }
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(
      `Invalid ${envName} "${rawValue}". Expected an integer between ${min} and ${max}.`
    );
  }
  return parsed;
}

function parseOptionalProxySecret(
  rawValue: string | undefined,
  envName: string
): string | undefined {
  const trimmed = (rawValue ?? '').trim();
  if (!trimmed) {
    return undefined;
  }
  if (trimmed.length < MIN_CLOUDFLARE_ORIGIN_SECRET_LENGTH || /\s/.test(trimmed)) {
    throw new Error(
      `Invalid ${envName}. Must be at least ${MIN_CLOUDFLARE_ORIGIN_SECRET_LENGTH} non-whitespace characters.`
    );
  }
  return trimmed;
}

function parseCloudflareProxyEnv(env: NodeJS.ProcessEnv): CloudflareProxyAuthConfig {
  const trustCloudflareClientIp = parseBooleanEnv(
    env.TRUST_CLOUDFLARE_CLIENT_IP,
    'TRUST_CLOUDFLARE_CLIENT_IP',
    false
  );
  const originSecret = parseOptionalProxySecret(
    env.CLOUDFLARE_ORIGIN_SECRET,
    'CLOUDFLARE_ORIGIN_SECRET'
  );
  const previousOriginSecret = parseOptionalProxySecret(
    env.CLOUDFLARE_ORIGIN_SECRET_PREVIOUS,
    'CLOUDFLARE_ORIGIN_SECRET_PREVIOUS'
  );

  if (trustCloudflareClientIp && !originSecret) {
    throw new Error(
      `Missing CLOUDFLARE_ORIGIN_SECRET. TRUST_CLOUDFLARE_CLIENT_IP=true requires a shared origin secret (>= ${MIN_CLOUDFLARE_ORIGIN_SECRET_LENGTH} characters) injected by Cloudflare Transform Rules.`
    );
  }

  return {
    trustCloudflareClientIp,
    ...(originSecret ? { originSecret } : {}),
    ...(previousOriginSecret ? { previousOriginSecret } : {})
  };
}

function parseRateLimitEnv(env: NodeJS.ProcessEnv): RateLimitEnvConfig {
  return {
    enabled: parseBooleanEnv(env.RATE_LIMIT_ENABLED, 'RATE_LIMIT_ENABLED', true),
    windowMs: parseIntegerEnv(
      env.RATE_LIMIT_WINDOW_MS,
      'RATE_LIMIT_WINDOW_MS',
      DEFAULT_RATE_LIMIT_WINDOW_MS,
      1_000,
      3_600_000
    ),
    readMax: parseIntegerEnv(
      env.RATE_LIMIT_READ_MAX,
      'RATE_LIMIT_READ_MAX',
      DEFAULT_RATE_LIMIT_READ_MAX,
      1,
      10_000
    ),
    writeMax: parseIntegerEnv(
      env.RATE_LIMIT_WRITE_MAX,
      'RATE_LIMIT_WRITE_MAX',
      DEFAULT_RATE_LIMIT_WRITE_MAX,
      1,
      10_000
    ),
    authMax: parseIntegerEnv(
      env.RATE_LIMIT_AUTH_MAX,
      'RATE_LIMIT_AUTH_MAX',
      DEFAULT_RATE_LIMIT_AUTH_MAX,
      1,
      10_000
    ),
    unauthenticatedMax: parseIntegerEnv(
      env.RATE_LIMIT_UNAUTHENTICATED_MAX,
      'RATE_LIMIT_UNAUTHENTICATED_MAX',
      DEFAULT_RATE_LIMIT_UNAUTHENTICATED_MAX,
      1,
      10_000
    ),
    readinessMax: parseIntegerEnv(
      env.RATE_LIMIT_READINESS_MAX,
      'RATE_LIMIT_READINESS_MAX',
      DEFAULT_RATE_LIMIT_READINESS_MAX,
      1,
      10_000
    ),
    maxKeys: parseIntegerEnv(
      env.RATE_LIMIT_MAX_KEYS,
      'RATE_LIMIT_MAX_KEYS',
      DEFAULT_RATE_LIMIT_MAX_KEYS,
      100,
      100_000
    )
  };
}

export function parseApiEnv(env: NodeJS.ProcessEnv = process.env): ApiEnvConfig {
  const nodeEnv = (env.NODE_ENV ?? 'development').trim() || 'development';
  const host = (env.HOST ?? DEFAULT_API_HOST).trim() || DEFAULT_API_HOST;

  const rawPort = (env.PORT ?? String(DEFAULT_API_PORT)).trim();
  const parsedPort = Number(rawPort);
  if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
    throw new Error(`Invalid API PORT "${rawPort}". Expected an integer between 1 and 65535.`);
  }

  const rawCors = (env.CORS_ORIGIN ?? DEFAULT_CORS_ORIGIN).trim();
  const corsOrigins = rawCors
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (corsOrigins.length === 0) {
    throw new Error('Invalid CORS_ORIGIN. Provide at least one allowed origin.');
  }

  const enableApiDocs = parseEnableApiDocs(env.ENABLE_API_DOCS, nodeEnv);
  const trustProxyHops = parseIntegerEnv(
    env.TRUST_PROXY_HOPS,
    'TRUST_PROXY_HOPS',
    DEFAULT_TRUST_PROXY_HOPS,
    0,
    MAX_TRUST_PROXY_HOPS
  );
  const cloudflareProxy = parseCloudflareProxyEnv(env);
  const rateLimit = parseRateLimitEnv(env);

  const supabaseUrl = parseSupabaseUrl(env.SUPABASE_URL);
  const supabaseIssuer = `${supabaseUrl}/auth/v1`;
  const supabaseJwksUrl = `${supabaseUrl}/auth/v1/.well-known/jwks.json`;

  const supabaseJwtAudience =
    (env.SUPABASE_JWT_AUDIENCE ?? DEFAULT_SUPABASE_JWT_AUDIENCE).trim() ||
    DEFAULT_SUPABASE_JWT_AUDIENCE;

  const rawLegacySecret = env.SUPABASE_JWT_LEGACY_SECRET;
  const supabaseJwtLegacySecret =
    typeof rawLegacySecret === 'string' && rawLegacySecret.trim().length > 0
      ? rawLegacySecret
      : undefined;

  const database = parseDatabaseEnv(env, nodeEnv);

  const rawMediaBaseInput = (env.MEDIA_STORAGE_BASE_URL ?? '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api\/media$/i, '');
  const rawMediaSecret = (env.R2_MEDIA_SIGNING_SECRET ?? '').trim();

  if (rawMediaSecret && rawMediaSecret.length < 32) {
    throw new Error('Invalid R2_MEDIA_SIGNING_SECRET. Must be at least 32 characters.');
  }

  let resolvedMediaBase = rawMediaBaseInput;
  if (!resolvedMediaBase && rawMediaSecret) {
    // When R2_MEDIA_SIGNING_SECRET is configured without MEDIA_STORAGE_BASE_URL,
    // safely derive the Worker media proxy origin if CORS_ORIGIN identifies a single
    // unambiguous HTTPS Worker origin (or a single local origin in non-production).
    const httpsCorsOrigins = corsOrigins.filter((origin) => {
      try {
        const u = new URL(origin);
        return u.protocol === 'https:' && !isLocalHostname(u.hostname);
      } catch {
        return false;
      }
    });

    if (httpsCorsOrigins.length === 1) {
      resolvedMediaBase = httpsCorsOrigins[0]!.replace(/\/+$/, '');
    } else if (httpsCorsOrigins.length > 1) {
      throw new Error(
        'Missing MEDIA_STORAGE_BASE_URL. R2_MEDIA_SIGNING_SECRET is set and CORS_ORIGIN has multiple HTTPS origins; specify MEDIA_STORAGE_BASE_URL explicitly.'
      );
    } else if (nodeEnv.toLowerCase() !== 'production' && corsOrigins.length === 1) {
      resolvedMediaBase = corsOrigins[0]!.replace(/\/+$/, '');
    }
  }

  let mediaStorage: MediaStorageEnvConfig | undefined;
  if (resolvedMediaBase && rawMediaSecret) {
    let parsedMediaUrl: URL;
    try {
      parsedMediaUrl = new URL(resolvedMediaBase);
    } catch {
      throw new Error('Invalid MEDIA_STORAGE_BASE_URL. Expected a valid https URL.');
    }
    const isLocalMediaHttp = parsedMediaUrl.protocol === 'http:' && isLocalHostname(parsedMediaUrl.hostname);
    if (parsedMediaUrl.protocol !== 'https:' && !isLocalMediaHttp) {
      throw new Error('Invalid MEDIA_STORAGE_BASE_URL. Must use https:.');
    }
    mediaStorage = {
      baseUrl: `${parsedMediaUrl.origin}${parsedMediaUrl.pathname.replace(/\/+$/, '')}`,
      signingSecret: rawMediaSecret
    };
  }

  return {
    nodeEnv,
    host,
    port: parsedPort,
    corsOrigins,
    enableApiDocs,
    trustProxyHops,
    cloudflareProxy,
    rateLimit,
    ...(mediaStorage ? { mediaStorage } : {}),
    supabaseUrl,
    supabaseIssuer,
    supabaseJwksUrl,
    supabaseJwtAudience,
    ...(supabaseJwtLegacySecret ? { supabaseJwtLegacySecret } : {}),
    database
  };
}

import { randomUUID } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module';
import { GlobalExceptionFilter, sanitizeRequestPath } from './common/global-exception.filter';
import {
  registerRateLimitHook,
  type RateLimitHookOptions
} from './common/rate-limiter';
import type { ApiEnvConfig } from './config/env';
import { API_DOCS_PATH, setupApiDocs } from './docs/openapi';
import { AnalyticsService } from './modules/analytics/analytics.service';

export const API_GLOBAL_PREFIX = 'api/v1';

/**
 * Maximum JSON request body size (128 KiB), scoped specifically to the
 * `application/json` content-type parser so oversized JSON payloads (including
 * oversized Zod arrays) fail fast with HTTP 413 before JSON parsing or Zod
 * validation, without restricting future multipart or binary upload routes.
 */
export const JSON_BODY_LIMIT_BYTES = 128 * 1024;
export const BINARY_UPLOAD_BODY_LIMIT_BYTES = 10 * 1024 * 1024;

export const ALLOWED_CORS_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
export const ALLOWED_CORS_HEADERS = [
  'Authorization',
  'Content-Type',
  'Accept',
  'Range',
  'X-Request-Id',
  'X-Admin-Reauth-Confirmed',
  'X-AcadHub-Filename',
  'X-AcadHub-Title',
  'X-AcadHub-Description',
  'X-AcadHub-Media-Kind',
  'X-AcadHub-Duration-Sec',
  'X-AcadHub-Width',
  'X-AcadHub-Height'
];
export const EXPOSED_CORS_HEADERS = [
  'X-Request-Id',
  'Retry-After',
  'RateLimit-Limit',
  'RateLimit-Remaining',
  'RateLimit-Reset',
  'Content-Disposition',
  'Content-Length',
  'Content-Range',
  'Accept-Ranges',
  'X-AcadHub-Access-Mode',
  'X-AcadHub-Offline-Ttl-Days'
];

export interface ConfigureApiAppOptions {
  rateLimit?: RateLimitHookOptions;
}

export const LOG_REDACT_PATHS = [
  'headers.authorization',
  'headers["proxy-authorization"]',
  'headers.cookie',
  'headers["set-cookie"]',
  'headers["x-api-key"]',
  'headers["x-acadhub-proxy-secret"]',
  'headers.apikey',
  'req.headers.authorization',
  'req.headers["proxy-authorization"]',
  'req.headers.cookie',
  'req.headers["set-cookie"]',
  'req.headers["x-api-key"]',
  'req.headers["x-acadhub-proxy-secret"]',
  'req.headers.apikey',
  'res.headers["set-cookie"]',
  '*.headers.authorization',
  '*.headers["proxy-authorization"]',
  '*.headers.cookie',
  '*.headers["x-api-key"]',
  '*.headers["x-acadhub-proxy-secret"]',
  '*.headers.apikey',
  '*.password',
  '*.token',
  '*.access_token',
  '*.refresh_token',
  '*.secret'
];

const SAFE_REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

export function resolveRequestId(rawHeader: string | string[] | undefined): string {
  const candidate = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (SAFE_REQUEST_ID_PATTERN.test(trimmed)) {
      return trimmed;
    }
  }
  return randomUUID();
}

const API_CSP = "default-src 'none'; frame-ancestors 'none'";
const SWAGGER_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; frame-ancestors 'none'";

export function createFastifyLoggerOptions(nodeEnv: string) {
  if (nodeEnv === 'test') {
    return false;
  }

  return {
    redact: {
      paths: LOG_REDACT_PATHS,
      censor: '[REDACTED]'
    },
    serializers: {
      req(request: {
        id?: string;
        method?: string;
        url?: string;
        headers?: Record<string, unknown>;
      }) {
        return {
          id: request.id,
          method: request.method,
          // Strip query strings so tokens, emails, or filter inputs never leak into logs.
          url: sanitizeRequestPath(request.url)
        };
      },
      res(reply: { statusCode?: number }) {
        return {
          statusCode: reply.statusCode
        };
      }
    }
  };
}

function isDocsRoute(url: string | undefined): boolean {
  if (!url) return false;
  const pathOnly = url.split('?')[0] ?? '';
  return pathOnly === `/${API_DOCS_PATH}` || pathOnly.startsWith(`/${API_DOCS_PATH}/`);
}

function registerSecurityHeadersHook(
  app: NestFastifyApplication,
  config: ApiEnvConfig
): void {
  const fastify = app.getHttpAdapter().getInstance();

  // HSTS is intentionally NOT emitted here; TLS/HSTS policy is managed centrally
  // at Cloudflare's edge to avoid conflicting headers and keep local HTTP dev clean.
  fastify.addHook('onSend', async (request, reply, payload) => {
    if (typeof request.id === 'string' && request.id.trim()) {
      reply.header('X-Request-Id', request.id);
    }
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    const docsRequest = config.enableApiDocs && isDocsRoute(request.url);
    reply.header('Content-Security-Policy', docsRequest ? SWAGGER_CSP : API_CSP);

    const pathOnly = (request.url ?? '').split('?')[0] ?? '';
    if (pathOnly.startsWith(`/${API_GLOBAL_PREFIX}/`)) {
      const existingCacheControl = reply.getHeader('cache-control');
      if (request.headers.authorization) {
        if (!existingCacheControl) {
          reply.header('Cache-Control', 'private, no-store, max-age=0');
        }
        const existingVary = reply.getHeader('vary');
        const varyValues = (
          Array.isArray(existingVary)
            ? existingVary.join(',')
            : typeof existingVary === 'string'
              ? existingVary
              : ''
        )
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean);
        if (!varyValues.some((v) => v.toLowerCase() === 'authorization')) {
          varyValues.push('Authorization');
          reply.header('Vary', varyValues.join(', '));
        }
      } else if (!existingCacheControl) {
        reply.header('Cache-Control', 'no-store');
      }
    }

    return payload;
  });
}

function configureJsonBodyLimit(app: NestFastifyApplication): void {
  const fastify = app.getHttpAdapter().getInstance();
  const { onProtoPoisoning, onConstructorPoisoning } = fastify.initialConfig;
  const defaultJsonParser = fastify.getDefaultJsonParser(
    onProtoPoisoning || 'error',
    onConstructorPoisoning || 'error'
  );
  // Register via Nest's FastifyAdapter.useBodyParser so the 128 KiB limit applies
  // specifically to `application/json` (without colliding with `app.init()` or
  // shrinking the global non-JSON body limit for future multipart/file parsers).
  app.useBodyParser(
    'application/json',
    { bodyLimit: JSON_BODY_LIMIT_BYTES },
    (req, body, done) => {
      defaultJsonParser(
        req as Parameters<typeof defaultJsonParser>[0],
        body.toString('utf8'),
        done
      );
    }
  );

  // Scoped binary upload parser (10 MiB max) for pod-restricted file uploads.
  // JSON routes remain strictly capped at 128 KiB above.
  app.useBodyParser(
    'application/octet-stream',
    { bodyLimit: BINARY_UPLOAD_BODY_LIMIT_BYTES },
    (_req, body, done) => {
      done(null, body);
    }
  );
}

function normalizeRoutePattern(rawUrl: string | undefined): string {
  const pathOnly = sanitizeRequestPath(rawUrl);
  return pathOnly
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .slice(0, 160);
}

function registerOperationalTelemetryHook(
  app: NestFastifyApplication,
  config: ApiEnvConfig
): void {
  if (config.nodeEnv === 'test') {
    return;
  }
  let analyticsService: AnalyticsService | null = null;
  try {
    analyticsService = app.get(AnalyticsService, { strict: false });
  } catch {
    return;
  }
  if (!analyticsService) return;

  const fastify = app.getHttpAdapter().getInstance();
  fastify.addHook('onResponse', (request, reply, done) => {
    const routePattern = normalizeRoutePattern(request.url);
    // Avoid feedback loops and noisy health probes
    if (
      routePattern.startsWith('/api/v1/health') ||
      routePattern.startsWith('/api/v1/analytics') ||
      routePattern === '/docs' ||
      routePattern.startsWith('/docs/')
    ) {
      done();
      return;
    }

    const status = reply.statusCode;
    const durationMs = Math.max(0, Math.round(reply.elapsedTime));
    const eventKind =
      status === 429
        ? 'rate_limit'
        : status === 401 || status === 403
          ? 'auth_failure'
          : status >= 500
            ? 'api_error'
            : status >= 400
              ? 'api_error'
              : 'api_request';

    // Record all errors/rate-limits + sampled or slow successful requests to keep table compact
    if (eventKind !== 'api_request' || durationMs >= 250 || Math.random() < 0.25) {
      void analyticsService!.recordOperationalTelemetry({
        appName: 'api',
        eventKind,
        routePattern,
        httpMethod: request.method,
        statusCode: status,
        durationMs,
        correlationId: typeof request.id === 'string' ? request.id : null
      });
    }
    done();
  });
}

export function configureApiApp(
  app: NestFastifyApplication,
  config: ApiEnvConfig,
  options?: ConfigureApiAppOptions
): void {
  app.setGlobalPrefix(API_GLOBAL_PREFIX);
  app.useGlobalFilters(new GlobalExceptionFilter());
  configureJsonBodyLimit(app);
  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
    methods: ALLOWED_CORS_METHODS,
    allowedHeaders: ALLOWED_CORS_HEADERS,
    exposedHeaders: EXPOSED_CORS_HEADERS
  });
  registerRateLimitHook(app, config, options?.rateLimit);
  registerSecurityHeadersHook(app, config);
  registerOperationalTelemetryHook(app, config);
  if (config.enableApiDocs) {
    setupApiDocs(app);
  }
  app.enableShutdownHooks();
}

export async function createApiApp(
  config: ApiEnvConfig,
  options?: ConfigureApiAppOptions
): Promise<NestFastifyApplication> {
  // Never enable `trustProxy: true` (which blindly trusts client-spoofed
  // X-Forwarded-* headers). Client IP resolution for rate limiting uses an
  // explicit `TRUST_PROXY_HOPS` right-most-minus-N policy instead.
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.forRoot(config),
    new FastifyAdapter({
      logger: createFastifyLoggerOptions(config.nodeEnv),
      genReqId: (req: { headers: IncomingHttpHeaders }) =>
        resolveRequestId(req.headers['x-request-id'])
    })
  );
  configureApiApp(app, config, options);
  return app;
}

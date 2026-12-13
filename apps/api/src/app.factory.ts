import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/global-exception.filter';
import type { ApiEnvConfig } from './config/env';
import { API_DOCS_PATH, setupApiDocs } from './docs/openapi';

export const API_GLOBAL_PREFIX = 'api/v1';

export const ALLOWED_CORS_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
export const ALLOWED_CORS_HEADERS = ['Authorization', 'Content-Type', 'Accept'];

export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers["proxy-authorization"]',
  'req.headers.cookie',
  'req.headers["set-cookie"]',
  'res.headers["set-cookie"]',
  '*.headers.authorization',
  '*.headers["proxy-authorization"]',
  '*.headers.cookie'
];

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
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    const docsRequest = config.enableApiDocs && isDocsRoute(request.url);
    reply.header('Content-Security-Policy', docsRequest ? SWAGGER_CSP : API_CSP);

    const pathOnly = (request.url ?? '').split('?')[0] ?? '';
    if (pathOnly.startsWith(`/${API_GLOBAL_PREFIX}/`)) {
      reply.header('Cache-Control', 'no-store');
    }

    return payload;
  });
}

export function configureApiApp(app: NestFastifyApplication, config: ApiEnvConfig): void {
  app.setGlobalPrefix(API_GLOBAL_PREFIX);
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
    methods: ALLOWED_CORS_METHODS,
    allowedHeaders: ALLOWED_CORS_HEADERS
  });
  registerSecurityHeadersHook(app, config);
  if (config.enableApiDocs) {
    setupApiDocs(app);
  }
  app.enableShutdownHooks();
}

export async function createApiApp(config: ApiEnvConfig): Promise<NestFastifyApplication> {
  // Do not blindly enable `trustProxy: true` (which trusts arbitrary client-spoofed
  // X-Forwarded-* headers). Configure an explicit proxy hop count if IP-based
  // controls are introduced later behind Cloudflare + Render.
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.forRoot(config),
    new FastifyAdapter({
      logger: createFastifyLoggerOptions(config.nodeEnv)
    })
  );
  configureApiApp(app, config);
  return app;
}

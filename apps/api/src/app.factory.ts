import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module';
import type { ApiEnvConfig } from './config/env';
import { setupApiDocs } from './docs/openapi';

export const API_GLOBAL_PREFIX = 'api/v1';

export function configureApiApp(app: NestFastifyApplication, config: ApiEnvConfig): void {
  app.setGlobalPrefix(API_GLOBAL_PREFIX);
  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
  });
  if (config.enableApiDocs) {
    setupApiDocs(app);
  }
  app.enableShutdownHooks();
}

export async function createApiApp(config: ApiEnvConfig): Promise<NestFastifyApplication> {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.forRoot(config),
    new FastifyAdapter({ logger: config.nodeEnv !== 'test' })
  );
  configureApiApp(app, config);
  return app;
}

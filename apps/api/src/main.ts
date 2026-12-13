import 'reflect-metadata';
import { API_GLOBAL_PREFIX, createApiApp } from './app.factory';
import { loadApiDotenv, parseApiEnv } from './config/env';

function formatSafeBootstrapError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Unknown startup error';
  // Strip any accidental credentialed URLs before logging to stderr
  return raw.replace(/(postgres(?:ql)?|https?):\/\/[^\s]+/gi, '$1://[REDACTED]');
}

async function bootstrap(): Promise<void> {
  loadApiDotenv();
  const config = parseApiEnv();
  const app = await createApiApp(config);

  await app.listen(config.port, config.host);
  console.log(`AcadHub API listening at http://${config.host}:${config.port}/${API_GLOBAL_PREFIX}`);
}

bootstrap().catch((err: unknown) => {
  console.error(`AcadHub API failed to start: ${formatSafeBootstrapError(err)}`);
  process.exit(1);
});

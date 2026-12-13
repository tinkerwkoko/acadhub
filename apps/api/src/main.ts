import 'reflect-metadata';
import { API_GLOBAL_PREFIX, createApiApp } from './app.factory';
import { formatSafeBootstrapError } from './common/bootstrap-error';
import { loadApiDotenv, parseApiEnv } from './config/env';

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

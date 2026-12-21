import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { dirname, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const apiDir = resolve(scriptDir, '..');
const repoRoot = resolve(apiDir, '..', '..');
const distMainPath = resolve(apiDir, 'dist', 'main.js');
const distAppModulePath = resolve(apiDir, 'dist', 'app.module.js');
const distAppFactoryPath = resolve(apiDir, 'dist', 'app.factory.js');

const SYNTHETIC_CA_PEM = [
  '-----BEGIN CERTIFICATE-----',
  'MIIBtestSyntheticStartupVerificationCertificateOnly',
  '-----END CERTIFICATE-----'
].join('\n');

function normalizeSlashes(p) {
  return normalize(p).replace(/\\/g, '/');
}

async function getFreeLocalPort() {
  return new Promise((resolvePort, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close(() => reject(new Error('Could not determine free port')));
        return;
      }
      const { port } = addr;
      srv.close((err) => {
        if (err) reject(err);
        else resolvePort(port);
      });
    });
  });
}

function assertNoTsSourceLoaded(loadedPaths) {
  const offending = loadedPaths.filter((p) => {
    const norm = normalizeSlashes(p);
    return (
      norm.endsWith('.ts') ||
      norm.includes('/packages/shared/src/') ||
      norm.includes('/apps/api/src/')
    );
  });
  if (offending.length > 0) {
    throw new Error(
      `Compiled API runtime loaded TypeScript source file(s):\n  - ${offending.join('\n  - ')}`
    );
  }
}

async function main() {
  for (const requiredFile of [distMainPath, distAppModulePath, distAppFactoryPath]) {
    if (!existsSync(requiredFile)) {
      throw new Error(
        `Missing compiled API artifact: ${requiredFile}. Run shared and API builds first.`
      );
    }
  }

  // 1. Verify CommonJS resolution of @acadhub/shared from compiled API dist/main.js
  const apiRequire = createRequire(distMainPath);
  const resolvedSharedCjs = apiRequire.resolve('@acadhub/shared');
  const normSharedCjs = normalizeSlashes(resolvedSharedCjs);
  if (!normSharedCjs.endsWith('/packages/shared/dist/cjs/index.js')) {
    throw new Error(
      `Expected @acadhub/shared CJS resolution to point to packages/shared/dist/cjs/index.js, got: ${resolvedSharedCjs}`
    );
  }

  const sharedCjs = apiRequire('@acadhub/shared');
  if (
    !sharedCjs?.ACADHUB_CONFIG ||
    sharedCjs.ACADHUB_CONFIG.maxAllocatedCourseTimers !== 5 ||
    typeof sharedCjs.calculateStudyTier !== 'function'
  ) {
    throw new Error('@acadhub/shared CJS entrypoint did not expose expected runtime exports.');
  }

  // 2. Verify native ESM resolution of @acadhub/shared
  const sharedEsm = await import('@acadhub/shared');
  if (
    !sharedEsm?.ACADHUB_CONFIG ||
    sharedEsm.ACADHUB_CONFIG.maxAllocatedCourseTimers !== 5 ||
    typeof sharedEsm.calculateStudyTier !== 'function'
  ) {
    throw new Error('@acadhub/shared ESM entrypoint did not expose expected runtime exports.');
  }

  // 3. Load compiled AppModule and AppFactory directly in Node CJS and verify ZERO .ts files enter require.cache
  apiRequire('reflect-metadata');
  apiRequire(distAppFactoryPath);
  apiRequire(distAppModulePath);
  assertNoTsSourceLoaded(Object.keys(apiRequire.cache));

  // 4. Spawn compiled dist/main.js in a production-like Node subprocess (mirroring `npm run start --workspace @acadhub/api`)
  const port = await getFreeLocalPort();
  const nodeMajor = Number.parseInt(process.versions.node.split('.')[0] ?? '20', 10);
  const nodeArgs = [];
  if (nodeMajor >= 23) {
    // Explicitly disable Node's native TS type-stripping so any stray .ts import fails hard
    nodeArgs.push('--no-experimental-strip-types');
  }
  nodeArgs.push(distMainPath);

  // Use a clean production-like environment (never inherits developer local .env secrets)
  const childEnv = {
    PATH: process.env.PATH ?? '',
    SystemRoot: process.env.SystemRoot ?? '',
    COMSPEC: process.env.COMSPEC ?? '',
    TMP: process.env.TMP ?? '',
    TEMP: process.env.TEMP ?? '',
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: String(port),
    CORS_ORIGIN: 'https://staging.acadhub.study',
    ENABLE_API_DOCS: 'false',
    TRUST_PROXY_HOPS: '0',
    TRUST_CLOUDFLARE_CLIENT_IP: 'false',
    SUPABASE_URL: 'https://startup-smoke-test.supabase.co',
    SUPABASE_JWT_AUDIENCE: 'authenticated',
    SUPABASE_JWT_LEGACY_SECRET: '',
    CLOUDFLARE_ORIGIN_SECRET: '',
    CLOUDFLARE_ORIGIN_SECRET_PREVIOUS: '',
    MEDIA_STORAGE_BASE_URL: '',
    R2_MEDIA_SIGNING_SECRET: '',
    DATABASE_URL: 'postgresql://postgres:synthetic-test-only@127.0.0.1:5432/postgres',
    DATABASE_SSL_MODE: 'verify-full',
    DATABASE_SSL_CA: SYNTHETIC_CA_PEM,
    DATABASE_SSL_CA_PATH: ''
  };

  let stdout = '';
  let stderr = '';
  const child = spawn(process.execPath, nodeArgs, {
    cwd: apiDir,
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  child.stdout.on('data', (chunk) => {
    stdout += chunk.toString('utf8');
  });
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });

  try {
    await new Promise((resolveReady, rejectReady) => {
      const timeout = setTimeout(() => {
        rejectReady(
          new Error(
            `Timed out waiting for compiled API startup.\nstdout:\n${stdout}\nstderr:\n${stderr}`
          )
        );
      }, 15_000);

      child.on('exit', (code, signal) => {
        clearTimeout(timeout);
        rejectReady(
          new Error(
            `Compiled API exited prematurely (code=${code}, signal=${signal}).\nstdout:\n${stdout}\nstderr:\n${stderr}`
          )
        );
      });

      const poll = setInterval(() => {
        if (stdout.includes(`AcadHub API listening at http://127.0.0.1:${port}/api/v1`)) {
          clearInterval(poll);
          clearTimeout(timeout);
          resolveReady();
        }
      }, 50);

      child.once('exit', () => clearInterval(poll));
    });

    const healthRes = await fetch(`http://127.0.0.1:${port}/api/v1/health/live`);
    if (healthRes.status !== 200) {
      throw new Error(`Expected HTTP 200 from /api/v1/health/live, got ${healthRes.status}`);
    }
    const body = await healthRes.json();
    if (body?.status !== 'ok') {
      throw new Error(`Unexpected liveness payload: ${JSON.stringify(body)}`);
    }
  } finally {
    if (!child.killed) {
      child.kill('SIGTERM');
      await new Promise((done) => {
        const killTimer = setTimeout(() => {
          child.kill('SIGKILL');
          done();
        }, 3_000);
        child.once('exit', () => {
          clearTimeout(killTimer);
          done();
        });
      });
    }
  }

  console.log(
    `[verify-compiled-runtime] PASS: @acadhub/shared resolved to ${normalizeSlashes(
      resolvedSharedCjs
    ).replace(normalizeSlashes(repoRoot) + '/', '')}, zero .ts files loaded, and compiled dist/main.js booted & served /api/v1/health/live (200).`
  );
}

main().catch((err) => {
  console.error('[verify-compiled-runtime] FAIL:', err instanceof Error ? err.message : err);
  process.exit(1);
});

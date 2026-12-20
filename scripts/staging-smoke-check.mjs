#!/usr/bin/env node
/**
 * Read-only post-deployment smoke checks for AcadHub STAGING only.
 * Never targets production, never mutates data, and never prints secrets or tokens.
 */

const ALLOWED_STAGING_WEB_URL = 'https://staging.acadhub.study';
const ALLOWED_STAGING_API_URL = 'https://api-staging.acadhub.study';
const REQUEST_TIMEOUT_MS = 25_000;

const webUrl = (process.env.STAGING_WEB_URL || ALLOWED_STAGING_WEB_URL).replace(/\/+$/, '');
const apiUrl = (process.env.STAGING_API_URL || ALLOWED_STAGING_API_URL).replace(/\/+$/, '');

if (webUrl !== ALLOWED_STAGING_WEB_URL || apiUrl !== ALLOWED_STAGING_API_URL) {
  console.error(
    'Refusing to run smoke check against non-staging target. Only staging.acadhub.study and api-staging.acadhub.study are permitted.'
  );
  process.exit(1);
}

async function fetchWithTimeout(url, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(init.headers || {})
      }
    });
  } finally {
    clearTimeout(timer);
  }
}

const checks = [
  {
    name: 'Staging frontend shell (GET /)',
    run: async () => {
      const res = await fetchWithTimeout(`${webUrl}/`, {
        headers: { Accept: 'text/html' }
      });
      const text = await res.text();
      if (res.status !== 200 || !text.includes('<div id="root">')) {
        throw new Error(`Expected HTTP 200 HTML shell, got HTTP ${res.status}`);
      }
      return `HTTP ${res.status}`;
    }
  },
  {
    name: 'API liveness (GET /api/v1/health)',
    run: async () => {
      const res = await fetchWithTimeout(`${apiUrl}/api/v1/health`);
      const body = await res.json();
      if (res.status !== 200 || body?.status !== 'ok') {
        throw new Error(`Expected HTTP 200 status=ok, got HTTP ${res.status}`);
      }
      return `HTTP ${res.status} status=${body.status}`;
    }
  },
  {
    name: 'API explicit liveness (GET /api/v1/health/live)',
    run: async () => {
      const res = await fetchWithTimeout(`${apiUrl}/api/v1/health/live`);
      const body = await res.json();
      if (res.status !== 200 || body?.status !== 'ok') {
        throw new Error(`Expected HTTP 200 status=ok, got HTTP ${res.status}`);
      }
      return `HTTP ${res.status} status=${body.status}`;
    }
  },
  {
    name: 'API readiness + DB connectivity (GET /api/v1/health/ready)',
    run: async () => {
      const res = await fetchWithTimeout(`${apiUrl}/api/v1/health/ready`);
      const body = await res.json();
      if (res.status !== 200 || body?.status !== 'ok' || body?.checks?.database !== 'ok') {
        throw new Error(
          `Expected HTTP 200 status=ok checks.database=ok, got HTTP ${res.status} code=${body?.code ?? 'unknown'}`
        );
      }
      return `HTTP ${res.status} db=${body.checks.database}`;
    }
  },
  {
    name: 'Public academic catalog (GET /api/v1/academic/institutions?pilotOnly=true)',
    run: async () => {
      const res = await fetchWithTimeout(`${apiUrl}/api/v1/academic/institutions?pilotOnly=true`);
      const body = await res.json();
      if (res.status !== 200 || !Array.isArray(body?.items) || body.items.length === 0) {
        throw new Error(`Expected HTTP 200 with pilot institutions, got HTTP ${res.status}`);
      }
      return `HTTP ${res.status} items=${body.items.length}`;
    }
  },
  {
    name: 'Protected profile rejects unauthenticated requests (GET /api/v1/profile/me)',
    run: async () => {
      const res = await fetchWithTimeout(`${apiUrl}/api/v1/profile/me`);
      const body = await res.json();
      const reqId = res.headers.get('x-request-id');
      if (res.status !== 401 || !body?.code || !body?.requestId || !reqId) {
        throw new Error(
          `Expected HTTP 401 with structured error code and X-Request-Id, got HTTP ${res.status}`
        );
      }
      return `HTTP ${res.status} code=${body.code}`;
    }
  },
  {
    name: 'Protected pods rejects unauthenticated requests (GET /api/v1/pods)',
    run: async () => {
      const res = await fetchWithTimeout(`${apiUrl}/api/v1/pods`);
      const body = await res.json();
      if (res.status !== 401 || !body?.code || !body?.requestId) {
        throw new Error(`Expected HTTP 401 with structured error code, got HTTP ${res.status}`);
      }
      return `HTTP ${res.status} code=${body.code}`;
    }
  }
];

async function main() {
  let failed = 0;
  for (const check of checks) {
    try {
      const detail = await check.run();
      console.log(`PASS | ${check.name} | ${detail}`);
    } catch (err) {
      failed += 1;
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`FAIL | ${check.name} | ${msg}`);
    }
  }

  if (failed > 0) {
    console.error(`Staging smoke check failed (${failed}/${checks.length} checks failed).`);
    process.exit(1);
  }
  console.log(`All ${checks.length} staging smoke checks passed.`);
}

void main();

#!/usr/bin/env node
'use strict';

/**
 * Strictly READ-ONLY development seed verification check for `acadhub-dev`.
 *
 * Safety guarantees:
 * - Refuses to run against production (`ishahurxmwjfekoayhxe`).
 * - Requires explicit target match for `acadhub-dev` (`lqxesyrmsezglgfmjjoi`).
 * - Never prints credentials, passwords, or DATABASE_URL.
 * - Executes inside `BEGIN READ ONLY` with `SET LOCAL ROLE anon` and always rolls back.
 * - Never inserts, updates, or deletes any database records.
 */

const fs = require('node:fs');
const path = require('node:path');
const { config: loadDotenv } = require('dotenv');
const { Client } = require('pg');

const ALLOWED_DEV_PROJECT_REF = 'lqxesyrmsezglgfmjjoi';
const FORBIDDEN_PROD_PROJECT_REF = 'ishahurxmwjfekoayhxe';

function resolveDatabaseConfig() {
  const envPath = path.resolve(__dirname, '../.env');
  loadDotenv({ path: envPath, override: false });

  const rawUrl = (process.env.DATABASE_URL || '').trim();
  if (!rawUrl) {
    throw new Error('Missing DATABASE_URL in apps/api/.env or process environment.');
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid DATABASE_URL format.');
  }

  const combinedRefCheck = `${parsed.hostname} ${parsed.username}`.toLowerCase();
  if (combinedRefCheck.includes(FORBIDDEN_PROD_PROJECT_REF)) {
    throw new Error('ABORTED: DATABASE_URL targets the forbidden production project.');
  }
  if (!combinedRefCheck.includes(ALLOWED_DEV_PROJECT_REF)) {
    throw new Error(
      `ABORTED: DATABASE_URL does not match the allowlisted development project (${ALLOWED_DEV_PROJECT_REF}).`
    );
  }

  const caInline = (process.env.DATABASE_SSL_CA || '').trim();
  const caPath = (process.env.DATABASE_SSL_CA_PATH || '').trim();
  let ca;
  if (caInline) {
    ca = caInline.replace(/\\n/g, '\n').trim();
  } else if (caPath) {
    const resolved = path.isAbsolute(caPath) ? caPath : path.resolve(__dirname, '..', caPath);
    ca = fs.readFileSync(resolved, 'utf8').trim();
  }

  return {
    host: parsed.hostname,
    port: Number(parsed.port || '5432'),
    database: parsed.pathname.replace(/^\/+/, ''),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    connectionTimeoutMillis: 10_000,
    query_timeout: 15_000,
    ssl: ca
      ? { rejectUnauthorized: true, servername: parsed.hostname, ca }
      : { rejectUnauthorized: false, servername: parsed.hostname }
  };
}

async function main() {
  const dbConfig = resolveDatabaseConfig();
  const client = new Client(dbConfig);

  try {
    await client.connect();
    await client.query('BEGIN READ ONLY');
    await client.query('SET LOCAL ROLE anon');
    await client.query("SELECT set_config('statement_timeout', '10000', true)");

    const roleRes = await client.query('SELECT current_user AS role');
    const countsRes = await client.query(`
      SELECT
        (SELECT count(*)::int FROM public.institutions) AS institutions,
        (SELECT count(*)::int FROM public.institutions WHERE is_pilot_active = true) AS pilot_institutions,
        (SELECT count(*)::int FROM public.departments) AS departments,
        (SELECT count(*)::int FROM public.programmes) AS programmes,
        (SELECT count(*)::int FROM public.programmes WHERE programme_type = 'full_time') AS full_time_programmes,
        (SELECT count(*)::int FROM public.programmes WHERE programme_type = 'part_time') AS part_time_programmes,
        (SELECT count(*)::int FROM public.canonical_courses) AS canonical_courses,
        (SELECT count(*)::int FROM public.course_offerings) AS course_offerings,
        (SELECT count(*)::int FROM public.course_topics) AS course_topics
    `);

    const summary = {
      targetProjectRef: ALLOWED_DEV_PROJECT_REF,
      readOnlyRole: roleRes.rows[0]?.role,
      counts: countsRes.rows[0]
    };

    await client.query('ROLLBACK');
    console.log(JSON.stringify(summary, null, 2));

    const c = summary.counts;
    const ready =
      c.institutions > 0 &&
      c.departments > 0 &&
      c.programmes > 0 &&
      c.course_offerings > 0;
    console.log(
      ready
        ? 'SEED_STATUS=POPULATED (catalog tables have rows readable as anon)'
        : 'SEED_STATUS=EMPTY_OR_PARTIAL (catalog tables need dev seed rows before live onboarding tests)'
    );
  } finally {
    await client.end().catch(() => undefined);
  }
}

main().catch((err) => {
  console.error(`Dev catalog seed check failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
  process.exit(1);
});

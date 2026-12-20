#!/usr/bin/env node
'use strict';

/**
 * Strictly READ-ONLY development seed verification check for `acadhub-dev`.
 *
 * Safety guarantees:
 * - Refuses to run against production (`ishahurxmwjfekoayhxe`).
 * - Requires explicit target match for `acadhub-dev` (`lqxesyrmsezglgfmjjoi`).
 * - Requires postgres: or postgresql: URL protocol.
 * - Never prints credentials, passwords, or DATABASE_URL.
 * - Executes inside `BEGIN READ ONLY` with `SET LOCAL ROLE anon` and always rolls back.
 * - Verifies both table counts AND relational hierarchy integrity (institutions ->
 *   departments -> programmes (FT & PT) -> course_offerings <-> canonical_courses -> course_topics).
 * - Never inserts, updates, or deletes any database records.
 */

const fs = require('node:fs');
const path = require('node:path');
const { config: loadDotenv } = require('dotenv');
const { Client } = require('pg');

const ALLOWED_DEV_PROJECT_REF = 'lqxesyrmsezglgfmjjoi';
const FORBIDDEN_PROD_PROJECT_REF = 'ishahurxmwjfekoayhxe';
const REQUIRED_LEVELS = ['100L', '200L', '300L', '400L'];
const REQUIRED_SEMESTERS = ['first', 'second'];

function sanitizeErrorMessage(err) {
  const raw = err instanceof Error && err.message.trim().length > 0 ? err.message : 'Unknown error';
  return raw.replace(/(postgres(?:ql)?|https?):\/\/[^\s]+/gi, '$1://[REDACTED]');
}

function resolveDatabaseConfig(env = process.env, options = {}) {
  const skipDotenv = Boolean(options.skipDotenv);
  if (!skipDotenv) {
    const envPath = path.resolve(__dirname, '../.env');
    loadDotenv({ path: envPath, override: false });
  }

  const rawUrl = (env.DATABASE_URL || '').trim();
  if (!rawUrl) {
    throw new Error('Missing DATABASE_URL in apps/api/.env or process environment.');
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid DATABASE_URL format.');
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('Invalid DATABASE_URL protocol. Expected postgres: or postgresql:.');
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

  const caInline = (env.DATABASE_SSL_CA || '').trim();
  const caPath = (env.DATABASE_SSL_CA_PATH || '').trim();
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

function evaluateCatalogSeedSummary(summary) {
  const c = summary.counts || {};
  const h = summary.hierarchy || {};
  const levels = Array.isArray(h.covered_levels) ? h.covered_levels : [];
  const semesters = Array.isArray(h.covered_semesters) ? h.covered_semesters : [];

  const hasAllRequiredLevels = REQUIRED_LEVELS.every((lvl) => levels.includes(lvl));
  const hasAllRequiredSemesters = REQUIRED_SEMESTERS.every((sem) => semesters.includes(sem));

  const ready =
    summary.readOnlyRole === 'anon' &&
    c.institutions > 0 &&
    c.pilot_institutions > 0 &&
    c.departments > 0 &&
    c.programmes >= 2 &&
    c.full_time_programmes > 0 &&
    c.part_time_programmes > 0 &&
    c.canonical_courses > 0 &&
    c.course_offerings > 0 &&
    c.course_topics > 0 &&
    h.valid_departments > 0 &&
    h.valid_programmes >= 2 &&
    h.lasu_cs_ft_offerings > 0 &&
    h.lasu_cs_pt_offerings > 0 &&
    h.valid_course_offerings === c.course_offerings &&
    h.valid_course_topics === c.course_topics &&
    hasAllRequiredLevels &&
    hasAllRequiredSemesters;

  return {
    ready,
    hasAllRequiredLevels,
    hasAllRequiredSemesters,
    statusLine: ready
      ? 'SEED_STATUS=POPULATED (catalog tables and hierarchy joins verified as anon)'
      : 'SEED_STATUS=EMPTY_OR_PARTIAL (catalog tables or hierarchy coverage incomplete for dev onboarding)'
  };
}

async function runVerification() {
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

    const hierarchyRes = await client.query(`
      SELECT
        (
          SELECT count(*)::int
          FROM public.departments d
          JOIN public.institutions i ON i.id = d.institution_id
        ) AS valid_departments,
        (
          SELECT count(*)::int
          FROM public.programmes p
          JOIN public.departments d ON d.id = p.department_id
          JOIN public.institutions i ON i.id = d.institution_id
        ) AS valid_programmes,
        (
          SELECT count(*)::int
          FROM public.course_offerings co
          JOIN public.programmes p ON p.id = co.programme_id
          JOIN public.departments d ON d.id = p.department_id
          JOIN public.institutions i ON i.id = d.institution_id
          JOIN public.canonical_courses cc ON cc.id = co.canonical_course_id
        ) AS valid_course_offerings,
        (
          SELECT count(*)::int
          FROM public.course_topics ct
          JOIN public.canonical_courses cc ON cc.id = ct.canonical_course_id
        ) AS valid_course_topics,
        (
          SELECT count(*)::int
          FROM public.course_offerings co
          JOIN public.programmes p ON p.id = co.programme_id
          JOIN public.departments d ON d.id = p.department_id
          JOIN public.institutions i ON i.id = d.institution_id
          WHERE i.slug = 'lasu'
            AND d.slug = 'computer-science'
            AND p.programme_type = 'full_time'
        ) AS lasu_cs_ft_offerings,
        (
          SELECT count(*)::int
          FROM public.course_offerings co
          JOIN public.programmes p ON p.id = co.programme_id
          JOIN public.departments d ON d.id = p.department_id
          JOIN public.institutions i ON i.id = d.institution_id
          WHERE i.slug = 'lasu'
            AND d.slug = 'computer-science'
            AND p.programme_type = 'part_time'
        ) AS lasu_cs_pt_offerings,
        (
          SELECT coalesce(array_agg(DISTINCT co.academic_level ORDER BY co.academic_level), ARRAY[]::text[])
          FROM public.course_offerings co
          JOIN public.programmes p ON p.id = co.programme_id
          JOIN public.departments d ON d.id = p.department_id
          JOIN public.institutions i ON i.id = d.institution_id
        ) AS covered_levels,
        (
          SELECT coalesce(array_agg(DISTINCT co.semester::text ORDER BY co.semester::text), ARRAY[]::text[])
          FROM public.course_offerings co
          JOIN public.programmes p ON p.id = co.programme_id
          JOIN public.departments d ON d.id = p.department_id
          JOIN public.institutions i ON i.id = d.institution_id
        ) AS covered_semesters
    `);

    const summary = {
      targetProjectRef: ALLOWED_DEV_PROJECT_REF,
      readOnlyRole: roleRes.rows[0]?.role,
      counts: countsRes.rows[0],
      hierarchy: hierarchyRes.rows[0]
    };

    await client.query('ROLLBACK');
    const evaluation = evaluateCatalogSeedSummary(summary);
    console.log(JSON.stringify(summary, null, 2));
    console.log(evaluation.statusLine);
    return { summary, evaluation };
  } finally {
    await client.end().catch(() => undefined);
  }
}

module.exports = {
  ALLOWED_DEV_PROJECT_REF,
  FORBIDDEN_PROD_PROJECT_REF,
  REQUIRED_LEVELS,
  REQUIRED_SEMESTERS,
  sanitizeErrorMessage,
  resolveDatabaseConfig,
  evaluateCatalogSeedSummary,
  runVerification
};

if (require.main === module) {
  runVerification().catch((err) => {
    console.error(`Dev catalog seed check failed: ${sanitizeErrorMessage(err)}`);
    process.exit(1);
  });
}

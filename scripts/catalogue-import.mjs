#!/usr/bin/env node
/**
 * Controlled Curated Academic Catalogue Import CLI (Staging-Only Safeguarded).
 *
 * Usage:
 *   Dry-run validation & reconciliation report:
 *     node scripts/catalogue-import.mjs --file=data/catalog/lasu-computer-science.csv --dry-run --project-ref=lqxesyrmsezglgfmjjoi --confirm-staging-lqxesyrmsezglgfmjjoi
 *
 *   Apply validated import idempotently to staging:
 *     node scripts/catalogue-import.mjs --file=data/catalog/lasu-computer-science.csv --apply --project-ref=lqxesyrmsezglgfmjjoi --confirm-staging-lqxesyrmsezglgfmjjoi
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ALLOWED_STAGING_PROJECT_REF,
  REQUIRED_CONFIRM_FLAG,
  validateStagingFixtureExecution
} from './staging-fixtures-core.mjs';
import {
  parseCatalogueCsv,
  planOfferingReconciliation,
  slugifyCourseCode,
  validateCatalogueRecords
} from './catalogue-import-core.mjs';

function parseEnvFile(filePath) {
  if (!existsSync(filePath)) return {};
  const out = {};
  for (const line of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[trimmed.slice(0, eq).trim()] = val;
  }
  return out;
}

function parseArgs(argv) {
  let filePath = 'data/catalog/lasu-computer-science.csv';
  let apply = false;
  let projectRef = '';
  let confirmFlag = '';
  for (const arg of argv.slice(2)) {
    if (arg.startsWith('--file=')) filePath = arg.slice('--file='.length);
    else if (arg === '--apply') apply = true;
    else if (arg === '--dry-run') apply = false;
    else if (arg.startsWith('--project-ref=')) projectRef = arg.slice('--project-ref='.length);
    else if (arg === REQUIRED_CONFIRM_FLAG || arg.startsWith('--confirm-staging-')) {
      confirmFlag = arg;
    }
  }
  return { filePath, apply, projectRef, confirmFlag };
}

function resolveServiceRoleKeyFromCli(projectRef) {
  const isWin = process.platform === 'win32';
  const raw = execFileSync(
    isWin ? 'cmd.exe' : 'npx',
    isWin
      ? ['/c', 'npx.cmd', 'supabase', 'projects', 'api-keys', `--remote=${projectRef}`, '--output', 'json']
      : ['supabase', 'projects', 'api-keys', `--remote=${projectRef}`, '--output', 'json'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  const arrIdx = raw.indexOf('[');
  const parsed = JSON.parse(raw.slice(arrIdx));
  const entry = parsed.find((k) => k?.name === 'service_role' || k?.type === 'service_role');
  return entry?.api_key ?? entry?.key ?? '';
}

async function main() {
  const { filePath, apply, projectRef, confirmFlag } = parseArgs(process.argv);
  const absPath = resolve(process.cwd(), filePath);
  if (!existsSync(absPath)) {
    throw new Error(`Catalogue file not found: ${absPath}`);
  }

  const rawText = readFileSync(absPath, 'utf8');
  const rawRecords = absPath.toLowerCase().endsWith('.json')
    ? JSON.parse(rawText)
    : parseCatalogueCsv(rawText).records;
  const { valid, errors, duplicates } = validateCatalogueRecords(rawRecords);

  if (errors.length > 0) {
    console.error(JSON.stringify({ ok: false, stage: 'validation', errors, duplicates }, null, 2));
    process.exit(1);
  }

  const webEnv = parseEnvFile(resolve(process.cwd(), 'apps/web/.env.local'));
  const apiEnv = parseEnvFile(resolve(process.cwd(), 'apps/api/.env'));
  const supabaseUrl = (process.env.SUPABASE_URL || webEnv.VITE_SUPABASE_URL || '').trim();
  const databaseUrl = (process.env.DATABASE_URL || apiEnv.DATABASE_URL || '').trim();

  // Reuse staging-only fail-closed guard (refuses production ref across every input)
  const precheck = validateStagingFixtureExecution({
    command: 'seed',
    projectRef,
    confirmFlag,
    supabaseUrl,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || 'pending-cli-resolution',
    databaseUrl
  });
  if (!precheck.ok) {
    console.error(JSON.stringify(precheck, null, 2));
    process.exit(1);
  }

  const serviceRoleKey =
    (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim() ||
    resolveServiceRoleKeyFromCli(ALLOWED_STAGING_PROJECT_REF);

  const verified = validateStagingFixtureExecution({
    command: 'seed',
    projectRef,
    confirmFlag,
    supabaseUrl,
    serviceRoleKey,
    databaseUrl
  });
  if (!verified.ok) {
    console.error(JSON.stringify(verified, null, 2));
    process.exit(1);
  }

  async function req(path, init = {}) {
    const res = await fetch(`${verified.supabaseUrl}${path}`, {
      ...init,
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        'content-type': 'application/json',
        ...(init.headers ?? {})
      }
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text };
    }
    return { ok: res.ok, status: res.status, json };
  }

  const [instRes, deptRes, progRes, canonRes, offRes] = await Promise.all([
    req('/rest/v1/institutions?select=id,slug'),
    req('/rest/v1/departments?select=id,institution_id,slug,faculty'),
    req('/rest/v1/programmes?select=id,department_id,slug,programme_type'),
    req('/rest/v1/canonical_courses?select=id,code,title'),
    req(
      '/rest/v1/course_offerings?select=id,programme_id,canonical_course_id,slug,course_code,title,academic_level,semester,academic_session,units,verification_status'
    )
  ]);

  const instBySlug = new Map((instRes.json ?? []).map((i) => [i.slug, i]));
  const deptByKey = new Map((deptRes.json ?? []).map((d) => [`${d.institution_id}:${d.slug}`, d]));
  const progBySlug = new Map((progRes.json ?? []).map((p) => [p.slug, p]));
  const canonByCode = new Map((canonRes.json ?? []).map((c) => [c.code.toUpperCase(), c]));
  const existingOfferings = (offRes.json ?? []).map((o) => ({
    id: o.id,
    programmeId: o.programme_id,
    canonicalCourseId: o.canonical_course_id,
    slug: o.slug,
    courseCode: o.course_code,
    title: o.title,
    academicLevel: o.academic_level,
    semester: o.semester,
    academicSession: o.academic_session,
    units: o.units,
    verificationStatus: o.verification_status
  }));

  const stats = {
    mode: apply ? 'apply' : 'dry-run',
    projectRef: ALLOWED_STAGING_PROJECT_REF,
    inputRecords: valid.length,
    batchDuplicatesSkipped: duplicates.length,
    insertedCanonical: 0,
    insertedOfferings: 0,
    updatedOfferings: 0,
    reconciledProposals: 0,
    skippedDuplicates: 0,
    skippedProtectedOfficial: 0,
    changeSignalsRecorded: 0,
    historyRecorded: 0
  };

  for (const rec of valid) {
    let inst = instBySlug.get(rec.institutionSlug);
    if (!inst && apply) {
      const ins = await req('/rest/v1/institutions?on_conflict=slug', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({
          slug: rec.institutionSlug,
          name: rec.institutionName,
          short_name: rec.institutionShortName,
          is_pilot_active: rec.institutionSlug === 'lasu'
        })
      });
      inst = ins.json?.[0];
      if (inst) instBySlug.set(rec.institutionSlug, inst);
    }

    let dept = inst ? deptByKey.get(`${inst.id}:${rec.departmentSlug}`) : null;
    if (!dept && inst && apply) {
      const ins = await req('/rest/v1/departments?on_conflict=institution_id,slug', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({
          institution_id: inst.id,
          slug: rec.departmentSlug,
          name: rec.departmentName,
          faculty: rec.faculty
        })
      });
      dept = ins.json?.[0];
      if (dept) deptByKey.set(`${inst.id}:${rec.departmentSlug}`, dept);
    } else if (dept && rec.faculty && !dept.faculty && apply) {
      await req(`/rest/v1/departments?id=eq.${dept.id}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ faculty: rec.faculty })
      });
    }

    let prog = progBySlug.get(rec.programmeSlug);
    if (!prog && dept && apply) {
      const ins = await req('/rest/v1/programmes?on_conflict=slug', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({
          department_id: dept.id,
          slug: rec.programmeSlug,
          name: rec.programmeName,
          programme_type: rec.programmeType
        })
      });
      prog = ins.json?.[0];
      if (prog) progBySlug.set(rec.programmeSlug, prog);
    }

    const progOfferings = prog
      ? existingOfferings.filter((o) => o.programmeId === prog.id)
      : [];
    const plan = planOfferingReconciliation(rec, progOfferings);

    if (plan.action === 'skip_duplicate') {
      stats.skippedDuplicates += 1;
      continue;
    }
    if (plan.action === 'skip_protected_official') {
      stats.skippedProtectedOfficial += 1;
      stats.changeSignalsRecorded += plan.signals.length;
      continue;
    }

    if (!apply) {
      if (plan.action === 'reconcile_proposal') stats.reconciledProposals += 1;
      else if (plan.action === 'update_same_session') stats.updatedOfferings += 1;
      else stats.insertedOfferings += 1;
      stats.changeSignalsRecorded += plan.signals.length;
      continue;
    }

    let canonical = canonByCode.get(rec.canonicalCode);
    if (!canonical) {
      const insCanon = await req('/rest/v1/canonical_courses?on_conflict=code', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({ code: rec.canonicalCode, title: rec.title })
      });
      canonical = insCanon.json?.[0];
      if (canonical) {
        canonByCode.set(rec.canonicalCode, canonical);
        stats.insertedCanonical += 1;
      }
    }

    const canonicalId = plan.linkedCanonicalCourseId || canonical?.id;
    let offeringId = plan.targetOfferingId ?? null;

    if (plan.action === 'reconcile_proposal' || plan.action === 'update_same_session') {
      await req(`/rest/v1/course_offerings?id=eq.${offeringId}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          title: rec.title,
          academic_level: rec.academicLevel,
          semester: rec.semester,
          units: rec.units,
          verification_status: rec.verificationStatus,
          is_official_released: rec.verificationStatus === 'official',
          source_name: rec.sourceName,
          last_verified_at: rec.lastVerifiedAt ? new Date(rec.lastVerifiedAt).toISOString() : new Date().toISOString()
        })
      });
      if (plan.action === 'reconcile_proposal') stats.reconciledProposals += 1;
      else stats.updatedOfferings += 1;
    } else if (prog && canonicalId) {
      let candidateSlug = slugifyCourseCode(rec.courseCode);
      if (progOfferings.some((o) => o.slug === candidateSlug)) {
        candidateSlug = slugifyCourseCode(rec.courseCode, rec.academicSession);
      }
      const insOff = await req('/rest/v1/course_offerings', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          programme_id: prog.id,
          canonical_course_id: canonicalId,
          slug: candidateSlug,
          course_code: rec.courseCode,
          title: rec.title,
          academic_level: rec.academicLevel,
          semester: rec.semester,
          academic_session: rec.academicSession,
          units: rec.units,
          is_suggested_week_one: true,
          is_official_released: rec.verificationStatus === 'official',
          verification_status: rec.verificationStatus,
          source_name: rec.sourceName,
          last_verified_at: rec.lastVerifiedAt ? new Date(rec.lastVerifiedAt).toISOString() : new Date().toISOString(),
          is_active: true
        })
      });
      offeringId = insOff.json?.[0]?.id ?? null;
      if (offeringId) {
        stats.insertedOfferings += 1;
        existingOfferings.push({
          id: offeringId,
          programmeId: prog.id,
          canonicalCourseId: canonicalId,
          slug: candidateSlug,
          courseCode: rec.courseCode,
          title: rec.title,
          academicLevel: rec.academicLevel,
          semester: rec.semester,
          academicSession: rec.academicSession,
          units: rec.units,
          verificationStatus: rec.verificationStatus
        });
      }
    }

    if (prog && canonicalId) {
      const hist = await req(
        '/rest/v1/course_offering_history?on_conflict=programme_id,academic_session,course_code,semester',
        {
          method: 'POST',
          headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
          body: JSON.stringify({
            canonical_course_id: canonicalId,
            programme_id: prog.id,
            course_offering_id: offeringId,
            academic_session: rec.academicSession,
            course_code: rec.courseCode,
            title: rec.title,
            academic_level: rec.academicLevel,
            semester: rec.semester,
            units: rec.units,
            verification_status: rec.verificationStatus,
            source_name: rec.sourceName
          })
        }
      );
      if (hist.ok) stats.historyRecorded += 1;
    }

    for (const sig of plan.signals) {
      if (!prog) continue;
      const sigRes = await req('/rest/v1/course_change_signals', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          canonical_course_id: canonicalId,
          course_offering_id: offeringId,
          related_offering_id: sig.relatedOfferingId,
          programme_id: prog.id,
          academic_session: rec.academicSession,
          signal_type: sig.signalType,
          evidence_summary: { reason: sig.reason, sourceName: rec.sourceName }
        })
      });
      if (sigRes.ok) stats.changeSignalsRecorded += 1;
    }
  }

  console.log(JSON.stringify({ ok: true, ...stats }, null, 2));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

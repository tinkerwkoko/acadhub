#!/usr/bin/env node
/**
 * Explicit staging-only fixture seeding, verification & cleanup CLI for AcadHub.
 *
 * Usage:
 *   Seed staging fixtures (idempotent):
 *     node scripts/staging-fixtures.mjs seed --project-ref=lqxesyrmsezglgfmjjoi --confirm-staging-lqxesyrmsezglgfmjjoi
 *
 *   Verify seeded staging fixtures & matching scenarios (read-only):
 *     node scripts/staging-fixtures.mjs verify --project-ref=lqxesyrmsezglgfmjjoi --confirm-staging-lqxesyrmsezglgfmjjoi
 *
 *   Remove ONLY fixture-owned records (preserves all genuine student accounts & data):
 *     node scripts/staging-fixtures.mjs cleanup --project-ref=lqxesyrmsezglgfmjjoi --confirm-staging-lqxesyrmsezglgfmjjoi
 *
 * Credentials:
 * - Reads SUPABASE_URL from env (or apps/web/.env.local VITE_SUPABASE_URL).
 * - Reads SUPABASE_SERVICE_ROLE_KEY from env, or resolves it in memory via authenticated
 *   `supabase projects api-keys --remote=lqxesyrmsezglgfmjjoi` (never printed or saved).
 * - Optional STAGING_FIXTURE_PASSWORD (min 12 chars): if set in your local shell during `seed`,
 *   assigns that password to fixture accounts for interactive staging login; never printed or stored.
 */

import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ALLOWED_STAGING_PROJECT_REF,
  FIXTURE_CATALOG,
  FIXTURE_MARKER,
  FIXTURE_MATCH_REQUESTS,
  FIXTURE_PODS,
  FIXTURE_QUIZZES,
  FIXTURE_STUDENTS,
  FIXTURE_USER_BLOCKS,
  isFixtureOwnedUser,
  REQUIRED_CONFIRM_FLAG,
  validateStagingFixtureExecution
} from './staging-fixtures-core.mjs';

function parseEnvFile(filePath) {
  if (!existsSync(filePath)) return {};
  const out = {};
  for (const line of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function parseCliArgs(argv) {
  const command = argv[2] ?? '';
  let projectRef = '';
  let confirmFlag = '';

  for (const arg of argv.slice(3)) {
    if (arg.startsWith('--project-ref=')) {
      projectRef = arg.slice('--project-ref='.length);
    } else if (arg === REQUIRED_CONFIRM_FLAG || arg.startsWith('--confirm-staging-')) {
      confirmFlag = arg;
    }
  }

  return { command, projectRef, confirmFlag };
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
  const objIdx = raw.indexOf('{');
  const start = arrIdx >= 0 && (objIdx === -1 || arrIdx < objIdx) ? arrIdx : objIdx;
  const parsed = JSON.parse(start >= 0 ? raw.slice(start) : raw);
  const list = Array.isArray(parsed) ? parsed : parsed.api_keys ?? parsed.keys ?? [];
  const entry = list.find(
    (k) => k?.name === 'service_role' || k?.type === 'service_role' || k?.id === 'service_role'
  );
  return entry?.api_key ?? entry?.key ?? '';
}

function createAdminClient(supabaseUrl, serviceRoleKey) {
  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    'content-type': 'application/json'
  };

  async function req(path, init = {}) {
    const res = await fetch(`${supabaseUrl}${path}`, {
      ...init,
      headers: { ...headers, ...(init.headers ?? {}) }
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

  async function listAllUsers() {
    const users = [];
    for (let page = 1; page <= 20; page++) {
      const res = await req(`/auth/v1/admin/users?page=${page}&per_page=200`);
      if (!res.ok) throw new Error(`Failed to list auth users (HTTP ${res.status})`);
      const batch = res.json?.users ?? [];
      users.push(...batch);
      if (batch.length < 200) break;
    }
    return users;
  }

  return { req, listAllUsers };
}

async function upsertFixtureCatalog(client) {
  const canonicalRes = await client.req('/rest/v1/canonical_courses?select=id,code');
  if (!canonicalRes.ok) {
    throw new Error(`Failed loading canonical_courses (HTTP ${canonicalRes.status})`);
  }
  const canonicalByCode = new Map((canonicalRes.json ?? []).map((c) => [c.code, c.id]));

  const instRes = await client.req('/rest/v1/institutions?select=id,slug');
  if (!instRes.ok) {
    throw new Error(`Failed loading institutions (HTTP ${instRes.status})`);
  }
  const institutionBySlug = new Map((instRes.json ?? []).map((i) => [i.slug, i]));
  if (!institutionBySlug.has('lasu')) {
    throw new Error(
      'Required LASU catalog record is missing. Apply supabase/seed.sql to staging first.'
    );
  }

  let institutionsUpserted = 0;
  for (const inst of FIXTURE_CATALOG.institutions) {
    const res = await client.req('/rest/v1/institutions?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        id: inst.id,
        slug: inst.slug,
        name: inst.name,
        short_name: inst.shortName,
        is_pilot_active: inst.isPilotActive
      })
    });
    if (!res.ok) {
      throw new Error(`Failed upserting fixture institution ${inst.slug} (HTTP ${res.status})`);
    }
    institutionBySlug.set(inst.slug, { id: inst.id, slug: inst.slug });
    institutionsUpserted += 1;
  }

  let departmentsUpserted = 0;
  for (const dept of FIXTURE_CATALOG.departments) {
    const inst = institutionBySlug.get(dept.institutionSlug);
    if (!inst) {
      throw new Error(`Missing institution "${dept.institutionSlug}" for fixture department ${dept.slug}`);
    }
    const res = await client.req('/rest/v1/departments?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        id: dept.id,
        institution_id: inst.id,
        slug: dept.slug,
        name: dept.name
      })
    });
    if (!res.ok) {
      throw new Error(`Failed upserting fixture department ${dept.slug} (HTTP ${res.status})`);
    }
    departmentsUpserted += 1;
  }

  const allDeptsRes = await client.req('/rest/v1/departments?select=id,institution_id,slug');
  const departmentBySlug = new Map((allDeptsRes.json ?? []).map((d) => [d.slug, d]));

  let programmesUpserted = 0;
  for (const prog of FIXTURE_CATALOG.programmes) {
    const dept = departmentBySlug.get(prog.departmentSlug);
    if (!dept) {
      throw new Error(`Missing department "${prog.departmentSlug}" for fixture programme ${prog.slug}`);
    }
    const res = await client.req('/rest/v1/programmes?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        id: prog.id,
        department_id: dept.id,
        slug: prog.slug,
        name: prog.name,
        programme_type: prog.programmeType
      })
    });
    if (!res.ok) {
      throw new Error(`Failed upserting fixture programme ${prog.slug} (HTTP ${res.status})`);
    }
    programmesUpserted += 1;
  }

  const allProgsRes = await client.req('/rest/v1/programmes?select=id,department_id,programme_type,slug');
  const programmeBySlug = new Map((allProgsRes.json ?? []).map((p) => [p.slug, p]));

  let offeringsUpserted = 0;
  for (const off of FIXTURE_CATALOG.courseOfferings) {
    const prog = programmeBySlug.get(off.programmeSlug);
    const canonicalId = canonicalByCode.get(off.canonicalCourseCode);
    if (!prog || !canonicalId) {
      throw new Error(
        `Missing programme (${off.programmeSlug}) or canonical course (${off.canonicalCourseCode}) for fixture offering ${off.slug}`
      );
    }
    const res = await client.req('/rest/v1/course_offerings?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        id: off.id,
        programme_id: prog.id,
        canonical_course_id: canonicalId,
        slug: off.slug,
        course_code: off.courseCode,
        title: off.title,
        academic_level: off.academicLevel,
        semester: off.semester,
        units: off.units,
        is_suggested_week_one: true,
        is_official_released: true
      })
    });
    if (!res.ok) {
      throw new Error(`Failed upserting fixture course offering ${off.slug} (HTTP ${res.status})`);
    }
    offeringsUpserted += 1;
  }

  return {
    institutionsUpserted,
    departmentsUpserted,
    programmesUpserted,
    offeringsUpserted
  };
}

async function runSeed(client) {
  // 1. Ensure fixture-namespaced cross-department/cross-institution catalog extensions exist
  const fixtureCatalogSummary = await upsertFixtureCatalog(client);

  // 2. Resolve full staging catalog (existing LASU CS pilot + fixture-scoped extensions)
  const [instRes, deptRes, progRes, offRes] = await Promise.all([
    client.req('/rest/v1/institutions?select=id,slug'),
    client.req('/rest/v1/departments?select=id,institution_id,slug'),
    client.req('/rest/v1/programmes?select=id,department_id,programme_type,slug'),
    client.req('/rest/v1/course_offerings?select=id,programme_id,slug,course_code,academic_level,semester')
  ]);

  const institutionBySlug = new Map((instRes.json ?? []).map((i) => [i.slug, i]));
  const departmentByKey = new Map(
    (deptRes.json ?? []).map((d) => [`${d.institution_id}:${d.slug}`, d])
  );
  const programmeBySlug = new Map((progRes.json ?? []).map((p) => [p.slug, p]));
  const offeringBySlug = new Map((offRes.json ?? []).map((o) => [o.slug, o]));

  if (!institutionBySlug.has('lasu') || !programmeBySlug.has('lasu-cs-full-time')) {
    throw new Error(
      'Required LASU Computer Science catalog records are missing. Apply supabase/seed.sql to staging first.'
    );
  }

  // Optional caller-supplied password for interactive staging sign-in (never logged or stored)
  const suppliedPassword = (process.env.STAGING_FIXTURE_PASSWORD || '').trim();
  if (suppliedPassword && suppliedPassword.length < 12) {
    throw new Error('STAGING_FIXTURE_PASSWORD must be at least 12 characters when provided.');
  }

  // 3. Ensure synthetic fixture auth users exist (idempotent by fixture email + marker)
  const existingUsers = await client.listAllUsers();
  const existingByEmail = new Map(
    existingUsers
      .filter((u) => typeof u.email === 'string')
      .map((u) => [u.email.toLowerCase(), u])
  );

  const userIdByKey = new Map();
  let usersCreated = 0;
  let usersReused = 0;
  let passwordsUpdated = 0;

  for (const student of FIXTURE_STUDENTS) {
    const emailLower = student.email.toLowerCase();
    const existing = existingByEmail.get(emailLower);

    if (existing) {
      if (!isFixtureOwnedUser(existing)) {
        throw new Error(`Refusing to modify non-fixture account with email ${student.email}`);
      }
      if (suppliedPassword) {
        const upd = await client.req(`/auth/v1/admin/users/${existing.id}`, {
          method: 'PUT',
          body: JSON.stringify({ password: suppliedPassword, email_confirm: true })
        });
        if (!upd.ok) {
          throw new Error(`Failed updating password for fixture user ${student.key} (HTTP ${upd.status})`);
        }
        passwordsUpdated += 1;
      }
      userIdByKey.set(student.key, existing.id);
      usersReused += 1;
    } else {
      const password = suppliedPassword || `Fixt!${randomBytes(18).toString('base64url')}9z`;
      const created = await client.req('/auth/v1/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          email: student.email,
          password,
          email_confirm: true,
          app_metadata: { fixture_marker: FIXTURE_MARKER },
          user_metadata: {
            full_name: student.fullName,
            fixture_marker: FIXTURE_MARKER
          }
        })
      });
      if (!created.ok || !created.json?.id) {
        throw new Error(`Failed creating fixture user ${student.key} (HTTP ${created.status})`);
      }
      userIdByKey.set(student.key, created.json.id);
      usersCreated += 1;
    }
  }

  // 4. Upsert synthetic profiles & student_courses enrollments
  let enrollmentsUpserted = 0;
  for (const student of FIXTURE_STUDENTS) {
    const userId = userIdByKey.get(student.key);
    const inst = institutionBySlug.get(student.institutionSlug);
    const dept = inst ? departmentByKey.get(`${inst.id}:${student.departmentSlug}`) : null;
    const prog = programmeBySlug.get(student.programmeSlug);

    if (!inst || !dept || !prog || prog.department_id !== dept.id) {
      throw new Error(
        `Invalid academic catalog hierarchy for fixture student ${student.key} (${student.institutionSlug}/${student.departmentSlug}/${student.programmeSlug})`
      );
    }

    const patchProfile = await client.req(`/rest/v1/profiles?id=eq.${userId}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        full_name: student.fullName,
        institution_id: inst.id,
        department_id: dept.id,
        programme_id: prog.id,
        academic_level: student.academicLevel,
        active_semester: student.activeSemester,
        study_style: student.studyStyle,
        preferred_slot: student.preferredSlot,
        opt_in_matching: student.optInMatching,
        contact_handle: student.contactHandle ?? null,
        study_tier: student.studyTier,
        onboarding_completed_steps: student.onboardingCompletedSteps ?? 6,
        onboarding_total_steps: 6,
        quiet_hours_start: student.quietHoursStart ?? '22:00',
        quiet_hours_end: student.quietHoursEnd ?? '06:00'
      })
    });
    if (!patchProfile.ok) {
      throw new Error(`Failed updating fixture profile ${student.key} (HTTP ${patchProfile.status})`);
    }

    const enrollmentRows = student.courseSlugs
      .map((slug) => offeringBySlug.get(slug))
      .filter(Boolean)
      .map((off) => ({ user_id: userId, course_offering_id: off.id }));

    if (enrollmentRows.length !== student.courseSlugs.length) {
      throw new Error(`One or more courseSlugs could not be resolved for fixture student ${student.key}`);
    }

    if (enrollmentRows.length > 0) {
      const enrollRes = await client.req(
        '/rest/v1/student_courses?on_conflict=user_id,course_offering_id',
        {
          method: 'POST',
          headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
          body: JSON.stringify(enrollmentRows)
        }
      );
      if (!enrollRes.ok) {
        throw new Error(`Failed upserting enrollments for ${student.key} (HTTP ${enrollRes.status})`);
      }
      enrollmentsUpserted += enrollmentRows.length;
    } else {
      // Ensure explicitly empty-enrollment fixture profiles (e.g. incomplete onboarding) stay empty
      const delRes = await client.req(`/rest/v1/student_courses?user_id=eq.${userId}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' }
      });
      if (!delRes.ok) {
        throw new Error(`Failed clearing enrollments for ${student.key} (HTTP ${delRes.status})`);
      }
    }
  }

  // 5. Upsert fixture Course Pods, members, pod chat threads, and synthetic messages
  let podsUpserted = 0;
  let podMembersUpserted = 0;
  let podMembersSkippedCapacity = 0;
  let podMessagesUpserted = 0;

  for (const pod of FIXTURE_PODS) {
    const offering = offeringBySlug.get(pod.courseSlug);
    const leaderId = userIdByKey.get(pod.leaderKey);
    if (!offering || !leaderId) {
      throw new Error(
        `Missing offering (${pod.courseSlug}) or leader (${pod.leaderKey}) for fixture pod ${pod.name}`
      );
    }

    const upsertPod = await client.req('/rest/v1/course_pods?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        id: pod.id,
        course_offering_id: offering.id,
        name: pod.name,
        agenda: pod.agenda,
        check_in_slot: pod.checkInSlot,
        join_policy: pod.joinPolicy,
        max_members: pod.maxMembers,
        created_by: leaderId,
        status: pod.status
      })
    });
    if (!upsertPod.ok) {
      throw new Error(
        `Failed upserting fixture pod "${pod.name}" (HTTP ${upsertPod.status}: ${JSON.stringify(upsertPod.json)})`
      );
    }
    podsUpserted += 1;

    const memberRows = [
      { pod_id: pod.id, user_id: leaderId, role: 'leader' },
      ...pod.memberKeys.map((k) => ({ pod_id: pod.id, user_id: userIdByKey.get(k), role: 'member' }))
    ];

    // Respect live pod capacity so re-running seed never fails or evicts real staging
    // acceptance accounts that joined a fixture pod.
    const existingMemRes = await client.req(
      `/rest/v1/course_pod_members?pod_id=eq.${pod.id}&select=user_id`
    );
    const existingMemberIds = new Set((existingMemRes.json ?? []).map((r) => r.user_id));

    for (const row of memberRows) {
      if (existingMemberIds.has(row.user_id)) continue;
      if (existingMemberIds.size >= pod.maxMembers) {
        podMembersSkippedCapacity += 1;
        continue;
      }
      const insMem = await client.req('/rest/v1/course_pod_members', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(row)
      });
      if (!insMem.ok) {
        throw new Error(
          `Failed adding fixture member to "${pod.name}" (HTTP ${insMem.status}: ${JSON.stringify(insMem.json)})`
        );
      }
      existingMemberIds.add(row.user_id);
      podMembersUpserted += 1;
    }

    // Representative pod chat thread & messages
    const upsertThread = await client.req('/rest/v1/chat_threads?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify({
        id: pod.threadId,
        kind: 'pod',
        pod_id: pod.id
      })
    });
    if (!upsertThread.ok) {
      throw new Error(`Failed upserting chat thread for pod "${pod.name}" (HTTP ${upsertThread.status})`);
    }

    for (const msg of pod.messages ?? []) {
      const senderId = userIdByKey.get(msg.senderKey);
      const upsertMsg = await client.req('/rest/v1/chat_messages?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
        body: JSON.stringify({
          id: msg.id,
          thread_id: pod.threadId,
          sender_id: senderId,
          kind: 'text',
          body: msg.body
        })
      });
      if (!upsertMsg.ok) {
        throw new Error(`Failed upserting chat message ${msg.id} (HTTP ${upsertMsg.status})`);
      }
      podMessagesUpserted += 1;
    }
  }

  // 6. Upsert Partner Matching requests, blocks, and accepted partner_dm thread/messages
  let matchRequestsUpserted = 0;
  let dmMessagesUpserted = 0;

  for (const reqItem of FIXTURE_MATCH_REQUESTS) {
    const requesterId = userIdByKey.get(reqItem.requesterKey);
    const recipientId = userIdByKey.get(reqItem.recipientKey);
    const offering = offeringBySlug.get(reqItem.courseSlug);

    const payload = {
      id: reqItem.id,
      requester_id: requesterId,
      recipient_id: recipientId,
      course_offering_id: offering?.id ?? null,
      intro_note: reqItem.introNote,
      status: reqItem.status
    };
    if (typeof reqItem.expiredDaysAgo === 'number' && reqItem.expiredDaysAgo > 0) {
      payload.expires_at = new Date(
        Date.now() - reqItem.expiredDaysAgo * 24 * 60 * 60 * 1000
      ).toISOString();
    }

    const upsertReq = await client.req('/rest/v1/partner_match_requests?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(payload)
    });
    if (!upsertReq.ok) {
      throw new Error(`Failed upserting match request ${reqItem.id} (HTTP ${upsertReq.status})`);
    }
    matchRequestsUpserted += 1;

    if (reqItem.dmThreadId) {
      const upsertDm = await client.req('/rest/v1/chat_threads?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
        body: JSON.stringify({
          id: reqItem.dmThreadId,
          kind: 'partner_dm',
          match_request_id: reqItem.id
        })
      });
      if (!upsertDm.ok) {
        throw new Error(`Failed upserting partner DM thread ${reqItem.dmThreadId} (HTTP ${upsertDm.status})`);
      }

      for (const msg of reqItem.messages ?? []) {
        const upsertDmMsg = await client.req('/rest/v1/chat_messages?on_conflict=id', {
          method: 'POST',
          headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
          body: JSON.stringify({
            id: msg.id,
            thread_id: reqItem.dmThreadId,
            sender_id: userIdByKey.get(msg.senderKey),
            kind: 'text',
            body: msg.body
          })
        });
        if (!upsertDmMsg.ok) {
          throw new Error(`Failed upserting partner DM message ${msg.id} (HTTP ${upsertDmMsg.status})`);
        }
        dmMessagesUpserted += 1;
      }
    }
  }

  let blocksUpserted = 0;
  for (const blk of FIXTURE_USER_BLOCKS) {
    const upsertBlk = await client.req('/rest/v1/user_blocks?on_conflict=blocker_id,blocked_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify({
        blocker_id: userIdByKey.get(blk.blockerKey),
        blocked_id: userIdByKey.get(blk.blockedKey)
      })
    });
    if (!upsertBlk.ok) {
      throw new Error(`Failed upserting fixture user block (HTTP ${upsertBlk.status})`);
    }
    blocksUpserted += 1;
  }

  // 7. Sync course_offering_confirmations for fixture students (idempotent)
  let confirmationsUpserted = 0;
  for (const student of FIXTURE_STUDENTS) {
    const uid = userIdByKey.get(student.key);
    if (!uid) continue;
    for (const slug of student.courseSlugs) {
      const off = offeringBySlug.get(slug);
      if (!off) continue;
      const confRes = await client.req(
        '/rest/v1/course_offering_confirmations?on_conflict=course_offering_id,user_id,academic_session',
        {
          method: 'POST',
          headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
          body: JSON.stringify({
            course_offering_id: off.id,
            user_id: uid,
            academic_session: '2025/2026'
          })
        }
      );
      if (confRes.ok) {
        confirmationsUpserted += 1;
      }
    }
  }

  // 8. Upsert staging-only Practice Quizzes & MCQ questions (source_tag = 'staging_fixture')
  const canonicalCoursesRes = await client.req('/rest/v1/canonical_courses?select=id,code');
  const canonicalByCode = new Map((canonicalCoursesRes.json ?? []).map((c) => [c.code, c.id]));
  const topicsRes = await client.req('/rest/v1/course_topics?select=id,canonical_course_id,sort_order');
  const topicByCourseAndOrder = new Map(
    (topicsRes.json ?? []).map((t) => [`${t.canonical_course_id}:${t.sort_order}`, t.id])
  );

  let quizzesUpserted = 0;
  let quizQuestionsUpserted = 0;
  for (const quiz of FIXTURE_QUIZZES) {
    const canonicalId = canonicalByCode.get(quiz.canonicalCourseCode);
    if (!canonicalId) continue;
    const topicId =
      quiz.topicSortOrder != null
        ? (topicByCourseAndOrder.get(`${canonicalId}:${quiz.topicSortOrder}`) ?? null)
        : null;

    const upsertQuiz = await client.req('/rest/v1/practice_quizzes?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        id: quiz.id,
        canonical_course_id: canonicalId,
        topic_id: topicId,
        title: quiz.title,
        instructions: quiz.instructions,
        academic_session: '2025/2026',
        source_tag: quiz.sourceTag,
        is_published: true
      })
    });
    if (!upsertQuiz.ok) {
      throw new Error(`Failed upserting fixture quiz ${quiz.id} (HTTP ${upsertQuiz.status})`);
    }
    quizzesUpserted += 1;

    for (const q of quiz.questions) {
      const upsertQ = await client.req('/rest/v1/shared_quiz_questions?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({
          id: q.id,
          quiz_id: quiz.id,
          canonical_course_id: canonicalId,
          topic_id: topicId,
          sort_order: q.sortOrder,
          question_type: 'mcq',
          source_category: 'curriculum',
          prompt: q.prompt,
          options: q.options,
          correct_index: q.correctIndex,
          explanation: q.explanation,
          source_tag: quiz.sourceTag,
          is_hidden: false
        })
      });
      if (!upsertQ.ok) {
        throw new Error(`Failed upserting fixture quiz question ${q.id} (HTTP ${upsertQ.status})`);
      }
      quizQuestionsUpserted += 1;
    }
  }

  return {
    action: 'seed',
    projectRef: ALLOWED_STAGING_PROJECT_REF,
    marker: FIXTURE_MARKER,
    fixtureCatalog: fixtureCatalogSummary,
    totalFixtureStudents: FIXTURE_STUDENTS.length,
    usersCreated,
    usersReused,
    passwordsUpdated,
    enrollmentsUpserted,
    confirmationsUpserted,
    podsUpserted,
    podMembersAdded: podMembersUpserted,
    podMembersSkippedCapacity,
    podMessagesEnsured: podMessagesUpserted,
    matchRequestsUpserted,
    dmMessagesEnsured: dmMessagesUpserted,
    blocksUpserted,
    quizzesUpserted,
    quizQuestionsUpserted
  };
}

async function runVerify(client) {
  const [allUsers, profilesRes, enrollmentsRes, instRes, deptRes, progRes, reqRes, blockRes] =
    await Promise.all([
      client.listAllUsers(),
      client.req(
        '/rest/v1/profiles?select=id,full_name,institution_id,department_id,programme_id,academic_level,active_semester,study_style,preferred_slot,opt_in_matching,study_tier,onboarding_completed_steps'
      ),
      client.req('/rest/v1/student_courses?select=user_id,course_offering_id'),
      client.req('/rest/v1/institutions?select=id,slug,is_pilot_active'),
      client.req('/rest/v1/departments?select=id,institution_id,slug'),
      client.req('/rest/v1/programmes?select=id,department_id,slug,programme_type'),
      client.req('/rest/v1/partner_match_requests?select=id,requester_id,recipient_id,status'),
      client.req('/rest/v1/user_blocks?select=blocker_id,blocked_id')
    ]);

  const fixtureUsers = allUsers.filter(isFixtureOwnedUser);
  const nonFixtureUsers = allUsers.filter((u) => !isFixtureOwnedUser(u));
  const fixtureIdSet = new Set(fixtureUsers.map((u) => u.id));
  const fixtureProfiles = (profilesRes.json ?? []).filter((p) => fixtureIdSet.has(p.id));
  const instById = new Map((instRes.json ?? []).map((i) => [i.id, i]));
  const deptById = new Map((deptRes.json ?? []).map((d) => [d.id, d]));
  const progById = new Map((progRes.json ?? []).map((p) => [p.id, p]));

  const courseCountByUser = new Map();
  for (const row of enrollmentsRes.json ?? []) {
    if (!fixtureIdSet.has(row.user_id)) continue;
    courseCountByUser.set(row.user_id, (courseCountByUser.get(row.user_id) ?? 0) + 1);
  }

  const byCohort = {};
  for (const p of fixtureProfiles) {
    const instSlug = instById.get(p.institution_id)?.slug ?? 'none';
    const deptSlug = deptById.get(p.department_id)?.slug ?? 'none';
    const progType = progById.get(p.programme_id)?.programme_type ?? 'none';
    const key = `${instSlug} / ${deptSlug} / ${progType} / ${p.academic_level ?? 'none'}`;
    byCohort[key] = (byCohort[key] ?? 0) + 1;
  }

  const optedInCount = fixtureProfiles.filter((p) => p.opt_in_matching).length;
  const optedOutCount = fixtureProfiles.filter((p) => !p.opt_in_matching).length;
  const incompleteOnboardingCount = fixtureProfiles.filter(
    (p) => (p.onboarding_completed_steps ?? 0) < 6
  ).length;
  const pilotInstitutions = (instRes.json ?? [])
    .filter((i) => i.is_pilot_active)
    .map((i) => i.slug);

  const fixtureMatchReqs = (reqRes.json ?? []).filter(
    (r) => fixtureIdSet.has(r.requester_id) && fixtureIdSet.has(r.recipient_id)
  );
  const fixtureBlocks = (blockRes.json ?? []).filter(
    (b) => fixtureIdSet.has(b.blocker_id) && fixtureIdSet.has(b.blocked_id)
  );

  return {
    action: 'verify',
    projectRef: ALLOWED_STAGING_PROJECT_REF,
    expectedFixtureStudents: FIXTURE_STUDENTS.length,
    actualFixtureAuthUsers: fixtureUsers.length,
    actualFixtureProfiles: fixtureProfiles.length,
    nonFixtureUsersPreserved: nonFixtureUsers.length,
    pilotActiveInstitutions: pilotInstitutions,
    optedInFixtureStudents: optedInCount,
    optedOutFixtureStudents: optedOutCount,
    incompleteOnboardingFixtureStudents: incompleteOnboardingCount,
    enrolledFixtureCoursesTotal: Array.from(courseCountByUser.values()).reduce((a, b) => a + b, 0),
    cohortBreakdown: byCohort,
    fixtureMatchRequestsByStatus: fixtureMatchReqs.reduce((acc, r) => {
      acc[r.status] = (acc[r.status] ?? 0) + 1;
      return acc;
    }, {}),
    fixtureBlocksCount: fixtureBlocks.length
  };
}

async function runCleanup(client) {
  const allUsers = await client.listAllUsers();
  const fixtureUsers = allUsers.filter(isFixtureOwnedUser);
  const fixtureUserIds = fixtureUsers.map((u) => u.id);

  const fixturePodIds = FIXTURE_PODS.map((p) => p.id);
  const fixtureThreadIds = [
    ...FIXTURE_PODS.map((p) => p.threadId),
    ...FIXTURE_MATCH_REQUESTS.filter((r) => r.dmThreadId).map((r) => r.dmThreadId)
  ];
  const fixtureMatchRequestIds = FIXTURE_MATCH_REQUESTS.map((r) => r.id);

  const inFilter = (ids) => `in.(${ids.join(',')})`;

  // 1. Delete strictly fixture-owned messaging, matching, pod, and enrollment records
  if (fixtureThreadIds.length > 0) {
    await client.req(`/rest/v1/chat_messages?thread_id=${inFilter(fixtureThreadIds)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
    await client.req(`/rest/v1/chat_threads?id=${inFilter(fixtureThreadIds)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
  }

  if (fixtureMatchRequestIds.length > 0) {
    await client.req(`/rest/v1/partner_match_requests?id=${inFilter(fixtureMatchRequestIds)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
  }

  if (fixturePodIds.length > 0) {
    await client.req(`/rest/v1/course_pod_members?pod_id=${inFilter(fixturePodIds)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
    await client.req(`/rest/v1/course_pods?id=${inFilter(fixturePodIds)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
  }

  if (fixtureUserIds.length > 0) {
    const uidFilter = inFilter(fixtureUserIds);
    await client.req(`/rest/v1/partner_match_requests?requester_id=${uidFilter}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
    await client.req(`/rest/v1/partner_match_requests?recipient_id=${uidFilter}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
    await client.req(`/rest/v1/user_blocks?blocker_id=${uidFilter}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
    await client.req(`/rest/v1/user_blocks?blocked_id=${uidFilter}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
    await client.req(`/rest/v1/student_courses?user_id=${uidFilter}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
    await client.req(`/rest/v1/course_offering_confirmations?user_id=${uidFilter}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
  }

  // Delete strictly staging-fixture quizzes and questions (cascades to fixture quiz attempts)
  const fixtureQuizIds = FIXTURE_QUIZZES.map((q) => q.id);
  const fixtureQuestionIds = FIXTURE_QUIZZES.flatMap((q) => q.questions.map((item) => item.id));
  if (fixtureQuestionIds.length > 0) {
    await client.req(
      `/rest/v1/shared_quiz_questions?id=${inFilter(fixtureQuestionIds)}&source_tag=eq.staging_fixture`,
      {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' }
      }
    );
  }
  if (fixtureQuizIds.length > 0) {
    await client.req(
      `/rest/v1/practice_quizzes?id=${inFilter(fixtureQuizIds)}&source_tag=eq.staging_fixture`,
      {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' }
      }
    );
  }

  // 2. Delete fixture auth users (cascades to public.profiles)
  let fixtureUsersDeleted = 0;
  for (const user of fixtureUsers) {
    const del = await client.req(`/auth/v1/admin/users/${user.id}`, { method: 'DELETE' });
    if (del.ok) {
      fixtureUsersDeleted += 1;
    }
  }

  // 3. Delete strictly fixture-namespaced catalog extensions in reverse FK order
  const fixtureOfferingIds = FIXTURE_CATALOG.courseOfferings.map((o) => o.id);
  const fixtureProgrammeIds = FIXTURE_CATALOG.programmes.map((p) => p.id);
  const fixtureDepartmentIds = FIXTURE_CATALOG.departments.map((d) => d.id);
  const fixtureInstitutionIds = FIXTURE_CATALOG.institutions.map((i) => i.id);

  if (fixtureOfferingIds.length > 0) {
    await client.req(`/rest/v1/course_offerings?id=${inFilter(fixtureOfferingIds)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
  }
  if (fixtureProgrammeIds.length > 0) {
    await client.req(`/rest/v1/programmes?id=${inFilter(fixtureProgrammeIds)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
  }
  if (fixtureDepartmentIds.length > 0) {
    await client.req(`/rest/v1/departments?id=${inFilter(fixtureDepartmentIds)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
  }
  if (fixtureInstitutionIds.length > 0) {
    await client.req(`/rest/v1/institutions?id=${inFilter(fixtureInstitutionIds)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
  }

  return {
    action: 'cleanup',
    projectRef: ALLOWED_STAGING_PROJECT_REF,
    marker: FIXTURE_MARKER,
    fixtureUsersFound: fixtureUsers.length,
    fixtureUsersDeleted,
    fixturePodIdsTargeted: fixturePodIds.length,
    fixtureMatchRequestIdsTargeted: fixtureMatchRequestIds.length,
    fixtureCatalogRemoved: {
      offerings: fixtureOfferingIds.length,
      programmes: fixtureProgrammeIds.length,
      departments: fixtureDepartmentIds.length,
      institutions: fixtureInstitutionIds.length
    }
  };
}

async function main() {
  const { command, projectRef, confirmFlag } = parseCliArgs(process.argv);
  const webEnv = parseEnvFile(resolve(process.cwd(), 'apps/web/.env.local'));
  const apiEnv = parseEnvFile(resolve(process.cwd(), 'apps/api/.env'));

  const supabaseUrl = (process.env.SUPABASE_URL || webEnv.VITE_SUPABASE_URL || '').trim();
  const databaseUrl = (process.env.DATABASE_URL || apiEnv.DATABASE_URL || '').trim();

  // Fail closed BEFORE resolving any service-role credential if production ref or bad flags passed
  const precheck = validateStagingFixtureExecution({
    command,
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
    command,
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

  const client = createAdminClient(verified.supabaseUrl, serviceRoleKey);
  const summary =
    command === 'seed'
      ? await runSeed(client)
      : command === 'verify'
        ? await runVerify(client)
        : await runCleanup(client);
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

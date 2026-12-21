#!/usr/bin/env node
/**
 * Explicit staging-only fixture seeding & cleanup CLI for AcadHub.
 *
 * Usage:
 *   Seed staging fixtures (idempotent):
 *     node scripts/staging-fixtures.mjs seed --project-ref=lqxesyrmsezglgfmjjoi --confirm-staging-lqxesyrmsezglgfmjjoi
 *
 *   Remove ONLY fixture-owned records (preserves all genuine student accounts & data):
 *     node scripts/staging-fixtures.mjs cleanup --project-ref=lqxesyrmsezglgfmjjoi --confirm-staging-lqxesyrmsezglgfmjjoi
 *
 * Credentials:
 * - Reads SUPABASE_URL from env (or apps/web/.env.local VITE_SUPABASE_URL).
 * - Reads SUPABASE_SERVICE_ROLE_KEY from env, or resolves it in memory via authenticated
 *   `supabase projects api-keys --remote=lqxesyrmsezglgfmjjoi` (never printed or saved).
 */

import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ALLOWED_STAGING_PROJECT_REF,
  FIXTURE_MARKER,
  FIXTURE_MATCH_REQUESTS,
  FIXTURE_PODS,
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

async function runSeed(client) {
  // 1. Resolve existing seeded LASU CS catalog records (never invents institutions/courses)
  const instRes = await client.req('/rest/v1/institutions?slug=eq.lasu&select=id,slug');
  const deptRes = await client.req('/rest/v1/departments?slug=eq.computer-science&select=id,institution_id');
  const progRes = await client.req('/rest/v1/programmes?select=id,department_id,programme_type,slug');
  const offRes = await client.req(
    '/rest/v1/course_offerings?select=id,programme_id,slug,course_code,academic_level,semester'
  );

  const inst = instRes.json?.[0];
  const dept = deptRes.json?.find((d) => d.institution_id === inst?.id);
  if (!inst || !dept) {
    throw new Error(
      'Required LASU Computer Science catalog records are missing. Apply supabase/seed.sql to staging first.'
    );
  }

  const progByType = new Map();
  for (const p of progRes.json ?? []) {
    if (p.department_id === dept.id) {
      progByType.set(p.programme_type, p.id);
    }
  }
  const offeringBySlug = new Map();
  for (const o of offRes.json ?? []) {
    offeringBySlug.set(o.slug, o);
  }

  // 2. Ensure synthetic fixture auth users exist (idempotent by fixture email + marker)
  const existingUsers = await client.listAllUsers();
  const existingByEmail = new Map(
    existingUsers
      .filter((u) => typeof u.email === 'string')
      .map((u) => [u.email.toLowerCase(), u])
  );

  const userIdByKey = new Map();
  let usersCreated = 0;
  let usersReused = 0;

  for (const student of FIXTURE_STUDENTS) {
    const emailLower = student.email.toLowerCase();
    const existing = existingByEmail.get(emailLower);

    if (existing) {
      if (!isFixtureOwnedUser(existing)) {
        throw new Error(`Refusing to modify non-fixture account with email ${student.email}`);
      }
      userIdByKey.set(student.key, existing.id);
      usersReused += 1;
    } else {
      const randomPassword = `Fixt!${randomBytes(18).toString('base64url')}9z`;
      const created = await client.req('/auth/v1/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          email: student.email,
          password: randomPassword,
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

  // 3. Upsert synthetic profiles & student_courses enrollments
  let enrollmentsUpserted = 0;
  for (const student of FIXTURE_STUDENTS) {
    const userId = userIdByKey.get(student.key);
    const programmeId = progByType.get(student.programmeType);
    if (!programmeId) {
      throw new Error(`Missing programme for study mode ${student.programmeType}`);
    }

    const patchProfile = await client.req(`/rest/v1/profiles?id=eq.${userId}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        full_name: student.fullName,
        institution_id: inst.id,
        department_id: dept.id,
        programme_id: programmeId,
        academic_level: student.academicLevel,
        active_semester: student.activeSemester,
        study_style: student.studyStyle,
        preferred_slot: student.preferredSlot,
        opt_in_matching: student.optInMatching,
        study_tier: student.studyTier,
        onboarding_completed_steps: 6,
        onboarding_total_steps: 6
      })
    });
    if (!patchProfile.ok) {
      throw new Error(`Failed updating fixture profile ${student.key} (HTTP ${patchProfile.status})`);
    }

    const enrollmentRows = student.courseSlugs
      .map((slug) => offeringBySlug.get(slug))
      .filter(Boolean)
      .map((off) => ({ user_id: userId, course_offering_id: off.id }));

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
    }
  }

  // 4. Upsert fixture Course Pods, members, pod chat threads, and synthetic messages
  let podsUpserted = 0;
  let podMembersUpserted = 0;
  let podMessagesUpserted = 0;

  for (const pod of FIXTURE_PODS) {
    const offering = offeringBySlug.get(pod.courseSlug);
    const leaderId = userIdByKey.get(pod.leaderKey);
    if (!offering || !leaderId) {
      throw new Error(`Missing offering (${pod.courseSlug}) or leader (${pod.leaderKey}) for fixture pod ${pod.name}`);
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
      throw new Error(`Failed upserting fixture pod "${pod.name}" (HTTP ${upsertPod.status}: ${JSON.stringify(upsertPod.json)})`);
    }
    podsUpserted += 1;

    const memberRows = [
      { pod_id: pod.id, user_id: leaderId, role: 'leader' },
      ...pod.memberKeys.map((k) => ({ pod_id: pod.id, user_id: userIdByKey.get(k), role: 'member' }))
    ];

    // Insert missing members one-by-one after checking existing so the DB capacity trigger
    // (`trg_enforce_pod_member_cap`) never fires on idempotent re-runs of a full 5/5 pod.
    const existingMemRes = await client.req(
      `/rest/v1/course_pod_members?pod_id=eq.${pod.id}&select=user_id`
    );
    const existingMemberIds = new Set((existingMemRes.json ?? []).map((r) => r.user_id));

    for (const row of memberRows) {
      if (existingMemberIds.has(row.user_id)) continue;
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

  // 5. Upsert Partner Matching requests, blocks, and accepted partner_dm thread/messages
  let matchRequestsUpserted = 0;
  let dmMessagesUpserted = 0;

  for (const reqItem of FIXTURE_MATCH_REQUESTS) {
    const requesterId = userIdByKey.get(reqItem.requesterKey);
    const recipientId = userIdByKey.get(reqItem.recipientKey);
    const offering = offeringBySlug.get(reqItem.courseSlug);

    const upsertReq = await client.req('/rest/v1/partner_match_requests?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        id: reqItem.id,
        requester_id: requesterId,
        recipient_id: recipientId,
        course_offering_id: offering?.id ?? null,
        intro_note: reqItem.introNote,
        status: reqItem.status
      })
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

  return {
    action: 'seed',
    projectRef: ALLOWED_STAGING_PROJECT_REF,
    marker: FIXTURE_MARKER,
    usersCreated,
    usersReused,
    enrollmentsUpserted,
    podsUpserted,
    podMembersAdded: podMembersUpserted,
    podMessagesEnsured: podMessagesUpserted,
    matchRequestsUpserted,
    dmMessagesEnsured: dmMessagesUpserted,
    blocksUpserted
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

  // Delete strictly fixture-owned records in dependency order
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
  }

  let fixtureUsersDeleted = 0;
  for (const user of fixtureUsers) {
    const del = await client.req(`/auth/v1/admin/users/${user.id}`, { method: 'DELETE' });
    if (del.ok) {
      fixtureUsersDeleted += 1;
    }
  }

  return {
    action: 'cleanup',
    projectRef: ALLOWED_STAGING_PROJECT_REF,
    marker: FIXTURE_MARKER,
    fixtureUsersFound: fixtureUsers.length,
    fixtureUsersDeleted,
    fixturePodIdsTargeted: fixturePodIds.length,
    fixtureMatchRequestIdsTargeted: fixtureMatchRequestIds.length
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
  const summary = command === 'seed' ? await runSeed(client) : await runCleanup(client);
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

// tests/security/rls.integration.test.ts
// Runs ONLY against a dedicated dev Supabase project (never production).
import { createClient, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const DEV_URL = process.env.TEST_SUPABASE_URL;
const DEV_ANON = process.env.TEST_SUPABASE_ANON_KEY;
const DEV_SERVICE = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY;

const ALLOWED_DEV_REF = 'lqxesyrmsezglgfmjjoi';
const ALLOWED_DEV_HOST = `${ALLOWED_DEV_REF}.supabase.co`;
const FORBIDDEN_PROD_REF = 'ishahurxmwjfekoayhxe';

if (!DEV_URL || !DEV_ANON || !DEV_SERVICE) {
  throw new Error('Set TEST_SUPABASE_URL, TEST_SUPABASE_ANON_KEY, and TEST_SUPABASE_SERVICE_ROLE_KEY.');
}

if (DEV_URL.toLowerCase().includes(FORBIDDEN_PROD_REF)) {
  throw new Error(`Refusing to run RLS integration tests against production Supabase project ${FORBIDDEN_PROD_REF}.`);
}

let parsedDevUrl: URL;
try {
  parsedDevUrl = new URL(DEV_URL);
} catch {
  throw new Error('Invalid TEST_SUPABASE_URL: expected a valid HTTPS URL for the dedicated dev project.');
}

if (parsedDevUrl.protocol !== 'https:' || parsedDevUrl.hostname.toLowerCase() !== ALLOWED_DEV_HOST) {
  throw new Error(
    `Refusing to run RLS integration tests: TEST_SUPABASE_URL must use https://${ALLOWED_DEV_HOST} (received protocol=${parsedDevUrl.protocol}, hostname=${parsedDevUrl.hostname}).`
  );
}

function assertJwtKeyMatchesAllowedDevRef(keyLabel: string, keyValue: string): void {
  const parts = keyValue.trim().split('.');
  // Opaque publishable/secret keys (e.g. sb_publishable_* / sb_secret_*) do not carry JWT claims.
  if (parts.length !== 3) return;
  const payloadSegment = parts[1];
  if (!payloadSegment) return;

  let payload: Record<string, unknown>;
  try {
    const json = Buffer.from(payloadSegment, 'base64url').toString('utf8');
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object') return;
    payload = parsed as Record<string, unknown>;
  } catch {
    return;
  }

  if (typeof payload.ref !== 'string') return;
  const ref = payload.ref.toLowerCase();
  if (ref === FORBIDDEN_PROD_REF) {
    throw new Error(`Refusing to run RLS integration tests: ${keyLabel} belongs to production project ${FORBIDDEN_PROD_REF}.`);
  }
  if (ref !== ALLOWED_DEV_REF) {
    throw new Error(
      `Refusing to run RLS integration tests: ${keyLabel} ref claim "${ref}" does not match allowed dev project ${ALLOWED_DEV_REF}.`
    );
  }
}

assertJwtKeyMatchesAllowedDevRef('TEST_SUPABASE_ANON_KEY', DEV_ANON);
assertJwtKeyMatchesAllowedDevRef('TEST_SUPABASE_SERVICE_ROLE_KEY', DEV_SERVICE);

function expectPgError(error: PostgrestError | null, expectedCode: string, messagePattern?: RegExp) {
  expect(error).not.toBeNull();
  expect(error!.code).toBe(expectedCode);
  if (messagePattern) {
    expect(error!.message).toMatch(messagePattern);
  }
}

describe('AcadHub Phase 0 Security Hardening: Complete 28-Table RLS & Trigger Suite', () => {
  const admin = createClient(DEV_URL, DEV_SERVICE, { auth: { persistSession: false } });
  const anon = createClient(DEV_URL, DEV_ANON, { auth: { persistSession: false } });

  const created = {
    userIds: [] as string[],
    institutionIds: [] as string[],
    departmentIds: [] as string[],
    programmeIds: [] as string[],
    canonicalCourseIds: [] as string[],
    offeringIds: [] as string[],
    topicIds: [] as string[],
    materialIds: [] as string[],
    reportIds: [] as string[],
    noteIds: [] as string[],
    quizIds: [] as string[],
    roleAssignmentIds: [] as string[],
    auditIds: [] as string[],
    podIds: [] as string[],
    threadIds: [] as string[],
    messageIds: [] as string[],
    requestIds: [] as string[],
    subscriptionIds: [] as string[],
    flagKeys: [] as string[],
    analyticsIds: [] as string[]
  };

  let aliceId = '';
  let bobId = '';
  let carolId = '';
  let daveId = '';
  let ownerId = '';
  let alice: SupabaseClient;
  let bob: SupabaseClient;
  let carol: SupabaseClient;
  let dave: SupabaseClient;
  let owner: SupabaseClient;

  let institutionId = '';
  let departmentId = '';
  let programmeId = '';
  let canonicalId1 = '';
  let canonicalId2 = '';
  let offeringId1 = '';
  let offeringId2 = '';
  let topicId1 = '';
  let topicId2 = '';
  let activeRoleAssignmentId = '';
  let pubMaterialId = '';
  let hiddenMaterialId = '';
  let visibleNoteId = '';
  let hiddenNoteId = '';
  let quizQuestionId = '';
  let flagKey = '';

  async function signIn(email: string, password: string): Promise<SupabaseClient> {
    const client = createClient(DEV_URL!, DEV_ANON!, { auth: { persistSession: false } });
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    expect(error).toBeNull();
    expect(data.session?.access_token).toBeTruthy();
    return client;
  }

  beforeAll(async () => {
    const runId = `rls4_${Date.now()}`;
    const pw = 'SecTestPass2026!';

    const specs = [
      ['alice', 'Alice Student'],
      ['bob', 'Bob Rep'],
      ['carol', 'Carol Peer'],
      ['dave', 'Dave Peer'],
      ['owner', 'Platform Owner']
    ] as const;

    for (const [label, fullName] of specs) {
      const { data, error } = await admin.auth.admin.createUser({
        email: `${label}.${runId}@test.acadhub.study`,
        password: pw,
        email_confirm: true,
        user_metadata: { full_name: fullName }
      });
      expect(error).toBeNull();
      expect(data.user?.id).toBeTruthy();
      created.userIds.push(data.user!.id);
    }

    [aliceId, bobId, carolId, daveId, ownerId] = created.userIds as [string, string, string, string, string];

    const promoteOwner = await admin.from('profiles').update({ role: 'owner' }).eq('id', ownerId);
    expect(promoteOwner.error).toBeNull();

    const clients = await Promise.all(
      specs.map(([label]) => signIn(`${label}.${runId}@test.acadhub.study`, pw))
    );
    [alice, bob, carol, dave, owner] = clients as [
      SupabaseClient,
      SupabaseClient,
      SupabaseClient,
      SupabaseClient,
      SupabaseClient
    ];

    const inst = await admin
      .from('institutions')
      .insert({ slug: `inst-${runId}`, name: 'Test Uni', short_name: 'TU', is_pilot_active: true })
      .select('id')
      .single();
    expect(inst.error).toBeNull();
    institutionId = inst.data!.id;
    created.institutionIds.push(institutionId);

    const dept = await admin
      .from('departments')
      .insert({ institution_id: institutionId, slug: `dept-${runId}`, name: 'Computer Science' })
      .select('id')
      .single();
    expect(dept.error).toBeNull();
    departmentId = dept.data!.id;
    created.departmentIds.push(departmentId);

    const prog = await admin
      .from('programmes')
      .insert({ department_id: departmentId, slug: `prog-${runId}`, name: 'CS FT', programme_type: 'full_time' })
      .select('id')
      .single();
    expect(prog.error).toBeNull();
    programmeId = prog.data!.id;
    created.programmeIds.push(programmeId);

    const cc1 = await admin
      .from('canonical_courses')
      .insert({ code: `C1-${runId.slice(-5)}`, title: 'Course One' })
      .select('id')
      .single();
    expect(cc1.error).toBeNull();
    canonicalId1 = cc1.data!.id;
    created.canonicalCourseIds.push(canonicalId1);

    const cc2 = await admin
      .from('canonical_courses')
      .insert({ code: `C2-${runId.slice(-5)}`, title: 'Course Two' })
      .select('id')
      .single();
    expect(cc2.error).toBeNull();
    canonicalId2 = cc2.data!.id;
    created.canonicalCourseIds.push(canonicalId2);

    const off1 = await admin
      .from('course_offerings')
      .insert({
        programme_id: programmeId,
        canonical_course_id: canonicalId1,
        slug: `off1-${runId}`,
        course_code: `C1-${runId.slice(-5)}`,
        title: 'Course One',
        academic_level: '300L',
        semester: 'first',
        units: 3
      })
      .select('id')
      .single();
    expect(off1.error).toBeNull();
    offeringId1 = off1.data!.id;
    created.offeringIds.push(offeringId1);

    const off2 = await admin
      .from('course_offerings')
      .insert({
        programme_id: programmeId,
        canonical_course_id: canonicalId2,
        slug: `off2-${runId}`,
        course_code: `C2-${runId.slice(-5)}`,
        title: 'Course Two',
        academic_level: '400L',
        semester: 'first',
        units: 3
      })
      .select('id')
      .single();
    expect(off2.error).toBeNull();
    offeringId2 = off2.data!.id;
    created.offeringIds.push(offeringId2);

    const t1 = await admin
      .from('course_topics')
      .insert({ canonical_course_id: canonicalId1, sort_order: 1, title: 'Topic One' })
      .select('id')
      .single();
    expect(t1.error).toBeNull();
    topicId1 = t1.data!.id;
    created.topicIds.push(topicId1);

    const t2 = await admin
      .from('course_topics')
      .insert({ canonical_course_id: canonicalId1, sort_order: 2, title: 'Topic Two' })
      .select('id')
      .single();
    expect(t2.error).toBeNull();
    topicId2 = t2.data!.id;
    created.topicIds.push(topicId2);

    // Bob: active rep for offeringId1; Carol: expired rep for offeringId2; Dave: inactive rep for offeringId2
    const raActive = await admin
      .from('role_assignments')
      .insert({ user_id: bobId, course_offering_id: offeringId1, granted_by: ownerId, is_active: true })
      .select('id')
      .single();
    expect(raActive.error).toBeNull();
    activeRoleAssignmentId = raActive.data!.id;
    created.roleAssignmentIds.push(activeRoleAssignmentId);

    const raExpired = await admin
      .from('role_assignments')
      .insert({
        user_id: carolId,
        course_offering_id: offeringId2,
        granted_by: ownerId,
        is_active: true,
        starts_at: new Date(Date.now() - 86400_000 * 10).toISOString(),
        ends_at: new Date(Date.now() - 60_000).toISOString()
      })
      .select('id')
      .single();
    expect(raExpired.error).toBeNull();
    created.roleAssignmentIds.push(raExpired.data!.id);

    const raInactive = await admin
      .from('role_assignments')
      .insert({ user_id: daveId, course_offering_id: offeringId2, granted_by: ownerId, is_active: false })
      .select('id')
      .single();
    expect(raInactive.error).toBeNull();
    created.roleAssignmentIds.push(raInactive.data!.id);

    const matPub = await admin
      .from('course_materials')
      .insert({
        canonical_course_id: canonicalId1,
        course_offering_id: offeringId1,
        title: 'Published Paper',
        kind: 'past_question',
        r2_object_key: `test/pub-${runId}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: 1024,
        is_published: true
      })
      .select('id')
      .single();
    expect(matPub.error).toBeNull();
    pubMaterialId = matPub.data!.id;
    created.materialIds.push(pubMaterialId);

    const matDraft = await admin
      .from('course_materials')
      .insert({
        canonical_course_id: canonicalId1,
        course_offering_id: offeringId1,
        title: 'Unpublished Draft',
        kind: 'lecture_note',
        r2_object_key: `test/draft-${runId}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: 1024,
        is_published: false
      })
      .select('id')
      .single();
    expect(matDraft.error).toBeNull();
    hiddenMaterialId = matDraft.data!.id;
    created.materialIds.push(hiddenMaterialId);

    const noteVis = await admin
      .from('shared_topic_notes')
      .insert({
        canonical_course_id: canonicalId1,
        topic_id: topicId1,
        content_markdown: '# Visible Note',
        model_name: 'gemini-2.5-flash',
        is_hidden: false
      })
      .select('id')
      .single();
    expect(noteVis.error).toBeNull();
    visibleNoteId = noteVis.data!.id;
    created.noteIds.push(visibleNoteId);

    const noteHid = await admin
      .from('shared_topic_notes')
      .insert({
        canonical_course_id: canonicalId1,
        topic_id: topicId2,
        content_markdown: '# Hidden Note',
        model_name: 'gemini-2.5-flash',
        is_hidden: true
      })
      .select('id')
      .single();
    expect(noteHid.error).toBeNull();
    hiddenNoteId = noteHid.data!.id;
    created.noteIds.push(hiddenNoteId);

    const q = await admin
      .from('shared_quiz_questions')
      .insert({
        canonical_course_id: canonicalId1,
        topic_id: topicId1,
        question_type: 'mcq',
        source_category: 'curriculum',
        prompt: 'What is O(1)?',
        options: ['Constant', 'Linear'],
        correct_index: 0,
        explanation: 'Constant time.',
        is_hidden: false
      })
      .select('id')
      .single();
    expect(q.error).toBeNull();
    quizQuestionId = q.data!.id;
    created.quizIds.push(quizQuestionId);

    const aud = await admin
      .from('audit_logs')
      .insert({ actor_id: ownerId, action: 'seed_audit', target_table: 'profiles' })
      .select('id')
      .single();
    expect(aud.error).toBeNull();
    created.auditIds.push(aud.data!.id);

    const sub = await admin
      .from('subscriptions')
      .insert({
        user_id: bobId,
        status: 'active',
        paystack_reference: `ref_${runId}`,
        current_period_end: new Date(Date.now() + 86400_000 * 30).toISOString()
      })
      .select('id')
      .single();
    expect(sub.error).toBeNull();
    created.subscriptionIds.push(sub.data!.id);

    const ff = await admin
      .from('feature_flags')
      .insert({ key: `ff_${runId}`, enabled: true, description: 'Test flag' })
      .select('key')
      .single();
    expect(ff.error).toBeNull();
    flagKey = ff.data!.key;
    created.flagKeys.push(flagKey);
  });

  // Deterministic, individually checked reverse-FK cleanup (surfaces every error)
  afterAll(async () => {
    const cleanupErrors: string[] = [];
    async function mustClean(label: string, op: PromiseLike<{ error: { message: string } | null }>) {
      const { error } = await op;
      if (error) cleanupErrors.push(`${label}: ${error.message}`);
    }

    if (created.analyticsIds.length) {
      await mustClean('analytics_events(ids)', admin.from('analytics_events').delete().in('event_id', created.analyticsIds));
    }
    if (created.userIds.length) {
      await mustClean('analytics_events(users)', admin.from('analytics_events').delete().in('user_id', created.userIds));
    }
    if (created.messageIds.length) {
      await mustClean('chat_messages(ids)', admin.from('chat_messages').delete().in('id', created.messageIds));
    }
    if (created.userIds.length) {
      await mustClean('chat_messages(senders)', admin.from('chat_messages').delete().in('sender_id', created.userIds));
    }
    if (created.threadIds.length) {
      await mustClean('chat_threads(ids)', admin.from('chat_threads').delete().in('id', created.threadIds));
    }
    if (created.podIds.length) {
      await mustClean('chat_threads(pods)', admin.from('chat_threads').delete().in('pod_id', created.podIds));
    }
    if (created.requestIds.length) {
      await mustClean('chat_threads(requests)', admin.from('chat_threads').delete().in('match_request_id', created.requestIds));
    }
    if (created.userIds.length) {
      await mustClean('user_blocks(blocker)', admin.from('user_blocks').delete().in('blocker_id', created.userIds));
      await mustClean('user_blocks(blocked)', admin.from('user_blocks').delete().in('blocked_id', created.userIds));
      await mustClean('study_sessions', admin.from('study_sessions').delete().in('user_id', created.userIds));
      await mustClean('course_timers', admin.from('course_timers').delete().in('user_id', created.userIds));
      await mustClean('exam_timetable_entries', admin.from('exam_timetable_entries').delete().in('user_id', created.userIds));
      await mustClean('student_topic_progress', admin.from('student_topic_progress').delete().in('user_id', created.userIds));
      await mustClean('student_courses', admin.from('student_courses').delete().in('user_id', created.userIds));
      await mustClean('quiz_question_flags', admin.from('quiz_question_flags').delete().in('user_id', created.userIds));
      await mustClean('partner_match_requests(req)', admin.from('partner_match_requests').delete().in('requester_id', created.userIds));
      await mustClean('partner_match_requests(rec)', admin.from('partner_match_requests').delete().in('recipient_id', created.userIds));
    }
    if (created.requestIds.length) {
      await mustClean('partner_match_requests(ids)', admin.from('partner_match_requests').delete().in('id', created.requestIds));
    }
    if (created.podIds.length) {
      await mustClean('course_pod_members(pods)', admin.from('course_pod_members').delete().in('pod_id', created.podIds));
    }
    if (created.userIds.length) {
      await mustClean('course_pod_members(users)', admin.from('course_pod_members').delete().in('user_id', created.userIds));
    }
    if (created.podIds.length) {
      await mustClean('course_pods(ids)', admin.from('course_pods').delete().in('id', created.podIds));
    }
    if (created.userIds.length) {
      await mustClean('course_pods(creators)', admin.from('course_pods').delete().in('created_by', created.userIds));
    }
    if (created.subscriptionIds.length) {
      await mustClean('subscriptions', admin.from('subscriptions').delete().in('id', created.subscriptionIds));
    }
    if (created.reportIds.length) {
      await mustClean('material_reports(ids)', admin.from('material_reports').delete().in('id', created.reportIds));
    }
    if (created.userIds.length) {
      await mustClean('material_reports(users)', admin.from('material_reports').delete().in('reporter_id', created.userIds));
    }
    if (created.auditIds.length) {
      await mustClean('audit_logs', admin.from('audit_logs').delete().in('id', created.auditIds));
    }
    if (created.roleAssignmentIds.length) {
      await mustClean('role_assignments', admin.from('role_assignments').delete().in('id', created.roleAssignmentIds));
    }
    if (created.quizIds.length) {
      await mustClean('shared_quiz_questions', admin.from('shared_quiz_questions').delete().in('id', created.quizIds));
    }
    if (created.noteIds.length) {
      await mustClean('shared_topic_notes', admin.from('shared_topic_notes').delete().in('id', created.noteIds));
    }
    if (created.materialIds.length) {
      await mustClean('course_materials(ids)', admin.from('course_materials').delete().in('id', created.materialIds));
    }
    if (created.userIds.length) {
      await mustClean('course_materials(uploaders)', admin.from('course_materials').delete().in('uploaded_by', created.userIds));
    }
    if (created.topicIds.length) {
      await mustClean('course_topics', admin.from('course_topics').delete().in('id', created.topicIds));
    }
    if (created.offeringIds.length) {
      await mustClean('course_offerings', admin.from('course_offerings').delete().in('id', created.offeringIds));
    }
    if (created.canonicalCourseIds.length) {
      await mustClean('canonical_courses', admin.from('canonical_courses').delete().in('id', created.canonicalCourseIds));
    }
    if (created.programmeIds.length) {
      await mustClean('programmes', admin.from('programmes').delete().in('id', created.programmeIds));
    }
    if (created.departmentIds.length) {
      await mustClean('departments', admin.from('departments').delete().in('id', created.departmentIds));
    }
    if (created.institutionIds.length) {
      await mustClean('institutions', admin.from('institutions').delete().in('id', created.institutionIds));
    }
    if (created.flagKeys.length) {
      await mustClean('feature_flags', admin.from('feature_flags').delete().in('key', created.flagKeys));
    }
    for (const uid of created.userIds) {
      await mustClean(`profiles(${uid})`, admin.from('profiles').delete().eq('id', uid));
      await mustClean(`auth.users(${uid})`, admin.auth.admin.deleteUser(uid));
    }

    if (cleanupErrors.length > 0) {
      throw new Error(`Integration test cleanup failed:\n${cleanupErrors.join('\n')}`);
    }
  });

  it('1. All 6 catalog tables & feature_flags: anon & student read; all writes denied (42501)', async () => {
    const publicReads: Array<[string, string, string]> = [
      ['institutions', 'id', institutionId],
      ['departments', 'id', departmentId],
      ['programmes', 'id', programmeId],
      ['canonical_courses', 'id', canonicalId1],
      ['course_offerings', 'id', offeringId1],
      ['course_topics', 'id', topicId1],
      ['feature_flags', 'key', flagKey]
    ];
    for (const [table, col, val] of publicReads) {
      const aRes = await anon.from(table).select(col).eq(col, val);
      expect(aRes.error).toBeNull();
      expect(aRes.data).toHaveLength(1);
      const sRes = await alice.from(table).select(col).eq(col, val);
      expect(sRes.error).toBeNull();
      expect(sRes.data).toHaveLength(1);
    }

    expectPgError((await anon.from('institutions').insert({ slug: 'x', name: 'X', short_name: 'X' })).error, '42501');
    expectPgError((await alice.from('departments').insert({ institution_id: institutionId, slug: 'x', name: 'X' })).error, '42501');
    expectPgError((await alice.from('programmes').insert({ department_id: departmentId, slug: 'x', name: 'X', programme_type: 'full_time' })).error, '42501');
    expectPgError((await alice.from('canonical_courses').insert({ code: 'BAD 1', title: 'Bad' })).error, '42501');
    expectPgError((await alice.from('course_offerings').update({ title: 'Hacked' }).eq('id', offeringId1)).error, '42501');
    expectPgError((await alice.from('course_topics').delete().eq('id', topicId1)).error, '42501');
    expectPgError((await alice.from('feature_flags').update({ enabled: false }).eq('key', flagKey)).error, '42501');
  });

  it('2. Profiles: auto-created, safe self-update, escalation denied, cross-user read/update blocked, owner permitted', async () => {
    const own = await alice.from('profiles').select('id, full_name, role, study_tier').eq('id', aliceId).single();
    expect(own.error).toBeNull();
    expect(own.data).toMatchObject({ id: aliceId, full_name: 'Alice Student', role: 'student', study_tier: 'New' });

    expect((await alice.from('profiles').update({ academic_level: '400L' }).eq('id', aliceId)).error).toBeNull();
    expectPgError((await alice.from('profiles').update({ role: 'owner' }).eq('id', aliceId)).error, '42501');
    expectPgError((await alice.from('profiles').update({ study_tier: 'Gold' }).eq('id', aliceId)).error, '42501');
    expectPgError((await alice.from('profiles').update({ created_at: '2020-01-01T00:00:00Z' }).eq('id', aliceId)).error, '42501');
    expectPgError((await anon.from('profiles').select('id')).error, '42501');

    // Cross-user SELECT returns [] and cross-user UPDATE affects 0 rows
    const crossRead = await alice.from('profiles').select('id').eq('id', bobId);
    expect(crossRead.error).toBeNull();
    expect(crossRead.data).toEqual([]);
    const crossUpd = await alice.from('profiles').update({ full_name: 'Tampered Bob' }).eq('id', bobId).select('id');
    expect(crossUpd.error).toBeNull();
    expect(crossUpd.data).toEqual([]);
    expect((await admin.from('profiles').select('full_name').eq('id', bobId).single()).data?.full_name).toBe('Bob Rep');

    // Owner CAN read and update another user's protected study_tier
    expect((await owner.from('profiles').select('id').eq('id', aliceId)).data).toHaveLength(1);
    expect((await owner.from('profiles').update({ study_tier: 'Bronze' }).eq('id', aliceId)).error).toBeNull();
  });

  it('3. All 5 personal study tables & 5-timer cap trigger: full own CRUD + cross-user isolation', async () => {
    // student_courses
    const sc = await alice.from('student_courses').insert({ user_id: aliceId, course_offering_id: offeringId1 }).select('id').single();
    expect(sc.error).toBeNull();
    expect((await bob.from('student_courses').select('id').eq('user_id', aliceId)).data).toEqual([]);
    expectPgError((await bob.from('student_courses').insert({ user_id: aliceId, course_offering_id: offeringId2 })).error, '42501');
    expect((await bob.from('student_courses').delete().eq('id', sc.data!.id).select('id')).data).toEqual([]);
    expect((await alice.from('student_courses').delete().eq('id', sc.data!.id).select('id')).data).toHaveLength(1);

    // student_topic_progress
    expect((await alice.from('student_topic_progress').insert({ user_id: aliceId, topic_id: topicId1, completed: false })).error).toBeNull();
    expect((await alice.from('student_topic_progress').update({ completed: true }).eq('user_id', aliceId).eq('topic_id', topicId1)).error).toBeNull();
    expect((await bob.from('student_topic_progress').select('topic_id').eq('user_id', aliceId)).data).toEqual([]);
    expectPgError((await bob.from('student_topic_progress').insert({ user_id: aliceId, topic_id: topicId2, completed: true })).error, '42501');
    expect((await bob.from('student_topic_progress').update({ completed: false }).eq('user_id', aliceId).eq('topic_id', topicId1).select('topic_id')).data).toEqual([]);
    expect((await bob.from('student_topic_progress').delete().eq('user_id', aliceId).eq('topic_id', topicId1).select('topic_id')).data).toEqual([]);

    // exam_timetable_entries
    const ex = await alice.from('exam_timetable_entries').insert({ user_id: aliceId, course_code: 'CSC 301', course_title: 'DSA', exam_date: '2026-07-01' }).select('id').single();
    expect(ex.error).toBeNull();
    expect((await bob.from('exam_timetable_entries').select('id').eq('user_id', aliceId)).data).toEqual([]);
    expectPgError((await bob.from('exam_timetable_entries').insert({ user_id: aliceId, course_code: 'SPOOF', course_title: 'X', exam_date: '2026-07-02' })).error, '42501');
    expect((await bob.from('exam_timetable_entries').update({ exam_time: '08:00 AM' }).eq('id', ex.data!.id).select('id')).data).toEqual([]);
    expect((await bob.from('exam_timetable_entries').delete().eq('id', ex.data!.id).select('id')).data).toEqual([]);

    // study_sessions
    const ss = await alice.from('study_sessions').insert({ user_id: aliceId, mode: 'open_stopwatch', started_at: new Date().toISOString(), duration_seconds: 600 }).select('id').single();
    expect(ss.error).toBeNull();
    expect((await bob.from('study_sessions').select('id').eq('user_id', aliceId)).data).toEqual([]);
    expectPgError((await bob.from('study_sessions').insert({ user_id: aliceId, mode: 'open_stopwatch', started_at: new Date().toISOString(), duration_seconds: 120 })).error, '42501');
    expect((await bob.from('study_sessions').update({ duration_seconds: 999 }).eq('id', ss.data!.id).select('id')).data).toEqual([]);
    expect((await bob.from('study_sessions').delete().eq('id', ss.data!.id).select('id')).data).toEqual([]);

    // course_timers + exact P0001 5-timer cap trigger + post-RLS anti-oracle + concurrency + cross-user isolation
    let firstTimerId = '';
    for (let i = 1; i <= 5; i++) {
      const t = await alice.from('course_timers').insert({ user_id: aliceId, course_code: `C${i}`, course_title: `Course ${i}`, allocated_minutes: 30 }).select('id').single();
      expect(t.error).toBeNull();
      if (i === 1) firstTimerId = t.data!.id;
    }
    const sixth = await alice.from('course_timers').insert({ user_id: aliceId, course_code: 'C6', course_title: 'Sixth', allocated_minutes: 30 });
    expectPgError(sixth.error, 'P0001', /Maximum of 5 allocated course timers/i);
    expect((await bob.from('course_timers').select('id').eq('user_id', aliceId)).data).toEqual([]);
    // Even when Alice is already at the 5-timer cap, Bob's spoofed insert MUST fail with 42501 (RLS before AFTER INSERT trigger)
    expectPgError((await bob.from('course_timers').insert({ user_id: aliceId, course_code: 'BAD', course_title: 'Bad', allocated_minutes: 30 })).error, '42501');
    expect((await bob.from('course_timers').update({ allocated_minutes: 60 }).eq('id', firstTimerId).select('id')).data).toEqual([]);
    expect((await bob.from('course_timers').delete().eq('id', firstTimerId).select('id')).data).toEqual([]);

    // Concurrent inserts for Bob (8 parallel inserts) must never exceed 5 timers
    const concurrentResults = await Promise.all(
      Array.from({ length: 8 }, (_, idx) =>
        bob.from('course_timers').insert({
          user_id: bobId,
          course_code: `CONC${idx + 1}`,
          course_title: `Concurrent Course ${idx + 1}`,
          allocated_minutes: 25
        })
      )
    );
    const succeededConcurrent = concurrentResults.filter((r) => r.error === null);
    const failedConcurrent = concurrentResults.filter((r) => r.error !== null);
    expect(succeededConcurrent).toHaveLength(5);
    expect(failedConcurrent).toHaveLength(3);
    for (const failed of failedConcurrent) {
      expectPgError(failed.error, 'P0001', /Maximum of 5 allocated course timers/i);
    }
    const bobTimersInDb = await admin.from('course_timers').select('id').eq('user_id', bobId);
    expect(bobTimersInDb.error).toBeNull();
    expect(bobTimersInDb.data).toHaveLength(5);
  });

  it('4. Course materials, role_assignments, material_reports, shared AI bank & 3-flag auto-hide', async () => {
    // role_assignments: student sees own only; owner sees all; NO client role may INSERT/UPDATE/DELETE
    expect((await alice.from('role_assignments').select('id').in('id', created.roleAssignmentIds)).data).toEqual([]);
    expect((await bob.from('role_assignments').select('id').in('id', created.roleAssignmentIds)).data).toHaveLength(1);
    expect((await owner.from('role_assignments').select('id').in('id', created.roleAssignmentIds)).data).toHaveLength(3);
    expectPgError((await alice.from('role_assignments').insert({ user_id: aliceId, course_offering_id: offeringId1 })).error, '42501');
    expectPgError((await bob.from('role_assignments').update({ ends_at: '2099-01-01T00:00:00Z' }).eq('id', activeRoleAssignmentId)).error, '42501');
    expectPgError((await owner.from('role_assignments').delete().eq('id', activeRoleAssignmentId)).error, '42501');

    // course_materials: student reads published only; active rep uploads within scope; expired/inactive reps denied
    expect((await alice.from('course_materials').select('id').eq('id', pubMaterialId)).data).toHaveLength(1);
    expect((await alice.from('course_materials').select('id').eq('id', hiddenMaterialId)).data).toEqual([]);
    expectPgError((await alice.from('course_materials').insert({ canonical_course_id: canonicalId1, course_offering_id: offeringId1, title: 'No', kind: 'handout', r2_object_key: 'x', mime_type: 'application/pdf', file_size_bytes: 100, uploaded_by: aliceId })).error, '42501');

    expect((await bob.from('course_materials').select('id').eq('id', hiddenMaterialId)).data).toHaveLength(1);
    const repUpload = await bob.from('course_materials').insert({ canonical_course_id: canonicalId1, course_offering_id: offeringId1, title: 'Rep Handout', kind: 'handout', r2_object_key: 'test/rep.pdf', mime_type: 'application/pdf', file_size_bytes: 512, uploaded_by: bobId }).select('id').single();
    expect(repUpload.error).toBeNull();
    created.materialIds.push(repUpload.data!.id);

    // Denied: cross-course poison, spoofed uploaded_by, unassigned offering, expired rep (Carol), inactive rep (Dave), non-owner UPDATE/DELETE
    expectPgError((await bob.from('course_materials').insert({ canonical_course_id: canonicalId2, course_offering_id: offeringId1, title: 'Poison', kind: 'handout', r2_object_key: 'x', mime_type: 'application/pdf', file_size_bytes: 100, uploaded_by: bobId })).error, '42501');
    expectPgError((await bob.from('course_materials').insert({ canonical_course_id: canonicalId1, course_offering_id: offeringId1, title: 'Spoof', kind: 'handout', r2_object_key: 'x', mime_type: 'application/pdf', file_size_bytes: 100, uploaded_by: aliceId })).error, '42501');
    expectPgError((await bob.from('course_materials').insert({ canonical_course_id: canonicalId2, course_offering_id: offeringId2, title: 'Wrong Off', kind: 'handout', r2_object_key: 'x', mime_type: 'application/pdf', file_size_bytes: 100, uploaded_by: bobId })).error, '42501');
    expectPgError((await carol.from('course_materials').insert({ canonical_course_id: canonicalId2, course_offering_id: offeringId2, title: 'Expired Rep', kind: 'handout', r2_object_key: 'x', mime_type: 'application/pdf', file_size_bytes: 100, uploaded_by: carolId })).error, '42501');
    expectPgError((await dave.from('course_materials').insert({ canonical_course_id: canonicalId2, course_offering_id: offeringId2, title: 'Inactive Rep', kind: 'handout', r2_object_key: 'x', mime_type: 'application/pdf', file_size_bytes: 100, uploaded_by: daveId })).error, '42501');
    expect((await bob.from('course_materials').update({ is_published: true }).eq('id', hiddenMaterialId).select('id')).data).toEqual([]);
    expectPgError((await bob.from('course_materials').delete().eq('id', pubMaterialId)).error, '42501');
    expect((await owner.from('course_materials').update({ is_published: true }).eq('id', hiddenMaterialId)).error).toBeNull();

    // material_reports: spoofed status/resolved_at/reporter_id denied; reporter cannot manipulate resolution; owner resolves
    expectPgError((await bob.from('material_reports').insert({ material_id: pubMaterialId, reporter_id: bobId, reason: 'wrong_course', resolved_at: new Date().toISOString() })).error, '42501');
    expectPgError((await bob.from('material_reports').insert({ material_id: pubMaterialId, reporter_id: bobId, reason: 'wrong_course', status: 'resolved' })).error, '42501');
    expectPgError((await bob.from('material_reports').insert({ material_id: pubMaterialId, reporter_id: aliceId, reason: 'wrong_course' })).error, '42501');
    const rep = await bob.from('material_reports').insert({ material_id: pubMaterialId, reporter_id: bobId, reason: 'wrong_course' }).select('id').single();
    expect(rep.error).toBeNull();
    created.reportIds.push(rep.data!.id);
    expect((await alice.from('material_reports').select('id').eq('id', rep.data!.id)).data).toEqual([]);
    expect((await bob.from('material_reports').update({ status: 'resolved', resolved_at: new Date().toISOString() }).eq('id', rep.data!.id).select('id')).data).toEqual([]);
    expect((await admin.from('material_reports').select('status, resolved_at').eq('id', rep.data!.id).single()).data).toMatchObject({ status: 'received', resolved_at: null });
    expect((await owner.from('material_reports').update({ status: 'resolved', resolved_at: new Date().toISOString() }).eq('id', rep.data!.id)).error).toBeNull();

    // shared_topic_notes, shared_quiz_questions & quiz_question_flags
    expect((await alice.from('shared_topic_notes').select('id').eq('id', visibleNoteId)).data).toHaveLength(1);
    expect((await alice.from('shared_topic_notes').select('id').eq('id', hiddenNoteId)).data).toEqual([]);
    expect((await owner.from('shared_topic_notes').select('id').eq('id', hiddenNoteId)).data).toHaveLength(1);
    expectPgError((await alice.from('shared_topic_notes').update({ is_hidden: true }).eq('id', visibleNoteId)).error, '42501');
    expectPgError((await alice.from('shared_quiz_questions').update({ is_hidden: true }).eq('id', quizQuestionId)).error, '42501');

    expectPgError((await alice.from('quiz_question_flags').insert({ question_id: quizQuestionId, user_id: bobId, reason: 'unclear' })).error, '42501');
    expect((await alice.from('quiz_question_flags').insert({ question_id: quizQuestionId, user_id: aliceId, reason: 'unclear' })).error).toBeNull();
    expect((await bob.from('quiz_question_flags').select('user_id').eq('user_id', aliceId)).data).toEqual([]);
    expectPgError((await alice.from('quiz_question_flags').update({ reason: 'outdated' }).eq('question_id', quizQuestionId).eq('user_id', aliceId)).error, '42501');
    expectPgError((await alice.from('quiz_question_flags').delete().eq('question_id', quizQuestionId).eq('user_id', aliceId)).error, '42501');
    expect((await bob.from('quiz_question_flags').insert({ question_id: quizQuestionId, user_id: bobId, reason: 'unclear' })).error).toBeNull();
    expect((await carol.from('quiz_question_flags').insert({ question_id: quizQuestionId, user_id: carolId, reason: 'unclear' })).error).toBeNull();
    expect((await dave.from('shared_quiz_questions').select('id').eq('id', quizQuestionId)).data).toEqual([]);
    expect((await owner.from('shared_quiz_questions').select('id, is_hidden').eq('id', quizQuestionId).single()).data?.is_hidden).toBe(true);
  });

  it('5. audit_logs, subscriptions & analytics_events isolation + UUID default', async () => {
    expect((await alice.from('audit_logs').select('id').in('id', created.auditIds)).data).toEqual([]);
    expect((await owner.from('audit_logs').select('id').in('id', created.auditIds)).data).toHaveLength(1);
    expectPgError((await alice.from('audit_logs').insert({ actor_id: aliceId, action: 'forge', target_table: 'profiles' })).error, '42501');

    expect((await alice.from('subscriptions').select('id').in('id', created.subscriptionIds)).data).toEqual([]);
    expect((await bob.from('subscriptions').select('id').in('id', created.subscriptionIds)).data).toHaveLength(1);
    expect((await owner.from('subscriptions').select('id').in('id', created.subscriptionIds)).data).toHaveLength(1);
    expectPgError((await alice.from('subscriptions').insert({ user_id: aliceId, status: 'active', current_period_end: new Date().toISOString() })).error, '42501');

    // RETURNING on analytics_events fails with 42501 (student lacks SELECT policy) and aborts insert
    expectPgError((await alice.from('analytics_events').insert({ user_id: aliceId, event_name: 'test_evt_aborted' }).select('event_id')).error, '42501');
    expect((await owner.from('analytics_events').select('event_id').eq('event_name', 'test_evt_aborted')).data).toEqual([]);

    // Plain insert succeeds with auto-generated UUID
    expect((await alice.from('analytics_events').insert({ user_id: aliceId, event_name: 'test_evt_plain' })).error).toBeNull();
    const ownerEvts = await owner.from('analytics_events').select('event_id').eq('user_id', aliceId).eq('event_name', 'test_evt_plain');
    expect(ownerEvts.error).toBeNull();
    expect(ownerEvts.data).toHaveLength(1);
    const createdEventId = ownerEvts.data?.[0]?.event_id;
    expect(createdEventId).toBeTruthy();
    created.analyticsIds.push(createdEventId!);
  });

  it('6. Pods, pod members, chat threads & messages: privacy, cap P0001, leave/kick, reply guard & archive read-only', async () => {
    const openPod = await bob.from('course_pods').insert({ course_offering_id: offeringId1, name: 'Open Cap-2', check_in_slot: 'Fri 5pm', join_policy: 'open', max_members: 2, created_by: bobId }).select('id').single();
    expect(openPod.error).toBeNull();
    const openPodId = openPod.data!.id;
    created.podIds.push(openPodId);

    const gatedPod = await bob.from('course_pods').insert({ course_offering_id: offeringId1, name: 'Gated Pod', check_in_slot: 'Sat 5pm', join_policy: 'approval_required', created_by: bobId }).select('id').single();
    expect(gatedPod.error).toBeNull();
    const gatedPodId = gatedPod.data!.id;
    created.podIds.push(gatedPodId);

    // Non-creator cannot update or delete pod; cannot insert inactive pod
    expectPgError((await alice.from('course_pods').insert({ course_offering_id: offeringId1, name: 'Bad', check_in_slot: 'Mon', status: 'inactive', created_by: aliceId })).error, '42501');
    expect((await alice.from('course_pods').update({ name: 'Hijacked' }).eq('id', openPodId).select('id')).data).toEqual([]);
    expectPgError((await bob.from('course_pods').delete().eq('id', openPodId)).error, '42501');

    expect((await bob.from('course_pod_members').insert({ pod_id: openPodId, user_id: bobId, role: 'leader' })).error).toBeNull();
    expect((await bob.from('course_pod_members').insert({ pod_id: gatedPodId, user_id: bobId, role: 'leader' })).error).toBeNull();

    // Discovery allowed; rosters hidden from non-member Carol
    expect((await carol.from('course_pods').select('id').eq('id', openPodId)).data).toHaveLength(1);
    expect((await carol.from('course_pod_members').select('user_id').eq('pod_id', openPodId)).data).toEqual([]);
    expect((await carol.from('course_pod_members').select('user_id').eq('pod_id', gatedPodId)).data).toEqual([]);

    // Alice joins openPod (2/2 full); Carol rejected with exact P0001 cap error
    expect((await alice.from('course_pod_members').insert({ pod_id: openPodId, user_id: aliceId, role: 'member' })).error).toBeNull();
    expectPgError((await carol.from('course_pod_members').insert({ pod_id: openPodId, user_id: carolId, role: 'member' })).error, 'P0001', /maximum capacity/i);
    expect((await alice.from('course_pod_members').select('user_id').eq('pod_id', openPodId)).data).toHaveLength(2);

    // Approval-required bypass, self-leader, UPDATE denied; non-member DELETE affects 0 rows; creator & self DELETE work
    expectPgError((await alice.from('course_pod_members').insert({ pod_id: gatedPodId, user_id: aliceId, role: 'member' })).error, '42501');
    expectPgError((await carol.from('course_pod_members').insert({ pod_id: gatedPodId, user_id: carolId, role: 'leader' })).error, '42501');
    expectPgError((await alice.from('course_pod_members').update({ role: 'leader' }).eq('pod_id', openPodId).eq('user_id', aliceId)).error, '42501');
    expect((await carol.from('course_pod_members').delete().eq('pod_id', openPodId).eq('user_id', aliceId).select('user_id')).data).toEqual([]);
    expect((await alice.from('course_pod_members').delete().eq('pod_id', openPodId).eq('user_id', aliceId).select('user_id')).data).toHaveLength(1);
    expect((await alice.from('course_pod_members').insert({ pod_id: openPodId, user_id: aliceId, role: 'member' })).error).toBeNull();

    // Chat threads & messages: creator INSERT...RETURNING succeeds; unauthorized reads/creates denied; cross-thread reply denied
    const openThread = await bob.from('chat_threads').insert({ kind: 'pod', pod_id: openPodId }).select('id').single();
    expect(openThread.error).toBeNull();
    created.threadIds.push(openThread.data!.id);

    const gatedThread = await bob.from('chat_threads').insert({ kind: 'pod', pod_id: gatedPodId }).select('id').single();
    expect(gatedThread.error).toBeNull();
    created.threadIds.push(gatedThread.data!.id);

    // Authorized member Alice reads openThread only; non-member Carol reads neither; non-creators cannot create threads
    expect((await alice.from('chat_threads').select('id').eq('id', openThread.data!.id)).data).toHaveLength(1);
    expect((await alice.from('chat_threads').select('id').eq('id', gatedThread.data!.id)).data).toEqual([]);
    expect((await carol.from('chat_threads').select('id').in('id', [openThread.data!.id, gatedThread.data!.id])).data).toEqual([]);
    expect((await owner.from('chat_threads').select('id').in('id', [openThread.data!.id, gatedThread.data!.id])).data).toHaveLength(2);
    expectPgError((await alice.from('chat_threads').insert({ kind: 'pod', pod_id: openPodId })).error, '42501');
    expectPgError((await carol.from('chat_threads').insert({ kind: 'pod', pod_id: gatedPodId })).error, '42501');

    const gatedMsg = await bob.from('chat_messages').insert({ thread_id: gatedThread.data!.id, sender_id: bobId, kind: 'text', body: 'Private gated msg' }).select('id').single();
    expect(gatedMsg.error).toBeNull();
    created.messageIds.push(gatedMsg.data!.id);

    expectPgError((await alice.from('chat_messages').insert({ thread_id: openThread.data!.id, sender_id: aliceId, kind: 'text', body: 'Cross reply', reply_to_message_id: gatedMsg.data!.id })).error, '42501');

    const openMsg = await alice.from('chat_messages').insert({ thread_id: openThread.data!.id, sender_id: aliceId, kind: 'text', body: 'Valid msg' }).select('id').single();
    expect(openMsg.error).toBeNull();
    created.messageIds.push(openMsg.data!.id);
    expectPgError((await alice.from('chat_messages').update({ body: 'Edited' }).eq('id', openMsg.data!.id)).error, '42501');
    expect((await bob.from('chat_messages').delete().eq('id', openMsg.data!.id).select('id')).data).toEqual([]);

    // Deactivate openPod -> member history (thread + messages) readable, new sends DENIED (42501),
    // archived non-member creator CANNOT read thread, and new thread on inactive pod DENIED (42501)
    expect((await bob.from('course_pods').update({ status: 'inactive' }).eq('id', openPodId)).error).toBeNull();
    expect((await alice.from('chat_threads').select('id').eq('id', openThread.data!.id)).data).toHaveLength(1);
    expect((await alice.from('chat_messages').select('id').eq('id', openMsg.data!.id)).data).toHaveLength(1);
    expectPgError((await alice.from('chat_messages').insert({ thread_id: openThread.data!.id, sender_id: aliceId, kind: 'text', body: 'After archive' })).error, '42501');
    expect((await carol.from('course_pod_members').select('user_id').eq('pod_id', openPodId)).data).toEqual([]);
    expect((await alice.from('chat_messages').delete().eq('id', openMsg.data!.id).select('id')).data).toHaveLength(1);

    // Creator-only pod (bob is creator, NOT in course_pod_members): can read/create while active, loses SELECT once archived
    const creatorOnlyPod = await bob.from('course_pods').insert({ course_offering_id: offeringId1, name: 'Creator-Only Archive Pod', check_in_slot: 'Sat 2pm', created_by: bobId }).select('id').single();
    expect(creatorOnlyPod.error).toBeNull();
    created.podIds.push(creatorOnlyPod.data!.id);
    const creatorOnlyThread = await bob.from('chat_threads').insert({ kind: 'pod', pod_id: creatorOnlyPod.data!.id }).select('id').single();
    expect(creatorOnlyThread.error).toBeNull();
    created.threadIds.push(creatorOnlyThread.data!.id);
    expect((await bob.from('course_pods').update({ status: 'inactive' }).eq('id', creatorOnlyPod.data!.id)).error).toBeNull();
    expect((await bob.from('chat_threads').select('id').eq('id', creatorOnlyThread.data!.id)).data).toEqual([]);

    const inactivePod = await bob.from('course_pods').insert({ course_offering_id: offeringId1, name: 'No-Thread Pod', check_in_slot: 'Sun', created_by: bobId }).select('id').single();
    expect(inactivePod.error).toBeNull();
    created.podIds.push(inactivePod.data!.id);
    expect((await bob.from('course_pods').update({ status: 'inactive' }).eq('id', inactivePod.data!.id)).error).toBeNull();
    expectPgError((await bob.from('chat_threads').insert({ kind: 'pod', pod_id: inactivePod.data!.id })).error, '42501');
  });

  it('7. Partner requests immutability/transitions, user_blocks (42501 RLS + 23514 CHECK) & post-block read-only DM', async () => {
    // Column-scoped INSERT blocks spoofing created_at, expires_at, or status;
    // authenticated self-block is rejected first by RLS (42501), while service_role hits chk_user_blocks_no_self (23514).
    expectPgError((await alice.from('partner_match_requests').insert({ requester_id: aliceId, recipient_id: bobId, expires_at: '2099-01-01T00:00:00Z' })).error, '42501');
    expectPgError((await alice.from('partner_match_requests').insert({ requester_id: aliceId, recipient_id: bobId, created_at: '2020-01-01T00:00:00Z' })).error, '42501');
    expectPgError((await alice.from('partner_match_requests').insert({ requester_id: aliceId, recipient_id: bobId, status: 'accepted' })).error, '42501');
    expectPgError((await alice.from('user_blocks').insert({ blocker_id: aliceId, blocked_id: aliceId })).error, '42501');
    expectPgError((await admin.from('user_blocks').insert({ blocker_id: aliceId, blocked_id: aliceId })).error, '23514');
    expectPgError((await alice.from('user_blocks').insert({ blocker_id: bobId, blocked_id: carolId })).error, '42501');

    const req1 = await alice.from('partner_match_requests').insert({ requester_id: aliceId, recipient_id: bobId, course_offering_id: offeringId1, intro_note: 'Revision' }).select('id').single();
    expect(req1.error).toBeNull();
    created.requestIds.push(req1.data!.id);

    // Requester AND recipient identity/metadata tampering denied (42501)
    expectPgError((await alice.from('partner_match_requests').update({ status: 'accepted' }).eq('id', req1.data!.id)).error, '42501');
    expectPgError((await alice.from('partner_match_requests').update({ requester_id: carolId, status: 'cancelled' }).eq('id', req1.data!.id)).error, '42501');
    expectPgError((await alice.from('partner_match_requests').update({ recipient_id: carolId, status: 'cancelled' }).eq('id', req1.data!.id)).error, '42501');
    expectPgError((await alice.from('partner_match_requests').update({ course_offering_id: offeringId2, status: 'cancelled' }).eq('id', req1.data!.id)).error, '42501');
    expectPgError((await alice.from('partner_match_requests').update({ intro_note: 'Tampered', status: 'cancelled' }).eq('id', req1.data!.id)).error, '42501');
    expectPgError((await alice.from('partner_match_requests').update({ expires_at: '2099-01-01T00:00:00Z', status: 'cancelled' }).eq('id', req1.data!.id)).error, '42501');
    expectPgError((await alice.from('partner_match_requests').update({ created_at: '2020-01-01T00:00:00Z', status: 'cancelled' }).eq('id', req1.data!.id)).error, '42501');
    expectPgError((await bob.from('partner_match_requests').update({ requester_id: carolId, status: 'accepted' }).eq('id', req1.data!.id)).error, '42501');
    expectPgError((await bob.from('partner_match_requests').update({ recipient_id: carolId, status: 'accepted' }).eq('id', req1.data!.id)).error, '42501');
    expectPgError((await alice.from('partner_match_requests').delete().eq('id', req1.data!.id)).error, '42501');

    // Third-party Carol cannot view or update req1
    expect((await carol.from('partner_match_requests').select('id').eq('id', req1.data!.id)).data).toEqual([]);
    expect((await carol.from('partner_match_requests').update({ status: 'declined' }).eq('id', req1.data!.id).select('id')).data).toEqual([]);

    // Requester cancels pending -> cancelled; cannot re-accept after cancelled
    expect((await alice.from('partner_match_requests').update({ status: 'cancelled' }).eq('id', req1.data!.id)).error).toBeNull();
    expectPgError((await bob.from('partner_match_requests').update({ status: 'accepted' }).eq('id', req1.data!.id)).error, '42501');

    // Recipient declines pending -> declined; cannot accept afterwards
    const reqDecline = await alice.from('partner_match_requests').insert({ requester_id: aliceId, recipient_id: daveId }).select('id').single();
    expect(reqDecline.error).toBeNull();
    created.requestIds.push(reqDecline.data!.id);
    expect((await dave.from('partner_match_requests').update({ status: 'declined' }).eq('id', reqDecline.data!.id)).error).toBeNull();
    expectPgError((await dave.from('partner_match_requests').update({ status: 'accepted' }).eq('id', reqDecline.data!.id)).error, '42501');

    // Expired request cannot be accepted
    const expReq = await admin.from('partner_match_requests').insert({ requester_id: aliceId, recipient_id: carolId, expires_at: new Date(Date.now() - 60_000).toISOString() }).select('id').single();
    expect(expReq.error).toBeNull();
    created.requestIds.push(expReq.data!.id);
    expectPgError((await carol.from('partner_match_requests').update({ status: 'accepted' }).eq('id', expReq.data!.id)).error, '42501');

    // Accepted match + client cannot create partner_dm thread directly + server creates DM + bidirectional block + unblock + unmatch
    const req2 = await alice.from('partner_match_requests').insert({ requester_id: aliceId, recipient_id: bobId }).select('id').single();
    expect(req2.error).toBeNull();
    created.requestIds.push(req2.data!.id);
    expect((await bob.from('partner_match_requests').update({ status: 'accepted' }).eq('id', req2.data!.id)).error).toBeNull();
    expectPgError((await alice.from('chat_threads').insert({ kind: 'partner_dm', match_request_id: req2.data!.id })).error, '42501');

    const dm = await admin.from('chat_threads').insert({ kind: 'partner_dm', match_request_id: req2.data!.id }).select('id').single();
    expect(dm.error).toBeNull();
    created.threadIds.push(dm.data!.id);

    // Partner DM thread is visible ONLY to accepted match participants (Alice, Bob) and platform owner, never third-party Carol
    expect((await alice.from('chat_threads').select('id').eq('id', dm.data!.id)).data).toHaveLength(1);
    expect((await bob.from('chat_threads').select('id').eq('id', dm.data!.id)).data).toHaveLength(1);
    expect((await carol.from('chat_threads').select('id').eq('id', dm.data!.id)).data).toEqual([]);
    expect((await owner.from('chat_threads').select('id').eq('id', dm.data!.id)).data).toHaveLength(1);

    const dmMsg = await alice.from('chat_messages').insert({ thread_id: dm.data!.id, sender_id: aliceId, kind: 'text', body: 'Notes before block' }).select('id').single();
    expect(dmMsg.error).toBeNull();
    created.messageIds.push(dmMsg.data!.id);
    expect((await carol.from('chat_messages').select('id').eq('id', dmMsg.data!.id)).data).toEqual([]);

    // Bob blocks Alice -> Alice sees 0 rows & cannot delete Bob's block; history stays readable; NEITHER can send DMs or requests
    expect((await bob.from('user_blocks').insert({ blocker_id: bobId, blocked_id: aliceId })).error).toBeNull();
    expect((await alice.from('user_blocks').select('*')).data).toEqual([]);
    expect((await alice.from('user_blocks').delete().eq('blocker_id', bobId).eq('blocked_id', aliceId).select('blocker_id')).data).toEqual([]);
    expect((await alice.from('chat_messages').select('id').eq('id', dmMsg.data!.id)).data).toHaveLength(1);
    expect((await bob.from('chat_messages').select('id').eq('id', dmMsg.data!.id)).data).toHaveLength(1);
    expectPgError((await alice.from('chat_messages').insert({ thread_id: dm.data!.id, sender_id: aliceId, kind: 'text', body: 'Blocked' })).error, '42501');
    expectPgError((await bob.from('chat_messages').insert({ thread_id: dm.data!.id, sender_id: bobId, kind: 'text', body: 'Blocked' })).error, '42501');
    expectPgError((await alice.from('partner_match_requests').insert({ requester_id: aliceId, recipient_id: bobId })).error, '42501');
    expectPgError((await bob.from('partner_match_requests').insert({ requester_id: bobId, recipient_id: aliceId })).error, '42501');

    // Bob unblocks Alice -> own DELETE succeeds; accepted -> unmatched succeeds & revokes partner_dm thread and message access
    expect((await bob.from('user_blocks').delete().eq('blocker_id', bobId).eq('blocked_id', aliceId).select('blocker_id')).data).toHaveLength(1);
    expect((await alice.from('partner_match_requests').update({ status: 'unmatched' }).eq('id', req2.data!.id)).error).toBeNull();
    expect((await alice.from('chat_threads').select('id').eq('id', dm.data!.id)).data).toEqual([]);
    expect((await bob.from('chat_threads').select('id').eq('id', dm.data!.id)).data).toEqual([]);
    expect((await alice.from('chat_messages').select('id').eq('id', dmMsg.data!.id)).data).toEqual([]);
    expect((await bob.from('chat_messages').select('id').eq('id', dmMsg.data!.id)).data).toEqual([]);
  });
});

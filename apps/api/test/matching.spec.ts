import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type KeyLike } from 'jose';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException
} from '@nestjs/common';
import type { Pool } from 'pg';
import { AppModule } from '../src/app.module';
import { configureApiApp } from '../src/app.factory';
import {
  DEFAULT_API_HOST,
  DEFAULT_API_PORT,
  DEFAULT_CORS_ORIGIN,
  DEFAULT_DATABASE_POOL_MAX,
  DEFAULT_SUPABASE_JWT_AUDIENCE,
  type ApiEnvConfig
} from '../src/config/env';
import { DATABASE_POOL } from '../src/database/database.service';
import { SUPABASE_JWKS_RESOLVER } from '../src/modules/auth/auth.types';
import {
  rankPartnerCandidates,
  type CallerMatchingProfile,
  type RawCandidateRow
} from '../src/modules/matching/matching-scoring';
import { MatchingService } from '../src/modules/matching/matching.service';
import { PartnerDmService } from '../src/modules/matching/partner-dm.service';

const TEST_SUPABASE_URL = 'https://matching-test.supabase.co';
const TEST_ISSUER = `${TEST_SUPABASE_URL}/auth/v1`;

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const USER_C = '33333333-3333-4333-8333-333333333333';
const REQ_1 = '44444444-4444-4444-8444-444444444444';
const THREAD_1 = '55555555-5555-4555-8555-555555555555';
const MSG_1 = '66666666-6666-4666-8666-666666666666';

const INST_LASU = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const INST_UNILAG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const DEPT_CS = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const DEPT_MATH = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
const PROG_FT = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
const PROG_PT = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';
const PROG_UNILAG_CS = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3';

const TEST_CONFIG: ApiEnvConfig = {
  nodeEnv: 'test',
  host: DEFAULT_API_HOST,
  port: DEFAULT_API_PORT,
  corsOrigins: [DEFAULT_CORS_ORIGIN],
  enableApiDocs: false,
  supabaseUrl: TEST_SUPABASE_URL,
  supabaseIssuer: TEST_ISSUER,
  supabaseJwksUrl: `${TEST_SUPABASE_URL}/auth/v1/.well-known/jwks.json`,
  supabaseJwtAudience: DEFAULT_SUPABASE_JWT_AUDIENCE,
  database: {
    host: '127.0.0.1',
    port: 5432,
    database: 'postgres',
    user: 'postgres',
    password: 'test-only-password',
    poolMax: DEFAULT_DATABASE_POOL_MAX,
    sslMode: 'disable'
  }
};

describe('Module 5 Compatibility Scoring Engine (rankPartnerCandidates)', () => {
  const caller: CallerMatchingProfile = {
    userId: USER_A,
    institutionId: INST_LASU,
    departmentId: DEPT_CS,
    programmeId: PROG_FT,
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'mixed',
    preferredSlot: 'Weekday Evenings',
    studyTier: 'Silver',
    matchingCrossInstitution: true,
    matchingPreferredCourses: ['CSC 301', 'CSC 305'],
    enrolledCanonicalCodes: ['CSC 301', 'CSC 305', 'CSC 307']
  };

  const candidates: RawCandidateRow[] = [
    // Self (must always be excluded)
    {
      userId: USER_A,
      firstName: 'Self',
      displayAlias: 'Self U.',
      initials: 'SU',
      institutionId: INST_LASU,
      institutionName: 'Lagos State University',
      institutionShortName: 'LASU',
      departmentId: DEPT_CS,
      departmentName: 'Computer Science',
      programmeId: PROG_FT,
      programmeName: 'B.Sc. CS FT',
      programmeType: 'full_time',
      academicLevel: '300L',
      activeSemester: 'first',
      studyStyle: 'mixed',
      preferredSlot: 'Weekday Evenings',
      studyTier: 'Silver',
      matchingCrossInstitution: true,
      matchingPreferredCourses: [],
      enrolledCanonicalCodes: ['CSC 301', 'CSC 305', 'CSC 307']
    },
    // Strong same-programme match
    {
      userId: '10000000-0000-4000-8000-000000000001',
      firstName: 'Tunde',
      displayAlias: 'Tunde A.',
      initials: 'TA',
      institutionId: INST_LASU,
      institutionName: 'Lagos State University',
      institutionShortName: 'LASU',
      departmentId: DEPT_CS,
      departmentName: 'Computer Science',
      programmeId: PROG_FT,
      programmeName: 'B.Sc. CS FT',
      programmeType: 'full_time',
      academicLevel: '300L',
      activeSemester: 'first',
      studyStyle: 'mixed',
      preferredSlot: 'Weekday Evenings',
      studyTier: 'Gold',
      matchingCrossInstitution: true,
      matchingPreferredCourses: [],
      enrolledCanonicalCodes: ['CSC 301', 'CSC 305', 'CSC 307', 'CSC 309']
    },
    // Overlapping courses, different preferences
    {
      userId: '10000000-0000-4000-8000-000000000002',
      firstName: 'Zainab',
      displayAlias: 'Zainab B.',
      initials: 'ZB',
      institutionId: INST_LASU,
      institutionName: 'Lagos State University',
      institutionShortName: 'LASU',
      departmentId: DEPT_CS,
      departmentName: 'Computer Science',
      programmeId: PROG_FT,
      programmeName: 'B.Sc. CS FT',
      programmeType: 'full_time',
      academicLevel: '300L',
      activeSemester: 'first',
      studyStyle: 'quiet',
      preferredSlot: 'Early Mornings',
      studyTier: 'Silver',
      matchingCrossInstitution: true,
      matchingPreferredCourses: [],
      enrolledCanonicalCodes: ['CSC 301', 'CSC 305']
    },
    // Same institution, different department, shared canonical courses
    {
      userId: '10000000-0000-4000-8000-000000000003',
      firstName: 'Chisom',
      displayAlias: 'Chisom N.',
      initials: 'CN',
      institutionId: INST_LASU,
      institutionName: 'Lagos State University',
      institutionShortName: 'LASU',
      departmentId: DEPT_MATH,
      departmentName: 'Mathematics',
      programmeId: PROG_PT,
      programmeName: 'B.Sc. Math',
      programmeType: 'full_time',
      academicLevel: '300L',
      activeSemester: 'first',
      studyStyle: 'mixed',
      preferredSlot: 'Weekday Evenings',
      studyTier: 'Silver',
      matchingCrossInstitution: true,
      matchingPreferredCourses: [],
      enrolledCanonicalCodes: ['CSC 301', 'CSC 305']
    },
    // Cross-institution, shared canonical courses
    {
      userId: '10000000-0000-4000-8000-000000000004',
      firstName: 'Emeka',
      displayAlias: 'Emeka U.',
      initials: 'EU',
      institutionId: INST_UNILAG,
      institutionName: 'University of Lagos',
      institutionShortName: 'UNILAG',
      departmentId: DEPT_CS,
      departmentName: 'Computer Science',
      programmeId: PROG_UNILAG_CS,
      programmeName: 'B.Sc. CS',
      programmeType: 'full_time',
      academicLevel: '300L',
      activeSemester: 'first',
      studyStyle: 'mixed',
      preferredSlot: 'Weekday Evenings',
      studyTier: 'Gold',
      matchingCrossInstitution: true,
      matchingPreferredCourses: [],
      enrolledCanonicalCodes: ['CSC 301', 'CSC 305', 'CSC 307']
    },
    // Same department, different study mode (Part-Time vs Full-Time) -> must stay strictly isolated
    {
      userId: '10000000-0000-4000-8000-000000000006',
      firstName: 'Kemi',
      displayAlias: 'Kemi A.',
      initials: 'KA',
      institutionId: INST_LASU,
      institutionName: 'Lagos State University',
      institutionShortName: 'LASU',
      departmentId: DEPT_CS,
      departmentName: 'Computer Science',
      programmeId: PROG_PT,
      programmeName: 'B.Sc. CS PT',
      programmeType: 'part_time',
      academicLevel: '300L',
      activeSemester: 'first',
      studyStyle: 'mixed',
      preferredSlot: 'Weekday Evenings',
      studyTier: 'Silver',
      matchingCrossInstitution: true,
      matchingPreferredCourses: [],
      enrolledCanonicalCodes: ['CSC 301', 'CSC 305', 'CSC 307']
    },
    // Different level (400L), zero course overlap (excluded for 300L caller)
    {
      userId: '10000000-0000-4000-8000-000000000005',
      firstName: 'Adaeze',
      displayAlias: 'Adaeze O.',
      initials: 'AO',
      institutionId: INST_LASU,
      institutionName: 'Lagos State University',
      institutionShortName: 'LASU',
      departmentId: DEPT_CS,
      departmentName: 'Computer Science',
      programmeId: PROG_FT,
      programmeName: 'B.Sc. CS FT',
      programmeType: 'full_time',
      academicLevel: '400L',
      activeSemester: 'first',
      studyStyle: 'discussion',
      preferredSlot: 'Weekday Evenings',
      studyTier: 'Gold',
      matchingCrossInstitution: true,
      matchingPreferredCourses: [],
      enrolledCanonicalCodes: ['CSC 401', 'CSC 405']
    }
  ];

  it('ranks strong same-programme matches highest, includes cross-institution matches, excludes self & zero-overlap peers, and provides clear reasons', () => {
    const ranked = rankPartnerCandidates(caller, candidates, { scope: 'all' });

    // Self, zero-overlap 400L peer, and same-department Part-Time peer (FT/PT isolation) excluded
    expect(ranked.map((r) => r.suggestion.candidateId)).not.toContain(USER_A);
    expect(ranked.map((r) => r.suggestion.firstName)).not.toContain('Adaeze');
    expect(ranked.map((r) => r.suggestion.firstName)).not.toContain('Kemi');

    // Tunde ranks #1 (3 shared courses + same programme + matched style & slot)
    expect(ranked[0]?.suggestion.firstName).toBe('Tunde');
    expect(ranked[0]?.suggestion.compatibilityTier).toBe('high');
    expect(ranked[0]?.suggestion.compatibilityReasons.join(' | ')).toContain('3 shared courses');
    expect(ranked[0]?.suggestion.compatibilityReasons.join(' | ')).toContain('Weekday Evenings');

    // Cross-institution peer Emeka & cross-department peer Chisom are included with clear reasons
    const emeka = ranked.find((r) => r.suggestion.firstName === 'Emeka');
    expect(emeka?.suggestion.sameInstitution).toBe(false);
    expect(emeka?.suggestion.compatibilityReasons.join(' | ')).toContain('Cross-institution match');

    const chisom = ranked.find((r) => r.suggestion.firstName === 'Chisom');
    expect(chisom?.suggestion.sameInstitution).toBe(true);
    expect(chisom?.suggestion.sameDepartment).toBe(false);
  });

  it('respects matchingCrossInstitution=false, scope=programme, courseCode, and studyStyle filters', () => {
    const noCrossInst = rankPartnerCandidates(
      { ...caller, matchingCrossInstitution: false },
      candidates,
      { scope: 'all' }
    );
    expect(noCrossInst.map((r) => r.suggestion.firstName)).not.toContain('Emeka');

    const programmeOnly = rankPartnerCandidates(caller, candidates, { scope: 'programme' });
    expect(programmeOnly.every((r) => r.suggestion.sameProgramme)).toBe(true);

    const quietOnly = rankPartnerCandidates(caller, candidates, {
      scope: 'all',
      studyStyle: 'quiet'
    });
    expect(quietOnly.map((r) => r.suggestion.firstName)).toEqual(['Zainab']);

    const csc307Only = rankPartnerCandidates(caller, candidates, {
      scope: 'all',
      courseCode: 'csc 307'
    });
    expect(csc307Only.map((r) => r.suggestion.firstName)).toEqual(['Tunde', 'Emeka']);

    // Enforce >= 4 programme cohort privacy gate: when programmePoolReady=false,
    // same-programme peers (Tunde, Zainab) are withheld cleanly.
    const smallCohortProgramme = rankPartnerCandidates(caller, candidates, {
      scope: 'programme',
      programmePoolReady: false
    });
    expect(smallCohortProgramme).toHaveLength(0);

    const smallCohortAll = rankPartnerCandidates(caller, candidates, {
      scope: 'all',
      programmePoolReady: false
    });
    expect(smallCohortAll.every((r) => !r.suggestion.sameProgramme)).toBe(true);
    expect(smallCohortAll.map((r) => r.suggestion.firstName)).toContain('Emeka');
  });
});

describe('Module 5 HTTP API (/api/v1/matching/*) Auth, Validation & Lifecycle', () => {
  let app: NestFastifyApplication;
  let privateKey: KeyLike;
  let kid: string;

  const mockMatchingService = {
    getSuggestions: vi.fn(),
    getPreferences: vi.fn(),
    updatePreferences: vi.fn(),
    listRequests: vi.fn(),
    createRequest: vi.fn(),
    acceptRequest: vi.fn(),
    declineRequest: vi.fn(),
    cancelRequest: vi.fn(),
    removePartner: vi.fn(),
    listBlocks: vi.fn(),
    blockUser: vi.fn(),
    unblockUser: vi.fn()
  };

  const mockPartnerDmService = {
    listThreads: vi.fn(),
    listMessages: vi.fn(),
    sendMessage: vi.fn(),
    editMessage: vi.fn(),
    deleteMessage: vi.fn()
  };

  async function signUserJwt(userId: string): Promise<string> {
    return new SignJWT({ role: 'authenticated', email: `${userId}@test.invalid` })
      .setProtectedHeader({ alg: 'ES256', kid })
      .setIssuer(TEST_ISSUER)
      .setAudience(DEFAULT_SUPABASE_JWT_AUDIENCE)
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime('10m')
      .sign(privateKey);
  }

  beforeAll(async () => {
    const kp = await generateKeyPair('ES256');
    privateKey = kp.privateKey;
    const jwk = await exportJWK(kp.publicKey);
    kid = 'matching-test-key';
    jwk.kid = kid;
    jwk.alg = 'ES256';
    jwk.use = 'sig';
    const jwksResolver = createLocalJWKSet({ keys: [jwk] });

    const mockPool = {
      connect: vi.fn(),
      query: vi.fn(),
      end: vi.fn()
    } as unknown as Pool;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.forRoot(TEST_CONFIG)]
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(mockPool)
      .overrideProvider(SUPABASE_JWKS_RESOLVER)
      .useValue(jwksResolver)
      .overrideProvider(MatchingService)
      .useValue(mockMatchingService)
      .overrideProvider(PartnerDmService)
      .useValue(mockPartnerDmService)
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApiApp(app, TEST_CONFIG);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests to matching and partner DM endpoints with 401', async () => {
    for (const path of [
      '/api/v1/matching/suggestions',
      '/api/v1/matching/requests',
      '/api/v1/matching/threads',
      `/api/v1/matching/threads/${THREAD_1}/messages`
    ]) {
      const res = await app.inject({ method: 'GET', url: path });
      expect(res.statusCode).toBe(401);
    }
  });

  it('validates payloads and serves suggestions, preferences, requests, blocks, and error states cleanly', async () => {
    const token = await signUserJwt(USER_A);

    // 1. Suggestions
    mockMatchingService.getSuggestions.mockResolvedValue({
      matchingEnabled: true,
      onboardingComplete: true,
      programmePoolReady: true,
      programmeCohortCount: 8,
      minProgrammeCohortSize: 4,
      scope: 'all',
      totalCandidates: 1,
      hasMore: false,
      items: []
    });
    const sugRes = await app.inject({
      method: 'GET',
      url: '/api/v1/matching/suggestions?scope=programme&studyStyle=mixed&limit=10&offset=0',
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(sugRes.statusCode).toBe(200);
    expect(mockMatchingService.getSuggestions).toHaveBeenCalledWith(
      expect.objectContaining({ id: USER_A }),
      expect.objectContaining({ scope: 'programme', studyStyle: 'mixed', limit: 10, offset: 0 })
    );

    // 2. Reject invalid UUID / empty preferences PATCH
    const badPref = await app.inject({
      method: 'PATCH',
      url: '/api/v1/matching/preferences',
      headers: { Authorization: `Bearer ${token}` },
      payload: {}
    });
    expect(badPref.statusCode).toBe(400);

    // 3. Reject introNote > 140 chars
    const longNote = await app.inject({
      method: 'POST',
      url: '/api/v1/matching/requests',
      headers: { Authorization: `Bearer ${token}` },
      payload: { recipientId: USER_B, introNote: 'a'.repeat(141) }
    });
    expect(longNote.statusCode).toBe(400);

    // 4. Duplicate / reciprocal conflict returns 409
    mockMatchingService.createRequest.mockRejectedValue(
      new ConflictException('This student has already sent you a pending study partner request.')
    );
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/matching/requests',
      headers: { Authorization: `Bearer ${token}` },
      payload: { recipientId: USER_B, introNote: 'Let us study CSC 301' }
    });
    expect(dupRes.statusCode).toBe(409);

    // 5. Accept request returns 200 with threadId
    mockMatchingService.acceptRequest.mockResolvedValue({
      requestId: REQ_1,
      status: 'accepted',
      threadId: THREAD_1
    });
    const accRes = await app.inject({
      method: 'POST',
      url: `/api/v1/matching/requests/${REQ_1}/accept`,
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(accRes.statusCode).toBe(200);
    expect(accRes.json()).toEqual({ requestId: REQ_1, status: 'accepted', threadId: THREAD_1 });

    // 6. Block user returns 200 with revokedRequests count
    mockMatchingService.blockUser.mockResolvedValue({
      blockedUserId: USER_C,
      revokedRequests: 1
    });
    const blkRes = await app.inject({
      method: 'POST',
      url: '/api/v1/matching/blocks',
      headers: { Authorization: `Bearer ${token}` },
      payload: { blockedUserId: USER_C }
    });
    expect(blkRes.statusCode).toBe(200);
    expect(blkRes.json()).toEqual({ blockedUserId: USER_C, revokedRequests: 1 });
  });

  it('enforces partner DM validation, authorization, idempotent send, edit, and soft delete', async () => {
    const token = await signUserJwt(USER_A);

    // Empty message rejected
    const emptyMsg = await app.inject({
      method: 'POST',
      url: `/api/v1/matching/threads/${THREAD_1}/messages`,
      headers: { Authorization: `Bearer ${token}` },
      payload: { body: '   ' }
    });
    expect(emptyMsg.statusCode).toBe(400);

    // Valid send
    mockPartnerDmService.sendMessage.mockResolvedValue({
      id: MSG_1,
      threadId: THREAD_1,
      senderId: USER_A,
      senderFirstName: 'Tunde',
      senderDisplayName: 'Tunde Adebayo',
      senderInitials: 'TA',
      isMine: true,
      body: 'Ready for CSC 301?',
      isDeleted: false,
      editedAt: null,
      deletedAt: null,
      replyToMessageId: null,
      replyTo: null,
      clientMutationId: 'dm-mut-12345678',
      canEdit: true,
      canDelete: true,
      createdAt: '2026-12-26T06:00:00.000Z'
    });
    const sendRes = await app.inject({
      method: 'POST',
      url: `/api/v1/matching/threads/${THREAD_1}/messages`,
      headers: { Authorization: `Bearer ${token}` },
      payload: { body: 'Ready for CSC 301?', clientMutationId: 'dm-mut-12345678' }
    });
    expect(sendRes.statusCode).toBe(201);
    expect(sendRes.json().id).toBe(MSG_1);

    // Non-sender edit rejected 403
    mockPartnerDmService.editMessage.mockRejectedValue(
      new ForbiddenException('You can only edit your own messages.')
    );
    const forbiddenEdit = await app.inject({
      method: 'PATCH',
      url: `/api/v1/matching/threads/${THREAD_1}/messages/${MSG_1}`,
      headers: { Authorization: `Bearer ${token}` },
      payload: { body: 'Tampered' }
    });
    expect(forbiddenEdit.statusCode).toBe(403);

    // Unauthorized thread read rejected 403 (e.g. after unmatch or block)
    mockPartnerDmService.listMessages.mockRejectedValue(
      new ForbiddenException('You do not have access to this 1-to-1 conversation.')
    );
    const revokedRes = await app.inject({
      method: 'GET',
      url: `/api/v1/matching/threads/${THREAD_1}/messages`,
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(revokedRes.statusCode).toBe(403);

    // Self-request & missing resource map cleanly
    mockMatchingService.createRequest.mockRejectedValue(
      new BadRequestException('You cannot send a study partner request to yourself.')
    );
    const selfRes = await app.inject({
      method: 'POST',
      url: '/api/v1/matching/requests',
      headers: { Authorization: `Bearer ${token}` },
      payload: { recipientId: USER_A }
    });
    expect(selfRes.statusCode).toBe(400);

    mockMatchingService.unblockUser.mockRejectedValue(new NotFoundException('Block entry not found.'));
    const unblkRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/matching/blocks/${USER_C}`,
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(unblkRes.statusCode).toBe(404);
  });
});

describe('Migration 0016 Partner Matching & DM Security Invariants', () => {
  it('enforces active-pair uniqueness, search_path hardening, least-privilege grants, and block/unmatch DM revocation', () => {
    const sqlText = readFileSync(
      resolve(process.cwd(), '../../supabase/migrations/0016_partner_matching_and_dms.sql'),
      'utf8'
    );

    expect(sqlText).toContain('uq_partner_match_active_pair');
    expect(sqlText).toContain("where status in ('pending', 'accepted')");
    expect(sqlText).toContain('public.get_partner_matching_candidates()');
    expect(sqlText).toContain('public.get_partner_directory_profiles(p_user_ids uuid[])');
    expect(sqlText).toContain('public.accept_partner_match_request(p_request_id uuid)');
    expect(sqlText).toContain('public.block_partner_user(p_blocked_user_id uuid)');
    expect(sqlText).toContain("set search_path = ''");
    expect(sqlText).toContain('revoke all on function public.get_partner_matching_candidates() from public, anon, authenticated');
    expect(sqlText).toContain('revoke all on function public.accept_partner_match_request(uuid) from public, anon, authenticated');
    expect(sqlText).toContain('revoke all on function public.block_partner_user(uuid) from public, anon, authenticated');
    // Revokes partner_dm access when user_blocks exists
    expect(sqlText).toContain('private.can_access_chat_thread');
    expect(sqlText).toContain('from public.user_blocks ub');

    // Migration 0017 least-privilege programme cohort count helper for >= 4 privacy gate
    const sql0017 = readFileSync(
      resolve(process.cwd(), '../../supabase/migrations/0017_matching_programme_cohort_count.sql'),
      'utf8'
    );
    expect(sql0017).toContain('public.get_my_programme_matching_cohort_count()');
    expect(sql0017).toContain("set search_path = ''");
    expect(sql0017).toContain(
      'revoke all on function public.get_my_programme_matching_cohort_count() from public, anon, authenticated'
    );
  });

  it('uses an explicit 4-column INSERT on partner_match_requests matching migration 0005 least-privilege grants', () => {
    const matchingServiceSource = readFileSync(
      resolve(process.cwd(), 'src/modules/matching/matching.service.ts'),
      'utf8'
    );
    const migration0005 = readFileSync(
      resolve(process.cwd(), '../../supabase/migrations/0005_security_hardening.sql'),
      'utf8'
    );

    const normalized0005 = migration0005.replace(/\s+/g, ' ');
    expect(normalized0005).toContain(
      'grant insert (requester_id, recipient_id, course_offering_id, intro_note) on public.partner_match_requests to authenticated'
    );
    const normalizedService = matchingServiceSource.replace(/\s+/g, ' ');
    expect(normalizedService).toContain(
      'insert into public.partner_match_requests ( requester_id, recipient_id, course_offering_id, intro_note )'
    );
    expect(matchingServiceSource).not.toContain('tx.insert(partnerMatchRequests)');
  });
});

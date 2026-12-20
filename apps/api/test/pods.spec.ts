import 'reflect-metadata';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type KeyLike } from 'jose';
import type { Pool, PoolClient } from 'pg';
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

const TEST_SUPABASE_URL = 'https://pods-test.supabase.co';
const TEST_ISSUER = `${TEST_SUPABASE_URL}/auth/v1`;

const CREATOR_ID = '11111111-1111-4111-8111-111111111111';
const CLASSMATE_ID = '22222222-2222-4222-8222-222222222222';
const OUTSIDER_ID = '33333333-3333-4333-8333-333333333333';

const COURSE_301_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COURSE_305_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const POD_1_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const POD_2_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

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

interface RecordedDbQuery {
  text: string;
  values?: unknown[];
  rowMode?: string;
}

interface MockState {
  enrolledCourseIdsByUser: Record<string, string[]>;
  pods: Array<{
    id: string;
    courseOfferingId: string;
    name: string;
    agenda: string | null;
    checkInSlot: string;
    joinPolicy: 'open' | 'approval_required';
    maxMembers: number;
    createdBy: string;
    status: 'active' | 'inactive';
    lastActivityAt: Date;
    createdAt: Date;
    courseCode: string;
    courseTitle: string;
    academicLevel: string;
    semester: 'first' | 'second';
  }>;
  members: Array<{
    podId: string;
    userId: string;
    role: 'leader' | 'member';
    joinedAt: Date;
  }>;
  profilesById: Record<
    string,
    {
      id: string;
      fullName: string;
      firstName: string;
      studyTier: 'New' | 'Bronze' | 'Silver' | 'Gold';
    }
  >;
  simulateCapTriggerErrorOnJoin: boolean;
  simulateActivePodConflictOnJoin: boolean;
  simulateActivePodConflictOnReactivate: boolean;
}

function makeDefaultState(): MockState {
  const now = new Date('2026-12-14T10:00:00.000Z');
  return {
    enrolledCourseIdsByUser: {
      [CREATOR_ID]: [COURSE_301_ID, COURSE_305_ID],
      [CLASSMATE_ID]: [COURSE_301_ID],
      [OUTSIDER_ID]: [COURSE_305_ID]
    },
    pods: [
      {
        id: POD_1_ID,
        courseOfferingId: COURSE_301_ID,
        name: 'CSC 301 Algorithms Sprint',
        agenda: 'Past questions & recursion drills.',
        checkInSlot: 'Tue & Thu · 7:00 PM',
        joinPolicy: 'open',
        maxMembers: 5,
        createdBy: CREATOR_ID,
        status: 'active',
        lastActivityAt: now,
        createdAt: now,
        courseCode: 'CSC 301',
        courseTitle: 'Data Structures & Algorithms',
        academicLevel: '300L',
        semester: 'first'
      }
    ],
    members: [
      {
        podId: POD_1_ID,
        userId: CREATOR_ID,
        role: 'leader',
        joinedAt: now
      }
    ],
    profilesById: {
      [CREATOR_ID]: {
        id: CREATOR_ID,
        fullName: 'Adaeze Okafor',
        firstName: 'Adaeze',
        studyTier: 'Silver'
      },
      [CLASSMATE_ID]: {
        id: CLASSMATE_ID,
        fullName: 'Tunde Bakare',
        firstName: 'Tunde',
        studyTier: 'Bronze'
      },
      [OUTSIDER_ID]: {
        id: OUTSIDER_ID,
        fullName: 'Chidi Eze',
        firstName: 'Chidi',
        studyTier: 'New'
      }
    },
    simulateCapTriggerErrorOnJoin: false,
    simulateActivePodConflictOnJoin: false,
    simulateActivePodConflictOnReactivate: false
  };
}

describe('Course Pods API (/api/v1/pods)', () => {
  let app: NestFastifyApplication;
  let es256PrivateKey: KeyLike;
  let state: MockState;
  let recordedQueries: RecordedDbQuery[];
  let releaseSpy: ReturnType<typeof vi.fn>;
  let endSpy: ReturnType<typeof vi.fn>;

  const signToken = async (userId: string, options?: { amr?: unknown }) => {
    const nowSec = Math.floor(Date.now() / 1000);
    return new SignJWT({
      email: 'student@acadhub.study',
      role: 'authenticated',
      amr: options?.amr ?? [{ method: 'password', timestamp: nowSec }]
    })
      .setProtectedHeader({ alg: 'ES256', typ: 'JWT', kid: 'pods-es256-1' })
      .setSubject(userId)
      .setIssuer(TEST_ISSUER)
      .setAudience(DEFAULT_SUPABASE_JWT_AUDIENCE)
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 300)
      .sign(es256PrivateKey);
  };

  beforeAll(async () => {
    const keyPair = await generateKeyPair('ES256');
    es256PrivateKey = keyPair.privateKey;
    const publicJwk = await exportJWK(keyPair.publicKey);
    const localJwks = createLocalJWKSet({
      keys: [{ ...publicJwk, kid: 'pods-es256-1', alg: 'ES256', use: 'sig' }]
    });

    releaseSpy = vi.fn();
    endSpy = vi.fn(async () => undefined);

    const fakePool = {
      connect: vi.fn(async () => {
        let activeUserId = '';
        const fakeClient = {
          query: vi.fn(
            async (
              queryOrConfig: string | { text: string; values?: unknown[]; rowMode?: string },
              values?: unknown[]
            ) => {
              const text = typeof queryOrConfig === 'string' ? queryOrConfig : queryOrConfig.text;
              const params =
                typeof queryOrConfig === 'string' ? values : (queryOrConfig.values ?? values);
              const rowMode = typeof queryOrConfig === 'string' ? undefined : queryOrConfig.rowMode;
              recordedQueries.push({ text, values: params, rowMode });

              const lower = text.toLowerCase();

              if (lower.includes("set_config('request.jwt.claims'")) {
                activeUserId = String(params?.[1] ?? '');
                return { rows: [] };
              }
              if (
                lower === 'begin' ||
                lower === 'commit' ||
                lower === 'rollback' ||
                lower.startsWith('set local role')
              ) {
                return { rows: [] };
              }

              // 1. Safe read helper: member counts
              if (lower.includes('public.get_course_pod_member_counts')) {
                const requestedIds = (params ?? []).map(String);
                const rows = requestedIds.map((podId) => ({
                  pod_id: podId,
                  member_count: state.members.filter((m) => m.podId === podId).length
                }));
                return { rows };
              }

              // 2. Safe read helper: creators
              if (lower.includes('public.get_course_pod_creators')) {
                const requestedIds = (params ?? []).map(String);
                const rows = state.pods
                  .filter((p) => requestedIds.includes(p.id))
                  .map((p) => {
                    const creator = state.profilesById[p.createdBy];
                    return {
                      pod_id: p.id,
                      creator_id: p.createdBy,
                      full_name: creator?.fullName ?? 'Student',
                      first_name: creator?.firstName ?? 'Student',
                      study_tier: creator?.studyTier ?? 'New'
                    };
                  });
                return { rows };
              }

              // 3. Safe read helper: members directory
              if (lower.includes('public.get_course_pod_members_directory')) {
                const podId = String(params?.[0] ?? '');
                const pod = state.pods.find((p) => p.id === podId);
                const rows = state.members
                  .filter((m) => m.podId === podId)
                  .map((m) => {
                    const prof = state.profilesById[m.userId];
                    return {
                      user_id: m.userId,
                      full_name: prof?.fullName ?? 'Student',
                      first_name: prof?.firstName ?? 'Student',
                      study_tier: prof?.studyTier ?? 'New',
                      role: m.role,
                      joined_at: m.joinedAt,
                      is_creator: pod ? pod.createdBy === m.userId : false
                    };
                  });
                return { rows };
              }

              // 4. INSERT INTO course_pods
              if (lower.startsWith('insert into "course_pods"')) {
                const [
                  courseOfferingId,
                  name,
                  checkInSlot,
                  agenda,
                  joinPolicy,
                  maxMembers,
                  createdBy,
                  status,
                  lastActivityAt
                ] = params ?? [];
                const newPod = {
                  id: POD_2_ID,
                  courseOfferingId: String(courseOfferingId),
                  name: String(name),
                  checkInSlot: String(checkInSlot),
                  agenda: agenda == null ? null : String(agenda),
                  joinPolicy: (joinPolicy === 'approval_required'
                    ? 'approval_required'
                    : 'open') as 'open' | 'approval_required',
                  maxMembers: Number(maxMembers ?? 5),
                  createdBy: String(createdBy),
                  status: (status === 'inactive' ? 'inactive' : 'active') as 'active' | 'inactive',
                  lastActivityAt:
                    lastActivityAt instanceof Date ? lastActivityAt : new Date(),
                  createdAt: new Date(),
                  courseCode: String(courseOfferingId) === COURSE_305_ID ? 'CSC 305' : 'CSC 301',
                  courseTitle:
                    String(courseOfferingId) === COURSE_305_ID
                      ? 'Operating Systems'
                      : 'Data Structures & Algorithms',
                  academicLevel: '300L',
                  semester: 'first' as const
                };
                state.pods.push(newPod);
                return { rows: [[newPod.id]] };
              }

              // 5. INSERT INTO course_pod_members
              if (lower.startsWith('insert into "course_pod_members"')) {
                if (state.simulateCapTriggerErrorOnJoin) {
                  throw new Error('Course Pod has reached its maximum capacity of 5 members');
                }
                if (state.simulateActivePodConflictOnJoin) {
                  throw Object.assign(
                    new Error(
                      'Student is already a member of an active Course Pod for this course'
                    ),
                    { code: 'P0001', hint: 'ACADHUB_ACTIVE_POD_PER_COURSE_CONFLICT' }
                  );
                }
                const [podId, userId, role] = params ?? [];
                state.members.push({
                  podId: String(podId),
                  userId: String(userId),
                  role: role === 'leader' ? 'leader' : 'member',
                  joinedAt: new Date()
                });
                return { rows: [] };
              }

              // 6. UPDATE course_pods
              if (lower.startsWith('update "course_pods"')) {
                if (state.simulateActivePodConflictOnReactivate) {
                  throw Object.assign(
                    new Error(
                      'A member of this Course Pod is already in another active Course Pod for this course'
                    ),
                    { code: 'P0001', hint: 'ACADHUB_ACTIVE_POD_PER_COURSE_CONFLICT' }
                  );
                }
                const podId = String(params?.[params.length - 2] ?? '');
                const createdBy = String(params?.[params.length - 1] ?? '');
                const pod = state.pods.find((p) => p.id === podId && p.createdBy === createdBy);
                if (!pod) {
                  return { rows: [] };
                }

                // Parse SET assignments cleanly from Drizzle SQL
                const setSegment = text.slice(
                  lower.indexOf(' set ') + 5,
                  lower.indexOf(' where ')
                );
                const assignments = setSegment.split(',').map((s) => s.trim());
                assignments.forEach((assign, idx) => {
                  const val = params?.[idx];
                  if (assign.startsWith('"name"')) pod.name = String(val);
                  if (assign.startsWith('"agenda"')) pod.agenda = val == null ? null : String(val);
                  if (assign.startsWith('"check_in_slot"')) pod.checkInSlot = String(val);
                  if (assign.startsWith('"max_members"')) pod.maxMembers = Number(val);
                  if (assign.startsWith('"join_policy"')) {
                    pod.joinPolicy =
                      val === 'approval_required' ? 'approval_required' : 'open';
                  }
                  if (assign.startsWith('"status"')) {
                    pod.status = val === 'inactive' ? 'inactive' : 'active';
                  }
                  if (assign.startsWith('"last_activity_at"')) {
                    pod.lastActivityAt = val instanceof Date ? val : new Date();
                  }
                });
                return { rows: [[pod.id]] };
              }

              // 7. DELETE FROM course_pod_members
              if (lower.startsWith('delete from "course_pod_members"')) {
                const podId = String(params?.[0] ?? '');
                const userId = String(params?.[1] ?? '');
                const idx = state.members.findIndex(
                  (m) => m.podId === podId && m.userId === userId
                );
                if (idx === -1) {
                  return { rows: [] };
                }
                state.members.splice(idx, 1);
                return { rows: [[userId]] };
              }

              // 8. SELECT student_courses
              if (lower.includes('from "student_courses"')) {
                const userId = String(params?.[0] ?? activeUserId);
                const enrolled = state.enrolledCourseIdsByUser[userId] ?? [];
                if (params && params.length >= 2) {
                  const targetCourseId = String(params[1]);
                  return {
                    rows: enrolled.includes(targetCourseId) ? [[targetCourseId]] : []
                  };
                }
                return { rows: enrolled.map((id) => [id]) };
              }

              // 9. SELECT course_pod_members JOIN course_pods (conflict check)
              if (
                lower.includes('from "course_pod_members"') &&
                lower.includes('inner join "course_pods"')
              ) {
                const userId = String(params?.[0] ?? '');
                const courseOfferingId = String(params?.[1] ?? '');
                const status = String(params?.[2] ?? 'active');
                const matched = state.members
                  .filter((m) => m.userId === userId)
                  .map((m) => state.pods.find((p) => p.id === m.podId))
                  .filter(
                    (p): p is NonNullable<typeof p> =>
                      Boolean(p && p.courseOfferingId === courseOfferingId && p.status === status)
                  );
                return { rows: matched.map((p) => [p.id]) };
              }

              // 10. SELECT course_pod_members (membership lookup)
              if (lower.includes('from "course_pod_members"')) {
                if (lower.includes('"course_pod_members"."pod_id" = $1')) {
                  const podId = String(params?.[0] ?? '');
                  const userId = String(params?.[1] ?? '');
                  const found = state.members.find(
                    (m) => m.podId === podId && m.userId === userId
                  );
                  if (!found) return { rows: [] };
                  if (lower.includes('select "role"')) {
                    return { rows: [[found.role]] };
                  }
                  return { rows: [[found.podId]] };
                }
                const userId = String(params?.[0] ?? activeUserId);
                const rows = state.members
                  .filter((m) => m.userId === userId)
                  .map((m) => [m.podId, m.role]);
                return { rows };
              }

              // 11. SELECT course_pods JOIN course_offerings
              if (
                lower.includes('from "course_pods"') &&
                lower.includes('inner join "course_offerings"')
              ) {
                let rows = [...state.pods];
                const paramValues = (params ?? []).map(String);

                if (lower.includes('"course_pods"."id" = $1')) {
                  const podId = paramValues[0];
                  rows = rows.filter((p) => p.id === podId);
                } else if (lower.includes('"course_pods"."status" = $1')) {
                  // discover query: status = $1 AND course_offering_id in (...)
                  const status = paramValues[0];
                  const limitParamIdx = paramValues.length - 1;
                  const courseIds = paramValues.slice(1, limitParamIdx);
                  rows = rows.filter(
                    (p) => p.status === status && courseIds.includes(p.courseOfferingId)
                  );
                } else if (lower.includes('"course_pods"."id" in')) {
                  // mine query: id in (...) [AND course_offering_id = $k] LIMIT $n
                  const limitParamIdx = paramValues.length - 1;
                  const hasCourseFilter = /"course_pods"\."course_offering_id"\s*=\s*\$\d+/.test(
                    lower
                  );
                  const podIds = hasCourseFilter
                    ? paramValues.slice(0, limitParamIdx - 1)
                    : paramValues.slice(0, limitParamIdx);
                  const courseFilter = hasCourseFilter
                    ? paramValues[limitParamIdx - 1]
                    : undefined;
                  rows = rows.filter(
                    (p) =>
                      podIds.includes(p.id) &&
                      (!courseFilter || p.courseOfferingId === courseFilter)
                  );
                }

                return {
                  rows: rows.map((p) => [
                    p.id,
                    p.courseOfferingId,
                    p.name,
                    p.agenda,
                    p.checkInSlot,
                    p.joinPolicy,
                    p.maxMembers,
                    p.createdBy,
                    p.status,
                    p.lastActivityAt,
                    p.createdAt,
                    p.courseCode,
                    p.courseTitle,
                    p.academicLevel,
                    p.semester
                  ])
                };
              }

              return { rows: [] };
            }
          ),
          release: releaseSpy
        };
        return fakeClient as unknown as PoolClient;
      }),
      end: endSpy
    } as unknown as Pool;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.forRoot(TEST_CONFIG)]
    })
      .overrideProvider(SUPABASE_JWKS_RESOLVER)
      .useValue(localJwks)
      .overrideProvider(DATABASE_POOL)
      .useValue(fakePool)
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    configureApiApp(app, TEST_CONFIG);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  beforeEach(() => {
    state = makeDefaultState();
    recordedQueries = [];
    releaseSpy.mockClear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects unauthenticated and password-recovery JWT requests to /api/v1/pods with 401', async () => {
    const noAuth = await app.inject({ method: 'GET', url: '/api/v1/pods' });
    expect(noAuth.statusCode).toBe(401);

    const recoveryToken = await signToken(CLASSMATE_ID, {
      amr: [{ method: 'recovery', timestamp: Math.floor(Date.now() / 1000) }]
    });
    const recoveryRes = await app.inject({
      method: 'POST',
      url: '/api/v1/pods',
      headers: { authorization: `Bearer ${recoveryToken}` },
      payload: {
        courseOfferingId: COURSE_301_ID,
        name: 'Recovery Attempt',
        checkInSlot: 'Mon 6pm'
      }
    });
    expect(recoveryRes.statusCode).toBe(401);
    expect(recordedQueries).toHaveLength(0);
  });

  it('discovers active pods for enrolled courses only and lists joined pods under scope=mine', async () => {
    const classmateToken = await signToken(CLASSMATE_ID);
    const outsiderToken = await signToken(OUTSIDER_ID);
    const creatorToken = await signToken(CREATOR_ID);

    // Enrolled classmate discovers CSC 301 pod
    const discoverRes = await app.inject({
      method: 'GET',
      url: '/api/v1/pods?scope=discover',
      headers: { authorization: `Bearer ${classmateToken}` }
    });
    expect(discoverRes.statusCode).toBe(200);
    expect(discoverRes.json()).toMatchObject({
      items: [
        {
          id: POD_1_ID,
          name: 'CSC 301 Algorithms Sprint',
          description: 'Past questions & recursion drills.',
          memberCount: 1,
          maxMembers: 5,
          isFull: false,
          isCreator: false,
          isMember: false,
          myRole: null,
          course: { courseOfferingId: COURSE_301_ID, courseCode: 'CSC 301' },
          creator: { id: CREATOR_ID, fullName: 'Adaeze Okafor', studyTier: 'Silver' }
        }
      ]
    });

    // Verify RLS transaction wrapper executed with authenticated role
    expect(recordedQueries.some((q) => q.text === 'SET LOCAL ROLE authenticated')).toBe(true);

    // Student enrolled only in CSC 305 cannot discover CSC 301 pods
    const outsiderDiscover = await app.inject({
      method: 'GET',
      url: '/api/v1/pods?scope=discover',
      headers: { authorization: `Bearer ${outsiderToken}` }
    });
    expect(outsiderDiscover.statusCode).toBe(200);
    expect(outsiderDiscover.json()).toEqual({ items: [] });

    // Creator sees their pod in scope=mine and NOT duplicated in scope=discover
    const mineRes = await app.inject({
      method: 'GET',
      url: '/api/v1/pods?scope=mine',
      headers: { authorization: `Bearer ${creatorToken}` }
    });
    expect(mineRes.statusCode).toBe(200);
    expect(mineRes.json().items).toHaveLength(1);
    expect(mineRes.json().items[0]).toMatchObject({
      id: POD_1_ID,
      isCreator: true,
      isMember: true,
      myRole: 'leader'
    });

    const creatorDiscover = await app.inject({
      method: 'GET',
      url: '/api/v1/pods?scope=discover',
      headers: { authorization: `Bearer ${creatorToken}` }
    });
    expect(creatorDiscover.statusCode).toBe(200);
    expect(creatorDiscover.json()).toEqual({ items: [] });
  });

  it('returns pod details with creator and members for enrolled students and blocks non-enrolled outsiders with 403', async () => {
    const classmateToken = await signToken(CLASSMATE_ID);
    const outsiderToken = await signToken(OUTSIDER_ID);

    const detailRes = await app.inject({
      method: 'GET',
      url: `/api/v1/pods/${POD_1_ID}`,
      headers: { authorization: `Bearer ${classmateToken}` }
    });
    expect(detailRes.statusCode).toBe(200);
    expect(detailRes.json()).toMatchObject({
      id: POD_1_ID,
      name: 'CSC 301 Algorithms Sprint',
      creator: { id: CREATOR_ID, fullName: 'Adaeze Okafor' },
      members: [
        {
          userId: CREATOR_ID,
          fullName: 'Adaeze Okafor',
          role: 'leader',
          isCreator: true
        }
      ]
    });

    const outsiderRes = await app.inject({
      method: 'GET',
      url: `/api/v1/pods/${POD_1_ID}`,
      headers: { authorization: `Bearer ${outsiderToken}` }
    });
    expect(outsiderRes.statusCode).toBe(403);
  });

  it('creates a pod for an enrolled course, blocks non-enrolled creation (403), prevents duplicate active pods (409), and rejects forged fields (400)', async () => {
    const creatorToken = await signToken(CREATOR_ID);
    const classmateToken = await signToken(CLASSMATE_ID);

    // Non-enrolled student cannot create a CSC 305 pod
    const notEnrolled = await app.inject({
      method: 'POST',
      url: '/api/v1/pods',
      headers: { authorization: `Bearer ${classmateToken}` },
      payload: {
        courseOfferingId: COURSE_305_ID,
        name: 'OS Night Owls',
        checkInSlot: 'Fri · 8:00 PM'
      }
    });
    expect(notEnrolled.statusCode).toBe(403);

    // Creator already has an active pod for CSC 301 -> 409 Conflict
    const duplicate = await app.inject({
      method: 'POST',
      url: '/api/v1/pods',
      headers: { authorization: `Bearer ${creatorToken}` },
      payload: {
        courseOfferingId: COURSE_301_ID,
        name: 'Second CSC 301 Pod',
        checkInSlot: 'Sat · 4:00 PM'
      }
    });
    expect(duplicate.statusCode).toBe(409);

    // Forged createdBy or invalid maxMembers rejected with 400
    const forged = await app.inject({
      method: 'POST',
      url: '/api/v1/pods',
      headers: { authorization: `Bearer ${creatorToken}` },
      payload: {
        courseOfferingId: COURSE_305_ID,
        name: 'OS Night Owls',
        checkInSlot: 'Fri · 8:00 PM',
        createdBy: CLASSMATE_ID
      }
    });
    expect(forged.statusCode).toBe(400);

    // Unsupported approval_required creation is rejected with 400
    const approvalCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/pods',
      headers: { authorization: `Bearer ${creatorToken}` },
      payload: {
        courseOfferingId: COURSE_305_ID,
        name: 'OS Approval Pod',
        checkInSlot: 'Fri · 8:00 PM',
        joinPolicy: 'approval_required'
      }
    });
    expect(approvalCreate.statusCode).toBe(400);

    // Valid creation for enrolled CSC 305 succeeds with 201
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/pods',
      headers: { authorization: `Bearer ${creatorToken}` },
      payload: {
        courseOfferingId: COURSE_305_ID,
        name: 'OS Kernel Study Circle',
        description: 'Deadlocks, paging, and scheduling practice.',
        checkInSlot: 'Mon & Wed · 6:30 PM',
        maxMembers: 4,
        joinPolicy: 'open'
      }
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      id: POD_2_ID,
      name: 'OS Kernel Study Circle',
      description: 'Deadlocks, paging, and scheduling practice.',
      maxMembers: 4,
      memberCount: 1,
      isCreator: true,
      isMember: true,
      myRole: 'leader',
      course: { courseOfferingId: COURSE_305_ID, courseCode: 'CSC 305' }
    });
  });

  it('enforces join/leave rules, capacity limits, approval_required gating, and does not update course_pods on member join', async () => {
    const classmateToken = await signToken(CLASSMATE_ID);
    const outsiderToken = await signToken(OUTSIDER_ID);
    const creatorToken = await signToken(CREATOR_ID);

    // Outsider not enrolled in CSC 301 -> 403
    const outsiderJoin = await app.inject({
      method: 'POST',
      url: `/api/v1/pods/${POD_1_ID}/join`,
      headers: { authorization: `Bearer ${outsiderToken}` }
    });
    expect(outsiderJoin.statusCode).toBe(403);

    // Enrolled classmate joins open active pod -> 200
    recordedQueries = [];
    const joinRes = await app.inject({
      method: 'POST',
      url: `/api/v1/pods/${POD_1_ID}/join`,
      headers: { authorization: `Bearer ${classmateToken}` }
    });
    expect(joinRes.statusCode).toBe(200);
    expect(joinRes.json()).toMatchObject({
      id: POD_1_ID,
      memberCount: 2,
      isMember: true,
      isCreator: false,
      myRole: 'member'
    });
    // Non-creator join must NEVER attempt UPDATE course_pods (respects creator-only UPDATE RLS)
    expect(
      recordedQueries.some((q) => q.text.toLowerCase().startsWith('update "course_pods"'))
    ).toBe(false);

    // Re-joining same pod -> 409 Conflict
    const doubleJoin = await app.inject({
      method: 'POST',
      url: `/api/v1/pods/${POD_1_ID}/join`,
      headers: { authorization: `Bearer ${classmateToken}` }
    });
    expect(doubleJoin.statusCode).toBe(409);

    // Creator cannot leave own pod -> 400 Bad Request
    const creatorLeave = await app.inject({
      method: 'DELETE',
      url: `/api/v1/pods/${POD_1_ID}/members/me`,
      headers: { authorization: `Bearer ${creatorToken}` }
    });
    expect(creatorLeave.statusCode).toBe(400);

    // Classmate leaves pod -> 200 OK
    const leaveRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/pods/${POD_1_ID}/members/me`,
      headers: { authorization: `Bearer ${classmateToken}` }
    });
    expect(leaveRes.statusCode).toBe(200);
    expect(leaveRes.json()).toEqual({ left: true, podId: POD_1_ID });

    // Approval-required pod blocks direct join -> 403
    state.pods[0]!.joinPolicy = 'approval_required';
    const gatedJoin = await app.inject({
      method: 'POST',
      url: `/api/v1/pods/${POD_1_ID}/join`,
      headers: { authorization: `Bearer ${classmateToken}` }
    });
    expect(gatedJoin.statusCode).toBe(403);

    // DB trigger cap error maps cleanly to 409 Conflict
    state.pods[0]!.joinPolicy = 'open';
    state.simulateCapTriggerErrorOnJoin = true;
    const capRes = await app.inject({
      method: 'POST',
      url: `/api/v1/pods/${POD_1_ID}/join`,
      headers: { authorization: `Bearer ${classmateToken}` }
    });
    expect(capRes.statusCode).toBe(409);
  });

  it('restricts pod edits and member removal strictly to the pod creator', async () => {
    const creatorToken = await signToken(CREATOR_ID);
    const classmateToken = await signToken(CLASSMATE_ID);

    // Add classmate to pod
    state.members.push({
      podId: POD_1_ID,
      userId: CLASSMATE_ID,
      role: 'member',
      joinedAt: new Date()
    });

    // Non-creator cannot edit pod details -> 403 and zero UPDATE queries
    recordedQueries = [];
    const illegalEdit = await app.inject({
      method: 'PATCH',
      url: `/api/v1/pods/${POD_1_ID}`,
      headers: { authorization: `Bearer ${classmateToken}` },
      payload: { name: 'Hijacked Pod Name' }
    });
    expect(illegalEdit.statusCode).toBe(403);
    expect(
      recordedQueries.some((q) => q.text.toLowerCase().startsWith('update "course_pods"'))
    ).toBe(false);

    // Non-creator cannot remove another member -> 403 and zero DELETE queries
    recordedQueries = [];
    const illegalRemove = await app.inject({
      method: 'DELETE',
      url: `/api/v1/pods/${POD_1_ID}/members/${CREATOR_ID}`,
      headers: { authorization: `Bearer ${classmateToken}` }
    });
    expect(illegalRemove.statusCode).toBe(403);
    expect(
      recordedQueries.some((q) => q.text.toLowerCase().startsWith('delete from "course_pod_members"'))
    ).toBe(false);

    // Creator cannot reduce maxMembers below current member count (2) -> 400
    state.members.push({
      podId: POD_1_ID,
      userId: OUTSIDER_ID,
      role: 'member',
      joinedAt: new Date()
    });
    const invalidShrink = await app.inject({
      method: 'PATCH',
      url: `/api/v1/pods/${POD_1_ID}`,
      headers: { authorization: `Bearer ${creatorToken}` },
      payload: { maxMembers: 2 }
    });
    expect(invalidShrink.statusCode).toBe(400);

    // Switching a pod to unsupported approval_required is rejected with 400
    const invalidPolicyEdit = await app.inject({
      method: 'PATCH',
      url: `/api/v1/pods/${POD_1_ID}`,
      headers: { authorization: `Bearer ${creatorToken}` },
      payload: { joinPolicy: 'approval_required' }
    });
    expect(invalidPolicyEdit.statusCode).toBe(400);

    // Editing an existing approval_required pod without joinPolicy preserves approval_required untouched
    state.pods[0]!.joinPolicy = 'approval_required';
    const editRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/pods/${POD_1_ID}`,
      headers: { authorization: `Bearer ${creatorToken}` },
      payload: {
        name: 'CSC 301 Exam Prep',
        description: 'Focus on graphs and dynamic programming.',
        maxMembers: 4
      }
    });
    expect(editRes.statusCode).toBe(200);
    expect(editRes.json()).toMatchObject({
      name: 'CSC 301 Exam Prep',
      description: 'Focus on graphs and dynamic programming.',
      maxMembers: 4,
      joinPolicy: 'approval_required'
    });

    // Creator cannot remove self -> 400
    const selfRemove = await app.inject({
      method: 'DELETE',
      url: `/api/v1/pods/${POD_1_ID}/members/${CREATOR_ID}`,
      headers: { authorization: `Bearer ${creatorToken}` }
    });
    expect(selfRemove.statusCode).toBe(400);

    // Creator removes classmate -> 200 and updated roster excludes classmate
    const removeRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/pods/${POD_1_ID}/members/${CLASSMATE_ID}`,
      headers: { authorization: `Bearer ${creatorToken}` }
    });
    expect(removeRes.statusCode).toBe(200);
    expect(removeRes.json().members.some((m: { userId: string }) => m.userId === CLASSMATE_ID)).toBe(
      false
    );
  });

  it('validates route UUIDs and query limits strictly with 400 Bad Request', async () => {
    const token = await signToken(CREATOR_ID);

    const badLimit = await app.inject({
      method: 'GET',
      url: '/api/v1/pods?limit=101',
      headers: { authorization: `Bearer ${token}` }
    });
    expect(badLimit.statusCode).toBe(400);

    const badPodId = await app.inject({
      method: 'GET',
      url: '/api/v1/pods/not-a-uuid',
      headers: { authorization: `Bearer ${token}` }
    });
    expect(badPodId.statusCode).toBe(400);

    const emptyPatch = await app.inject({
      method: 'PATCH',
      url: `/api/v1/pods/${POD_1_ID}`,
      headers: { authorization: `Bearer ${token}` },
      payload: {}
    });
    expect(emptyPatch.statusCode).toBe(400);
  });

  it('enforces single-active-pod-per-course transitions (multi-course, leave+rejoin, archive+recreate, and DB trigger 409 translation)', async () => {
    const creatorToken = await signToken(CREATOR_ID);
    const classmateToken = await signToken(CLASSMATE_ID);

    // 1. Add a second open CSC 301 pod created by another user
    state.pods.push({
      id: POD_2_ID,
      courseOfferingId: COURSE_301_ID,
      name: 'CSC 301 Evening Study',
      agenda: 'Evening past paper review',
      checkInSlot: 'Fri · 7:00 PM',
      joinPolicy: 'open',
      maxMembers: 5,
      createdBy: OUTSIDER_ID,
      status: 'active',
      lastActivityAt: new Date(),
      createdAt: new Date(),
      courseCode: 'CSC 301',
      courseTitle: 'Data Structures & Algorithms',
      academicLevel: '300L',
      semester: 'first'
    });

    // Classmate joins POD_1 (CSC 301) -> 200
    const joinFirst = await app.inject({
      method: 'POST',
      url: `/api/v1/pods/${POD_1_ID}/join`,
      headers: { authorization: `Bearer ${classmateToken}` }
    });
    expect(joinFirst.statusCode).toBe(200);

    // Classmate tries to join POD_2 (same CSC 301) -> 409 Conflict
    const joinSecondSameCourse = await app.inject({
      method: 'POST',
      url: `/api/v1/pods/${POD_2_ID}/join`,
      headers: { authorization: `Bearer ${classmateToken}` }
    });
    expect(joinSecondSameCourse.statusCode).toBe(409);
    expect(joinSecondSameCourse.json()).toMatchObject({ code: 'RESOURCE_CONFLICT' });

    // Classmate leaves POD_1 -> can now join POD_2 for the same course -> 200
    const leaveFirst = await app.inject({
      method: 'DELETE',
      url: `/api/v1/pods/${POD_1_ID}/members/me`,
      headers: { authorization: `Bearer ${classmateToken}` }
    });
    expect(leaveFirst.statusCode).toBe(200);

    const joinAfterLeave = await app.inject({
      method: 'POST',
      url: `/api/v1/pods/${POD_2_ID}/join`,
      headers: { authorization: `Bearer ${classmateToken}` }
    });
    expect(joinAfterLeave.statusCode).toBe(200);

    // Creator archives POD_1 (inactive) -> can now create/join another active pod for CSC 301
    const archiveRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/pods/${POD_1_ID}`,
      headers: { authorization: `Bearer ${creatorToken}` },
      payload: { status: 'inactive' }
    });
    expect(archiveRes.statusCode).toBe(200);
    expect(archiveRes.json()).toMatchObject({ status: 'inactive' });

    // DB trigger conflict error (simulating concurrent race on join) maps cleanly to HTTP 409
    state.members = state.members.filter((m) => m.userId !== CLASSMATE_ID);
    state.pods[0]!.status = 'active';
    state.simulateActivePodConflictOnJoin = true;
    const dbRaceJoin = await app.inject({
      method: 'POST',
      url: `/api/v1/pods/${POD_1_ID}/join`,
      headers: { authorization: `Bearer ${classmateToken}` }
    });
    expect(dbRaceJoin.statusCode).toBe(409);
    expect(dbRaceJoin.json()).toMatchObject({
      statusCode: 409,
      code: 'RESOURCE_CONFLICT'
    });

    // DB trigger conflict on pod reactivation maps cleanly to HTTP 409
    state.simulateActivePodConflictOnJoin = false;
    state.pods[0]!.status = 'inactive';
    state.simulateActivePodConflictOnReactivate = true;
    const dbReactivateConflict = await app.inject({
      method: 'PATCH',
      url: `/api/v1/pods/${POD_1_ID}`,
      headers: { authorization: `Bearer ${creatorToken}` },
      payload: { status: 'active' }
    });
    expect(dbReactivateConflict.statusCode).toBe(409);
    expect(dbReactivateConflict.json()).toMatchObject({
      statusCode: 409,
      code: 'RESOURCE_CONFLICT'
    });
  });
});

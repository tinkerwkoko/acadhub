import 'reflect-metadata';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type KeyLike } from 'jose';
import type { Pool, PoolClient } from 'pg';
import { AppModule } from '../src/app.module';
import { configureApiApp } from '../src/app.factory';
import { API_ERROR_CODES } from '../src/common/api-errors';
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

const TEST_SUPABASE_URL = 'https://courses-test.supabase.co';
const TEST_ISSUER = `${TEST_SUPABASE_URL}/auth/v1`;

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';

const PROG_FT = '33333333-3333-4333-8333-333333333333';
const PROG_PT = '44444444-4444-4444-8444-444444444444';

const CANON_301 = '55555555-5555-4555-8555-555555555551';
const CANON_305 = '55555555-5555-4555-8555-555555555552';
const CANON_EMPTY = '55555555-5555-4555-8555-555555555553';

const OFFERING_301_FT = '66666666-6666-4666-8666-666666666661';
const OFFERING_305_FT = '66666666-6666-4666-8666-666666666662';
const OFFERING_EMPTY_FT = '66666666-6666-4666-8666-666666666663';
const OFFERING_301_PT = '66666666-6666-4666-8666-666666666664';

const TOPIC_301_1 = '77777777-7777-4777-8777-777777777771';
const TOPIC_301_2 = '77777777-7777-4777-8777-777777777772';
const TOPIC_305_1 = '77777777-7777-4777-8777-777777777773';

const TEST_CONFIG: ApiEnvConfig = {
  nodeEnv: 'test',
  host: DEFAULT_API_HOST,
  port: DEFAULT_API_PORT,
  corsOrigins: [DEFAULT_CORS_ORIGIN],
  enableApiDocs: true,
  supabaseUrl: TEST_SUPABASE_URL,
  supabaseIssuer: TEST_ISSUER,
  supabaseJwksUrl: `${TEST_SUPABASE_URL}/auth/v1/.well-known/jwks.json`,
  supabaseJwtAudience: DEFAULT_SUPABASE_JWT_AUDIENCE,
  database: {
    host: '127.0.0.1',
    port: 5432,
    database: 'postgres',
    user: 'postgres',
    password: 'test-only-courses-db-password',
    poolMax: DEFAULT_DATABASE_POOL_MAX,
    sslMode: 'disable'
  }
};

interface OfferingFixture {
  id: string;
  programmeId: string;
  canonicalCourseId: string;
  slug: string;
  courseCode: string;
  title: string;
  description: string | null;
  academicLevel: string;
  semester: 'first' | 'second';
  units: number;
  isSuggestedWeekOne: boolean;
  isOfficialReleased: boolean;
}

interface TopicFixture {
  id: string;
  canonicalCourseId: string;
  sortOrder: number;
  title: string;
  youtubeUrl: string | null;
  createdAt: Date;
}

describe('Courses & Syllabus Topics API (/api/v1/courses)', () => {
  let app: NestFastifyApplication;
  let privateKey: KeyLike;

  const offeringsData: OfferingFixture[] = [
    {
      id: OFFERING_301_FT,
      programmeId: PROG_FT,
      canonicalCourseId: CANON_301,
      slug: 'csc-301',
      courseCode: 'CSC 301',
      title: 'Data Structures & Algorithms',
      description: 'Linear structures, trees, heaps, and graphs.',
      academicLevel: '300L',
      semester: 'first',
      units: 3,
      isSuggestedWeekOne: true,
      isOfficialReleased: true
    },
    {
      id: OFFERING_305_FT,
      programmeId: PROG_FT,
      canonicalCourseId: CANON_305,
      slug: 'csc-305',
      courseCode: 'CSC 305',
      title: 'Operating Systems',
      description: 'Processes, scheduling, and memory.',
      academicLevel: '300L',
      semester: 'first',
      units: 3,
      isSuggestedWeekOne: true,
      isOfficialReleased: true
    },
    {
      id: OFFERING_EMPTY_FT,
      programmeId: PROG_FT,
      canonicalCourseId: CANON_EMPTY,
      slug: 'csc-309',
      courseCode: 'CSC 309',
      title: 'Systems Analysis & Design',
      description: null,
      academicLevel: '300L',
      semester: 'second',
      units: 3,
      isSuggestedWeekOne: true,
      isOfficialReleased: true
    },
    {
      id: OFFERING_301_PT,
      programmeId: PROG_PT,
      canonicalCourseId: CANON_301,
      slug: 'csc-301-pt',
      courseCode: 'CSC 301 PT',
      title: 'Data Structures (Part-Time)',
      description: 'Linear structures, trees, heaps, and graphs.',
      academicLevel: '300L',
      semester: 'first',
      units: 3,
      isSuggestedWeekOne: true,
      isOfficialReleased: true
    }
  ];

  const topicsData: TopicFixture[] = [
    {
      id: TOPIC_301_1,
      canonicalCourseId: CANON_301,
      sortOrder: 1,
      title: 'Asymptotic Complexity & Recurrences',
      youtubeUrl: null,
      createdAt: new Date('2026-12-01T00:00:00Z')
    },
    {
      id: TOPIC_301_2,
      canonicalCourseId: CANON_301,
      sortOrder: 2,
      title: 'Stacks, Queues & Linked Lists',
      youtubeUrl: null,
      createdAt: new Date('2026-12-01T00:01:00Z')
    },
    {
      id: TOPIC_305_1,
      canonicalCourseId: CANON_305,
      sortOrder: 1,
      title: 'Processes, Threads & CPU Scheduling',
      youtubeUrl: null,
      createdAt: new Date('2026-12-01T00:02:00Z')
    }
  ];

  let profileProgrammes = new Map<string, string | null>();
  let enrollments: Array<{ id: string; userId: string; courseOfferingId: string; createdAt: Date }> = [];
  let topicProgress = new Map<string, { userId: string; topicId: string; completed: boolean; updatedAt: Date }>();
  let recordedRlsUsers: string[] = [];

  const signToken = async (sub: string, recovery = false) => {
    const nowSec = Math.floor(Date.now() / 1000);
    return new SignJWT({
      email: sub === USER_A ? 'ada@acadhub.study' : 'chidi@acadhub.study',
      role: 'authenticated',
      amr: [{ method: recovery ? 'recovery' : 'password', timestamp: nowSec }]
    })
      .setProtectedHeader({ alg: 'ES256', typ: 'JWT', kid: 'courses-k1' })
      .setSubject(sub)
      .setIssuer(TEST_ISSUER)
      .setAudience(DEFAULT_SUPABASE_JWT_AUDIENCE)
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 300)
      .sign(privateKey);
  };

  beforeAll(async () => {
    const pair = await generateKeyPair('ES256');
    privateKey = pair.privateKey;
    const publicJwk = await exportJWK(pair.publicKey);
    const jwks = createLocalJWKSet({
      keys: [{ ...publicJwk, kid: 'courses-k1', alg: 'ES256', use: 'sig' }]
    });

    const mockPool = {
      connect: vi.fn(async () => {
        let activeRlsUser = '';
        const client = {
          query: vi.fn(async (sqlOrConfig: unknown, params?: unknown[]) => {
            const text =
              typeof sqlOrConfig === 'string'
                ? sqlOrConfig
                : typeof sqlOrConfig === 'object' && sqlOrConfig !== null && 'text' in sqlOrConfig
                  ? String((sqlOrConfig as { text: unknown }).text)
                  : '';
            const values =
              typeof sqlOrConfig === 'object' && sqlOrConfig !== null && 'values' in sqlOrConfig
                ? ((sqlOrConfig as { values?: unknown[] }).values ?? [])
                : (params ?? []);

            const norm = text.replace(/\s+/g, ' ').trim();

            if (/^BEGIN\b|^COMMIT\b|^ROLLBACK\b|^SET LOCAL\b/i.test(norm)) {
              return { rows: [], rowCount: 0 };
            }
            if (norm.includes("set_config('request.jwt.claims'")) {
              activeRlsUser = String(values[1] ?? '');
              recordedRlsUsers.push(activeRlsUser);
              return { rows: [], rowCount: 0 };
            }

            // 1. Enrolled courses joined query
            if (
              norm.includes('from "student_courses"') &&
              norm.includes('inner join "course_offerings"') &&
              norm.includes('inner join "canonical_courses"')
            ) {
              const reqUser = String(values[0] ?? '');
              const rows = enrollments
                .filter((e) => e.userId === reqUser && e.userId === activeRlsUser)
                .map((e) => {
                  const off = offeringsData.find((o) => o.id === e.courseOfferingId)!;
                  return [
                    off.id,
                    off.canonicalCourseId,
                    off.programmeId,
                    off.slug,
                    off.courseCode,
                    off.title,
                    off.description,
                    off.academicLevel,
                    off.semester,
                    off.units,
                    e.createdAt
                  ];
                })
                .sort((a, b) => String(a[4]).localeCompare(String(b[4])));
              return { rows, rowCount: rows.length };
            }

            // 2. Single offering lookup by id or slug
            if (
              norm.includes('from "course_offerings"') &&
              norm.includes('inner join "canonical_courses"')
            ) {
              const needle = String(values[0] ?? '');
              const matches = norm.includes('where "course_offerings"."slug" =')
                ? offeringsData.filter((o) => o.slug === needle)
                : offeringsData.filter((o) => o.id === needle);
              const includeFlags = norm.includes('"is_suggested_week_one"');
              const rows = matches.map((o) =>
                includeFlags
                  ? [
                      o.id,
                      o.canonicalCourseId,
                      o.programmeId,
                      o.slug,
                      o.courseCode,
                      o.title,
                      o.description,
                      o.academicLevel,
                      o.semester,
                      o.units,
                      o.isSuggestedWeekOne,
                      o.isOfficialReleased
                    ]
                  : [
                      o.id,
                      o.canonicalCourseId,
                      o.programmeId,
                      o.slug,
                      o.courseCode,
                      o.title,
                      o.description,
                      o.academicLevel,
                      o.semester,
                      o.units
                    ]
              );
              return { rows, rowCount: rows.length };
            }

            // 3. Profile programme lookup
            if (norm.includes('from "profiles"')) {
              const reqUser = String(values[0] ?? '');
              if (reqUser !== activeRlsUser || !profileProgrammes.has(reqUser)) {
                return { rows: [], rowCount: 0 };
              }
              return { rows: [[profileProgrammes.get(reqUser) ?? null]], rowCount: 1 };
            }

            // 4. Enrollment existence / membership lookup
            if (norm.startsWith('select') && norm.includes('from "student_courses"')) {
              const reqUser = String(values[0] ?? '');
              const offeringIds = values.slice(1).map(String);
              const matches = enrollments.filter(
                (e) =>
                  e.userId === reqUser &&
                  e.userId === activeRlsUser &&
                  offeringIds.includes(e.courseOfferingId)
              );
              const rows = norm.includes('"student_courses"."course_offering_id"')
                ? matches.map((m) => [m.courseOfferingId])
                : matches.map((m) => [m.id]);
              return { rows, rowCount: rows.length };
            }

            // 5. Insert enrollment
            if (norm.startsWith('insert into "student_courses"')) {
              const userId = String(values[0] ?? '');
              const courseOfferingId = String(values[1] ?? '');
              if (
                enrollments.some(
                  (e) => e.userId === userId && e.courseOfferingId === courseOfferingId
                )
              ) {
                const dup = Object.assign(new Error('duplicate key'), { code: '23505' });
                throw dup;
              }
              const createdAt = new Date('2026-12-20T10:00:00.000Z');
              enrollments.push({
                id: `enr-${enrollments.length + 1}`,
                userId,
                courseOfferingId,
                createdAt
              });
              return { rows: [[createdAt]], rowCount: 1 };
            }

            // 6. Delete enrollment (RLS enforced)
            if (norm.startsWith('delete from "student_courses"')) {
              const userId = String(values[0] ?? '');
              const courseOfferingId = String(values[1] ?? '');
              const before = enrollments.length;
              enrollments = enrollments.filter(
                (e) =>
                  !(
                    e.userId === userId &&
                    e.userId === activeRlsUser &&
                    e.courseOfferingId === courseOfferingId
                  )
              );
              return enrollments.length < before
                ? { rows: [['deleted-id']], rowCount: 1 }
                : { rows: [], rowCount: 0 };
            }

            // 7. Course topics lookup
            if (norm.startsWith('select') && norm.includes('from "course_topics"')) {
              if (norm.includes('"course_topics"."id" =')) {
                const topicId = String(values[0] ?? '');
                const canonicalId = String(values[1] ?? '');
                const hit = topicsData.find(
                  (t) => t.id === topicId && t.canonicalCourseId === canonicalId
                );
                return hit
                  ? {
                      rows: [[hit.id, hit.canonicalCourseId, hit.sortOrder, hit.title, hit.youtubeUrl]],
                      rowCount: 1
                    }
                  : { rows: [], rowCount: 0 };
              }
              const canonicalIds = values.map(String);
              const matches = topicsData
                .filter((t) => canonicalIds.includes(t.canonicalCourseId))
                .sort((a, b) => a.sortOrder - b.sortOrder);
              const fullCols = norm.includes('"sort_order"');
              const rows = matches.map((t) =>
                fullCols
                  ? [t.id, t.sortOrder, t.title, t.youtubeUrl]
                  : [t.id, t.canonicalCourseId]
              );
              return { rows, rowCount: rows.length };
            }

            // 8. Select topic progress (strictly scoped by RLS activeRlsUser)
            if (norm.startsWith('select') && norm.includes('from "student_topic_progress"')) {
              const reqUser = String(values[0] ?? '');
              const topicIds = values.slice(1).map(String);
              const includeUpdated = norm.includes('"updated_at"');
              const rows = Array.from(topicProgress.values())
                .filter(
                  (p) =>
                    p.userId === reqUser &&
                    p.userId === activeRlsUser &&
                    topicIds.includes(p.topicId)
                )
                .map((p) =>
                  includeUpdated
                    ? [p.topicId, p.completed, p.updatedAt]
                    : [p.topicId, p.completed]
                );
              return { rows, rowCount: rows.length };
            }

            // 9. Upsert topic progress
            if (norm.startsWith('insert into "student_topic_progress"')) {
              const userId = String(values[0] ?? '');
              const topicId = String(values[1] ?? '');
              const completed = Boolean(values[2]);
              const updatedAt = values[3] instanceof Date ? values[3] : new Date(String(values[3]));
              topicProgress.set(`${userId}:${topicId}`, {
                userId,
                topicId,
                completed,
                updatedAt
              });
              return { rows: [[completed, updatedAt]], rowCount: 1 };
            }

            return { rows: [], rowCount: 0 };
          }),
          release: vi.fn()
        };
        return client as unknown as PoolClient;
      }),
      end: vi.fn(async () => undefined)
    } as unknown as Pool;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.forRoot(TEST_CONFIG)]
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(mockPool)
      .overrideProvider(SUPABASE_JWKS_RESOLVER)
      .useValue(jwks)
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter({ logger: false })
    );
    configureApiApp(app, TEST_CONFIG);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    profileProgrammes = new Map([
      [USER_A, PROG_FT],
      [USER_B, PROG_FT]
    ]);
    enrollments = [
      {
        id: 'enr-seed-a',
        userId: USER_A,
        courseOfferingId: OFFERING_301_FT,
        createdAt: new Date('2026-12-19T08:00:00.000Z')
      }
    ];
    topicProgress = new Map();
    recordedRlsUsers = [];
  });

  it('rejects unauthenticated and password-recovery JWTs on /api/v1/courses/* with 401', async () => {
    const noAuth = await app.inject({ method: 'GET', url: '/api/v1/courses/enrollments' });
    expect(noAuth.statusCode).toBe(401);

    const recoveryToken = await signToken(USER_A, true);
    const recoveryRes = await app.inject({
      method: 'GET',
      url: '/api/v1/courses/csc-301',
      headers: { authorization: `Bearer ${recoveryToken}` }
    });
    expect(recoveryRes.statusCode).toBe(401);
  });

  it('lists enrolled courses with progress, enrolls, rejects duplicates/cross-programme/404, and drops cleanly', async () => {
    const tokenA = await signToken(USER_A);

    const initial = await app.inject({
      method: 'GET',
      url: '/api/v1/courses/enrollments',
      headers: { authorization: `Bearer ${tokenA}` }
    });
    expect(initial.statusCode).toBe(200);
    expect(initial.json().items).toHaveLength(1);
    expect(initial.json().items[0]).toMatchObject({
      courseOfferingId: OFFERING_301_FT,
      slug: 'csc-301',
      courseCode: 'CSC 301',
      totalTopics: 2,
      completedTopics: 0,
      progressPercent: 0
    });

    // Duplicate enrollment -> 409
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/courses/enrollments',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { courseOfferingId: OFFERING_301_FT }
    });
    expect(dupRes.statusCode).toBe(409);
    expect(dupRes.json().code).toBe(API_ERROR_CODES.RESOURCE_CONFLICT);

    // Cross-programme enrollment (PT offering for FT student) -> 400
    const crossProgRes = await app.inject({
      method: 'POST',
      url: '/api/v1/courses/enrollments',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { courseOfferingId: OFFERING_301_PT }
    });
    expect(crossProgRes.statusCode).toBe(400);

    // Non-existent course offering -> 404
    const missingRes = await app.inject({
      method: 'POST',
      url: '/api/v1/courses/enrollments',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { courseOfferingId: '99999999-9999-4999-8999-999999999999' }
    });
    expect(missingRes.statusCode).toBe(404);

    // Valid enrollment in CSC 305 -> 201
    const enrollRes = await app.inject({
      method: 'POST',
      url: '/api/v1/courses/enrollments',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { courseOfferingId: OFFERING_305_FT }
    });
    expect(enrollRes.statusCode).toBe(201);
    expect(enrollRes.json()).toMatchObject({
      courseOfferingId: OFFERING_305_FT,
      courseCode: 'CSC 305',
      totalTopics: 1,
      completedTopics: 0,
      progressPercent: 0
    });

    // Drop CSC 305 -> 200
    const dropRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/courses/enrollments/${OFFERING_305_FT}`,
      headers: { authorization: `Bearer ${tokenA}` }
    });
    expect(dropRes.statusCode).toBe(200);
    expect(dropRes.json()).toEqual({ dropped: true, courseOfferingId: OFFERING_305_FT });

    // Dropping again -> 404
    const dropAgain = await app.inject({
      method: 'DELETE',
      url: `/api/v1/courses/enrollments/${OFFERING_305_FT}`,
      headers: { authorization: `Bearer ${tokenA}` }
    });
    expect(dropAgain.statusCode).toBe(404);
  });

  it('retrieves course details/topics, handles empty topics, rejects unknown slugs (404), and persists topic progress with cross-user & cross-course isolation', async () => {
    const tokenA = await signToken(USER_A);
    const tokenB = await signToken(USER_B);

    // Unknown slug -> 404 (no silent fallback)
    const unknownSlug = await app.inject({
      method: 'GET',
      url: '/api/v1/courses/nonexistent-course',
      headers: { authorization: `Bearer ${tokenA}` }
    });
    expect(unknownSlug.statusCode).toBe(404);

    // Course with 0 seeded topics -> graceful empty array and 0%
    const emptyTopicsCourse = await app.inject({
      method: 'GET',
      url: '/api/v1/courses/csc-309',
      headers: { authorization: `Bearer ${tokenA}` }
    });
    expect(emptyTopicsCourse.statusCode).toBe(200);
    expect(emptyTopicsCourse.json()).toMatchObject({
      slug: 'csc-309',
      isEnrolled: false,
      topics: [],
      progress: { totalTopics: 0, completedTopics: 0, progressPercent: 0 }
    });

    // Mark topic 1 on CSC 301 as completed -> 50%
    const markDone = await app.inject({
      method: 'PUT',
      url: `/api/v1/courses/csc-301/topics/${TOPIC_301_1}/progress`,
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { completed: true }
    });
    expect(markDone.statusCode).toBe(200);
    expect(markDone.json()).toMatchObject({
      topic: { id: TOPIC_301_1, completed: true },
      progress: { totalTopics: 2, completedTopics: 1, progressPercent: 50 }
    });

    // Topic belonging to unrelated course (CSC 305 topic on CSC 301 route) -> 404
    const wrongCourseTopic = await app.inject({
      method: 'PUT',
      url: `/api/v1/courses/csc-301/topics/${TOPIC_305_1}/progress`,
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { completed: true }
    });
    expect(wrongCourseTopic.statusCode).toBe(404);

    // Non-enrolled User B cannot update topic progress -> 403
    const unenrolledUpdate = await app.inject({
      method: 'PUT',
      url: `/api/v1/courses/csc-301/topics/${TOPIC_301_1}/progress`,
      headers: { authorization: `Bearer ${tokenB}` },
      payload: { completed: true }
    });
    expect(unenrolledUpdate.statusCode).toBe(403);

    // User B viewing CSC 301 does NOT see User A's completion progress
    const userBDetail = await app.inject({
      method: 'GET',
      url: '/api/v1/courses/csc-301/topics',
      headers: { authorization: `Bearer ${tokenB}` }
    });
    expect(userBDetail.statusCode).toBe(200);
    expect(userBDetail.json().progress).toEqual({
      totalTopics: 2,
      completedTopics: 0,
      progressPercent: 0
    });

    // User A's enrollments list reflects 50% completion
    const refreshedList = await app.inject({
      method: 'GET',
      url: '/api/v1/courses/enrollments',
      headers: { authorization: `Bearer ${tokenA}` }
    });
    expect(refreshedList.json().items[0]).toMatchObject({
      slug: 'csc-301',
      totalTopics: 2,
      completedTopics: 1,
      progressPercent: 50
    });

    // Reverse completion back to false -> 0%
    const unmark = await app.inject({
      method: 'PUT',
      url: `/api/v1/courses/csc-301/topics/${TOPIC_301_1}/progress`,
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { completed: false }
    });
    expect(unmark.statusCode).toBe(200);
    expect(unmark.json().progress).toEqual({
      totalTopics: 2,
      completedTopics: 0,
      progressPercent: 0
    });

    // User B cannot drop User A's enrollment -> 404
    const crossDrop = await app.inject({
      method: 'DELETE',
      url: `/api/v1/courses/enrollments/${OFFERING_301_FT}`,
      headers: { authorization: `Bearer ${tokenB}` }
    });
    expect(crossDrop.statusCode).toBe(404);
    expect(recordedRlsUsers).toContain(USER_A);
    expect(recordedRlsUsers).toContain(USER_B);
  });

  it('documents /api/v1/courses and /api/v1/exams routes in OpenAPI JSON', async () => {
    const openapiRes = await app.inject({ method: 'GET', url: '/openapi.json' });
    expect(openapiRes.statusCode).toBe(200);
    const doc = openapiRes.json() as { paths: Record<string, unknown> };
    expect(doc.paths['/api/v1/courses/enrollments']).toBeDefined();
    expect(doc.paths['/api/v1/courses/{slug}']).toBeDefined();
    expect(doc.paths['/api/v1/courses/{slug}/topics/{topicId}/progress']).toBeDefined();
    expect(doc.paths['/api/v1/exams']).toBeDefined();
    expect(doc.paths['/api/v1/exams/{id}']).toBeDefined();
  });
});

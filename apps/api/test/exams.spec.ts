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
import { isValidCalendarDate, normalizeExamTime } from '../src/modules/exams/exams.types';

const TEST_SUPABASE_URL = 'https://exams-test.supabase.co';
const TEST_ISSUER = `${TEST_SUPABASE_URL}/auth/v1`;

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';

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
    password: 'test-only-exams-db-password',
    poolMax: DEFAULT_DATABASE_POOL_MAX,
    sslMode: 'disable'
  }
};

interface ExamRow {
  id: string;
  userId: string;
  courseCode: string;
  courseTitle: string;
  examDate: string;
  examTime: string;
  createdAt: Date;
}

describe('Exam Timetable API (/api/v1/exams)', () => {
  let app: NestFastifyApplication;
  let privateKey: KeyLike;
  let examsStore: ExamRow[] = [];
  let idCounter = 1;

  const signToken = async (sub: string, recovery = false) => {
    const nowSec = Math.floor(Date.now() / 1000);
    return new SignJWT({
      email: sub === USER_A ? 'ada@acadhub.study' : 'chidi@acadhub.study',
      role: 'authenticated',
      amr: [{ method: recovery ? 'recovery' : 'password', timestamp: nowSec }]
    })
      .setProtectedHeader({ alg: 'ES256', typ: 'JWT', kid: 'exams-k1' })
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
      keys: [{ ...publicJwk, kid: 'exams-k1', alg: 'ES256', use: 'sig' }]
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
              return { rows: [], rowCount: 0 };
            }

            if (norm.startsWith('select') && norm.includes('from "exam_timetable_entries"')) {
              const reqUser = String(values[0] ?? '');
              if (norm.includes('"course_code" =')) {
                const courseCode = String(values[1] ?? '');
                const hit = examsStore.find(
                  (e) =>
                    e.userId === reqUser &&
                    e.userId === activeRlsUser &&
                    e.courseCode === courseCode
                );
                return hit ? { rows: [[hit.id]], rowCount: 1 } : { rows: [], rowCount: 0 };
              }
              const rows = examsStore
                .filter((e) => e.userId === reqUser && e.userId === activeRlsUser)
                .sort((a, b) => a.examDate.localeCompare(b.examDate) || a.courseCode.localeCompare(b.courseCode))
                .map((e) => [e.id, e.courseCode, e.courseTitle, e.examDate, e.examTime, e.createdAt]);
              return { rows, rowCount: rows.length };
            }

            if (norm.startsWith('insert into "exam_timetable_entries"')) {
              const userId = String(values[0] ?? '');
              const courseCode = String(values[1] ?? '');
              const courseTitle = String(values[2] ?? '');
              const examDate = String(values[3] ?? '');
              const examTime = String(values[4] ?? '09:00 AM');
              if (examsStore.some((e) => e.userId === userId && e.courseCode === courseCode)) {
                throw Object.assign(new Error('duplicate key'), { code: '23505' });
              }
              const row: ExamRow = {
                id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(idCounter++).padStart(12, '0')}`,
                userId,
                courseCode,
                courseTitle,
                examDate,
                examTime,
                createdAt: new Date('2026-12-20T10:00:00.000Z')
              };
              examsStore.push(row);
              return {
                rows: [[row.id, row.courseCode, row.courseTitle, row.examDate, row.examTime, row.createdAt]],
                rowCount: 1
              };
            }

            if (norm.startsWith('update "exam_timetable_entries"')) {
              const whereIdx = norm.indexOf('where');
              const setClause = norm.slice(norm.indexOf('set') + 3, whereIdx);
              const setFields = Array.from(setClause.matchAll(/"([a-z_]+)"\s*=\s*\$(\d+)/g));
              const examId = String(values[values.length - 2] ?? '');
              const reqUser = String(values[values.length - 1] ?? '');

              const target = examsStore.find(
                (e) => e.id === examId && e.userId === reqUser && e.userId === activeRlsUser
              );
              if (!target) {
                return { rows: [], rowCount: 0 };
              }

              const next = { ...target };
              for (const match of setFields) {
                const col = match[1];
                const paramVal = String(values[Number(match[2]) - 1] ?? '');
                if (col === 'course_code') next.courseCode = paramVal;
                if (col === 'course_title') next.courseTitle = paramVal;
                if (col === 'exam_date') next.examDate = paramVal;
                if (col === 'exam_time') next.examTime = paramVal;
              }

              if (
                examsStore.some(
                  (e) =>
                    e.id !== target.id &&
                    e.userId === target.userId &&
                    e.courseCode === next.courseCode
                )
              ) {
                throw Object.assign(new Error('duplicate key'), { code: '23505' });
              }

              Object.assign(target, next);
              return {
                rows: [[target.id, target.courseCode, target.courseTitle, target.examDate, target.examTime, target.createdAt]],
                rowCount: 1
              };
            }

            if (norm.startsWith('delete from "exam_timetable_entries"')) {
              const examId = String(values[0] ?? '');
              const reqUser = String(values[1] ?? '');
              const before = examsStore.length;
              examsStore = examsStore.filter(
                (e) => !(e.id === examId && e.userId === reqUser && e.userId === activeRlsUser)
              );
              return examsStore.length < before
                ? { rows: [[examId]], rowCount: 1 }
                : { rows: [], rowCount: 0 };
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
    examsStore = [];
    idCounter = 1;
  });

  it('validates calendar dates and normalizes 12h/24h exam times cleanly', () => {
    expect(isValidCalendarDate('2026-12-28')).toBe(true);
    expect(isValidCalendarDate('2028-02-29')).toBe(true);
    expect(isValidCalendarDate('2026-02-29')).toBe(false);
    expect(isValidCalendarDate('2026-02-30')).toBe(false);
    expect(isValidCalendarDate('2026-13-01')).toBe(false);

    expect(normalizeExamTime('9:00 am')).toBe('09:00 AM');
    expect(normalizeExamTime('14:30')).toBe('02:30 PM');
    expect(normalizeExamTime('00:15')).toBe('12:15 AM');
    expect(normalizeExamTime('12:00')).toBe('12:00 PM');
  });

  it('rejects unauthenticated and password-recovery JWT requests with 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/exams' });
    expect(res.statusCode).toBe(401);

    const recovery = await signToken(USER_A, true);
    const recRes = await app.inject({
      method: 'POST',
      url: '/api/v1/exams',
      headers: { authorization: `Bearer ${recovery}` },
      payload: {
        courseCode: 'CSC 301',
        courseTitle: 'Data Structures & Algorithms',
        examDate: '2026-12-28',
        examTime: '09:00 AM'
      }
    });
    expect(recRes.statusCode).toBe(401);
  });

  it('supports full exam timetable CRUD, prevents duplicates (409), validates inputs (400), and isolates students', async () => {
    const tokenA = await signToken(USER_A);
    const tokenB = await signToken(USER_B);

    // Empty initial state
    const emptyRes = await app.inject({
      method: 'GET',
      url: '/api/v1/exams',
      headers: { authorization: `Bearer ${tokenA}` }
    });
    expect(emptyRes.statusCode).toBe(200);
    expect(emptyRes.json().items).toEqual([]);
    expect(emptyRes.json().referenceDateWat).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // Invalid calendar date -> 400
    const badDate = await app.inject({
      method: 'POST',
      url: '/api/v1/exams',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        courseCode: 'CSC 301',
        courseTitle: 'Data Structures',
        examDate: '2026-02-30',
        examTime: '09:00 AM'
      }
    });
    expect(badDate.statusCode).toBe(400);
    expect(badDate.json().code).toBe(API_ERROR_CODES.VALIDATION_ERROR);

    // Invalid time -> 400
    const badTime = await app.inject({
      method: 'POST',
      url: '/api/v1/exams',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        courseCode: 'CSC 301',
        courseTitle: 'Data Structures',
        examDate: '2026-12-28',
        examTime: '25:99'
      }
    });
    expect(badTime.statusCode).toBe(400);

    // Create valid exam (normalizes courseCode & 24h time) -> 201
    const created1 = await app.inject({
      method: 'POST',
      url: '/api/v1/exams',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        courseCode: '  csc   301 ',
        courseTitle: 'Data Structures & Algorithms',
        examDate: '2026-12-28',
        examTime: '14:30'
      }
    });
    expect(created1.statusCode).toBe(201);
    const exam1 = created1.json();
    expect(exam1).toMatchObject({
      courseCode: 'CSC 301',
      courseTitle: 'Data Structures & Algorithms',
      examDate: '2026-12-28',
      examTime: '02:30 PM'
    });

    // Duplicate courseCode -> 409
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/exams',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        courseCode: 'CSC 301',
        courseTitle: 'Duplicate Attempt',
        examDate: '2026-12-30',
        examTime: '09:00 AM'
      }
    });
    expect(dupRes.statusCode).toBe(409);
    expect(dupRes.json().code).toBe(API_ERROR_CODES.RESOURCE_CONFLICT);

    // Create second exam earlier chronologically
    const created2 = await app.inject({
      method: 'POST',
      url: '/api/v1/exams',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        courseCode: 'CSC 305',
        courseTitle: 'Operating Systems',
        examDate: '2026-12-24',
        examTime: '09:00 AM'
      }
    });
    expect(created2.statusCode).toBe(201);
    const exam2 = created2.json();

    // List returns chronologically ordered entries
    const listed = await app.inject({
      method: 'GET',
      url: '/api/v1/exams',
      headers: { authorization: `Bearer ${tokenA}` }
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().items.map((x: { courseCode: string }) => x.courseCode)).toEqual([
      'CSC 305',
      'CSC 301'
    ]);

    // Update exam1 date & time -> 200
    const updated = await app.inject({
      method: 'PATCH',
      url: `/api/v1/exams/${exam1.id}`,
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { examDate: '2026-12-29', examTime: '10:00 AM' }
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({
      id: exam1.id,
      examDate: '2026-12-29',
      examTime: '10:00 AM'
    });

    // Rename exam2 to collide with exam1 -> 409
    const renameConflict = await app.inject({
      method: 'PATCH',
      url: `/api/v1/exams/${exam2.id}`,
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { courseCode: 'CSC 301' }
    });
    expect(renameConflict.statusCode).toBe(409);

    // Cross-user isolation: User B sees 0 exams and cannot edit or delete User A's exam
    const userBList = await app.inject({
      method: 'GET',
      url: '/api/v1/exams',
      headers: { authorization: `Bearer ${tokenB}` }
    });
    expect(userBList.statusCode).toBe(200);
    expect(userBList.json().items).toEqual([]);

    const crossEdit = await app.inject({
      method: 'PATCH',
      url: `/api/v1/exams/${exam1.id}`,
      headers: { authorization: `Bearer ${tokenB}` },
      payload: { examTime: '08:00 AM' }
    });
    expect(crossEdit.statusCode).toBe(404);

    const crossDelete = await app.inject({
      method: 'DELETE',
      url: `/api/v1/exams/${exam1.id}`,
      headers: { authorization: `Bearer ${tokenB}` }
    });
    expect(crossDelete.statusCode).toBe(404);

    // Owner deletes exam1 -> 200, second delete -> 404
    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/v1/exams/${exam1.id}`,
      headers: { authorization: `Bearer ${tokenA}` }
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json()).toEqual({ deleted: true, id: exam1.id });

    const deleteAgain = await app.inject({
      method: 'DELETE',
      url: `/api/v1/exams/${exam1.id}`,
      headers: { authorization: `Bearer ${tokenA}` }
    });
    expect(deleteAgain.statusCode).toBe(404);
  });
});

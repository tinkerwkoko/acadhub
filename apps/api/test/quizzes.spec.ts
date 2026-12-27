import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { DatabaseService } from '../src/database/database.service';
import type { AuthenticatedUser } from '../src/modules/auth/auth.types';
import { LibraryService } from '../src/modules/library/library.service';
import { PodFilesStorageService } from '../src/modules/pods/pod-files-storage.service';
import { QuizzesService } from '../src/modules/quizzes/quizzes.service';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const QUIZ_ID = 'f1700000-0000-4000-8000-000000000601';
const ATTEMPT_ID = 'aaaa1111-1111-4111-8111-111111111111';
const CANON_301 = '55555555-5555-4555-8555-555555555551';
const OFFERING_301 = '66666666-6666-4666-8666-666666666661';
const Q1_ID = 'f1700000-0000-4000-8000-000000000701';

const makeUser = (id: string): AuthenticatedUser => ({
  id,
  email: `${id}@acadhub.study`,
  role: 'authenticated',
  algorithm: 'ES256',
  expiresAt: Math.floor(Date.now() / 1000) + 3600
});

describe('Migration 0018 Quiz Integrity, Notes Resilience & Course Bank Security Invariants', () => {
  const migrationSql = readFileSync(
    resolve(
      process.cwd(),
      '../../supabase/migrations/0018_adaptive_catalogue_notes_and_quizzes.sql'
    ),
    'utf8'
  );

  it('revokes blanket SELECT on shared_quiz_questions and withholds correct_index/reference_answer/explanation from authenticated', () => {
    expect(migrationSql).toContain(
      'revoke select on public.shared_quiz_questions from public, anon, authenticated;'
    );
    const grantBlockMatch =
      /grant select\s*\(([\s\S]*?)\)\s*on public\.shared_quiz_questions to authenticated;/i.exec(
        migrationSql
      );
    expect(grantBlockMatch).not.toBeNull();
    const grantedCols = grantBlockMatch![1]!.toLowerCase();
    expect(grantedCols).toContain('prompt');
    expect(grantedCols).toContain('options');
    expect(grantedCols).not.toContain('correct_index');
    expect(grantedCols).not.toContain('reference_answer');
    expect(grantedCols).not.toContain('explanation');
  });

  it('enforces server-side grading, attempt immutability triggers, owner-only RLS, and single in-progress attempt constraint', () => {
    expect(migrationSql).toContain('create or replace function public.score_quiz_attempt');
    expect(migrationSql).toContain('create or replace function public.get_submitted_quiz_attempt_review');
    expect(migrationSql).toContain('trg_guard_quiz_attempt_immutability');
    expect(migrationSql).toContain('trg_guard_quiz_attempt_answer_immutability');
    expect(migrationSql).toContain('uq_quiz_attempts_one_in_progress');
    expect(migrationSql).toContain('uq_quiz_attempts_client_submission');
    expect(migrationSql).toContain('alter table public.quiz_attempts enable row level security');
    expect(migrationSql).toContain('alter table public.quiz_attempt_answers enable row level security');
  });

  it('allows private course notes without a topic and preserves notes when topics are deleted (ON DELETE SET NULL)', () => {
    expect(migrationSql).toContain('alter column topic_id drop not null');
    expect(migrationSql).toContain('foreign key (topic_id) references public.course_topics(id) on delete set null');
    expect(migrationSql).toContain('check (char_length(btrim(content)) between 1 and 20000)');
  });
});

describe('QuizzesService: Enrollment Boundary, Protected Answer Keys & Server-Side Grading', () => {
  it('denies quiz access with 403 Forbidden when student is not enrolled in the course', async () => {
    const dbStub = {
      withUserContext: vi.fn(async (_u: AuthenticatedUser, fn: (tx: unknown) => Promise<unknown>) => {
        let call = 0;
        const tx = {
          select: () => {
            call += 1;
            const idx = call;
            const chain = {
              from: () => chain,
              innerJoin: () => chain,
              leftJoin: () => chain,
              where: () => {
                if (idx === 1) return Promise.resolve([]); // loadEnrolledCanonicalCourses -> empty (not enrolled!)
                return chain; // quiz lookup -> limit
              },
              limit: () =>
                Promise.resolve([
                  {
                    id: QUIZ_ID,
                    canonicalCourseId: CANON_301,
                    topicId: null,
                    topicTitle: null,
                    title: 'CSC 301 Quiz',
                    instructions: 'Select one option.',
                    academicSession: '2025/2026',
                    isPublished: true,
                    createdAt: new Date('2026-12-25T00:00:00Z')
                  }
                ])
            };
            return chain;
          }
        };
        return fn(tx);
      })
    } as unknown as DatabaseService;

    const service = new QuizzesService(dbStub);
    await expect(service.getQuizDetail(makeUser(USER_B), QUIZ_ID)).rejects.toBeInstanceOf(
      ForbiddenException
    );
  });

  it('never leaks correctIndex or explanation in unsubmitted quiz details or in-progress attempt details', async () => {
    const dbStub = {
      withUserContext: vi.fn(async (_u: AuthenticatedUser, fn: (tx: unknown) => Promise<unknown>) => {
        let call = 0;
        const tx = {
          select: () => {
            call += 1;
            const idx = call;
            const chain = {
              from: () => chain,
              innerJoin: () => chain,
              leftJoin: () => chain,
              where: () => {
                if (idx === 1) return chain; // attempt lookup -> limit
                if (idx === 2) return Promise.resolve([{ questionId: Q1_ID, selectedIndex: 1 }]);
                return Promise.resolve([]);
              },
              limit: () =>
                Promise.resolve([
                  {
                    id: ATTEMPT_ID,
                    quizId: QUIZ_ID,
                    userId: USER_A,
                    status: 'in_progress',
                    score: null,
                    totalQuestions: 5,
                    percentage: null,
                    startedAt: new Date('2026-12-25T01:00:00Z'),
                    submittedAt: null,
                    quizTitle: 'CSC 301 Quiz',
                    canonicalCode: 'CSC 301'
                  }
                ])
            };
            return chain;
          }
        };
        return fn(tx);
      })
    } as unknown as DatabaseService;

    const service = new QuizzesService(dbStub);
    const detail = await service.getAttemptDetail(makeUser(USER_A), ATTEMPT_ID);

    expect(detail.status).toBe('in_progress');
    expect(detail.review).toBeNull();
    expect(detail.score).toBeNull();
    expect(JSON.stringify(detail)).not.toContain('correctIndex');
    expect(JSON.stringify(detail)).not.toContain('explanation');
  });

  it('rejects editing answers on an already submitted attempt with 409 Conflict', async () => {
    const dbStub = {
      withUserContext: vi.fn(async (_u: AuthenticatedUser, fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          select: () => {
            const chain = {
              from: () => chain,
              where: () => chain,
              limit: () =>
                Promise.resolve([
                  {
                    id: ATTEMPT_ID,
                    quizId: QUIZ_ID,
                    userId: USER_A,
                    status: 'submitted'
                  }
                ])
            };
            return chain;
          }
        };
        return fn(tx);
      })
    } as unknown as DatabaseService;

    const service = new QuizzesService(dbStub);
    await expect(
      service.saveAnswers(makeUser(USER_A), ATTEMPT_ID, {
        answers: [{ questionId: Q1_ID, selectedIndex: 2 }]
      })
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('returns honest empty progress (averagePercentage = null) when student has 0 submitted attempts', async () => {
    const dbStub = {
      withUserContext: vi.fn(async (_u: AuthenticatedUser, fn: (tx: unknown) => Promise<unknown>) => {
        let call = 0;
        const tx = {
          select: () => {
            call += 1;
            const idx = call;
            const chain = {
              from: () => chain,
              innerJoin: () => chain,
              where: () => (idx === 1 ? Promise.resolve([]) : chain),
              orderBy: () => chain,
              limit: () => Promise.resolve([])
            };
            return chain;
          }
        };
        return fn(tx);
      })
    } as unknown as DatabaseService;

    const service = new QuizzesService(dbStub);
    const progress = await service.getProgress(makeUser(USER_A));

    expect(progress.totalSubmittedAttempts).toBe(0);
    expect(progress.averagePercentage).toBeNull();
    expect(progress.recentAttempts).toEqual([]);
    expect(progress.topicPerformance).toEqual([]);
  });

  it('blocks access to another student attempt with 404 NotFound (owner-only privacy)', async () => {
    const dbStub = {
      withUserContext: vi.fn(async (_u: AuthenticatedUser, fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          select: () => {
            const chain = {
              from: () => chain,
              innerJoin: () => chain,
              where: () => chain,
              limit: () => Promise.resolve([]) // RLS filters out USER_A attempt for USER_B
            };
            return chain;
          }
        };
        return fn(tx);
      })
    } as unknown as DatabaseService;

    const service = new QuizzesService(dbStub);
    await expect(service.getAttemptDetail(makeUser(USER_B), ATTEMPT_ID)).rejects.toBeInstanceOf(
      NotFoundException
    );
  });
});

describe('LibraryService: Course-Level Notes (Without Topic) & Shared Course Bank Filtering', () => {
  it('creates a private course note without a topic (topicId = null) and searches Course Bank strictly within enrolled courses', async () => {
    const storage = new PodFilesStorageService({
      nodeEnv: 'test',
      host: '127.0.0.1',
      port: 3001,
      corsOrigins: ['http://localhost:5173'],
      enableApiDocs: false,
      supabaseUrl: 'https://test.supabase.co',
      supabaseIssuer: 'https://test.supabase.co/auth/v1',
      supabaseJwksUrl: 'https://test.supabase.co/auth/v1/.well-known/jwks.json',
      supabaseJwtAudience: 'authenticated',
      database: {
        host: '127.0.0.1',
        port: 5432,
        database: 'postgres',
        user: 'postgres',
        password: 'pw',
        poolMax: 2,
        sslMode: 'disable'
      },
      mediaStorage: {
        baseUrl: 'https://staging.acadhub.study',
        signingSecret: 'test-signing-secret-at-least-32-characters-long'
      }
    });

    const dbStub = {
      withUserContext: vi.fn(async (_u: AuthenticatedUser, fn: (tx: unknown) => Promise<unknown>) => {
        let selectCall = 0;
        const tx = {
          execute: vi.fn(async () => ({
            rows: [{ material_id: '77777777-7777-4777-8777-777777777771', uploader_display_name: 'Ada O.' }]
          })),
          select: () => {
            selectCall += 1;
            const call = selectCall;
            const chain = {
              from: () => chain,
              innerJoin: () => chain,
              leftJoin: () => chain,
              where: () => {
                if (call === 1) {
                  return Promise.resolve([
                    {
                      courseOfferingId: OFFERING_301,
                      canonicalCourseId: CANON_301,
                      courseCode: 'CSC 301',
                      courseTitle: 'Data Structures & Algorithms',
                      canonicalCode: 'CSC 301'
                    }
                  ]);
                }
                return chain;
              },
              orderBy: () => {
                if (call === 2) return Promise.resolve([]); // bookmarks
                if (call === 3) {
                  return Promise.resolve([
                    {
                      id: '88888888-8888-4888-8888-888888888881',
                      topicId: null,
                      canonicalCourseId: CANON_301,
                      title: 'General CSC 301 Exam Strategy',
                      content: '## Focus Areas\n- Master Theorem\n- Graph BFS/DFS',
                      createdAt: new Date('2026-12-25T00:00:00Z'),
                      updatedAt: new Date('2026-12-25T00:00:00Z'),
                      topicTitle: null,
                      topicSortOrder: null,
                      canonicalCode: 'CSC 301',
                      canonicalTitle: 'Data Structures & Algorithms'
                    }
                  ]);
                }
                if (call === 4) {
                  return Promise.resolve([
                    {
                      id: '77777777-7777-4777-8777-777777777771',
                      canonicalCourseId: CANON_301,
                      courseOfferingId: OFFERING_301,
                      topicId: null,
                      topicTitle: null,
                      title: 'CSC 301 Past Question Bank 2024/2025',
                      kind: 'past_question' as const,
                      academicSession: '2024/2025',
                      r2ObjectKey: 'courses/csc-301/pq-2024.pdf',
                      mimeType: 'application/pdf',
                      fileSizeBytes: 51200,
                      uploadedBy: USER_B, // owned by USER_B, NOT USER_A!
                      offlineTtlDays: 60,
                      createdAt: new Date('2026-12-24T00:00:00Z')
                    }
                  ]);
                }
                return Promise.resolve([]);
              }
            };
            return chain;
          }
        };
        return fn(tx);
      })
    } as unknown as DatabaseService;

    const libraryService = new LibraryService(dbStub, storage);

    // 1. Course-level note without topic appears in listNotes with unassignedOnly + search
    const notesRes = await libraryService.listNotes(makeUser(USER_A), {
      unassignedOnly: true,
      search: 'Master Theorem'
    });
    expect(notesRes.items).toHaveLength(1);
    expect(notesRes.items[0]!.topicId).toBeNull();
    expect(notesRes.items[0]!.courseCode).toBe('CSC 301');

    // 2. Course Bank search returns published material with uploaderDisplayName while withholding original download from non-owner
    const bankRes = await libraryService.listCourseBank(makeUser(USER_A), {
      search: 'Past Question',
      limit: 24,
      offset: 0
    });
    expect(bankRes.total).toBe(1);
    expect(bankRes.items[0]!.uploaderDisplayName).toBe('Ada O.');
    expect(bankRes.items[0]!.canView).toBe(true);
    expect(bankRes.items[0]!.canSaveOffline).toBe(true);
    expect(bankRes.items[0]!.isOwner).toBe(false);
    expect(bankRes.items[0]!.canDownloadOriginal).toBe(false);
  });
});

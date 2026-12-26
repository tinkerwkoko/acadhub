import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  normalizeCourseCode,
  parseCatalogueCsv,
  planOfferingReconciliation,
  validateCatalogueRecords,
  type ParsedCatalogueRecord
} from '../../../scripts/catalogue-import-core.mjs';
import { validateStagingFixtureExecution } from '../../../scripts/staging-fixtures-core.mjs';
import type { DatabaseService } from '../src/database/database.service';
import type { AuthenticatedUser } from '../src/modules/auth/auth.types';
import { CatalogueService } from '../src/modules/courses/catalogue.service';
import { PRD_MOST_STUDENTS_THRESHOLD } from '../src/modules/courses/catalogue.types';

const STUDENT_ID = '11111111-1111-4111-8111-111111111111';
const PROG_FT_ID = '22222222-2222-4222-8222-222222222222';
const OFF_301_ID = '44444444-4444-4444-8444-444444444441';
const OFF_305_ID = '44444444-4444-4444-8444-444444444442';
const CANON_301_ID = '55555555-5555-4555-8555-555555555551';
const CANON_305_ID = '55555555-5555-4555-8555-555555555552';

const USER: AuthenticatedUser = {
  id: STUDENT_ID,
  email: 'student@acadhub.study',
  role: 'authenticated',
  algorithm: 'ES256',
  expiresAt: Math.floor(Date.now() / 1000) + 3600
};

function makeRecord(overrides: Partial<ParsedCatalogueRecord> = {}): ParsedCatalogueRecord {
  return {
    line: 2,
    institutionSlug: 'lasu',
    institutionName: 'Lagos State University',
    institutionShortName: 'LASU',
    faculty: 'Faculty of Science',
    departmentSlug: 'computer-science',
    departmentName: 'Computer Science',
    programmeSlug: 'lasu-cs-full-time',
    programmeName: 'Full-Time',
    programmeType: 'full_time',
    academicLevel: '300L',
    semester: 'first',
    academicSession: '2025/2026',
    canonicalCode: 'CSC 301',
    courseCode: 'CSC 301',
    title: 'Data Structures & Algorithms',
    units: 3,
    verificationStatus: 'curated',
    sourceName: 'LASU CS Curated',
    lastVerifiedAt: '2026-12-25',
    ...overrides
  };
}

describe('Curated LASU Computer Science Catalogue Dataset & Controlled Import', () => {
  it('parses and validates the curated LASU Computer Science CSV cleanly across FT & PT 100L-400L with zero invented records', () => {
    const csvPath = resolve(process.cwd(), '../../data/catalog/lasu-computer-science.csv');
    const raw = readFileSync(csvPath, 'utf8');
    const parsed = parseCatalogueCsv(raw);
    const validated = validateCatalogueRecords(parsed.records);

    expect(validated.errors).toEqual([]);
    expect(validated.duplicates).toEqual([]);
    expect(validated.valid.length).toBeGreaterThanOrEqual(30);

    const programmeTypes = new Set(validated.valid.map((r) => r.programmeType));
    expect(programmeTypes.has('full_time')).toBe(true);
    expect(programmeTypes.has('part_time')).toBe(true);

    const levels = new Set(validated.valid.map((r) => r.academicLevel));
    expect(levels.has('100L')).toBe(true);
    expect(levels.has('200L')).toBe(true);
    expect(levels.has('300L')).toBe(true);
    expect(levels.has('400L')).toBe(true);

    for (const rec of validated.valid) {
      expect(rec.institutionSlug).toBe('lasu');
      expect(rec.faculty).toBe('Faculty of Science');
      expect(rec.departmentSlug).toBe('computer-science');
      expect(rec.academicSession).toBe('2025/2026');
      expect(['curated', 'official']).toContain(rec.verificationStatus);
    }
  });

  it('deduplicates repeated records inside the same import batch and skips unchanged existing offerings (idempotent re-import)', () => {
    const raw = [
      {
        institution_slug: 'lasu',
        institution_name: 'Lagos State University',
        institution_short_name: 'LASU',
        faculty: 'Faculty of Science',
        department_slug: 'computer-science',
        department_name: 'Computer Science',
        programme_slug: 'lasu-cs-full-time',
        programme_name: 'Full-Time',
        programme_type: 'full_time',
        academic_level: '300L',
        semester: 'first',
        academic_session: '2025/2026',
        course_code: 'CSC 301',
        title: 'Data Structures & Algorithms',
        units: '3',
        verification_status: 'curated',
        source_name: 'LASU CS Handbook'
      },
      {
        institution_slug: 'lasu',
        institution_name: 'Lagos State University',
        institution_short_name: 'LASU',
        faculty: 'Faculty of Science',
        department_slug: 'computer-science',
        department_name: 'Computer Science',
        programme_slug: 'lasu-cs-full-time',
        programme_name: 'Full-Time',
        programme_type: 'full_time',
        academic_level: '300L',
        semester: 'first',
        academic_session: '2025/2026',
        course_code: 'csc   301',
        title: 'Data Structures & Algorithms',
        units: '3',
        verification_status: 'curated',
        source_name: 'LASU CS Handbook'
      }
    ];
    const validated = validateCatalogueRecords(raw);
    expect(validated.valid).toHaveLength(1);
    expect(validated.duplicates).toHaveLength(1);

    const plan = planOfferingReconciliation(validated.valid[0]!, [
      {
        id: OFF_301_ID,
        canonicalCourseId: CANON_301_ID,
        courseCode: 'CSC 301',
        title: 'Data Structures & Algorithms',
        academicLevel: '300L',
        semester: 'first',
        academicSession: '2025/2026',
        units: 3,
        verificationStatus: 'curated'
      }
    ]);

    expect(plan.action).toBe('skip_duplicate');
  });

  it('never silently auto-merges similar titles into an existing course, logging a potential_equivalence signal instead', () => {
    const incoming = makeRecord({
      courseCode: 'CSC 319',
      canonicalCode: 'CSC 319',
      title: 'Data Structures & Algorithms'
    });

    const plan = planOfferingReconciliation(incoming, [
      {
        id: OFF_301_ID,
        canonicalCourseId: CANON_301_ID,
        courseCode: 'CSC 301',
        title: 'Data Structures & Algorithms',
        academicLevel: '300L',
        semester: 'first',
        academicSession: '2025/2026',
        units: 3,
        verificationStatus: 'curated'
      }
    ]);

    expect(plan.action).toBe('insert_new_offering');
    expect(plan.signals.some((s) => s.signalType === 'potential_equivalence')).toBe(true);
  });

  it('reconciles provisional student_proposed offerings when official records arrive, protects official records from downgrade, and preserves prior sessions', () => {
    // 1. Official supersedes student_proposed
    const officialIncoming = makeRecord({
      courseCode: 'CSC 315',
      canonicalCode: 'CSC 315',
      title: 'Compiler Construction',
      semester: 'second',
      verificationStatus: 'official'
    });
    const reconcilePlan = planOfferingReconciliation(officialIncoming, [
      {
        id: '44444444-4444-4444-8444-444444444499',
        canonicalCourseId: '55555555-5555-4555-8555-555555555599',
        courseCode: 'CSC 315',
        title: 'Compiler Design',
        academicLevel: '300L',
        semester: 'second',
        academicSession: '2025/2026',
        units: 3,
        verificationStatus: 'student_proposed'
      }
    ]);
    expect(reconcilePlan.action).toBe('reconcile_proposal');

    // 2. Non-official import cannot overwrite an existing official offering
    const curatedDowngrade = makeRecord({
      courseCode: 'CSC 301',
      title: 'Changed Title Attempt',
      verificationStatus: 'curated'
    });
    const protectedPlan = planOfferingReconciliation(curatedDowngrade, [
      {
        id: OFF_301_ID,
        canonicalCourseId: CANON_301_ID,
        courseCode: 'CSC 301',
        title: 'Data Structures & Algorithms',
        academicLevel: '300L',
        semester: 'first',
        academicSession: '2025/2026',
        units: 3,
        verificationStatus: 'official'
      }
    ]);
    expect(protectedPlan.action).toBe('skip_protected_official');

    // 3. New session 2026/2027 where CSC 301 changed semester/title preserves 2025/2026 history
    const nextSessionIncoming = makeRecord({
      courseCode: 'CSC 301',
      title: 'Data Structures & Algorithms II',
      semester: 'second',
      academicSession: '2026/2027',
      verificationStatus: 'official'
    });
    const historyPlan = planOfferingReconciliation(nextSessionIncoming, [
      {
        id: OFF_301_ID,
        canonicalCourseId: CANON_301_ID,
        courseCode: 'CSC 301',
        title: 'Data Structures & Algorithms',
        academicLevel: '300L',
        semester: 'first',
        academicSession: '2025/2026',
        units: 3,
        verificationStatus: 'official'
      }
    ]);
    expect(historyPlan.action).toBe('insert_new_session_offering');
    expect(historyPlan.preserveHistoricalOfferingId).toBe(OFF_301_ID);
    expect(historyPlan.signals.some((s) => s.signalType === 'semester_change')).toBe(true);
    expect(historyPlan.signals.some((s) => s.signalType === 'title_change')).toBe(true);
  });

  it('refuses production Supabase project ref in staging-only catalogue CLI safeguard', () => {
    const check = validateStagingFixtureExecution({
      command: 'seed',
      projectRef: 'ishahurxmwjfekoayhxe',
      confirmFlag: '--confirm-staging-ishahurxmwjfekoayhxe',
      supabaseUrl: 'https://ishahurxmwjfekoayhxe.supabase.co',
      serviceRoleKey: 'dummy'
    });
    expect(check.ok).toBe(false);
    expect(check.code).toBe('PRODUCTION_REF_REJECTED');
    expect(normalizeCourseCode('  csc   301 ')).toBe('CSC 301');
  });
});

describe('Adaptive Course Suggestions Service & PRD F1.3 Thresholds', () => {
  it('enforces exact PRD wording, Likely badge, and >= 5 independent student confirmations threshold', async () => {
    expect(PRD_MOST_STUDENTS_THRESHOLD).toBe(5);

    const dbStub = {
      withUserContext: vi.fn(
        async (_user: AuthenticatedUser, fn: (tx: unknown) => Promise<unknown>) => {
          let selectIdx = 0;
          const tx = {
            select: () => {
              selectIdx += 1;
              const call = selectIdx;
              const chain = {
                from: () => chain,
                leftJoin: () => chain,
                where: () => {
                  if (call === 3) return Promise.resolve([]);
                  if (call === 4) return Promise.resolve([]);
                  return chain;
                },
                orderBy: () => chain,
                limit: () => {
                  if (call === 1) {
                    return Promise.resolve([
                      {
                        programmeId: PROG_FT_ID,
                        academicLevel: '300L',
                        activeSemester: 'first',
                        departmentName: 'Computer Science',
                        programmeName: 'Full-Time',
                        programmeType: 'full_time',
                        institutionSlug: 'lasu'
                      }
                    ]);
                  }
                  if (call === 2) {
                    return Promise.resolve([
                      {
                        id: OFF_301_ID,
                        canonicalCourseId: CANON_301_ID,
                        programmeId: PROG_FT_ID,
                        slug: 'csc-301',
                        courseCode: 'CSC 301',
                        title: 'Data Structures & Algorithms',
                        academicLevel: '300L',
                        semester: 'first',
                        academicSession: '2025/2026',
                        units: 3,
                        isSuggestedWeekOne: true,
                        verificationStatus: 'curated',
                        sourceName: 'LASU CS Curated',
                        lastVerifiedAt: new Date('2026-12-25T00:00:00Z')
                      },
                      {
                        id: OFF_305_ID,
                        canonicalCourseId: CANON_305_ID,
                        programmeId: PROG_FT_ID,
                        slug: 'csc-305',
                        courseCode: 'CSC 305',
                        title: 'Operating Systems',
                        academicLevel: '300L',
                        semester: 'first',
                        academicSession: '2025/2026',
                        units: 3,
                        isSuggestedWeekOne: true,
                        verificationStatus: 'student_proposed',
                        sourceName: 'Student Proposal',
                        lastVerifiedAt: null
                      }
                    ]);
                  }
                  return Promise.resolve([]);
                }
              };
              return chain;
            },
            execute: vi.fn(async () => ({
              rows: [
                { course_offering_id: OFF_301_ID, confirmation_count: 5 },
                { course_offering_id: OFF_305_ID, confirmation_count: 4 }
              ]
            })),
            insert: () => ({
              values: () => Promise.resolve([])
            })
          };
          return fn(tx);
        }
      )
    } as unknown as DatabaseService;

    const service = new CatalogueService(dbStub);
    const result = await service.getSuggestions(USER, {});

    expect(result.suggestionReason).toBe(
      'Based on courses selected by other 300L Computer Science students.'
    );
    expect(result.mostStudentsThreshold).toBe(5);
    expect(result.items).toHaveLength(2);

    const csc301 = result.items.find((i) => i.courseCode === 'CSC 301')!;
    const csc305 = result.items.find((i) => i.courseCode === 'CSC 305')!;

    expect(csc301.statusBadge).toBe('Likely');
    expect(csc301.isMostStudentsTaking).toBe(true);
    expect(csc301.mostStudentsLabel).toBe('Most students are taking this');

    expect(csc305.statusBadge).toBe('Likely');
    expect(csc305.isMostStudentsTaking).toBe(false);
    expect(csc305.mostStudentsLabel).toBeNull();
    expect(csc305.verificationStatus).toBe('student_proposed');
  });

  it('prevents students from directly modifying official course_offerings in migration 0018 RLS', () => {
    const migrationSql = readFileSync(
      resolve(
        process.cwd(),
        '../../supabase/migrations/0018_adaptive_catalogue_notes_and_quizzes.sql'
      ),
      'utf8'
    );

    expect(migrationSql).toContain(
      'primary key (course_offering_id, user_id, academic_session)'
    );
    expect(migrationSql).toContain("'student_proposed'");
    expect(migrationSql).toContain('create or replace function public.propose_student_course_offering');
    expect(migrationSql).not.toMatch(
      /grant\s+.*update.*on\s+table\s+public\.course_offerings\s+to\s+authenticated/i
    );
  });

  it('flags course discrepancies via flag_course_offering_issue and verifies migration 0021 constraints', async () => {
    const signalId = '99999999-9999-4999-8999-999999999991';
    const createdAt = new Date('2026-12-26T09:00:00.000Z');
    const executeSpy = vi.fn(async () => ({
      rows: [
        {
          signal_id: signalId,
          course_offering_id: OFF_301_ID,
          signal_type: 'semester_change',
          created_at: createdAt
        }
      ]
    }));
    const dbStub = {
      withUserContext: vi.fn(
        async (_user: AuthenticatedUser, fn: (tx: unknown) => Promise<unknown>) =>
          fn({ execute: executeSpy })
      )
    } as unknown as DatabaseService;

    const service = new CatalogueService(dbStub);
    const res = await service.flagCourseIssue(USER, OFF_301_ID, {
      signalType: 'semester_change',
      note: 'Moved to second semester'
    });
    expect(res).toEqual({
      signalId,
      courseOfferingId: OFF_301_ID,
      signalType: 'semester_change',
      createdAt: createdAt.toISOString()
    });
    expect(executeSpy).toHaveBeenCalledTimes(1);

    const migration0021 = readFileSync(
      resolve(
        process.cwd(),
        '../../supabase/migrations/0021_course_selection_status_and_flagging.sql'
      ),
      'utf8'
    );
    expect(migration0021).toContain("course_selection_status in ('not_started', 'skipped', 'confirmed')");
    expect(migration0021).toContain('create or replace function public.flag_course_offering_issue');
    expect(migration0021).toContain("set search_path = ''");
    expect(migration0021).toContain(
      'revoke all on function public.flag_course_offering_issue(uuid, text, text) from public, anon, authenticated'
    );
    expect(migration0021).not.toMatch(
      /grant\s+.*update.*on\s+table\s+public\.course_offerings\s+to\s+authenticated/i
    );
  });
});

import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { profiles } from '../src/database/schema';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const seedVerifier = require('../scripts/verify-dev-catalog-seed.cjs') as {
  ALLOWED_DEV_PROJECT_REF: string;
  FORBIDDEN_PROD_PROJECT_REF: string;
  sanitizeErrorMessage: (err: unknown) => string;
  resolveDatabaseConfig: (
    env?: NodeJS.ProcessEnv,
    options?: { skipDotenv?: boolean }
  ) => { host: string; port: number; database: string; user: string; password: string };
  evaluateCatalogSeedSummary: (summary: {
    readOnlyRole?: string;
    counts?: Record<string, number>;
    hierarchy?: Record<string, unknown>;
  }) => { ready: boolean; statusLine: string };
};

const REPO_ROOT = path.resolve(__dirname, '../../..');

describe('Migration 0007, development seed SQL, and verify-dev-catalog-seed.cjs', () => {
  it('enforces strict acadhub-dev project allowlist and production rejection in verify-dev-catalog-seed.cjs', () => {
    expect(() =>
      seedVerifier.resolveDatabaseConfig(
        {
          DATABASE_URL: `postgresql://postgres.${seedVerifier.FORBIDDEN_PROD_PROJECT_REF}:secret@aws-1-eu-central-1.pooler.supabase.com:6543/postgres`
        },
        { skipDotenv: true }
      )
    ).toThrow(/forbidden production project/i);

    expect(() =>
      seedVerifier.resolveDatabaseConfig(
        {
          DATABASE_URL:
            'postgresql://postgres.otherprojectref:secret@aws-1-eu-central-1.pooler.supabase.com:6543/postgres'
        },
        { skipDotenv: true }
      )
    ).toThrow(/allowlisted development project/i);

    expect(() =>
      seedVerifier.resolveDatabaseConfig(
        {
          DATABASE_URL: `mysql://postgres.${seedVerifier.ALLOWED_DEV_PROJECT_REF}:secret@aws-1-eu-central-1.pooler.supabase.com:6543/postgres`
        },
        { skipDotenv: true }
      )
    ).toThrow(/protocol/i);

    const resolved = seedVerifier.resolveDatabaseConfig(
      {
        DATABASE_URL: `postgresql://postgres.${seedVerifier.ALLOWED_DEV_PROJECT_REF}:test-pw@aws-1-eu-central-1.pooler.supabase.com:6543/postgres`
      },
      { skipDotenv: true }
    );
    expect(resolved.host).toBe('aws-1-eu-central-1.pooler.supabase.com');
    expect(resolved.port).toBe(6543);
    expect(resolved.database).toBe('postgres');

    // Error sanitizer scrubs embedded credentials
    const scrubbed = seedVerifier.sanitizeErrorMessage(
      new Error('Failed connecting to postgresql://postgres.ref:SuperSecret123@host:6543/postgres')
    );
    expect(scrubbed).not.toContain('SuperSecret123');
    expect(scrubbed).toContain('postgresql://[REDACTED]');
  });

  it('requires full hierarchy, FT/PT coverage, 100L-400L levels, and both semesters for SEED_STATUS=POPULATED', () => {
    const complete = seedVerifier.evaluateCatalogSeedSummary({
      readOnlyRole: 'anon',
      counts: {
        institutions: 1,
        pilot_institutions: 1,
        departments: 1,
        programmes: 2,
        full_time_programmes: 1,
        part_time_programmes: 1,
        canonical_courses: 17,
        course_offerings: 34,
        course_topics: 25
      },
      hierarchy: {
        valid_departments: 1,
        valid_programmes: 2,
        valid_course_offerings: 34,
        valid_course_topics: 25,
        lasu_cs_ft_offerings: 17,
        lasu_cs_pt_offerings: 17,
        covered_levels: ['100L', '200L', '300L', '400L'],
        covered_semesters: ['first', 'second']
      }
    });
    expect(complete.ready).toBe(true);
    expect(complete.statusLine).toContain('SEED_STATUS=POPULATED');

    // Missing second semester must NOT report POPULATED
    const missingSemester = seedVerifier.evaluateCatalogSeedSummary({
      readOnlyRole: 'anon',
      counts: {
        institutions: 1,
        pilot_institutions: 1,
        departments: 1,
        programmes: 2,
        full_time_programmes: 1,
        part_time_programmes: 1,
        canonical_courses: 8,
        course_offerings: 16,
        course_topics: 10
      },
      hierarchy: {
        valid_departments: 1,
        valid_programmes: 2,
        valid_course_offerings: 16,
        valid_course_topics: 10,
        lasu_cs_ft_offerings: 8,
        lasu_cs_pt_offerings: 8,
        covered_levels: ['100L', '200L', '300L', '400L'],
        covered_semesters: ['first']
      }
    });
    expect(missingSemester.ready).toBe(false);
    expect(missingSemester.statusLine).toContain('SEED_STATUS=EMPTY_OR_PARTIAL');
  });

  it('verifies migration 0007 SQL and Drizzle profiles default align on 6 onboarding steps and required indexes', () => {
    const migrationPath = path.join(
      REPO_ROOT,
      'supabase/migrations/0007_onboarding_six_steps_and_catalog_indexes.sql'
    );
    const sql = fs.readFileSync(migrationPath, 'utf8');

    expect(sql).toMatch(/alter table public\.profiles\s+alter column onboarding_total_steps set default 6/i);
    expect(sql).toMatch(/where onboarding_total_steps = 7/i);
    expect(sql).toMatch(/least\(onboarding_completed_steps,\s*6\)/i);
    expect(sql).toMatch(/create index if not exists idx_programmes_department_id\s+on public\.programmes \(department_id\)/i);
    expect(sql).toMatch(
      /create index if not exists idx_course_offerings_programme_level_semester\s+on public\.course_offerings \(programme_id, academic_level, semester\)/i
    );

    // Drizzle profiles schema mirror matches migration 0007
    expect(profiles.onboardingTotalSteps.default).toBe(6);
  });

  it('verifies supabase/seed.sql idempotently covers LASU CS FT/PT, 100L-400L, both semesters, and topics', () => {
    const seedSql = fs.readFileSync(path.join(REPO_ROOT, 'supabase/seed.sql'), 'utf8');

    expect(seedSql).toContain("'lasu'");
    expect(seedSql).toContain("'computer-science'");
    expect(seedSql).toContain("'lasu-cs-full-time'");
    expect(seedSql).toContain("'lasu-cs-part-time'");
    for (const level of ['100L', '200L', '300L', '400L']) {
      expect(seedSql).toContain(`'${level}'`);
    }
    expect(seedSql).toContain("'first'");
    expect(seedSql).toContain("'second'");
    expect(seedSql).toMatch(/insert into public\.course_offerings/i);
    expect(seedSql).toMatch(/insert into public\.course_topics/i);
    expect(seedSql).toMatch(/where not exists/i);
    expect(seedSql).toMatch(/on conflict \(programme_id, slug\) do nothing/i);
  });
});

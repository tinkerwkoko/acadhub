import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALLOWED_STAGING_PROJECT_REF,
  FIXTURE_EMAIL_DOMAIN,
  FIXTURE_MARKER,
  FIXTURE_MATCH_REQUESTS,
  FIXTURE_PODS,
  FIXTURE_STUDENTS,
  FORBIDDEN_PRODUCTION_PROJECT_REF,
  REQUIRED_CONFIRM_FLAG,
  isFixtureOwnedUser,
  validateStagingFixtureExecution
} from '../../../scripts/staging-fixtures-core.mjs';

function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.signature`;
}

describe('Staging-only Course Pods & Partner Matching fixture safeguards', () => {
  const validStagingKey = makeFakeJwt({ ref: ALLOWED_STAGING_PROJECT_REF, role: 'service_role' });
  const prodKey = makeFakeJwt({ ref: FORBIDDEN_PRODUCTION_PROJECT_REF, role: 'service_role' });

  it('explicitly rejects the production project reference in projectRef, URL, DATABASE_URL, or service-role JWT', () => {
    // 1. Production projectRef directly
    const byRef = validateStagingFixtureExecution({
      command: 'seed',
      projectRef: FORBIDDEN_PRODUCTION_PROJECT_REF,
      confirmFlag: REQUIRED_CONFIRM_FLAG,
      supabaseUrl: `https://${ALLOWED_STAGING_PROJECT_REF}.supabase.co`,
      serviceRoleKey: validStagingKey
    });
    expect(byRef.ok).toBe(false);
    expect(byRef.code).toBe('PRODUCTION_REF_REJECTED');

    // 2. Production SUPABASE_URL paired with staging flags
    const byUrl = validateStagingFixtureExecution({
      command: 'seed',
      projectRef: ALLOWED_STAGING_PROJECT_REF,
      confirmFlag: REQUIRED_CONFIRM_FLAG,
      supabaseUrl: `https://${FORBIDDEN_PRODUCTION_PROJECT_REF}.supabase.co`,
      serviceRoleKey: validStagingKey
    });
    expect(byUrl.ok).toBe(false);
    expect(byUrl.code).toBe('PRODUCTION_REF_REJECTED');

    // 3. Production service_role JWT paired with staging URL and flags
    const byJwt = validateStagingFixtureExecution({
      command: 'cleanup',
      projectRef: ALLOWED_STAGING_PROJECT_REF,
      confirmFlag: REQUIRED_CONFIRM_FLAG,
      supabaseUrl: `https://${ALLOWED_STAGING_PROJECT_REF}.supabase.co`,
      serviceRoleKey: prodKey
    });
    expect(byJwt.ok).toBe(false);
    expect(byJwt.code).toBe('PRODUCTION_REF_REJECTED');

    // 4. Production DATABASE_URL paired with staging flags
    const byDb = validateStagingFixtureExecution({
      command: 'seed',
      projectRef: ALLOWED_STAGING_PROJECT_REF,
      confirmFlag: REQUIRED_CONFIRM_FLAG,
      supabaseUrl: `https://${ALLOWED_STAGING_PROJECT_REF}.supabase.co`,
      serviceRoleKey: validStagingKey,
      databaseUrl: `postgresql://postgres.${FORBIDDEN_PRODUCTION_PROJECT_REF}:secret@aws-0-eu-west-1.pooler.supabase.com:6543/postgres`
    });
    expect(byDb.ok).toBe(false);
    expect(byDb.code).toBe('PRODUCTION_REF_REJECTED');
  });

  it('fails closed on missing confirmation flag, wrong project ref, or invalid command', () => {
    const missingConfirm = validateStagingFixtureExecution({
      command: 'seed',
      projectRef: ALLOWED_STAGING_PROJECT_REF,
      confirmFlag: '',
      supabaseUrl: `https://${ALLOWED_STAGING_PROJECT_REF}.supabase.co`,
      serviceRoleKey: validStagingKey
    });
    expect(missingConfirm.ok).toBe(false);

    const wrongRef = validateStagingFixtureExecution({
      command: 'seed',
      projectRef: 'aaaaaaaaaaaaaaaaaaaa',
      confirmFlag: REQUIRED_CONFIRM_FLAG,
      supabaseUrl: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
      serviceRoleKey: validStagingKey
    });
    expect(wrongRef.ok).toBe(false);

    const badCmd = validateStagingFixtureExecution({
      command: 'truncate',
      projectRef: ALLOWED_STAGING_PROJECT_REF,
      confirmFlag: REQUIRED_CONFIRM_FLAG,
      supabaseUrl: `https://${ALLOWED_STAGING_PROJECT_REF}.supabase.co`,
      serviceRoleKey: validStagingKey
    });
    expect(badCmd.ok).toBe(false);

    const validSeed = validateStagingFixtureExecution({
      command: 'seed',
      projectRef: ALLOWED_STAGING_PROJECT_REF,
      confirmFlag: REQUIRED_CONFIRM_FLAG,
      supabaseUrl: `https://${ALLOWED_STAGING_PROJECT_REF}.supabase.co`,
      serviceRoleKey: validStagingKey
    });
    expect(validSeed.ok).toBe(true);
    if (validSeed.ok) {
      expect(validSeed.projectRef).toBe(ALLOWED_STAGING_PROJECT_REF);
    }
  });

  it('identifies only explicitly marked synthetic fixture users and never matches genuine student accounts', () => {
    expect(
      isFixtureOwnedUser({
        email: `fixture.tunde@${FIXTURE_EMAIL_DOMAIN}`,
        app_metadata: { fixture_marker: FIXTURE_MARKER }
      })
    ).toBe(true);

    // Genuine student email without marker -> never matched
    expect(
      isFixtureOwnedUser({
        email: 'student@acadhub.study',
        app_metadata: {}
      })
    ).toBe(false);

    // Non-fixture domain even with spoofed metadata -> never matched
    expect(
      isFixtureOwnedUser({
        email: 'student@acadhub.study',
        app_metadata: { fixture_marker: FIXTURE_MARKER }
      })
    ).toBe(false);

    // Fixture domain without marker -> never matched
    expect(
      isFixtureOwnedUser({
        email: `someone@${FIXTURE_EMAIL_DOMAIN}`,
        app_metadata: {}
      })
    ).toBe(false);
  });

  it('satisfies database pod constraints, single-active-pod-per-course rule, and realistic scenario coverage', () => {
    const studentByKey = new Map(FIXTURE_STUDENTS.map((s) => [s.key, s]));

    // At least 4 opted-in 300L FT students for matching privacy threshold + at least 1 opted-out + PT students
    const optedIn300Ft = FIXTURE_STUDENTS.filter(
      (s) => s.programmeType === 'full_time' && s.academicLevel === '300L' && s.optInMatching
    );
    const optedOut300Ft = FIXTURE_STUDENTS.filter(
      (s) => s.programmeType === 'full_time' && s.academicLevel === '300L' && !s.optInMatching
    );
    const ptStudents = FIXTURE_STUDENTS.filter((s) => s.programmeType === 'part_time');
    expect(optedIn300Ft.length).toBeGreaterThanOrEqual(4);
    expect(optedOut300Ft.length).toBeGreaterThanOrEqual(1);
    expect(ptStudents.length).toBeGreaterThanOrEqual(2);

    // Check migration 0009 (no user in >1 active pod per course) and pod member capacity trigger
    const activeMembershipKeys = new Set<string>();
    let hasOpenJoinable = false;
    let hasFullPod = false;
    let hasCloseToCap = false;
    let hasApprovalRequired = false;
    let hasPartTimePod = false;

    for (const pod of FIXTURE_PODS) {
      const members = [pod.leaderKey, ...pod.memberKeys];
      expect(new Set(members).size).toBe(members.length);
      expect(members.length).toBeLessThanOrEqual(pod.maxMembers);
      expect(pod.maxMembers).toBeGreaterThanOrEqual(2);
      expect(pod.maxMembers).toBeLessThanOrEqual(5);

      for (const mKey of members) {
        const student = studentByKey.get(mKey);
        expect(student).toBeDefined();
        expect(student?.courseSlugs).toContain(pod.courseSlug);

        if (pod.status === 'active') {
          const pairKey = `${mKey}:${pod.courseSlug}`;
          expect(activeMembershipKeys.has(pairKey)).toBe(false);
          activeMembershipKeys.add(pairKey);
        }
      }

      if (pod.joinPolicy === 'open' && members.length < pod.maxMembers) hasOpenJoinable = true;
      if (members.length === pod.maxMembers) hasFullPod = true;
      if (members.length === pod.maxMembers - 1) hasCloseToCap = true;
      if (pod.joinPolicy === 'approval_required') hasApprovalRequired = true;
      if (pod.courseSlug.endsWith('-pt')) hasPartTimePod = true;
    }

    expect(hasOpenJoinable).toBe(true);
    expect(hasFullPod).toBe(true);
    expect(hasCloseToCap).toBe(true);
    expect(hasApprovalRequired).toBe(true);
    expect(hasPartTimePod).toBe(true);

    // Partner match requests cover pending, accepted (+ DM thread), and declined states
    const statuses = new Set(FIXTURE_MATCH_REQUESTS.map((r) => r.status));
    expect(statuses.has('pending')).toBe(true);
    expect(statuses.has('accepted')).toBe(true);
    expect(statuses.has('declined')).toBe(true);
  });

  it('is never invoked automatically by CI, startup scripts, or shared supabase/seed.sql', () => {
    const rootPkg = readFileSync(resolve(process.cwd(), '../../package.json'), 'utf8');
    const ciYml = readFileSync(resolve(process.cwd(), '../../.github/workflows/ci.yml'), 'utf8');
    const sharedSeed = readFileSync(resolve(process.cwd(), '../../supabase/seed.sql'), 'utf8');

    expect(rootPkg).not.toContain('staging-fixtures');
    expect(ciYml).not.toContain('staging-fixtures');
    expect(sharedSeed).not.toContain(FIXTURE_MARKER);
    expect(sharedSeed).not.toContain(FIXTURE_EMAIL_DOMAIN);
  });
});

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALLOWED_STAGING_PROJECT_REF,
  FIXTURE_CATALOG,
  FIXTURE_EMAIL_DOMAIN,
  FIXTURE_MARKER,
  FIXTURE_MATCH_REQUESTS,
  FIXTURE_PODS,
  FIXTURE_STUDENTS,
  FIXTURE_USER_BLOCKS,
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
    const byRef = validateStagingFixtureExecution({
      command: 'seed',
      projectRef: FORBIDDEN_PRODUCTION_PROJECT_REF,
      confirmFlag: REQUIRED_CONFIRM_FLAG,
      supabaseUrl: `https://${ALLOWED_STAGING_PROJECT_REF}.supabase.co`,
      serviceRoleKey: validStagingKey
    });
    expect(byRef.ok).toBe(false);
    expect(byRef.code).toBe('PRODUCTION_REF_REJECTED');

    const byUrl = validateStagingFixtureExecution({
      command: 'seed',
      projectRef: ALLOWED_STAGING_PROJECT_REF,
      confirmFlag: REQUIRED_CONFIRM_FLAG,
      supabaseUrl: `https://${FORBIDDEN_PRODUCTION_PROJECT_REF}.supabase.co`,
      serviceRoleKey: validStagingKey
    });
    expect(byUrl.ok).toBe(false);
    expect(byUrl.code).toBe('PRODUCTION_REF_REJECTED');

    const byJwt = validateStagingFixtureExecution({
      command: 'cleanup',
      projectRef: ALLOWED_STAGING_PROJECT_REF,
      confirmFlag: REQUIRED_CONFIRM_FLAG,
      supabaseUrl: `https://${ALLOWED_STAGING_PROJECT_REF}.supabase.co`,
      serviceRoleKey: prodKey
    });
    expect(byJwt.ok).toBe(false);
    expect(byJwt.code).toBe('PRODUCTION_REF_REJECTED');

    const byDb = validateStagingFixtureExecution({
      command: 'verify',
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

    for (const cmd of ['seed', 'verify', 'cleanup'] as const) {
      const valid = validateStagingFixtureExecution({
        command: cmd,
        projectRef: ALLOWED_STAGING_PROJECT_REF,
        confirmFlag: REQUIRED_CONFIRM_FLAG,
        supabaseUrl: `https://${ALLOWED_STAGING_PROJECT_REF}.supabase.co`,
        serviceRoleKey: validStagingKey
      });
      expect(valid.ok).toBe(true);
      if (valid.ok) {
        expect(valid.projectRef).toBe(ALLOWED_STAGING_PROJECT_REF);
      }
    }
  });

  it('identifies only explicitly marked synthetic fixture users and never matches genuine student accounts', () => {
    expect(
      isFixtureOwnedUser({
        email: `fixture.tunde@${FIXTURE_EMAIL_DOMAIN}`,
        app_metadata: { fixture_marker: FIXTURE_MARKER }
      })
    ).toBe(true);

    expect(
      isFixtureOwnedUser({
        email: 'student@acadhub.study',
        app_metadata: {}
      })
    ).toBe(false);

    expect(
      isFixtureOwnedUser({
        email: 'student@acadhub.study',
        app_metadata: { fixture_marker: FIXTURE_MARKER }
      })
    ).toBe(false);

    expect(
      isFixtureOwnedUser({
        email: `someone@${FIXTURE_EMAIL_DOMAIN}`,
        app_metadata: {}
      })
    ).toBe(false);
  });

  it('covers 12-20 fictional students and every Module 5 matching scenario cleanly', () => {
    expect(FIXTURE_STUDENTS.length).toBeGreaterThanOrEqual(12);
    expect(FIXTURE_STUDENTS.length).toBeLessThanOrEqual(20);

    const keys = new Set(FIXTURE_STUDENTS.map((s) => s.key));
    const emails = new Set(FIXTURE_STUDENTS.map((s) => s.email.toLowerCase()));
    expect(keys.size).toBe(FIXTURE_STUDENTS.length);
    expect(emails.size).toBe(FIXTURE_STUDENTS.length);

    for (const student of FIXTURE_STUDENTS) {
      expect(student.email.endsWith(`@${FIXTURE_EMAIL_DOMAIN}`)).toBe(true);
    }

    // 1. Strong LASU CS 300L FT compatibility cohort (>= 4 opted-in) with varied study preferences
    const optedInLasuCs300Ft = FIXTURE_STUDENTS.filter(
      (s) =>
        s.institutionSlug === 'lasu' &&
        s.departmentSlug === 'computer-science' &&
        s.programmeType === 'full_time' &&
        s.academicLevel === '300L' &&
        s.optInMatching
    );
    expect(optedInLasuCs300Ft.length).toBeGreaterThanOrEqual(6);
    expect(new Set(optedInLasuCs300Ft.map((s) => s.studyStyle)).size).toBe(3);
    expect(new Set(optedInLasuCs300Ft.map((s) => s.preferredSlot)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(optedInLasuCs300Ft.map((s) => s.studyTier)).size).toBe(4);

    // 2. Excluded profiles: disabled matching + incomplete onboarding
    const optedOutOnboarded = FIXTURE_STUDENTS.filter(
      (s) => !s.optInMatching && s.onboardingCompletedSteps === 6
    );
    const incompleteProfile = FIXTURE_STUDENTS.filter(
      (s) => !s.optInMatching && s.onboardingCompletedSteps === 0 && s.courseSlugs.length === 0
    );
    expect(optedOutOnboarded.length).toBeGreaterThanOrEqual(1);
    expect(incompleteProfile.length).toBeGreaterThanOrEqual(1);

    // 3. Part-Time isolation & sub-threshold cohort (< 4 opted-in PT peers)
    const ptStudents = FIXTURE_STUDENTS.filter((s) => s.programmeType === 'part_time');
    expect(ptStudents.length).toBeGreaterThanOrEqual(2);
    expect(ptStudents.length).toBeLessThan(4);

    // 4. Same institution (LASU), different department
    const sameInstDiffDept = FIXTURE_STUDENTS.filter(
      (s) => s.institutionSlug === 'lasu' && s.departmentSlug !== 'computer-science'
    );
    expect(sameInstDiffDept.length).toBeGreaterThanOrEqual(1);

    // 5. Different institution (non-pilot fixture institution)
    const diffInstitution = FIXTURE_STUDENTS.filter((s) => s.institutionSlug !== 'lasu');
    expect(diffInstitution.length).toBeGreaterThanOrEqual(1);
    for (const inst of FIXTURE_CATALOG.institutions) {
      expect(inst.isPilotActive).toBe(false);
      expect(inst.slug.startsWith('fixture-')).toBe(true);
    }

    // 6. Limited/no compatible matches across distinct academic levels (100L, 200L, 400L)
    const levels = new Set(
      FIXTURE_STUDENTS.filter(
        (s) => s.institutionSlug === 'lasu' && s.departmentSlug === 'computer-science'
      ).map((s) => s.academicLevel)
    );
    expect(levels.has('100L')).toBe(true);
    expect(levels.has('200L')).toBe(true);
    expect(levels.has('300L')).toBe(true);
    expect(levels.has('400L')).toBe(true);

    // 7. Partner match requests cover pending, accepted (+ DM), declined, expired, plus block
    const statuses = new Set(FIXTURE_MATCH_REQUESTS.map((r) => r.status));
    expect(statuses.has('pending')).toBe(true);
    expect(statuses.has('accepted')).toBe(true);
    expect(statuses.has('declined')).toBe(true);
    expect(statuses.has('expired')).toBe(true);
    expect(FIXTURE_USER_BLOCKS.length).toBeGreaterThanOrEqual(1);
  });

  it('satisfies database pod constraints and single-active-pod-per-course rule', () => {
    const studentByKey = new Map(FIXTURE_STUDENTS.map((s) => [s.key, s]));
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

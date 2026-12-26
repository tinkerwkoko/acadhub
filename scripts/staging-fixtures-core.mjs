/**
 * Pure staging-only fixture safeguards and deterministic synthetic dataset definitions
 * for Course Pods and Module 5 1-to-1 Study Partner Matching.
 *
 * SECURITY INVARIANTS:
 * - Strictly bound to staging/dev Supabase project `lqxesyrmsezglgfmjjoi`.
 * - Explicitly refuses production Supabase project `ishahurxmwjfekoayhxe`.
 * - Never imported by apps/web, apps/api, packages/shared, or deployment workflows.
 * - All synthetic accounts use `.invalid` RFC 2606 addresses and `acadhub_staging_fixture` markers.
 * - All synthetic catalog records use deterministic `f1700000-0000-4000-8000-0000000009xx` UUIDs
 *   and `fixture-` slug prefixes so cleanup removes ONLY fixture records.
 */

export const ALLOWED_STAGING_PROJECT_REF = 'lqxesyrmsezglgfmjjoi';
export const FORBIDDEN_PRODUCTION_PROJECT_REF = 'ishahurxmwjfekoayhxe';
export const FIXTURE_MARKER = 'acadhub_staging_fixture';
export const FIXTURE_EMAIL_DOMAIN = 'staging-fixture.acadhub.invalid';
export const REQUIRED_CONFIRM_FLAG = `--confirm-staging-${ALLOWED_STAGING_PROJECT_REF}`;

export function extractProjectRefFromSupabaseUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return null;
    const match = /^([a-z0-9]{20})\.supabase\.co$/i.exec(parsed.hostname);
    return match ? match[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

export function extractProjectRefFromJwt(token) {
  if (typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return typeof payload?.ref === 'string' && payload.ref.trim()
      ? payload.ref.trim().toLowerCase()
      : null;
  } catch {
    return null;
  }
}

export function validateStagingFixtureExecution(params) {
  const errors = [];
  const command = typeof params?.command === 'string' ? params.command.trim() : '';
  const projectRef = typeof params?.projectRef === 'string' ? params.projectRef.trim().toLowerCase() : '';
  const confirmFlag = typeof params?.confirmFlag === 'string' ? params.confirmFlag.trim() : '';
  const supabaseUrl = typeof params?.supabaseUrl === 'string' ? params.supabaseUrl.trim() : '';
  const serviceRoleKey =
    typeof params?.serviceRoleKey === 'string' ? params.serviceRoleKey.trim() : '';
  const databaseUrl = typeof params?.databaseUrl === 'string' ? params.databaseUrl.trim() : '';

  if (command !== 'seed' && command !== 'cleanup' && command !== 'verify') {
    errors.push('Command must be explicitly set to "seed", "cleanup", or "verify".');
  }

  // 1. Explicit production refusal across EVERY supplied input (fail-closed)
  const urlRef = extractProjectRefFromSupabaseUrl(supabaseUrl);
  const jwtRef = extractProjectRefFromJwt(serviceRoleKey);
  const allRefsAndStrings = [projectRef, supabaseUrl, databaseUrl, urlRef ?? '', jwtRef ?? ''];

  for (const val of allRefsAndStrings) {
    if (val.toLowerCase().includes(FORBIDDEN_PRODUCTION_PROJECT_REF)) {
      return {
        ok: false,
        code: 'PRODUCTION_REF_REJECTED',
        errors: [
          `REFUSED: Production Supabase project reference (${FORBIDDEN_PRODUCTION_PROJECT_REF}) is strictly forbidden. Staging fixtures may only run against ${ALLOWED_STAGING_PROJECT_REF}.`
        ]
      };
    }
  }

  // 2. Exact staging confirmation flag required
  if (confirmFlag !== REQUIRED_CONFIRM_FLAG) {
    errors.push(`Missing or invalid confirmation flag. Pass ${REQUIRED_CONFIRM_FLAG} explicitly.`);
  }

  // 3. Exact expected staging project reference required
  if (!projectRef) {
    errors.push(`Missing --project-ref. Expected --project-ref=${ALLOWED_STAGING_PROJECT_REF}.`);
  } else if (projectRef !== ALLOWED_STAGING_PROJECT_REF) {
    errors.push(
      `Project reference mismatch: got "${projectRef}", expected staging project "${ALLOWED_STAGING_PROJECT_REF}".`
    );
  }

  // 4. Supabase URL must resolve to the exact staging project ref
  if (!supabaseUrl || urlRef !== ALLOWED_STAGING_PROJECT_REF) {
    errors.push(
      `SUPABASE_URL must target https://${ALLOWED_STAGING_PROJECT_REF}.supabase.co (resolved ref: "${urlRef ?? 'none'}").`
    );
  }

  // 5. Service-role credential required and must not belong to another project
  if (!serviceRoleKey) {
    errors.push('Missing staging service-role credential.');
  } else if (jwtRef && jwtRef !== ALLOWED_STAGING_PROJECT_REF) {
    errors.push(
      `Service-role key ref mismatch: token ref "${jwtRef}" does not match staging project "${ALLOWED_STAGING_PROJECT_REF}".`
    );
  }

  // 6. Optional databaseUrl must also point to staging if supplied
  if (databaseUrl && !databaseUrl.toLowerCase().includes(ALLOWED_STAGING_PROJECT_REF)) {
    errors.push(
      `DATABASE_URL does not reference staging project "${ALLOWED_STAGING_PROJECT_REF}".`
    );
  }

  if (errors.length > 0) {
    return {
      ok: false,
      code: 'SAFEGUARD_VALIDATION_FAILED',
      errors
    };
  }

  return {
    ok: true,
    code: 'OK',
    projectRef: ALLOWED_STAGING_PROJECT_REF,
    supabaseUrl: `https://${ALLOWED_STAGING_PROJECT_REF}.supabase.co`
  };
}

export function isFixtureOwnedUser(user) {
  if (!user || typeof user !== 'object') return false;
  const email = typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
  const appMarker = user.app_metadata?.fixture_marker;
  const userMarker = user.user_metadata?.fixture_marker;
  return (
    email.endsWith(`@${FIXTURE_EMAIL_DOMAIN}`) &&
    (appMarker === FIXTURE_MARKER || userMarker === FIXTURE_MARKER)
  );
}

/**
 * Deterministic, fixture-namespaced catalog extensions strictly for staging Module 5
 * cross-department and cross-institution isolation tests.
 *
 * - `fixture-unilag` sets `isPilotActive: false` so it never appears in `?pilotOnly=true` onboarding.
 * - All offerings reference existing `canonical_courses` (`CSC 301`, `CSC 305`, `CSC 307`, `MAT 101`)
 *   without inventing fake canonical courses.
 * - Removed cleanly by `cleanup` in reverse dependency order without touching LASU CS records.
 */
export const FIXTURE_CATALOG = {
  institutions: [
    {
      id: 'f1700000-0000-4000-8000-000000000901',
      slug: 'fixture-unilag',
      name: 'University of Lagos (Staging Fixture)',
      shortName: 'UNILAG-FIX',
      isPilotActive: false
    }
  ],
  departments: [
    {
      id: 'f1700000-0000-4000-8000-000000000911',
      institutionSlug: 'lasu',
      slug: 'fixture-lasu-mathematics',
      name: 'Mathematics (Staging Fixture)'
    },
    {
      id: 'f1700000-0000-4000-8000-000000000912',
      institutionSlug: 'fixture-unilag',
      slug: 'fixture-unilag-cs',
      name: 'Computer Science (Staging Fixture)'
    }
  ],
  programmes: [
    {
      id: 'f1700000-0000-4000-8000-000000000921',
      departmentSlug: 'fixture-lasu-mathematics',
      slug: 'fixture-lasu-math-full-time',
      name: 'B.Sc. Mathematics (Full-Time, Fixture)',
      programmeType: 'full_time'
    },
    {
      id: 'f1700000-0000-4000-8000-000000000922',
      departmentSlug: 'fixture-unilag-cs',
      slug: 'fixture-unilag-cs-full-time',
      name: 'B.Sc. Computer Science (Full-Time, Fixture)',
      programmeType: 'full_time'
    }
  ],
  courseOfferings: [
    {
      id: 'f1700000-0000-4000-8000-000000000931',
      programmeSlug: 'fixture-lasu-math-full-time',
      canonicalCourseCode: 'CSC 301',
      slug: 'fixture-math-csc-301',
      courseCode: 'CSC 301',
      title: 'Data Structures & Algorithms (Math Dept Fixture)',
      academicLevel: '300L',
      semester: 'first',
      units: 3
    },
    {
      id: 'f1700000-0000-4000-8000-000000000932',
      programmeSlug: 'fixture-lasu-math-full-time',
      canonicalCourseCode: 'CSC 305',
      slug: 'fixture-math-csc-305',
      courseCode: 'CSC 305',
      title: 'Operating Systems (Math Dept Fixture)',
      academicLevel: '300L',
      semester: 'first',
      units: 3
    },
    {
      id: 'f1700000-0000-4000-8000-000000000933',
      programmeSlug: 'fixture-lasu-math-full-time',
      canonicalCourseCode: 'MAT 101',
      slug: 'fixture-math-mat-101',
      courseCode: 'MAT 101',
      title: 'Algebra & Trigonometry (Math Dept Fixture)',
      academicLevel: '100L',
      semester: 'first',
      units: 3
    },
    {
      id: 'f1700000-0000-4000-8000-000000000934',
      programmeSlug: 'fixture-unilag-cs-full-time',
      canonicalCourseCode: 'CSC 301',
      slug: 'fixture-unilag-csc-301',
      courseCode: 'CSC 301',
      title: 'Data Structures & Algorithms (UNILAG Fixture)',
      academicLevel: '300L',
      semester: 'first',
      units: 3
    },
    {
      id: 'f1700000-0000-4000-8000-000000000935',
      programmeSlug: 'fixture-unilag-cs-full-time',
      canonicalCourseCode: 'CSC 305',
      slug: 'fixture-unilag-csc-305',
      courseCode: 'CSC 305',
      title: 'Operating Systems (UNILAG Fixture)',
      academicLevel: '300L',
      semester: 'first',
      units: 3
    },
    {
      id: 'f1700000-0000-4000-8000-000000000936',
      programmeSlug: 'fixture-unilag-cs-full-time',
      canonicalCourseCode: 'CSC 307',
      slug: 'fixture-unilag-csc-307',
      courseCode: 'CSC 307',
      title: 'Database Management Systems (UNILAG Fixture)',
      academicLevel: '300L',
      semester: 'second',
      units: 3
    }
  ]
};

/**
 * 18 synthetic staging test students covering Course Pods & Module 5 matching scenarios:
 * - 8 opted-in LASU CS 300L Full-Time students (strong compatibility + contrasting preferences)
 * - 1 opted-out LASU CS 300L Full-Time student (`femi`, `optInMatching: false`)
 * - 1 incomplete-onboarding / inactive LASU CS 300L Full-Time student (`tobi`, 0/6 steps, no courses, opted out)
 * - 3 opted-in LASU CS 300L Part-Time students (`kemi`, `ibrahim`, `sadiq` — FT/PT isolation & <4 privacy threshold)
 * - 3 single-level LASU CS Full-Time students (`damilola` 100L, `ngozi` 200L, `adaeze` 400L — limited/no compatible course matches)
 * - 1 same-institution different-department student (`chisom` — LASU Mathematics Fixture, 300L)
 * - 1 different-institution student (`emeka` — UNILAG Fixture CS, 300L)
 */
export const FIXTURE_STUDENTS = [
  {
    key: 'tunde',
    email: `fixture.tunde@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Tunde Adebayo',
    institutionSlug: 'lasu',
    departmentSlug: 'computer-science',
    programmeSlug: 'lasu-cs-full-time',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'mixed',
    preferredSlot: 'Weekday Evenings',
    optInMatching: true,
    studyTier: 'Gold',
    contactHandle: '@fixture_tunde',
    onboardingCompletedSteps: 6,
    quietHoursStart: '23:00',
    quietHoursEnd: '06:00',
    courseSlugs: ['csc-301', 'csc-305', 'csc-307', 'csc-309', 'csc-311']
  },
  {
    key: 'zainab',
    email: `fixture.zainab@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Zainab Bello',
    institutionSlug: 'lasu',
    departmentSlug: 'computer-science',
    programmeSlug: 'lasu-cs-full-time',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'quiet',
    preferredSlot: 'Early Mornings',
    optInMatching: true,
    studyTier: 'Silver',
    contactHandle: '@fixture_zainab',
    onboardingCompletedSteps: 6,
    quietHoursStart: '21:30',
    quietHoursEnd: '05:30',
    courseSlugs: ['csc-301', 'csc-305', 'csc-307']
  },
  {
    key: 'chidi',
    email: `fixture.chidi@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Chidi Okafor',
    institutionSlug: 'lasu',
    departmentSlug: 'computer-science',
    programmeSlug: 'lasu-cs-full-time',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'discussion',
    preferredSlot: 'Weekday Evenings',
    optInMatching: true,
    studyTier: 'Bronze',
    contactHandle: '@fixture_chidi',
    onboardingCompletedSteps: 6,
    quietHoursStart: '22:00',
    quietHoursEnd: '06:00',
    courseSlugs: ['csc-301', 'csc-305', 'csc-309', 'csc-311']
  },
  {
    key: 'amara',
    email: `fixture.amara@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Amara Nwosu',
    institutionSlug: 'lasu',
    departmentSlug: 'computer-science',
    programmeSlug: 'lasu-cs-full-time',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'second',
    studyStyle: 'mixed',
    preferredSlot: 'Weekend Afternoons',
    optInMatching: true,
    studyTier: 'Silver',
    contactHandle: '@fixture_amara',
    onboardingCompletedSteps: 6,
    quietHoursStart: '22:00',
    quietHoursEnd: '06:30',
    courseSlugs: ['csc-301', 'csc-307', 'csc-309']
  },
  {
    key: 'segun',
    email: `fixture.segun@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Segun Ogunleye',
    institutionSlug: 'lasu',
    departmentSlug: 'computer-science',
    programmeSlug: 'lasu-cs-full-time',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'discussion',
    preferredSlot: 'Late Nights',
    optInMatching: true,
    studyTier: 'Bronze',
    contactHandle: null,
    onboardingCompletedSteps: 6,
    quietHoursStart: '01:00',
    quietHoursEnd: '08:00',
    courseSlugs: ['csc-301', 'csc-305', 'csc-311']
  },
  {
    key: 'hauwa',
    email: `fixture.hauwa@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Hauwa Danjuma',
    institutionSlug: 'lasu',
    departmentSlug: 'computer-science',
    programmeSlug: 'lasu-cs-full-time',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'second',
    studyStyle: 'quiet',
    preferredSlot: 'Weekday Evenings',
    optInMatching: true,
    studyTier: 'New',
    contactHandle: null,
    onboardingCompletedSteps: 6,
    quietHoursStart: '22:00',
    quietHoursEnd: '06:00',
    courseSlugs: ['csc-301', 'csc-305', 'csc-307', 'csc-309']
  },
  {
    key: 'femi',
    email: `fixture.femi@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Femi Ajayi',
    institutionSlug: 'lasu',
    departmentSlug: 'computer-science',
    programmeSlug: 'lasu-cs-full-time',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'quiet',
    preferredSlot: 'Early Mornings',
    optInMatching: false,
    studyTier: 'Bronze',
    contactHandle: '@fixture_femi_private',
    onboardingCompletedSteps: 6,
    quietHoursStart: '22:00',
    quietHoursEnd: '06:00',
    courseSlugs: ['csc-301', 'csc-305']
  },
  {
    key: 'kemi',
    email: `fixture.kemi@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Kemi Alabi',
    institutionSlug: 'lasu',
    departmentSlug: 'computer-science',
    programmeSlug: 'lasu-cs-part-time',
    programmeType: 'part_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'mixed',
    preferredSlot: 'Weekend Afternoons',
    optInMatching: true,
    studyTier: 'Silver',
    contactHandle: '@fixture_kemi',
    onboardingCompletedSteps: 6,
    quietHoursStart: '22:00',
    quietHoursEnd: '06:00',
    courseSlugs: ['csc-301-pt', 'csc-305-pt', 'csc-307-pt']
  },
  {
    key: 'ibrahim',
    email: `fixture.ibrahim@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Ibrahim Musa',
    institutionSlug: 'lasu',
    departmentSlug: 'computer-science',
    programmeSlug: 'lasu-cs-part-time',
    programmeType: 'part_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'discussion',
    preferredSlot: 'Weekday Evenings',
    optInMatching: true,
    studyTier: 'Bronze',
    contactHandle: null,
    onboardingCompletedSteps: 6,
    quietHoursStart: '22:30',
    quietHoursEnd: '06:00',
    courseSlugs: ['csc-301-pt', 'csc-305-pt']
  },
  {
    key: 'ngozi',
    email: `fixture.ngozi@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Ngozi Eze',
    institutionSlug: 'lasu',
    departmentSlug: 'computer-science',
    programmeSlug: 'lasu-cs-full-time',
    programmeType: 'full_time',
    academicLevel: '200L',
    activeSemester: 'first',
    studyStyle: 'mixed',
    preferredSlot: 'Early Mornings',
    optInMatching: true,
    studyTier: 'Bronze',
    contactHandle: null,
    onboardingCompletedSteps: 6,
    quietHoursStart: '22:00',
    quietHoursEnd: '06:00',
    courseSlugs: ['csc-201', 'csc-205', 'csc-212']
  },
  // --- Module 5 Matching Expansion (8 additional fictional profiles) ---
  {
    key: 'bola',
    email: `fixture.bola@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Bola Adeyemi',
    institutionSlug: 'lasu',
    departmentSlug: 'computer-science',
    programmeSlug: 'lasu-cs-full-time',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'mixed',
    preferredSlot: 'Weekday Evenings',
    optInMatching: true,
    studyTier: 'Silver',
    contactHandle: '@fixture_bola',
    onboardingCompletedSteps: 6,
    quietHoursStart: '22:00',
    quietHoursEnd: '06:00',
    courseSlugs: ['csc-301', 'csc-305', 'csc-307']
  },
  {
    key: 'yusuf',
    email: `fixture.yusuf@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Yusuf Garba',
    institutionSlug: 'lasu',
    departmentSlug: 'computer-science',
    programmeSlug: 'lasu-cs-full-time',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'quiet',
    preferredSlot: 'Late Nights',
    optInMatching: true,
    studyTier: 'Gold',
    contactHandle: '@fixture_yusuf',
    onboardingCompletedSteps: 6,
    quietHoursStart: '01:30',
    quietHoursEnd: '07:30',
    courseSlugs: ['csc-301', 'csc-305', 'csc-311']
  },
  {
    key: 'adaeze',
    email: `fixture.adaeze@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Adaeze Obi',
    institutionSlug: 'lasu',
    departmentSlug: 'computer-science',
    programmeSlug: 'lasu-cs-full-time',
    programmeType: 'full_time',
    academicLevel: '400L',
    activeSemester: 'first',
    studyStyle: 'discussion',
    preferredSlot: 'Weekday Evenings',
    optInMatching: true,
    studyTier: 'Gold',
    contactHandle: '@fixture_adaeze',
    onboardingCompletedSteps: 6,
    quietHoursStart: '22:00',
    quietHoursEnd: '06:00',
    courseSlugs: ['csc-401', 'csc-405', 'csc-411']
  },
  {
    key: 'damilola',
    email: `fixture.damilola@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Damilola Balogun',
    institutionSlug: 'lasu',
    departmentSlug: 'computer-science',
    programmeSlug: 'lasu-cs-full-time',
    programmeType: 'full_time',
    academicLevel: '100L',
    activeSemester: 'second',
    studyStyle: 'mixed',
    preferredSlot: 'Early Mornings',
    optInMatching: true,
    studyTier: 'New',
    contactHandle: null,
    onboardingCompletedSteps: 6,
    quietHoursStart: '21:00',
    quietHoursEnd: '05:00',
    courseSlugs: ['csc-101', 'csc-112', 'phy-102']
  },
  {
    key: 'sadiq',
    email: `fixture.sadiq@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Sadiq Bello',
    institutionSlug: 'lasu',
    departmentSlug: 'computer-science',
    programmeSlug: 'lasu-cs-part-time',
    programmeType: 'part_time',
    academicLevel: '300L',
    activeSemester: 'second',
    studyStyle: 'quiet',
    preferredSlot: 'Weekend Afternoons',
    optInMatching: true,
    studyTier: 'Bronze',
    contactHandle: null,
    onboardingCompletedSteps: 6,
    quietHoursStart: '22:00',
    quietHoursEnd: '06:00',
    courseSlugs: ['csc-301-pt', 'csc-307-pt', 'csc-309-pt']
  },
  {
    key: 'tobi',
    email: `fixture.tobi@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Tobi Ogunbiyi',
    institutionSlug: 'lasu',
    departmentSlug: 'computer-science',
    programmeSlug: 'lasu-cs-full-time',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'mixed',
    preferredSlot: 'Weekday Evenings',
    optInMatching: false,
    studyTier: 'New',
    contactHandle: '@fixture_tobi_inactive',
    onboardingCompletedSteps: 0,
    quietHoursStart: '22:00',
    quietHoursEnd: '06:00',
    courseSlugs: []
  },
  {
    key: 'chisom',
    email: `fixture.chisom@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Chisom Nwankwo',
    institutionSlug: 'lasu',
    departmentSlug: 'fixture-lasu-mathematics',
    programmeSlug: 'fixture-lasu-math-full-time',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'mixed',
    preferredSlot: 'Weekday Evenings',
    optInMatching: true,
    studyTier: 'Silver',
    contactHandle: '@fixture_chisom',
    onboardingCompletedSteps: 6,
    quietHoursStart: '22:00',
    quietHoursEnd: '06:00',
    courseSlugs: ['fixture-math-csc-301', 'fixture-math-csc-305']
  },
  {
    key: 'emeka',
    email: `fixture.emeka@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Emeka Uche',
    institutionSlug: 'fixture-unilag',
    departmentSlug: 'fixture-unilag-cs',
    programmeSlug: 'fixture-unilag-cs-full-time',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'mixed',
    preferredSlot: 'Weekday Evenings',
    optInMatching: true,
    studyTier: 'Gold',
    contactHandle: '@fixture_emeka',
    onboardingCompletedSteps: 6,
    quietHoursStart: '22:00',
    quietHoursEnd: '06:00',
    courseSlugs: ['fixture-unilag-csc-301', 'fixture-unilag-csc-305', 'fixture-unilag-csc-307']
  }
];

/**
 * 7 realistic Course Pods respecting migration 0009 (at most 1 active pod per student
 * per course offering) and covering open/joinable, close-to-capacity, full (5/5),
 * varied sizes (max 3/4/5), approval-required, and FT/PT separation.
 */
export const FIXTURE_PODS = [
  {
    id: 'f1700000-0000-4000-8000-000000000101',
    threadId: 'f1700000-0000-4000-8000-000000000201',
    courseSlug: 'csc-301',
    name: 'CSC 301 Algo Drillers',
    agenda: 'Weekly past-question sprints on recurrences, trees, heaps, and graph traversal.',
    checkInSlot: 'Tue & Thu · 7:00 PM',
    joinPolicy: 'open',
    maxMembers: 5,
    status: 'active',
    leaderKey: 'tunde',
    memberKeys: ['zainab'],
    messages: [
      {
        id: 'f1700000-0000-4000-8000-000000000301',
        senderKey: 'tunde',
        body: 'Welcome to Algo Drillers! We start with asymptotic complexity and Master Theorem questions this Tuesday.'
      },
      {
        id: 'f1700000-0000-4000-8000-000000000302',
        senderKey: 'zainab',
        body: 'Count me in — I summarized the BST and heap balancing proofs for our first check-in.'
      }
    ]
  },
  {
    id: 'f1700000-0000-4000-8000-000000000102',
    threadId: 'f1700000-0000-4000-8000-000000000202',
    courseSlug: 'csc-301',
    name: 'CSC 301 Tree & Graph Sprint',
    agenda: 'Full 5-student accountability group solving weekly DSA problem sets together.',
    checkInSlot: 'Mon & Wed · 6:30 PM',
    joinPolicy: 'open',
    maxMembers: 5,
    status: 'active',
    leaderKey: 'chidi',
    memberKeys: ['amara', 'segun', 'hauwa', 'femi'],
    messages: [
      {
        id: 'f1700000-0000-4000-8000-000000000303',
        senderKey: 'chidi',
        body: 'Pod is at full 5/5 capacity! Let us finish Dijkstra and BFS walkthroughs before Friday.'
      }
    ]
  },
  {
    id: 'f1700000-0000-4000-8000-000000000103',
    threadId: 'f1700000-0000-4000-8000-000000000203',
    courseSlug: 'csc-305',
    name: 'OS Kernel & Scheduling Lab',
    agenda: 'Deep dives into CPU scheduling, semaphores, deadlocks, and virtual memory paging.',
    checkInSlot: 'Wed & Sat · 5:00 PM',
    joinPolicy: 'open',
    maxMembers: 5,
    status: 'active',
    leaderKey: 'zainab',
    memberKeys: ['tunde', 'chidi', 'segun'],
    messages: [
      {
        id: 'f1700000-0000-4000-8000-000000000304',
        senderKey: 'zainab',
        body: 'One seat left in our OS pod! Tonight we are comparing Round-Robin and SJF turnaround times.'
      }
    ]
  },
  {
    id: 'f1700000-0000-4000-8000-000000000104',
    threadId: 'f1700000-0000-4000-8000-000000000204',
    courseSlug: 'csc-307',
    name: 'DBMS Normalization Circle',
    agenda: 'Hands-on SQL drills, functional dependencies (1NF-BCNF), and ACID transaction isolation.',
    checkInSlot: 'Thu · 8:00 PM',
    joinPolicy: 'open',
    maxMembers: 4,
    status: 'active',
    leaderKey: 'amara',
    memberKeys: ['tunde', 'hauwa'],
    messages: [
      {
        id: 'f1700000-0000-4000-8000-000000000305',
        senderKey: 'amara',
        body: 'We capped this pod at 4 for focused SQL reviews — 1 spot open if you are taking CSC 307.'
      }
    ]
  },
  {
    id: 'f1700000-0000-4000-8000-000000000105',
    threadId: 'f1700000-0000-4000-8000-000000000205',
    courseSlug: 'csc-309',
    name: 'Systems Design Case Review',
    agenda: 'Structured UML modeling, requirements engineering, and architecture critique sessions.',
    checkInSlot: 'Fri · 4:30 PM',
    joinPolicy: 'approval_required',
    maxMembers: 5,
    status: 'active',
    leaderKey: 'hauwa',
    memberKeys: ['chidi'],
    messages: [
      {
        id: 'f1700000-0000-4000-8000-000000000306',
        senderKey: 'hauwa',
        body: 'Reviewing sequence diagrams and use-case specs this Friday afternoon.'
      }
    ]
  },
  {
    id: 'f1700000-0000-4000-8000-000000000106',
    threadId: 'f1700000-0000-4000-8000-000000000206',
    courseSlug: 'csc-311',
    name: 'Dynamic Programming Trio',
    agenda: 'Focused 3-person group tackling divide-and-conquer, greedy proofs, and DP recurrences.',
    checkInSlot: 'Sun · 3:00 PM',
    joinPolicy: 'open',
    maxMembers: 3,
    status: 'active',
    leaderKey: 'segun',
    memberKeys: ['tunde'],
    messages: [
      {
        id: 'f1700000-0000-4000-8000-000000000307',
        senderKey: 'segun',
        body: 'Looking for one more coursemate to complete our 3-person DP and shortest-paths pod.'
      }
    ]
  },
  {
    id: 'f1700000-0000-4000-8000-000000000107',
    threadId: 'f1700000-0000-4000-8000-000000000207',
    courseSlug: 'csc-301-pt',
    name: 'Weekend PT Data Structures Pod',
    agenda: 'Part-Time weekend study group focused on CSC 301 PT lab exercises and past papers.',
    checkInSlot: 'Sat · 11:00 AM',
    joinPolicy: 'open',
    maxMembers: 5,
    status: 'active',
    leaderKey: 'kemi',
    memberKeys: ['ibrahim'],
    messages: [
      {
        id: 'f1700000-0000-4000-8000-000000000308',
        senderKey: 'kemi',
        body: 'Saturday 11am session covers linked lists and stack applications for Part-Time classmates.'
      }
    ]
  }
];

/**
 * Representative 1-to-1 Partner Matching fixture records exercising
 * pending, accepted (+ partner_dm thread/messages), declined, expired, and blocked states.
 */
export const FIXTURE_MATCH_REQUESTS = [
  {
    id: 'f1700000-0000-4000-8000-000000000401',
    requesterKey: 'tunde',
    recipientKey: 'zainab',
    courseSlug: 'csc-301',
    status: 'pending',
    introNote: 'Want to pair up on CSC 301 and CSC 305 past questions twice a week?'
  },
  {
    id: 'f1700000-0000-4000-8000-000000000402',
    requesterKey: 'chidi',
    recipientKey: 'amara',
    courseSlug: 'csc-309',
    status: 'accepted',
    introNote: 'We share CSC 301 and CSC 309 — let us compare UML diagrams on weekends.',
    dmThreadId: 'f1700000-0000-4000-8000-000000000290',
    messages: [
      {
        id: 'f1700000-0000-4000-8000-000000000390',
        senderKey: 'chidi',
        body: 'Thanks for accepting! Shall we start with CSC 309 requirements specs on Saturday?'
      },
      {
        id: 'f1700000-0000-4000-8000-000000000391',
        senderKey: 'amara',
        body: 'Sounds great — 4 PM Saturday works well for me.'
      }
    ]
  },
  {
    id: 'f1700000-0000-4000-8000-000000000403',
    requesterKey: 'segun',
    recipientKey: 'hauwa',
    courseSlug: 'csc-305',
    status: 'declined',
    introNote: 'Late-night CSC 305 concurrency drills?'
  },
  {
    id: 'f1700000-0000-4000-8000-000000000404',
    requesterKey: 'bola',
    recipientKey: 'yusuf',
    courseSlug: 'csc-301',
    status: 'expired',
    expiredDaysAgo: 2,
    introNote: 'Interested in weekly CSC 301 complexity and tree drills?'
  }
];

export const FIXTURE_USER_BLOCKS = [
  {
    blockerKey: 'zainab',
    blockedKey: 'segun'
  }
];

/**
 * Representative staging-only practice quizzes (`source_tag = 'staging_fixture'`).
 * Clearly marked for staging testing only; deterministic UUIDs ensure idempotent seeding
 * and clean removal during staging cleanup without touching genuine records.
 */
export const FIXTURE_QUIZZES = [
  {
    id: 'f1700000-0000-4000-8000-000000000601',
    canonicalCourseCode: 'CSC 301',
    topicSortOrder: 1,
    title: 'CSC 301 Practice Quiz: Asymptotic Analysis & Trees',
    description:
      'Representative staging-only practice drill covering time complexity, binary trees, and graph traversal fundamentals.',
    instructions:
      'Choose the single best option for each question. Your score, correct answers, and explanations appear only after you submit.',
    sourceTag: 'staging_fixture',
    questions: [
      {
        id: 'f1700000-0000-4000-8000-000000000701',
        sortOrder: 1,
        prompt:
          'What is the worst-case time complexity of searching for a key in a balanced binary search tree (such as an AVL tree) with n nodes?',
        options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
        correctIndex: 1,
        explanation:
          'A balanced BST keeps height O(log n), so each comparison discards roughly half of the remaining nodes.'
      },
      {
        id: 'f1700000-0000-4000-8000-000000000702',
        sortOrder: 2,
        prompt:
          'Which data structure naturally supports Breadth-First Search (BFS) traversal of an unweighted graph?',
        options: ['Stack (LIFO)', 'Queue (FIFO)', 'Hash table only', 'Disjoint-set union'],
        correctIndex: 1,
        explanation:
          'BFS explores vertices level by level, which requires visiting discovered neighbours in First-In, First-Out order using a queue.'
      },
      {
        id: 'f1700000-0000-4000-8000-000000000703',
        sortOrder: 3,
        prompt:
          'Using the Master Theorem, what is the tight asymptotic bound for T(n) = 2T(n/2) + O(n)?',
        options: ['Theta(n)', 'Theta(n log n)', 'Theta(n^2)', 'Theta(log n)'],
        correctIndex: 1,
        explanation:
          'With a = 2, b = 2, and f(n) = Theta(n) = Theta(n^(log_b a)), Case 2 of the Master Theorem yields Theta(n log n).'
      },
      {
        id: 'f1700000-0000-4000-8000-000000000704',
        sortOrder: 4,
        prompt:
          'Which traversal of a Binary Search Tree visits all keys in non-decreasing sorted order?',
        options: ['Pre-order', 'In-order', 'Post-order', 'Level-order'],
        correctIndex: 1,
        explanation:
          'In-order traversal visits the left subtree, then the root, then the right subtree, producing keys in ascending order.'
      },
      {
        id: 'f1700000-0000-4000-8000-000000000705',
        sortOrder: 5,
        prompt:
          'What is the worst-case time complexity of inserting an element at the head of a singly linked list when a head pointer is maintained?',
        options: ['O(1)', 'O(log n)', 'O(n)', 'O(n^2)'],
        correctIndex: 0,
        explanation:
          'Head insertion only creates a node, points it to the previous head, and updates the head pointer in constant time O(1).'
      }
    ]
  },
  {
    id: 'f1700000-0000-4000-8000-000000000602',
    canonicalCourseCode: 'CSC 305',
    topicSortOrder: 1,
    title: 'CSC 305 Practice Quiz: Processes, Scheduling & Deadlocks',
    description:
      'Representative staging-only practice drill covering CPU scheduling, process states, and deadlock conditions.',
    instructions:
      'Select one answer per question. You can pause and resume before submitting; answers are graded server-side on submission.',
    sourceTag: 'staging_fixture',
    questions: [
      {
        id: 'f1700000-0000-4000-8000-000000000706',
        sortOrder: 1,
        prompt:
          'Which of the following is NOT one of the four Coffman necessary conditions for a deadlock?',
        options: [
          'Mutual exclusion',
          'Hold and wait',
          'Preemption allowed on all resources',
          'Circular wait'
        ],
        correctIndex: 2,
        explanation:
          'Deadlock requires NO preemption (alongside mutual exclusion, hold and wait, and circular wait). Allowing preemption breaks deadlock.'
      },
      {
        id: 'f1700000-0000-4000-8000-000000000707',
        sortOrder: 2,
        prompt:
          'In Round-Robin CPU scheduling, what happens if the time quantum is chosen to be extremely large compared to process burst times?',
        options: [
          'It degrades into First-Come, First-Served (FCFS) scheduling',
          'Context-switch overhead approaches 100%',
          'Short jobs are permanently starved',
          'It becomes identical to Shortest Remaining Time First'
        ],
        correctIndex: 0,
        explanation:
          'When every process completes within a single quantum, processes simply execute in arrival order just like FCFS.'
      },
      {
        id: 'f1700000-0000-4000-8000-000000000708',
        sortOrder: 3,
        prompt:
          'Which memory management anomaly can occur with FIFO page replacement when more page frames are allocated?',
        options: [
          'Thrashing elimination',
          'Belady anomaly (more page faults with more frames)',
          'Internal fragmentation inversion',
          'Guaranteed zero page faults'
        ],
        correctIndex: 1,
        explanation:
          'FIFO does not satisfy the stack property, so certain reference strings suffer more page faults when given additional frames (Belady anomaly).'
      },
      {
        id: 'f1700000-0000-4000-8000-000000000709',
        sortOrder: 4,
        prompt:
          'What does a process transition into immediately when it requests a blocking disk I/O operation while running?',
        options: ['Ready state', 'Waiting / Blocked state', 'Terminated state', 'New state'],
        correctIndex: 1,
        explanation:
          'A process waiting for an external I/O event moves from Running to Waiting (Blocked) until the I/O completes and moves it back to Ready.'
      }
    ]
  },
  {
    id: 'f1700000-0000-4000-8000-000000000603',
    canonicalCourseCode: 'CSC 307',
    topicSortOrder: 1,
    title: 'CSC 307 Practice Quiz: Relational Keys, Normalization & ACID',
    description:
      'Representative staging-only practice drill on relational schemas, functional dependencies, and transactions.',
    instructions:
      'Answer all questions and review your selections before submitting. Feedback and explanations unlock immediately after submission.',
    sourceTag: 'staging_fixture',
    questions: [
      {
        id: 'f1700000-0000-4000-8000-000000000710',
        sortOrder: 1,
        prompt:
          'A relation in Second Normal Form (2NF) is in Third Normal Form (3NF) when it has no:',
        options: [
          'Candidate keys',
          'Transitive dependencies of non-prime attributes on a candidate key',
          'Foreign keys referencing another table',
          'Composite primary keys'
        ],
        correctIndex: 1,
        explanation:
          '3NF removes transitive functional dependencies where a non-prime attribute depends on another non-prime attribute rather than directly on a superkey.'
      },
      {
        id: 'f1700000-0000-4000-8000-000000000711',
        sortOrder: 2,
        prompt:
          'Which ACID property guarantees that once a transaction commits, its changes survive a subsequent system crash?',
        options: ['Atomicity', 'Consistency', 'Isolation', 'Durability'],
        correctIndex: 3,
        explanation:
          'Durability ensures committed writes are persisted (typically via write-ahead logging) so they are not lost after power or crash failures.'
      },
      {
        id: 'f1700000-0000-4000-8000-000000000712',
        sortOrder: 3,
        prompt:
          'Which SQL clause filters grouped aggregate rows AFTER GROUP BY has been evaluated?',
        options: ['WHERE', 'HAVING', 'ORDER BY', 'DISTINCT'],
        correctIndex: 1,
        explanation:
          'WHERE filters individual rows before grouping; HAVING filters groups after aggregate functions such as COUNT or AVG are computed.'
      },
      {
        id: 'f1700000-0000-4000-8000-000000000713',
        sortOrder: 4,
        prompt:
          'What constraint ensures every non-null value in a referencing column matches an existing primary or unique key in the referenced table?',
        options: [
          'Domain constraint',
          'Referential integrity (Foreign Key)',
          'Check constraint only',
          'Default constraint'
        ],
        correctIndex: 1,
        explanation:
          'Foreign key constraints enforce referential integrity between child and parent tables.'
      }
    ]
  }
];

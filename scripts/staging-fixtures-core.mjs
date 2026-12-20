/**
 * Pure staging-only fixture safeguards and deterministic synthetic dataset definitions
 * for Course Pods and 1-to-1 Partner Matching.
 *
 * SECURITY INVARIANTS:
 * - Strictly bound to staging/dev Supabase project `lqxesyrmsezglgfmjjoi`.
 * - Explicitly refuses production Supabase project `ishahurxmwjfekoayhxe`.
 * - Never imported by apps/web, apps/api, packages/shared, or deployment workflows.
 * - All synthetic accounts use `.invalid` RFC 2606 addresses and `acadhub_staging_fixture` markers.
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

  if (command !== 'seed' && command !== 'cleanup') {
    errors.push('Command must be explicitly set to "seed" or "cleanup".');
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
 * 10 synthetic staging test students covering:
 * - 6 opted-in 300L Full-Time students (exceeding the >= 4 matching cohort threshold)
 * - 1 opted-out 300L Full-Time student (tests matching ineligibility)
 * - 2 opted-in 300L Part-Time students (tests strict FT/PT isolation)
 * - 1 opted-in 200L Full-Time student (tests cross-level diversity)
 */
export const FIXTURE_STUDENTS = [
  {
    key: 'tunde',
    email: `fixture.tunde@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Tunde Adebayo',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'mixed',
    preferredSlot: 'Weekday Evenings',
    optInMatching: true,
    studyTier: 'Gold',
    courseSlugs: ['csc-301', 'csc-305', 'csc-307', 'csc-309', 'csc-311']
  },
  {
    key: 'zainab',
    email: `fixture.zainab@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Zainab Bello',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'quiet',
    preferredSlot: 'Early Mornings',
    optInMatching: true,
    studyTier: 'Silver',
    courseSlugs: ['csc-301', 'csc-305', 'csc-307']
  },
  {
    key: 'chidi',
    email: `fixture.chidi@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Chidi Okafor',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'discussion',
    preferredSlot: 'Weekday Evenings',
    optInMatching: true,
    studyTier: 'Bronze',
    courseSlugs: ['csc-301', 'csc-305', 'csc-309', 'csc-311']
  },
  {
    key: 'amara',
    email: `fixture.amara@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Amara Nwosu',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'second',
    studyStyle: 'mixed',
    preferredSlot: 'Weekend Afternoons',
    optInMatching: true,
    studyTier: 'Silver',
    courseSlugs: ['csc-301', 'csc-307', 'csc-309']
  },
  {
    key: 'segun',
    email: `fixture.segun@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Segun Ogunleye',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'discussion',
    preferredSlot: 'Late Nights',
    optInMatching: true,
    studyTier: 'Bronze',
    courseSlugs: ['csc-301', 'csc-305', 'csc-311']
  },
  {
    key: 'hauwa',
    email: `fixture.hauwa@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Hauwa Danjuma',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'second',
    studyStyle: 'quiet',
    preferredSlot: 'Weekday Evenings',
    optInMatching: true,
    studyTier: 'New',
    courseSlugs: ['csc-301', 'csc-305', 'csc-307', 'csc-309']
  },
  {
    key: 'femi',
    email: `fixture.femi@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Femi Ajayi',
    programmeType: 'full_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'quiet',
    preferredSlot: 'Early Mornings',
    optInMatching: false,
    studyTier: 'Bronze',
    courseSlugs: ['csc-301', 'csc-305']
  },
  {
    key: 'kemi',
    email: `fixture.kemi@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Kemi Alabi',
    programmeType: 'part_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'mixed',
    preferredSlot: 'Weekend Afternoons',
    optInMatching: true,
    studyTier: 'Silver',
    courseSlugs: ['csc-301-pt', 'csc-305-pt', 'csc-307-pt']
  },
  {
    key: 'ibrahim',
    email: `fixture.ibrahim@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Ibrahim Musa',
    programmeType: 'part_time',
    academicLevel: '300L',
    activeSemester: 'first',
    studyStyle: 'discussion',
    preferredSlot: 'Weekday Evenings',
    optInMatching: true,
    studyTier: 'Bronze',
    courseSlugs: ['csc-301-pt', 'csc-305-pt']
  },
  {
    key: 'ngozi',
    email: `fixture.ngozi@${FIXTURE_EMAIL_DOMAIN}`,
    fullName: 'Ngozi Eze',
    programmeType: 'full_time',
    academicLevel: '200L',
    activeSemester: 'first',
    studyStyle: 'mixed',
    preferredSlot: 'Early Mornings',
    optInMatching: true,
    studyTier: 'Bronze',
    courseSlugs: ['csc-201', 'csc-205', 'csc-212']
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
 * pending, accepted (+ partner_dm thread/messages), declined, and blocked states.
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
  }
];

export const FIXTURE_USER_BLOCKS = [
  {
    blockerKey: 'zainab',
    blockedKey: 'segun'
  }
];

// Supabase Edge Function: match-partners
// Private 1-to-1 Study Partner matching: strict FT/PT separation, zero pre-match PII.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};

const MIN_POOL_SIZE = 4;

interface CandidateProfile {
  id: string;
  full_name: string;
  level_code: string;
  study_style: string;
  study_tier: string;
  preferred_study_slots: string[] | null;
}

const TIER_WEIGHT: Record<string, number> = {
  New: 1,
  Bronze: 2,
  Silver: 3,
  Gold: 4
};

function toSafeAlias(fullName: string): { alias: string; initials: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? 'Student';
  const lastInitial = parts[1]?.[0]?.toUpperCase();
  const alias = lastInitial ? `${first} ${lastInitial}.` : first;
  const initials = parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'ST';
  return { alias, initials };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return Response.json({ error: 'Missing Authorization header' }, { status: 401, headers: CORS_HEADERS });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } }
    });
    const {
      data: { user },
      error: authErr
    } = await userClient.auth.getUser();

    if (authErr || !user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401, headers: CORS_HEADERS });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);

    // 1. Load requester profile and enrolled courses
    const { data: me, error: meErr } = await admin
      .from('profiles')
      .select('id, institution_id, department_id, programme_id, level_code, study_style, study_tier, preferred_study_slots')
      .eq('id', user.id)
      .single();

    if (meErr || !me) {
      return Response.json({ error: 'Complete onboarding before matching' }, { status: 400, headers: CORS_HEADERS });
    }

    const { data: myCourses } = await admin
      .from('student_courses')
      .select('course_offering_id')
      .eq('user_id', user.id);

    const myCourseSet = new Set((myCourses ?? []).map((c: { course_offering_id: string }) => c.course_offering_id));

    // 2. Load blocks in both directions
    const { data: blocks } = await admin
      .from('user_blocks')
      .select('blocker_id, blocked_id')
      .or(`blocker_id.eq.${user.id},blocked_id.eq.${user.id}`);

    const excludedIds = new Set<string>([user.id]);
    for (const row of blocks ?? []) {
      excludedIds.add(row.blocker_id);
      excludedIds.add(row.blocked_id);
    }

    // 3. Query candidates strictly within same institution, department, and programme (FT/PT isolated)
    const { data: pool, error: poolErr } = await admin
      .from('profiles')
      .select('id, full_name, level_code, study_style, study_tier, preferred_study_slots')
      .eq('institution_id', me.institution_id)
      .eq('department_id', me.department_id)
      .eq('programme_id', me.programme_id)
      .eq('is_matching_enabled', true)
      .limit(120);

    if (poolErr) {
      return Response.json({ error: 'Failed to load matching pool' }, { status: 500, headers: CORS_HEADERS });
    }

    const eligible = ((pool ?? []) as CandidateProfile[]).filter((c) => !excludedIds.has(c.id));

    if (eligible.length < MIN_POOL_SIZE) {
      return Response.json(
        {
          matches: [],
          poolReady: false,
          message: `Matching unlocks automatically once at least ${MIN_POOL_SIZE} classmates in your programme opt in.`
        },
        { headers: CORS_HEADERS }
      );
    }

    const candidateIds = eligible.map((c) => c.id);
    const { data: candidateCourses } = await admin
      .from('student_courses')
      .select('user_id, course_offering_id, course_offerings(canonical_courses(code))')
      .in('user_id', candidateIds);

    const coursesByUser = new Map<string, { id: string; code: string }[]>();
    for (const row of candidateCourses ?? []) {
      const list = coursesByUser.get(row.user_id) ?? [];
      const code =
        (row.course_offerings as { canonical_courses?: { code?: string } } | null)?.canonical_courses?.code ??
        'COURSE';
      list.push({ id: row.course_offering_id, code });
      coursesByUser.set(row.user_id, list);
    }

    const mySlots = new Set<string>(me.preferred_study_slots ?? []);
    const myTierScore = TIER_WEIGHT[me.study_tier] ?? 1;

    const scored = eligible
      .map((cand) => {
        const candCourses = coursesByUser.get(cand.id) ?? [];
        const shared = candCourses.filter((c) => myCourseSet.has(c.id));
        const candSlots = new Set<string>(cand.preferred_study_slots ?? []);
        let overlapSlots = 0;
        for (const s of candSlots) {
          if (mySlots.has(s)) overlapSlots += 1;
        }
        const styleScore = cand.study_style === me.study_style ? 20 : cand.study_style === 'mixed' ? 12 : 5;
        const tierDiff = Math.abs((TIER_WEIGHT[cand.study_tier] ?? 1) - myTierScore);
        const gritScore = Math.max(0, 20 - tierDiff * 6);
        const totalScore = shared.length * 25 + overlapSlots * 15 + styleScore + gritScore;

        const { alias, initials } = toSafeAlias(cand.full_name);
        const reasons: string[] = [];
        if (overlapSlots > 0) reasons.push(`${overlapSlots} overlapping study windows`);
        if (cand.study_style === me.study_style) reasons.push(`Matched ${cand.study_style} style`);
        if (shared.length > 0) reasons.push(`${shared.length} shared courses`);

        return {
          candidateId: cand.id,
          alias,
          initials,
          levelLabel: cand.level_code,
          tier: cand.study_tier,
          sharedCourses: shared.map((s) => s.code),
          whyMatch: reasons.join(' · ') || 'Same programme and active study rhythm',
          score: totalScore
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);

    return Response.json(
      {
        poolReady: true,
        matches: scored
      },
      { headers: CORS_HEADERS }
    );
  } catch (err) {
    console.error('match-partners error:', err);
    return Response.json({ error: 'Internal server error' }, { status: 500, headers: CORS_HEADERS });
  }
});

import type {
  CompatibilityTier,
  MatchingScope,
  PartnerSuggestionItem
} from './matching.types';

export interface CallerMatchingProfile {
  userId: string;
  institutionId: string | null;
  departmentId: string | null;
  programmeId: string | null;
  programmeType: 'full_time' | 'part_time' | null;
  academicLevel: string | null;
  activeSemester: 'first' | 'second' | null;
  studyStyle: 'quiet' | 'discussion' | 'mixed' | null;
  preferredSlot: string | null;
  studyTier: 'New' | 'Bronze' | 'Silver' | 'Gold';
  matchingCrossInstitution: boolean;
  matchingPreferredCourses: string[];
  enrolledCanonicalCodes: string[];
}

export interface RawCandidateRow {
  userId: string;
  firstName: string;
  displayAlias: string;
  initials: string;
  institutionId: string | null;
  institutionName: string | null;
  institutionShortName: string | null;
  departmentId: string | null;
  departmentName: string | null;
  programmeId: string | null;
  programmeName: string | null;
  programmeType: 'full_time' | 'part_time' | null;
  academicLevel: string | null;
  activeSemester: 'first' | 'second' | null;
  studyStyle: 'quiet' | 'discussion' | 'mixed' | null;
  preferredSlot: string | null;
  studyTier: 'New' | 'Bronze' | 'Silver' | 'Gold';
  matchingCrossInstitution: boolean;
  matchingPreferredCourses: string[];
  enrolledCanonicalCodes: string[];
}

export interface ScoreCandidatesOptions {
  scope: MatchingScope;
  programmePoolReady?: boolean;
  courseCode?: string;
  studyStyle?: 'quiet' | 'discussion' | 'mixed';
}

const TIER_WEIGHT: Record<'New' | 'Bronze' | 'Silver' | 'Gold', number> = {
  New: 1,
  Bronze: 2,
  Silver: 3,
  Gold: 4
};

function parseAcademicLevelNum(level: string | null): number | null {
  if (!level) return null;
  const match = /^(\d+)L$/i.exec(level.trim());
  return match ? Number(match[1]) : null;
}

function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

function normalizeSlot(slot: string | null): string {
  return (slot ?? '').trim().toLowerCase();
}

function formatProgrammeMode(mode: 'full_time' | 'part_time' | null): string {
  if (mode === 'full_time') return 'Full-Time';
  if (mode === 'part_time') return 'Part-Time';
  return '';
}

function resolveCompatibilityTier(
  score: number,
  sharedCourseCount: number
): { tier: CompatibilityTier; label: string } {
  if (score >= 82 || (sharedCourseCount >= 2 && score >= 68)) {
    return { tier: 'high', label: 'Strong match' };
  }
  if (score >= 46 || sharedCourseCount >= 1) {
    return { tier: 'good', label: 'Good match' };
  }
  return { tier: 'partial', label: 'Relevant peer' };
}

export interface ScoredPartnerSuggestion {
  score: number;
  suggestion: PartnerSuggestionItem;
}

/**
 * Deterministic, transparent compatibility ranking engine.
 * Prioritizes meaningful academic overlap (shared courses, preferred focus courses,
 * same programme/department/institution, academic level) followed by study style,
 * preferred schedule, and verified consistency tier — without hiding behind an
 * unexplained percentage or blocking valuable cross-institutional course matches.
 */
export function rankPartnerCandidates(
  caller: CallerMatchingProfile,
  candidates: RawCandidateRow[],
  options: ScoreCandidatesOptions
): ScoredPartnerSuggestion[] {
  const callerCourses = new Set(caller.enrolledCanonicalCodes.map(normalizeCode));
  const callerPreferred = new Set(caller.matchingPreferredCourses.map(normalizeCode));
  const callerAllInterests = new Set([...callerCourses, ...callerPreferred]);
  const callerLevelNum = parseAcademicLevelNum(caller.academicLevel);
  const callerSlot = normalizeSlot(caller.preferredSlot);
  const callerTierWeight = TIER_WEIGHT[caller.studyTier] ?? 1;
  const requestedCourse = options.courseCode ? normalizeCode(options.courseCode) : null;

  const scored: ScoredPartnerSuggestion[] = [];

  for (const cand of candidates) {
    if (cand.userId === caller.userId) continue;

    const sameInstitution =
      Boolean(caller.institutionId) && caller.institutionId === cand.institutionId;
    const sameDepartment =
      sameInstitution && Boolean(caller.departmentId) && caller.departmentId === cand.departmentId;
    const sameProgramme =
      sameDepartment && Boolean(caller.programmeId) && caller.programmeId === cand.programmeId;

    // Strict FT/PT separation within the same department: never mix Full-Time and Part-Time
    // students from the same department across different programme tracks.
    if (sameDepartment && !sameProgramme) continue;

    // Enforce >= 4 programme cohort privacy threshold: withhold same-programme peers until
    // at least 4 verified classmates in the caller's programme have opted in.
    const programmePoolReady = options.programmePoolReady ?? true;
    if (sameProgramme && !programmePoolReady) continue;

    // Respect explicit scope filter
    if (options.scope === 'programme' && !sameProgramme) continue;
    if (options.scope === 'institution' && !sameInstitution) continue;

    // Respect mutual cross-institution preference when candidate is from another institution
    if (!sameInstitution && (!caller.matchingCrossInstitution || !cand.matchingCrossInstitution)) {
      continue;
    }

    // Optional study-style filter
    if (options.studyStyle && cand.studyStyle !== options.studyStyle) {
      continue;
    }

    const candCourses = Array.from(new Set(cand.enrolledCanonicalCodes.map(normalizeCode)));
    const candPreferred = Array.from(new Set(cand.matchingPreferredCourses.map(normalizeCode)));
    const candAllInterests = new Set([...candCourses, ...candPreferred]);

    // Optional course filter
    if (requestedCourse && !candAllInterests.has(requestedCourse)) {
      continue;
    }

    const sharedCourses = candCourses.filter((code) => callerCourses.has(code)).sort();
    const preferredCourseMatches = Array.from(
      new Set([
        ...candCourses.filter((code) => callerPreferred.has(code)),
        ...candPreferred.filter((code) => callerAllInterests.has(code))
      ])
    )
      .filter((code) => !sharedCourses.includes(code))
      .sort();

    const totalCourseOverlap = sharedCourses.length + preferredCourseMatches.length;

    // Cross-department and cross-institution candidates MUST share at least 1 course
    // or academic interest so we never recommend unrelated strangers.
    if (!sameProgramme && totalCourseOverlap === 0) {
      continue;
    }

    // Even within the same programme, require either course overlap OR same academic level
    // so e.g. a 400L student with zero shared courses is not flooded with unrelated 100L/300L peers.
    const candLevelNum = parseAcademicLevelNum(cand.academicLevel);
    const sameLevel =
      Boolean(caller.academicLevel) &&
      caller.academicLevel?.toUpperCase() === cand.academicLevel?.toUpperCase();
    const adjacentLevel =
      !sameLevel &&
      callerLevelNum !== null &&
      candLevelNum !== null &&
      Math.abs(callerLevelNum - candLevelNum) === 100;

    if (totalCourseOverlap === 0 && !sameLevel) {
      continue;
    }

    let score = 0;
    const reasons: string[] = [];

    // 1. Shared enrolled courses (strongest academic signal)
    if (sharedCourses.length > 0) {
      score += Math.min(sharedCourses.length, 4) * 28;
      const preview = sharedCourses.slice(0, 3).join(', ');
      const suffix = sharedCourses.length > 3 ? ` +${sharedCourses.length - 3}` : '';
      reasons.push(
        `${sharedCourses.length} shared ${sharedCourses.length === 1 ? 'course' : 'courses'} (${preview}${suffix})`
      );
    }

    // 2. Preferred focus course overlap
    if (preferredCourseMatches.length > 0) {
      score += Math.min(preferredCourseMatches.length, 3) * 14;
      reasons.push(`Matching study focus (${preferredCourseMatches.slice(0, 2).join(', ')})`);
    }

    // 3. Academic hierarchy & study mode
    if (sameProgramme) {
      score += 34;
      const modeLabel = formatProgrammeMode(cand.programmeType);
      if (sameLevel && cand.academicLevel) {
        score += 14;
        reasons.push(
          `Same programme · ${cand.academicLevel}${modeLabel ? ` ${modeLabel}` : ''}`
        );
      } else {
        reasons.push(`Same programme${modeLabel ? ` (${modeLabel})` : ''}`);
      }
    } else if (sameDepartment) {
      score += 24;
      reasons.push(
        `Same department (${cand.departmentName ?? 'Department'})${
          cand.programmeType ? ` · ${formatProgrammeMode(cand.programmeType)}` : ''
        }`
      );
      if (sameLevel) score += 10;
    } else if (sameInstitution) {
      score += 16;
      reasons.push(
        `Same institution (${cand.institutionShortName ?? 'Institution'}) · ${cand.departmentName ?? 'Different dept'}`
      );
      if (sameLevel) score += 8;
    } else {
      score += 8;
      reasons.push(
        `Cross-institution match (${cand.institutionShortName ?? cand.institutionName ?? 'Partner campus'})`
      );
      if (sameLevel) score += 8;
    }

    if (adjacentLevel) {
      score += 4;
    }

    if (caller.activeSemester && caller.activeSemester === cand.activeSemester) {
      score += 4;
    }

    // 4. Study style compatibility
    if (caller.studyStyle && cand.studyStyle) {
      if (caller.studyStyle === cand.studyStyle) {
        score += 15;
        reasons.push(`Matched ${cand.studyStyle} study style`);
      } else if (caller.studyStyle === 'mixed' || cand.studyStyle === 'mixed') {
        score += 9;
        reasons.push(`Flexible ${cand.studyStyle} study style`);
      } else {
        score += 2;
      }
    }

    // 5. Preferred schedule overlap
    const candSlot = normalizeSlot(cand.preferredSlot);
    if (callerSlot && candSlot && callerSlot === candSlot && cand.preferredSlot) {
      score += 14;
      reasons.push(`Both prefer ${cand.preferredSlot}`);
    }

    // 6. Study consistency tier proximity
    const tierDiff = Math.abs((TIER_WEIGHT[cand.studyTier] ?? 1) - callerTierWeight);
    score += Math.max(0, 10 - tierDiff * 3);

    const { tier, label } = resolveCompatibilityTier(score, sharedCourses.length);

    scored.push({
      score,
      suggestion: {
        candidateId: cand.userId,
        displayName: cand.displayAlias,
        firstName: cand.firstName,
        initials: cand.initials || 'ST',
        institutionName: cand.institutionName,
        institutionShortName: cand.institutionShortName,
        departmentName: cand.departmentName,
        programmeType: cand.programmeType,
        academicLevel: cand.academicLevel,
        activeSemester: cand.activeSemester,
        studyStyle: cand.studyStyle,
        preferredSlot: cand.preferredSlot,
        studyTier: cand.studyTier,
        sameInstitution,
        sameDepartment,
        sameProgramme,
        sharedCourses,
        preferredCourseMatches,
        compatibilityTier: tier,
        compatibilityLabel: label,
        compatibilityReasons: reasons.slice(0, 4)
      }
    });
  }

  return scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.suggestion.sharedCourses.length !== a.suggestion.sharedCourses.length) {
      return b.suggestion.sharedCourses.length - a.suggestion.sharedCourses.length;
    }
    return a.suggestion.displayName.localeCompare(b.suggestion.displayName);
  });
}

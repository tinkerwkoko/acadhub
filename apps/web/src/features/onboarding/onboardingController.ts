import type { StudyTier } from '@acadhub/shared';
import {
  ApiClientError,
  type AcadhubApiClient,
  type AcademicCourseOffering,
  type AcademicDepartment,
  type AcademicInstitution,
  type AcademicLevel,
  type AcademicProgramme,
  type AcademicSemester,
  type CompleteOnboardingApiPayload,
  type CourseSelectionStatus,
  type ProgrammeType,
  type StudentEnrolledCourse,
  type StudentProfileApiResponse,
  type StudyStyle
} from '../../lib/apiClient';

export interface HydratableStudentProfile {
  id?: string;
  fullName: string;
  firstName: string;
  email: string;
  initials: string;
  institutionId: string | null;
  institutionName: string | null;
  institutionShortName: string | null;
  departmentId: string | null;
  departmentName: string | null;
  programmeId: string | null;
  programmeName: string | null;
  level: string;
  programme: ProgrammeType;
  programmeLabel: string;
  activeSemester: AcademicSemester;
  tier: StudyTier;
  enrolledCourses: StudentEnrolledCourse[];
  enrolledCourseCodes: string[];
  matchingOptIn: boolean;
  studyStyle: StudyStyle;
  preferredSlot: string | null;
  contactHandle: string | null;
  ndpaAnalyticsConsent: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  onboardingCompletedSteps: number;
  onboardingTotalSteps: number;
  courseSelectionStatus?: CourseSelectionStatus;
  hasExamTimetable: boolean;
  topicProgressByCourse: Record<string, Record<string, boolean>>;
  backendHydrated: boolean;
}

export function normalizeTimeForInput(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  const match = value.trim().match(/^(\d{2}:\d{2})/);
  return match?.[1] ?? fallback;
}

export function computeInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return (
    parts
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'ST'
  );
}

export function formatProgrammeLabel(
  level: string | null | undefined,
  programmeType: ProgrammeType | null | undefined,
  institutionShortName?: string | null
): string {
  const progText = programmeType === 'part_time' ? 'Part-Time' : 'Full-Time';
  const track = level ? `${level} ${progText}` : progText;
  return institutionShortName ? `${institutionShortName} · ${track}` : track;
}

export function mapApiProfileToStudentProfile(
  apiProfile: StudentProfileApiResponse,
  prev: HydratableStudentProfile
): HydratableStudentProfile {
  const cleanName = apiProfile.fullName?.trim() || prev.fullName || 'Student';
  const firstName = apiProfile.firstName?.trim() || cleanName.split(/\s+/)[0] || 'Student';
  const programmeType: ProgrammeType = apiProfile.programme?.programmeType ?? prev.programme ?? 'full_time';
  const level = apiProfile.academicLevel ?? prev.level ?? '300L';
  const activeSemester: AcademicSemester = apiProfile.activeSemester ?? prev.activeSemester ?? 'first';
  const enrolledCourses = Array.isArray(apiProfile.enrolledCourses) ? apiProfile.enrolledCourses : [];
  const totalSteps =
    typeof apiProfile.onboardingTotalSteps === 'number' && apiProfile.onboardingTotalSteps > 0
      ? apiProfile.onboardingTotalSteps
      : 6;
  const completedSteps = Math.max(
    0,
    Math.min(totalSteps, apiProfile.onboardingCompletedSteps ?? 0)
  );

  const hasAcademicSelection = Boolean(
    apiProfile.academicLevel || apiProfile.programme || apiProfile.institution
  );

  return {
    ...prev,
    id: apiProfile.id,
    fullName: cleanName,
    firstName,
    initials: computeInitials(cleanName),
    institutionId: apiProfile.institution?.id ?? null,
    institutionName: apiProfile.institution?.name ?? null,
    institutionShortName: apiProfile.institution?.shortName ?? null,
    departmentId: apiProfile.department?.id ?? null,
    departmentName: apiProfile.department?.name ?? null,
    programmeId: apiProfile.programme?.id ?? null,
    programmeName: apiProfile.programme?.name ?? null,
    level,
    programme: programmeType,
    programmeLabel: hasAcademicSelection
      ? formatProgrammeLabel(
          apiProfile.academicLevel ?? level,
          programmeType,
          apiProfile.institution?.shortName ?? null
        )
      : 'Setup incomplete',
    activeSemester,
    tier: apiProfile.studyTier,
    enrolledCourses,
    enrolledCourseCodes: enrolledCourses.map((c) => c.courseCode),
    matchingOptIn: Boolean(apiProfile.optInMatching),
    studyStyle: apiProfile.studyStyle ?? prev.studyStyle ?? 'mixed',
    preferredSlot: apiProfile.preferredSlot ?? null,
    contactHandle: apiProfile.contactHandle ?? null,
    ndpaAnalyticsConsent: Boolean(apiProfile.ndpaAnalyticsConsent),
    quietHoursStart: normalizeTimeForInput(apiProfile.quietHoursStart, prev.quietHoursStart || '22:00'),
    quietHoursEnd: normalizeTimeForInput(apiProfile.quietHoursEnd, prev.quietHoursEnd || '06:00'),
    onboardingCompletedSteps: completedSteps,
    onboardingTotalSteps: totalSteps,
    courseSelectionStatus:
      apiProfile.courseSelectionStatus ??
      (enrolledCourses.length > 0
        ? 'confirmed'
        : completedSteps >= totalSteps
          ? 'skipped'
          : 'not_started'),
    backendHydrated: true
  };
}

export interface OnboardingSelectionState {
  institutionId: string;
  departmentId: string;
  programmeId: string;
  academicLevel: AcademicLevel;
  activeSemester: AcademicSemester;
  selectedOfferingIds: string[];
  draftCoursesByTrack?: Record<string, string[]>;
  studyStyle?: StudyStyle;
  preferredSlot?: string;
  optInMatching?: boolean;
}

export function buildOnboardingTrackKey(selection: {
  programmeId: string;
  academicLevel: AcademicLevel;
  activeSemester?: AcademicSemester;
}): string {
  // Keyed by programme + academic level so switching semesters within the same level
  // preserves selected courses while switching levels (e.g. 300L -> 500L -> 300L)
  // cleanly stashes and restores each level's draft.
  return `${selection.programmeId}:${selection.academicLevel}`;
}

export interface OnboardingDirtySections {
  track: boolean;
  courses: boolean;
  preferences: boolean;
}

export function toAcademicLevel(value: string | null | undefined): AcademicLevel {
  if (
    value === '100L' ||
    value === '200L' ||
    value === '300L' ||
    value === '400L' ||
    value === '500L'
  ) {
    return value;
  }
  return '300L';
}

export function filterValidCourseOfferingIds(
  selectedOfferingIds: readonly string[],
  availableOfferings: ReadonlyArray<{ id: string }>
): string[] {
  const validIds = new Set(availableOfferings.map((o) => o.id));
  return selectedOfferingIds.filter((id) => validIds.has(id));
}

/**
 * Merges a temporary localStorage-cached profile with Supabase Auth session metadata.
 * - Always clears `backendHydrated` to `false` so cached data is never mistaken for
 *   a confirmed live backend response in the current page session.
 * - Prevents stale legacy `user_metadata` from overwriting backend academic fields
 *   whenever the NestJS API is configured or the cache already holds backend academic IDs.
 */
export function mergeCachedProfileWithSessionUser(params: {
  cachedProfile: HydratableStudentProfile;
  identityBase: Pick<HydratableStudentProfile, 'email' | 'fullName' | 'firstName' | 'initials' | 'level' | 'programme'>;
  userMetadata?: Record<string, unknown> | null;
  preferBackendOverLegacyMetadata: boolean;
}): HydratableStudentProfile {
  const { cachedProfile, identityBase, preferBackendOverLegacyMetadata } = params;
  const meta = params.userMetadata ?? {};

  const hasCachedBackendAcademicData = Boolean(
    cachedProfile.institutionId ||
      cachedProfile.departmentId ||
      cachedProfile.programmeId ||
      cachedProfile.enrolledCourses.length > 0
  );

  if (preferBackendOverLegacyMetadata || hasCachedBackendAcademicData) {
    return {
      ...cachedProfile,
      email: identityBase.email,
      fullName: identityBase.fullName,
      firstName: identityBase.firstName,
      initials: identityBase.initials,
      backendHydrated: false
    };
  }

  const metaLevel = (meta.level as string | undefined) || undefined;
  const metaProgramme = (meta.programme as ProgrammeType | undefined) || undefined;
  const metaCourses = Array.isArray(meta.enrolled_courses) ? (meta.enrolled_courses as string[]) : undefined;
  const metaStudyStyle =
    meta.study_style === 'quiet' || meta.study_style === 'discussion' || meta.study_style === 'mixed'
      ? (meta.study_style as StudyStyle)
      : undefined;
  const metaMatchingOptIn = typeof meta.matching_opt_in === 'boolean' ? meta.matching_opt_in : undefined;

  const chosenLevel = metaLevel || cachedProfile.level || identityBase.level;
  const chosenProg = metaProgramme || cachedProfile.programme || identityBase.programme;
  const progText = chosenProg === 'full_time' ? 'Full-Time' : 'Part-Time';

  return {
    ...cachedProfile,
    email: identityBase.email,
    fullName: identityBase.fullName,
    firstName: identityBase.firstName,
    initials: identityBase.initials,
    level: chosenLevel,
    programme: chosenProg,
    programmeLabel: `${chosenLevel} ${progText}`,
    enrolledCourseCodes: metaCourses ?? cachedProfile.enrolledCourseCodes,
    studyStyle: metaStudyStyle ?? cachedProfile.studyStyle,
    matchingOptIn: metaMatchingOptIn ?? cachedProfile.matchingOptIn,
    backendHydrated: false
  };
}

/**
 * Applies a freshly backend-hydrated profile to the onboarding form selection.
 * - Replaces stale cached/default track, courses, and preferences with authoritative
 *   backend values when the user has not yet edited those sections.
 * - Preserves any section the user has already edited (`dirty`).
 * - Preserves auto-selected catalog defaults for brand-new users whose backend profile
 *   does not yet have an institution/department/programme saved.
 */
export function applyBackendProfileToOnboardingSelection(params: {
  prev: OnboardingSelectionState;
  profile: HydratableStudentProfile;
  dirty: OnboardingDirtySections;
}): OnboardingSelectionState {
  const { prev, profile, dirty } = params;
  if (!profile.backendHydrated) {
    return prev;
  }

  let next = prev;

  if (!dirty.track) {
    const nextInstitutionId = profile.institutionId ?? prev.institutionId;
    const institutionChanged =
      Boolean(profile.institutionId) && profile.institutionId !== prev.institutionId;

    const nextDepartmentId =
      profile.departmentId ?? (institutionChanged ? '' : prev.departmentId);
    const departmentChanged =
      institutionChanged ||
      (Boolean(profile.departmentId) && profile.departmentId !== prev.departmentId);

    const nextProgrammeId =
      profile.programmeId ?? (departmentChanged ? '' : prev.programmeId);

    const nextLevel = profile.level ? toAcademicLevel(profile.level) : prev.academicLevel;
    const nextSemester = profile.activeSemester ?? prev.activeSemester;

    next = {
      ...next,
      institutionId: nextInstitutionId,
      departmentId: nextDepartmentId,
      programmeId: nextProgrammeId,
      academicLevel: nextLevel,
      activeSemester: nextSemester
    };
  }

  if (!dirty.courses) {
    const trackMatchesBackend =
      (!profile.programmeId || next.programmeId === profile.programmeId) &&
      toAcademicLevel(profile.level) === next.academicLevel;

    if (trackMatchesBackend) {
      const hydratedIds = profile.enrolledCourses.map((c) => c.courseOfferingId);
      const trackKey = next.programmeId ? buildOnboardingTrackKey(next) : '';
      next = {
        ...next,
        selectedOfferingIds: hydratedIds,
        draftCoursesByTrack: trackKey
          ? { ...(next.draftCoursesByTrack ?? {}), [trackKey]: hydratedIds }
          : next.draftCoursesByTrack
      };
    }
  }

  if (!dirty.preferences) {
    next = {
      ...next,
      studyStyle: profile.studyStyle,
      preferredSlot: profile.preferredSlot ?? undefined,
      optInMatching: profile.matchingOptIn
    };
  }

  return next;
}

export function clearOnInstitutionChange(
  prev: OnboardingSelectionState,
  nextInstitutionId: string
): OnboardingSelectionState {
  if (prev.institutionId === nextInstitutionId) return prev;
  return {
    ...prev,
    institutionId: nextInstitutionId,
    departmentId: '',
    programmeId: '',
    selectedOfferingIds: []
  };
}

export function clearOnDepartmentChange(
  prev: OnboardingSelectionState,
  nextDepartmentId: string
): OnboardingSelectionState {
  if (prev.departmentId === nextDepartmentId) return prev;
  return {
    ...prev,
    departmentId: nextDepartmentId,
    programmeId: '',
    selectedOfferingIds: []
  };
}

export function clearOnProgrammeChange(
  prev: OnboardingSelectionState,
  nextProgrammeId: string
): OnboardingSelectionState {
  if (prev.programmeId === nextProgrammeId) return prev;
  const nextDrafts = { ...(prev.draftCoursesByTrack ?? {}) };
  if (prev.programmeId) {
    nextDrafts[buildOnboardingTrackKey(prev)] = [...prev.selectedOfferingIds];
  }
  const nextKey = nextProgrammeId
    ? buildOnboardingTrackKey({
        programmeId: nextProgrammeId,
        academicLevel: prev.academicLevel,
        activeSemester: prev.activeSemester
      })
    : '';
  return {
    ...prev,
    programmeId: nextProgrammeId,
    selectedOfferingIds: nextKey && nextDrafts[nextKey] ? [...nextDrafts[nextKey]!] : [],
    draftCoursesByTrack: nextDrafts
  };
}

export function clearOnLevelOrSemesterChange(
  prev: OnboardingSelectionState,
  patch: { academicLevel?: AcademicLevel; activeSemester?: AcademicSemester }
): OnboardingSelectionState {
  const nextLevel = patch.academicLevel ?? prev.academicLevel;
  const nextSemester = patch.activeSemester ?? prev.activeSemester;
  if (nextLevel === prev.academicLevel && nextSemester === prev.activeSemester) {
    return prev;
  }

  // Switching semester within the same programme & level preserves selected courses.
  if (nextLevel === prev.academicLevel) {
    const nextDrafts = { ...(prev.draftCoursesByTrack ?? {}) };
    if (prev.programmeId) {
      nextDrafts[buildOnboardingTrackKey(prev)] = [...prev.selectedOfferingIds];
    }
    return {
      ...prev,
      activeSemester: nextSemester,
      draftCoursesByTrack: nextDrafts
    };
  }

  const nextDrafts = { ...(prev.draftCoursesByTrack ?? {}) };
  if (prev.programmeId) {
    nextDrafts[buildOnboardingTrackKey(prev)] = [...prev.selectedOfferingIds];
  }
  const nextKey = prev.programmeId
    ? buildOnboardingTrackKey({
        programmeId: prev.programmeId,
        academicLevel: nextLevel
      })
    : '';
  return {
    ...prev,
    academicLevel: nextLevel,
    activeSemester: nextSemester,
    selectedOfferingIds: nextKey && nextDrafts[nextKey] ? [...nextDrafts[nextKey]!] : [],
    draftCoursesByTrack: nextDrafts
  };
}

export function buildOnboardingApiPayload(
  selection: OnboardingSelectionState
): { ok: true; payload: CompleteOnboardingApiPayload } | { ok: false; error: string } {
  if (!selection.institutionId) {
    return { ok: false, error: 'Please select your institution.' };
  }
  if (!selection.departmentId) {
    return { ok: false, error: 'Please select your department.' };
  }
  if (!selection.programmeId) {
    return { ok: false, error: 'Please select your programme (Full-Time or Part-Time).' };
  }

  const uniqueOfferings = Array.from(new Set(selection.selectedOfferingIds.filter(Boolean)));
  if (uniqueOfferings.length > 20) {
    return { ok: false, error: 'You can select at most 20 course offerings.' };
  }

  const payload: CompleteOnboardingApiPayload = {
    institutionId: selection.institutionId,
    departmentId: selection.departmentId,
    programmeId: selection.programmeId,
    academicLevel: selection.academicLevel,
    activeSemester: selection.activeSemester,
    ...(selection.studyStyle !== undefined ? { studyStyle: selection.studyStyle } : {}),
    ...(selection.preferredSlot !== undefined ? { preferredSlot: selection.preferredSlot } : {}),
    ...(selection.optInMatching !== undefined ? { optInMatching: selection.optInMatching } : {}),
    // Critical backend contract: omit courseOfferingIds when none are selected (never send [])
    ...(uniqueOfferings.length > 0 ? { courseOfferingIds: uniqueOfferings } : {})
  };

  return { ok: true, payload };
}

export interface OnboardingSubmitResult {
  ok: boolean;
  profile?: StudentProfileApiResponse;
  error?: string;
  messages?: string[];
  unauthorized?: boolean;
}

export function formatApiErrorForUi(err: unknown): {
  error: string;
  messages: string[];
  unauthorized: boolean;
} {
  if (err instanceof ApiClientError) {
    const firstMsg = (err.messages[0] ?? err.message ?? '').trim();

    if (err.isUnauthorized || err.statusCode === 401) {
      const msg = 'Your session expired. Please sign in again to continue.';
      return { error: msg, messages: [msg], unauthorized: true };
    }
    if (err.statusCode === 429) {
      const msg = 'Too many requests in a short time. Please wait a moment and try again.';
      return { error: msg, messages: [msg], unauthorized: false };
    }
    if (err.statusCode === 413) {
      const msg =
        firstMsg && !/^payload too large/i.test(firstMsg)
          ? firstMsg
          : 'This file is too large to upload. Please choose a smaller file and retry.';
      return { error: msg, messages: [msg], unauthorized: false };
    }
    if (err.statusCode === 500 || /^internal server error\.?$/i.test(firstMsg)) {
      const msg = 'Something went wrong on our side while completing that action. Please try again.';
      return { error: msg, messages: [msg], unauthorized: false };
    }
    if (err.statusCode === 504) {
      const msg = 'The request took too long to complete. Please try again.';
      return { error: msg, messages: [msg], unauthorized: false };
    }
    return {
      error: firstMsg || 'Unable to complete that request. Please try again.',
      messages: err.messages.length > 0 ? err.messages : [firstMsg || 'Request failed.'],
      unauthorized: false
    };
  }
  const fallback =
    err instanceof Error && err.message ? err.message : 'Something went wrong. Please try again.';
  return {
    error: fallback,
    messages: [fallback],
    unauthorized: false
  };
}

export interface CatalogCascadeResult {
  institutions: AcademicInstitution[];
  departments: AcademicDepartment[];
  programmes: AcademicProgramme[];
  offerings: AcademicCourseOffering[];
}

export async function loadOnboardingCatalogStep(
  client: Pick<
    AcadhubApiClient,
    'fetchInstitutions' | 'fetchDepartments' | 'fetchProgrammes' | 'fetchCourseOfferings'
  >,
  selection: {
    institutionId?: string;
    departmentId?: string;
    programmeId?: string;
    academicLevel?: AcademicLevel;
    semester?: AcademicSemester;
  },
  signal?: AbortSignal
): Promise<CatalogCascadeResult> {
  const institutions = await client.fetchInstitutions({ pilotOnly: true, signal });
  const resolvedInstitutionId =
    selection.institutionId && institutions.some((i) => i.id === selection.institutionId)
      ? selection.institutionId
      : institutions.length === 1
        ? institutions[0]!.id
        : '';

  const departments = resolvedInstitutionId
    ? await client.fetchDepartments({ institutionId: resolvedInstitutionId, signal })
    : [];

  const resolvedDepartmentId =
    selection.departmentId && departments.some((d) => d.id === selection.departmentId)
      ? selection.departmentId
      : departments.length === 1
        ? departments[0]!.id
        : '';

  const programmes = resolvedDepartmentId
    ? await client.fetchProgrammes({ departmentId: resolvedDepartmentId, signal })
    : [];

  const resolvedProgrammeId =
    selection.programmeId && programmes.some((p) => p.id === selection.programmeId)
      ? selection.programmeId
      : programmes.length === 1
        ? programmes[0]!.id
        : '';

  const offerings = resolvedProgrammeId
    ? await client.fetchCourseOfferings({
        programmeId: resolvedProgrammeId,
        academicLevel: selection.academicLevel,
        semester: selection.semester,
        signal
      })
    : [];

  return { institutions, departments, programmes, offerings };
}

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
    programmeLabel: formatProgrammeLabel(
      apiProfile.academicLevel ?? level,
      programmeType,
      apiProfile.institution?.shortName ?? null
    ),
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
  studyStyle?: StudyStyle;
  preferredSlot?: string;
  optInMatching?: boolean;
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
  return {
    ...prev,
    programmeId: nextProgrammeId,
    selectedOfferingIds: []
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
  return {
    ...prev,
    academicLevel: nextLevel,
    activeSemester: nextSemester,
    selectedOfferingIds: []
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
    return {
      error: err.messages[0] ?? err.message,
      messages: err.messages,
      unauthorized: err.isUnauthorized
    };
  }
  const fallback = err instanceof Error && err.message ? err.message : 'Something went wrong. Please try again.';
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

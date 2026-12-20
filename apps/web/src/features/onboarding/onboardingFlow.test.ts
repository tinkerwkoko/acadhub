import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, createApiClient, type StudentProfileApiResponse } from '../../lib/apiClient';
import {
  applyBackendProfileToOnboardingSelection,
  buildOnboardingApiPayload,
  clearOnDepartmentChange,
  clearOnInstitutionChange,
  clearOnLevelOrSemesterChange,
  clearOnProgrammeChange,
  filterValidCourseOfferingIds,
  formatApiErrorForUi,
  loadOnboardingCatalogStep,
  mapApiProfileToStudentProfile,
  mergeCachedProfileWithSessionUser,
  type HydratableStudentProfile,
  type OnboardingSelectionState
} from './onboardingController';

const INST_ID = '3140df38-40f3-4d75-8e69-f2227f44fb02';
const INST_ID_2 = '11111111-1111-4111-8111-111111111111';
const DEPT_ID = 'd93892a2-16af-42cf-8106-3c059dce55bc';
const DEPT_ID_2 = '22222222-2222-4222-8222-222222222222';
const PROG_FT_ID = '186043ba-59e2-41b8-b152-ea14c1dbf5fc';
const PROG_PT_ID = 'a524e264-18ec-4d56-a5b4-88c8597b2db3';
const OFF_1 = '55555555-5555-4555-8555-555555555555';
const OFF_2 = '66666666-6666-4666-8666-666666666666';
const CANONICAL_1 = '77777777-7777-4777-8777-777777777777';

function makeBaseProfile(): HydratableStudentProfile {
  return {
    fullName: 'Student',
    firstName: 'Student',
    email: 'ada@acadhub.study',
    initials: 'ST',
    institutionId: null,
    institutionName: null,
    institutionShortName: null,
    departmentId: null,
    departmentName: null,
    programmeId: null,
    programmeName: null,
    level: '300L',
    programme: 'full_time',
    programmeLabel: '300L Full-Time',
    activeSemester: 'first',
    tier: 'New',
    enrolledCourses: [],
    enrolledCourseCodes: [],
    matchingOptIn: false,
    studyStyle: 'mixed',
    preferredSlot: null,
    contactHandle: null,
    ndpaAnalyticsConsent: true,
    quietHoursStart: '22:00',
    quietHoursEnd: '06:00',
    onboardingCompletedSteps: 0,
    onboardingTotalSteps: 6,
    hasExamTimetable: false,
    topicProgressByCourse: {},
    backendHydrated: false
  };
}

describe('Academic onboarding catalog cascade, payload rules, and profile hydration', () => {
  it('loads cascading catalog endpoints with actual UUIDs and query filters', async () => {
    const requestedUrls: string[] = [];
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      requestedUrls.push(url);

      if (url.includes('/academic/institutions')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: INST_ID,
                slug: 'lasu',
                name: 'Lagos State University',
                shortName: 'LASU',
                isPilotActive: true
              }
            ]
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/academic/departments')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: DEPT_ID,
                institutionId: INST_ID,
                slug: 'computer-science',
                name: 'Computer Science'
              }
            ]
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/academic/programmes')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: PROG_FT_ID,
                departmentId: DEPT_ID,
                slug: 'lasu-cs-full-time',
                name: 'B.Sc. Computer Science (Full-Time)',
                programmeType: 'full_time'
              },
              {
                id: PROG_PT_ID,
                departmentId: DEPT_ID,
                slug: 'lasu-cs-part-time',
                name: 'B.Sc. Computer Science (Part-Time)',
                programmeType: 'part_time'
              }
            ]
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/academic/course-offerings')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: OFF_1,
                programmeId: PROG_FT_ID,
                canonicalCourseId: CANONICAL_1,
                slug: 'csc-301',
                courseCode: 'CSC 301',
                title: 'Data Structures & Algorithms',
                academicLevel: '300L',
                semester: 'first',
                units: 3,
                isSuggestedWeekOne: true,
                isOfficialReleased: true
              }
            ]
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response('Not found', { status: 404 });
    });

    const client = createApiClient({
      baseUrl: 'https://api-staging.acadhub.study',
      getAccessToken: async () => 'synthetic-jwt',
      fetchImpl: fetchMock
    });

    const result = await loadOnboardingCatalogStep(client, {
      programmeId: PROG_FT_ID,
      academicLevel: '300L',
      semester: 'first'
    });

    expect(result.institutions).toHaveLength(1);
    expect(result.departments).toHaveLength(1);
    expect(result.programmes).toHaveLength(2);
    expect(result.offerings).toHaveLength(1);
    expect(result.offerings[0]?.id).toBe(OFF_1);

    expect(requestedUrls).toEqual([
      'https://api-staging.acadhub.study/api/v1/academic/institutions?pilotOnly=true',
      `https://api-staging.acadhub.study/api/v1/academic/departments?institutionId=${INST_ID}`,
      `https://api-staging.acadhub.study/api/v1/academic/programmes?departmentId=${DEPT_ID}`,
      `https://api-staging.acadhub.study/api/v1/academic/course-offerings?programmeId=${PROG_FT_ID}&academicLevel=300L&semester=first`
    ]);
  });

  it('clears dependent selections whenever parent institution, department, programme, level, or semester changes', () => {
    const initial: OnboardingSelectionState = {
      institutionId: INST_ID,
      departmentId: DEPT_ID,
      programmeId: PROG_FT_ID,
      academicLevel: '300L',
      activeSemester: 'first',
      selectedOfferingIds: [OFF_1, OFF_2],
      studyStyle: 'mixed',
      optInMatching: true
    };

    const afterInst = clearOnInstitutionChange(initial, INST_ID_2);
    expect(afterInst.institutionId).toBe(INST_ID_2);
    expect(afterInst.departmentId).toBe('');
    expect(afterInst.programmeId).toBe('');
    expect(afterInst.selectedOfferingIds).toEqual([]);

    const afterDept = clearOnDepartmentChange(initial, DEPT_ID_2);
    expect(afterDept.institutionId).toBe(INST_ID);
    expect(afterDept.departmentId).toBe(DEPT_ID_2);
    expect(afterDept.programmeId).toBe('');
    expect(afterDept.selectedOfferingIds).toEqual([]);

    const afterProg = clearOnProgrammeChange(initial, PROG_PT_ID);
    expect(afterProg.programmeId).toBe(PROG_PT_ID);
    expect(afterProg.selectedOfferingIds).toEqual([]);

    const afterSem = clearOnLevelOrSemesterChange(initial, { activeSemester: 'second' });
    expect(afterSem.activeSemester).toBe('second');
    // Switching semester within the same level preserves selected courses
    expect(afterSem.selectedOfferingIds).toEqual([OFF_1, OFF_2]);
  });

  it('builds valid UUID onboarding payloads, omits courseOfferingIds when empty, and rejects incomplete tracks', () => {
    const missingDept = buildOnboardingApiPayload({
      institutionId: INST_ID,
      departmentId: '',
      programmeId: PROG_FT_ID,
      academicLevel: '300L',
      activeSemester: 'first',
      selectedOfferingIds: []
    });
    expect(missingDept.ok).toBe(false);

    // No courses selected -> courseOfferingIds MUST be omitted (never [])
    const noCourses = buildOnboardingApiPayload({
      institutionId: INST_ID,
      departmentId: DEPT_ID,
      programmeId: PROG_FT_ID,
      academicLevel: '300L',
      activeSemester: 'second',
      selectedOfferingIds: [],
      studyStyle: 'quiet',
      optInMatching: false
    });
    expect(noCourses.ok).toBe(true);
    if (noCourses.ok) {
      expect(noCourses.payload).toEqual({
        institutionId: INST_ID,
        departmentId: DEPT_ID,
        programmeId: PROG_FT_ID,
        academicLevel: '300L',
        activeSemester: 'second',
        studyStyle: 'quiet',
        optInMatching: false
      });
      expect('courseOfferingIds' in noCourses.payload).toBe(false);
    }

    // Selected courses -> deduplicated UUIDs included
    const withCourses = buildOnboardingApiPayload({
      institutionId: INST_ID,
      departmentId: DEPT_ID,
      programmeId: PROG_FT_ID,
      academicLevel: '300L',
      activeSemester: 'first',
      selectedOfferingIds: [OFF_1, OFF_2, OFF_1]
    });
    expect(withCourses.ok).toBe(true);
    if (withCourses.ok) {
      expect(withCourses.payload.courseOfferingIds).toEqual([OFF_1, OFF_2]);
    }
  });

  it('surfaces API validation and unauthorized errors cleanly and hydrates profile + enrolledCourses safely', () => {
    const valErr = formatApiErrorForUi(
      new ApiClientError({
        statusCode: 400,
        error: 'Bad Request',
        messages: ['programmeId: Invalid academic selection']
      })
    );
    expect(valErr.unauthorized).toBe(false);
    expect(valErr.messages).toEqual(['programmeId: Invalid academic selection']);

    const unauthErr = formatApiErrorForUi(
      new ApiClientError({
        statusCode: 401,
        error: 'Unauthorized',
        messages: ['Your session has expired. Please sign in again.']
      })
    );
    expect(unauthErr.unauthorized).toBe(true);

    // Hydrate complete profile with enrolledCourses
    const apiProfile: StudentProfileApiResponse = {
      id: 'user-123',
      fullName: 'Adaeze Okafor',
      firstName: 'Adaeze',
      role: 'student',
      academicLevel: '300L',
      activeSemester: 'first',
      studyStyle: 'discussion',
      preferredSlot: 'Weekday Evenings',
      optInMatching: true,
      contactHandle: '@adaeze',
      studyTier: 'Silver',
      onboardingCompletedSteps: 6,
      onboardingTotalSteps: 6,
      ndpaAnalyticsConsent: false,
      quietHoursStart: '21:30:00',
      quietHoursEnd: '06:30:00',
      institution: {
        id: INST_ID,
        slug: 'lasu',
        name: 'Lagos State University',
        shortName: 'LASU'
      },
      department: {
        id: DEPT_ID,
        slug: 'computer-science',
        name: 'Computer Science'
      },
      programme: {
        id: PROG_FT_ID,
        slug: 'lasu-cs-full-time',
        name: 'B.Sc. Computer Science (Full-Time)',
        programmeType: 'full_time'
      },
      enrolledCourses: [
        {
          courseOfferingId: OFF_1,
          canonicalCourseId: CANONICAL_1,
          slug: 'csc-301',
          courseCode: 'CSC 301',
          title: 'Data Structures & Algorithms',
          academicLevel: '300L',
          semester: 'first',
          units: 3
        }
      ],
      createdAt: '2026-12-14T00:00:00.000Z',
      updatedAt: '2026-12-14T00:00:00.000Z'
    };

    const hydrated = mapApiProfileToStudentProfile(apiProfile, makeBaseProfile());
    expect(hydrated.backendHydrated).toBe(true);
    expect(hydrated.institutionId).toBe(INST_ID);
    expect(hydrated.departmentId).toBe(DEPT_ID);
    expect(hydrated.programmeId).toBe(PROG_FT_ID);
    expect(hydrated.programmeLabel).toBe('LASU · 300L Full-Time');
    expect(hydrated.enrolledCourses).toHaveLength(1);
    expect(hydrated.enrolledCourseCodes).toEqual(['CSC 301']);
    expect(hydrated.quietHoursStart).toBe('21:30');
    expect(hydrated.quietHoursEnd).toBe('06:30');
    expect(hydrated.ndpaAnalyticsConsent).toBe(false);
    expect(hydrated.onboardingCompletedSteps).toBe(6);
    expect(hydrated.onboardingTotalSteps).toBe(6);

    // Missing optional institution/department/programme and empty courses must not break hydration
    const sparseProfile: StudentProfileApiResponse = {
      ...apiProfile,
      academicLevel: null,
      activeSemester: null,
      studyStyle: null,
      institution: null,
      department: null,
      programme: null,
      enrolledCourses: [],
      onboardingCompletedSteps: 0
    };
    const hydratedSparse = mapApiProfileToStudentProfile(sparseProfile, makeBaseProfile());
    expect(hydratedSparse.institutionId).toBeNull();
    expect(hydratedSparse.departmentId).toBeNull();
    expect(hydratedSparse.programmeId).toBeNull();
    expect(hydratedSparse.enrolledCourses).toEqual([]);
    expect(hydratedSparse.onboardingCompletedSteps).toBe(0);
    expect(hydratedSparse.onboardingTotalSteps).toBe(6);
  });

  it('replaces temporary cached 400L state with fresh backend 300L hydration and restores CSC 301 & CSC 305', () => {
    // Step 1: Simulate stale localStorage cache (400L, falsely marked backendHydrated: true)
    // alongside legacy Supabase user_metadata.level = '400L'.
    const staleCachedProfile: HydratableStudentProfile = {
      ...makeBaseProfile(),
      institutionId: INST_ID,
      institutionShortName: 'LASU',
      departmentId: DEPT_ID,
      departmentName: 'Computer Science',
      programmeId: PROG_FT_ID,
      programmeName: 'B.Sc. Computer Science (Full-Time)',
      level: '400L',
      programme: 'full_time',
      programmeLabel: 'LASU · 400L Full-Time',
      activeSemester: 'first',
      enrolledCourses: [],
      enrolledCourseCodes: ['CSC 401', 'CSC 405'],
      backendHydrated: true
    };

    const tempProfile = mergeCachedProfileWithSessionUser({
      cachedProfile: staleCachedProfile,
      identityBase: {
        email: 'kosiso@acadhub.study',
        fullName: 'Kosiso Amamchukwu',
        firstName: 'Kosiso',
        initials: 'KA',
        level: '300L',
        programme: 'full_time'
      },
      userMetadata: {
        full_name: 'Kosiso Amamchukwu',
        level: '400L',
        programme: 'part_time',
        enrolled_courses: ['CSC 401', 'CSC 405']
      },
      preferBackendOverLegacyMetadata: true
    });

    // Cached data must NEVER be treated as confirmed backend hydration, and legacy metadata
    // must not overwrite cached backend programme/level values.
    expect(tempProfile.backendHydrated).toBe(false);
    expect(tempProfile.programme).toBe('full_time');
    expect(tempProfile.level).toBe('400L');

    // Initial onboarding selection from temporary cached profile before API returns
    const initialSelection: OnboardingSelectionState = {
      institutionId: tempProfile.institutionId ?? '',
      departmentId: tempProfile.departmentId ?? '',
      programmeId: tempProfile.programmeId ?? '',
      academicLevel: '400L',
      activeSemester: 'first',
      selectedOfferingIds: [],
      studyStyle: tempProfile.studyStyle,
      optInMatching: tempProfile.matchingOptIn
    };

    // Calling applyBackendProfileToOnboardingSelection before backendHydrated is a no-op
    expect(
      applyBackendProfileToOnboardingSelection({
        prev: initialSelection,
        profile: tempProfile,
        dirty: { track: false, courses: false, preferences: false }
      })
    ).toBe(initialSelection);

    // Step 2: Fresh GET /api/v1/profile/me returns authoritative 300L + CSC 301 & CSC 305
    const freshApiProfile: StudentProfileApiResponse = {
      id: 'user-300l',
      fullName: 'Kosiso Amamchukwu',
      firstName: 'Kosiso',
      role: 'student',
      academicLevel: '300L',
      activeSemester: 'first',
      studyStyle: 'mixed',
      preferredSlot: 'Weekday Evenings',
      optInMatching: true,
      contactHandle: null,
      studyTier: 'New',
      onboardingCompletedSteps: 6,
      onboardingTotalSteps: 6,
      ndpaAnalyticsConsent: true,
      quietHoursStart: '22:00:00',
      quietHoursEnd: '06:00:00',
      institution: {
        id: INST_ID,
        slug: 'lasu',
        name: 'Lagos State University',
        shortName: 'LASU'
      },
      department: {
        id: DEPT_ID,
        slug: 'computer-science',
        name: 'Computer Science'
      },
      programme: {
        id: PROG_FT_ID,
        slug: 'lasu-cs-full-time',
        name: 'B.Sc. Computer Science (Full-Time)',
        programmeType: 'full_time'
      },
      enrolledCourses: [
        {
          courseOfferingId: OFF_1,
          canonicalCourseId: CANONICAL_1,
          slug: 'csc-301',
          courseCode: 'CSC 301',
          title: 'Data Structures & Algorithms',
          academicLevel: '300L',
          semester: 'first',
          units: 3
        },
        {
          courseOfferingId: OFF_2,
          canonicalCourseId: '88888888-8888-4888-8888-888888888888',
          slug: 'csc-305',
          courseCode: 'CSC 305',
          title: 'Operating Systems',
          academicLevel: '300L',
          semester: 'first',
          units: 3
        }
      ],
      createdAt: '2026-12-14T00:00:00.000Z',
      updatedAt: '2026-12-14T00:00:00.000Z'
    };

    const hydratedProfile = mapApiProfileToStudentProfile(freshApiProfile, tempProfile);
    expect(hydratedProfile.backendHydrated).toBe(true);
    expect(hydratedProfile.level).toBe('300L');

    // Step 3: Onboarding form syncs to fresh backend profile
    const hydratedSelection = applyBackendProfileToOnboardingSelection({
      prev: initialSelection,
      profile: hydratedProfile,
      dirty: { track: false, courses: false, preferences: false }
    });

    expect(hydratedSelection.academicLevel).toBe('300L');
    expect(hydratedSelection.activeSemester).toBe('first');
    expect(hydratedSelection.programmeId).toBe(PROG_FT_ID);
    expect(hydratedSelection.selectedOfferingIds).toEqual([OFF_1, OFF_2]);
    expect(hydratedSelection.optInMatching).toBe(true);
    expect(hydratedSelection.preferredSlot).toBe('Weekday Evenings');

    // Step 4: Loading 300L offerings retains both CSC 301 and CSC 305
    const retained300L = filterValidCourseOfferingIds(hydratedSelection.selectedOfferingIds, [
      { id: OFF_1 },
      { id: OFF_2 }
    ]);
    expect(retained300L).toEqual([OFF_1, OFF_2]);
  });

  it('prevents legacy user_metadata from overwriting cached backend 300L profile on reload', () => {
    const cached300L: HydratableStudentProfile = {
      ...makeBaseProfile(),
      institutionId: INST_ID,
      institutionShortName: 'LASU',
      departmentId: DEPT_ID,
      departmentName: 'Computer Science',
      programmeId: PROG_FT_ID,
      programmeName: 'B.Sc. Computer Science (Full-Time)',
      level: '300L',
      programme: 'full_time',
      programmeLabel: 'LASU · 300L Full-Time',
      activeSemester: 'first',
      enrolledCourses: [
        {
          courseOfferingId: OFF_1,
          canonicalCourseId: CANONICAL_1,
          slug: 'csc-301',
          courseCode: 'CSC 301',
          title: 'Data Structures & Algorithms',
          academicLevel: '300L',
          semester: 'first',
          units: 3
        }
      ],
      enrolledCourseCodes: ['CSC 301'],
      matchingOptIn: true,
      studyStyle: 'discussion',
      backendHydrated: true
    };

    const merged = mergeCachedProfileWithSessionUser({
      cachedProfile: cached300L,
      identityBase: {
        email: 'kosiso@acadhub.study',
        fullName: 'Kosiso Amamchukwu',
        firstName: 'Kosiso',
        initials: 'KA',
        level: '300L',
        programme: 'full_time'
      },
      userMetadata: {
        full_name: 'Kosiso Amamchukwu',
        level: '400L',
        programme: 'part_time',
        enrolled_courses: ['CSC 401'],
        matching_opt_in: false,
        study_style: 'quiet'
      },
      preferBackendOverLegacyMetadata: true
    });

    expect(merged.backendHydrated).toBe(false);
    expect(merged.level).toBe('300L');
    expect(merged.programme).toBe('full_time');
    expect(merged.programmeLabel).toBe('LASU · 300L Full-Time');
    expect(merged.enrolledCourseCodes).toEqual(['CSC 301']);
    expect(merged.matchingOptIn).toBe(true);
    expect(merged.studyStyle).toBe('discussion');
  });

  it('filters only invalid course selections on level switches and preserves user edits during re-hydration', () => {
    const hydrated300L: HydratableStudentProfile = {
      ...makeBaseProfile(),
      institutionId: INST_ID,
      departmentId: DEPT_ID,
      programmeId: PROG_FT_ID,
      level: '300L',
      programme: 'full_time',
      activeSemester: 'first',
      enrolledCourses: [
        {
          courseOfferingId: OFF_1,
          canonicalCourseId: CANONICAL_1,
          slug: 'csc-301',
          courseCode: 'CSC 301',
          title: 'Data Structures & Algorithms',
          academicLevel: '300L',
          semester: 'first',
          units: 3
        },
        {
          courseOfferingId: OFF_2,
          canonicalCourseId: '88888888-8888-4888-8888-888888888888',
          slug: 'csc-305',
          courseCode: 'CSC 305',
          title: 'Operating Systems',
          academicLevel: '300L',
          semester: 'first',
          units: 3
        }
      ],
      studyStyle: 'mixed',
      matchingOptIn: true,
      backendHydrated: true
    };

    const startingSelection: OnboardingSelectionState = {
      institutionId: INST_ID,
      departmentId: DEPT_ID,
      programmeId: PROG_FT_ID,
      academicLevel: '300L',
      activeSemester: 'first',
      selectedOfferingIds: [OFF_1, OFF_2],
      studyStyle: 'mixed',
      optInMatching: true
    };

    // Filtering against available offerings retains valid IDs and drops only invalid ones
    expect(
      filterValidCourseOfferingIds([OFF_1, '99999999-9999-4999-8999-999999999999', OFF_2], [
        { id: OFF_1 },
        { id: OFF_2 }
      ])
    ).toEqual([OFF_1, OFF_2]);

    // Switching academic level from 300L to 400L clears selections from the prior level
    const switchedTo400L = clearOnLevelOrSemesterChange(startingSelection, {
      academicLevel: '400L'
    });
    expect(switchedTo400L.academicLevel).toBe('400L');
    expect(switchedTo400L.selectedOfferingIds).toEqual([]);

    // User edits (e.g. switched to 400L and toggled preferences) are never overwritten by hydration
    const userEdited: OnboardingSelectionState = {
      ...switchedTo400L,
      selectedOfferingIds: ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],
      studyStyle: 'quiet',
      optInMatching: false
    };
    const afterRehydration = applyBackendProfileToOnboardingSelection({
      prev: userEdited,
      profile: hydrated300L,
      dirty: { track: true, courses: true, preferences: true }
    });
    expect(afterRehydration).toEqual(userEdited);

    // Brand-new user with null backend academic IDs preserves auto-selected catalog defaults
    const newUserProfile: HydratableStudentProfile = {
      ...makeBaseProfile(),
      backendHydrated: true
    };
    const autoSelected: OnboardingSelectionState = {
      institutionId: INST_ID,
      departmentId: DEPT_ID,
      programmeId: PROG_FT_ID,
      academicLevel: '300L',
      activeSemester: 'first',
      selectedOfferingIds: []
    };
    const afterNewUserHydration = applyBackendProfileToOnboardingSelection({
      prev: autoSelected,
      profile: newUserProfile,
      dirty: { track: false, courses: false, preferences: false }
    });
    expect(afterNewUserHydration.institutionId).toBe(INST_ID);
    expect(afterNewUserHydration.departmentId).toBe(DEPT_ID);
    expect(afterNewUserHydration.programmeId).toBe(PROG_FT_ID);
  });

  it('uses semantic fieldset/legend controls for Programme, Level, and Semester with zero orphaned labels', () => {
    const onboardingPage = readFileSync(
      resolve(process.cwd(), 'src/features/onboarding/OnboardingPage.tsx'),
      'utf8'
    );

    const labelTags = onboardingPage.match(/<label\b[^>]*>/g) ?? [];
    expect(labelTags.length).toBe(2);
    for (const tag of labelTags) {
      expect(tag).toMatch(/\bhtmlFor=/);
    }

    expect(onboardingPage).toContain('<legend className="block text-xs font-semibold text-ink mb-2">Programme</legend>');
    expect(onboardingPage).toContain('<legend className="block text-xs font-semibold text-ink mb-2">Level</legend>');
    expect(onboardingPage).toContain('<legend className="block text-xs font-semibold text-ink mb-2">Semester</legend>');
    expect(onboardingPage).toContain('aria-pressed={active}');
    expect(onboardingPage).toContain('aria-pressed={selection.academicLevel === lvl}');
    expect(onboardingPage).toContain('aria-pressed={selection.activeSemester === sem.value}');
  });

  it('preserves unsaved per-track course selections when toggling 300L -> 500L -> 300L and across semesters', () => {
    const start300LFirst: OnboardingSelectionState = {
      institutionId: INST_ID,
      departmentId: DEPT_ID,
      programmeId: PROG_FT_ID,
      academicLevel: '300L',
      activeSemester: 'first',
      selectedOfferingIds: [OFF_1, OFF_2]
    };

    // Switch to 500L (no courses yet): 300L draft is stashed, 500L starts empty
    const at500L = clearOnLevelOrSemesterChange(start300LFirst, { academicLevel: '500L' });
    expect(at500L.academicLevel).toBe('500L');
    expect(at500L.selectedOfferingIds).toEqual([]);

    // Switch back to 300L: previously selected 300L courses are restored without losing unsaved draft
    const backTo300L = clearOnLevelOrSemesterChange(at500L, { academicLevel: '300L' });
    expect(backTo300L.academicLevel).toBe('300L');
    expect(backTo300L.selectedOfferingIds).toEqual([OFF_1, OFF_2]);

    // Switch to 300L second semester: previously selected 300L courses remain preserved
    const atSecondSem = clearOnLevelOrSemesterChange(backTo300L, { activeSemester: 'second' });
    expect(atSecondSem.selectedOfferingIds).toEqual([OFF_1, OFF_2]);

    // Adding a second-semester course keeps all 300L courses together across semester switches
    const withThirdCourse: OnboardingSelectionState = {
      ...atSecondSem,
      selectedOfferingIds: [OFF_1, OFF_2, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']
    };
    const backToFirstSem = clearOnLevelOrSemesterChange(withThirdCourse, {
      activeSemester: 'first'
    });
    expect(backToFirstSem.selectedOfferingIds).toEqual([
      OFF_1,
      OFF_2,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    ]);

    // Switching programme stashes FT draft and restores it when returning to FT
    const switchedToPt = clearOnProgrammeChange(backToFirstSem, PROG_PT_ID);
    expect(switchedToPt.selectedOfferingIds).toEqual([]);
    const returnedToFt = clearOnProgrammeChange(switchedToPt, PROG_FT_ID);
    expect(returnedToFt.selectedOfferingIds).toEqual([
      OFF_1,
      OFF_2,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    ]);
  });

  it('never fabricates a 300L Full-Time label for an un-onboarded backend profile with null academic fields', () => {
    const base = makeBaseProfile();
    const unOnboardedApiProfile: StudentProfileApiResponse = {
      id: 'user-fresh-1',
      role: 'student',
      fullName: 'QA Fresh Student',
      firstName: 'QA',
      institution: null,
      department: null,
      programme: null,
      academicLevel: null,
      activeSemester: null,
      studyStyle: null,
      preferredSlot: null,
      optInMatching: false,
      contactHandle: null,
      studyTier: 'New',
      onboardingCompletedSteps: 0,
      onboardingTotalSteps: 6,
      ndpaAnalyticsConsent: true,
      quietHoursStart: '22:00:00',
      quietHoursEnd: '06:00:00',
      enrolledCourses: [],
      createdAt: '2026-12-20T00:00:00.000Z',
      updatedAt: '2026-12-20T00:00:00.000Z'
    };

    const hydrated = mapApiProfileToStudentProfile(unOnboardedApiProfile, base);
    expect(hydrated.backendHydrated).toBe(true);
    expect(hydrated.programmeLabel).toBe('Setup incomplete');
    expect(hydrated.programmeLabel).not.toContain('300L');
    expect(hydrated.programmeLabel).not.toContain('Full-Time');
  });
});

import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, createApiClient, type StudentProfileApiResponse } from '../../lib/apiClient';
import {
  buildOnboardingApiPayload,
  clearOnDepartmentChange,
  clearOnInstitutionChange,
  clearOnLevelOrSemesterChange,
  clearOnProgrammeChange,
  formatApiErrorForUi,
  loadOnboardingCatalogStep,
  mapApiProfileToStudentProfile,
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
    expect(afterSem.selectedOfferingIds).toEqual([]);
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
});

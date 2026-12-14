import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, createApiClient, normalizeApiBaseUrl } from './apiClient';

const INST_ID = '3140df38-40f3-4d75-8e69-f2227f44fb02';
const DEPT_ID = 'd93892a2-16af-42cf-8106-3c059dce55bc';
const PROG_ID = '186043ba-59e2-41b8-b152-ea14c1dbf5fc';
const OFF_1 = '55555555-5555-4555-8555-555555555555';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' }
  });
}

describe('frontend apiClient', () => {
  it('normalizes API base URLs and rejects invalid schemes', () => {
    expect(normalizeApiBaseUrl('https://api-staging.acadhub.study/')).toBe(
      'https://api-staging.acadhub.study'
    );
    expect(normalizeApiBaseUrl('http://127.0.0.1:4000///')).toBe('http://127.0.0.1:4000');
    expect(normalizeApiBaseUrl('')).toBe('');
    expect(normalizeApiBaseUrl('ftp://invalid.example')).toBe('');
  });

  it('fetches public academic catalog endpoints without Authorization header and returns items', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        items: [
          {
            id: INST_ID,
            slug: 'lasu',
            name: 'Lagos State University',
            shortName: 'LASU',
            isPilotActive: true
          }
        ]
      })
    );
    const getToken = vi.fn(async () => 'should-not-be-called');

    const client = createApiClient({
      baseUrl: 'https://api-staging.acadhub.study',
      getAccessToken: getToken,
      fetchImpl: fetchMock
    });

    const items = await client.fetchInstitutions({ pilotOnly: true });
    expect(items).toHaveLength(1);
    expect(items[0]?.id).toBe(INST_ID);
    expect(getToken).not.toHaveBeenCalled();

    const [calledUrl, init] = fetchMock.mock.calls[0]!;
    expect(String(calledUrl)).toBe(
      'https://api-staging.acadhub.study/api/v1/academic/institutions?pilotOnly=true'
    );
    expect((init?.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('attaches Authorization Bearer token on authenticated profile and onboarding calls', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        id: 'user-1',
        fullName: 'Adaeze Okafor',
        firstName: 'Adaeze',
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
        institution: { id: INST_ID, slug: 'lasu', name: 'Lagos State University', shortName: 'LASU' },
        department: { id: DEPT_ID, slug: 'computer-science', name: 'Computer Science' },
        programme: {
          id: PROG_ID,
          slug: 'lasu-cs-full-time',
          name: 'B.Sc. Computer Science (Full-Time)',
          programmeType: 'full_time'
        },
        enrolledCourses: [],
        createdAt: '2026-12-14T00:00:00.000Z',
        updatedAt: '2026-12-14T00:00:00.000Z'
      })
    );

    const client = createApiClient({
      baseUrl: 'https://api-staging.acadhub.study',
      getAccessToken: async () => 'synthetic-jwt-token',
      fetchImpl: fetchMock
    });

    const profile = await client.fetchMyProfile();
    expect(profile.id).toBe('user-1');

    const [, getInit] = fetchMock.mock.calls[0]!;
    expect((getInit?.headers as Record<string, string>).Authorization).toBe(
      'Bearer synthetic-jwt-token'
    );

    // submitOnboarding omits empty courseOfferingIds array and sends UUIDs cleanly
    await client.submitOnboarding({
      institutionId: INST_ID,
      departmentId: DEPT_ID,
      programmeId: PROG_ID,
      academicLevel: '300L',
      activeSemester: 'first',
      studyStyle: 'quiet',
      optInMatching: true,
      courseOfferingIds: []
    });

    const [putUrl, putInit] = fetchMock.mock.calls[1]!;
    expect(String(putUrl)).toBe('https://api-staging.acadhub.study/api/v1/profile/onboarding');
    expect(putInit?.method).toBe('PUT');
    expect((putInit?.headers as Record<string, string>).Authorization).toBe(
      'Bearer synthetic-jwt-token'
    );
    const parsedBody = JSON.parse(String(putInit?.body)) as Record<string, unknown>;
    expect(parsedBody.institutionId).toBe(INST_ID);
    expect('courseOfferingIds' in parsedBody).toBe(false);

    // Duplicate courseOfferingIds are deduplicated
    await client.submitOnboarding({
      institutionId: INST_ID,
      departmentId: DEPT_ID,
      programmeId: PROG_ID,
      academicLevel: '300L',
      activeSemester: 'first',
      courseOfferingIds: [OFF_1, OFF_1]
    });
    const parsedBody2 = JSON.parse(String(fetchMock.mock.calls[2]?.[1]?.body)) as {
      courseOfferingIds?: string[];
    };
    expect(parsedBody2.courseOfferingIds).toEqual([OFF_1]);
  });

  it('throws typed 401 ApiClientError when session token is missing without hitting the network', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const client = createApiClient({
      baseUrl: 'https://api-staging.acadhub.study',
      getAccessToken: async () => null,
      fetchImpl: fetchMock
    });

    await expect(client.fetchMyProfile()).rejects.toMatchObject({
      name: 'ApiClientError',
      statusCode: 401,
      isUnauthorized: true
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('parses structured HTTP 400 validation arrays and non-JSON 502 error bodies cleanly', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            statusCode: 400,
            error: 'Bad Request',
            message: ['programmeId: Invalid uuid', 'academicLevel: Invalid enum value']
          },
          400
        )
      )
      .mockResolvedValueOnce(
        new Response('<html><body>502 Bad Gateway</body></html>', {
          status: 502,
          headers: { 'content-type': 'text/html' }
        })
      );

    const client = createApiClient({
      baseUrl: 'https://api-staging.acadhub.study',
      getAccessToken: async () => 'synthetic-jwt-token',
      fetchImpl: fetchMock
    });

    try {
      await client.updateMyProfile({ quietHoursStart: '99:99' });
      expect.unreachable('Expected 400 validation error');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      const apiErr = err as ApiClientError;
      expect(apiErr.statusCode).toBe(400);
      expect(apiErr.isValidationError).toBe(true);
      expect(apiErr.messages).toEqual([
        'programmeId: Invalid uuid',
        'academicLevel: Invalid enum value'
      ]);
    }

    await expect(client.fetchInstitutions()).rejects.toMatchObject({
      statusCode: 502,
      isNetworkError: false
    });
  });

  it('retries idempotent GET once on network failure and surfaces typed network error for PUT without retrying', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(jsonResponse({ items: [] }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    const client = createApiClient({
      baseUrl: 'https://api-staging.acadhub.study',
      getAccessToken: async () => 'synthetic-jwt-token',
      fetchImpl: fetchMock
    });

    const items = await client.fetchInstitutions();
    expect(items).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await expect(
      client.submitOnboarding({
        institutionId: INST_ID,
        departmentId: DEPT_ID,
        programmeId: PROG_ID,
        academicLevel: '300L',
        activeSemester: 'first'
      })
    ).rejects.toMatchObject({
      statusCode: 0,
      isNetworkError: true
    });
    // Non-idempotent PUT was NOT retried
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

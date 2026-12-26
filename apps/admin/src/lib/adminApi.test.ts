import { describe, expect, it, vi } from 'vitest';
import { AdminApiError, createAdminApiClient } from './adminApi';

describe('@acadhub/admin API Client Security & Headers', () => {
  it('attaches Bearer JWT on read endpoints and X-Admin-Reauth-Confirmed on high-risk role mutations', async () => {
    const calls: Array<{ url: string; method: string; headers: Record<string, string> }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        headers: (init?.headers as Record<string, string>) ?? {}
      });
      return new Response(JSON.stringify({ ok: true, items: [], assignmentId: 'a1' }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    });

    const client = createAdminApiClient({
      baseUrl: 'https://api-staging.acadhub.study',
      getAccessToken: async () => 'admin-jwt-token',
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    await client.getMe();
    await client.getOverview({ days: 30, includeFixtures: false });
    await client.grantRole({
      email: 'mod@acadhub.study',
      roleKey: 'moderator',
      reason: 'Granting staging moderator access'
    });

    expect(calls).toHaveLength(3);
    expect(calls[0]!.headers.Authorization).toBe('Bearer admin-jwt-token');
    expect(calls[0]!.headers['X-Admin-Reauth-Confirmed']).toBeUndefined();
    expect(calls[2]!.method).toBe('POST');
    expect(calls[2]!.headers['X-Admin-Reauth-Confirmed']).toBe('true');
  });

  it('surfaces HTTP 403 AdminApiError cleanly when a non-admin student calls /api/v1/admin/me', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ message: 'Administrative access is not authorized.' }), {
        status: 403,
        headers: { 'content-type': 'application/json' }
      })
    );

    const client = createAdminApiClient({
      baseUrl: 'https://api-staging.acadhub.study',
      getAccessToken: async () => 'student-jwt',
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    await expect(client.getMe()).rejects.toMatchObject({
      name: 'AdminApiError',
      statusCode: 403
    } satisfies Partial<AdminApiError>);
  });
});

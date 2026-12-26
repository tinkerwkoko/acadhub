import { describe, expect, it } from 'vitest';
import {
  ADMIN_PERMISSIONS,
  ANALYTICS_EVENT_NAMES,
  MEANINGFUL_ACTIVITY_EVENTS,
  PREDEFINED_FUNNELS,
  analyticsBatchInputSchema,
  hasAdminPermission,
  resolveEffectiveAdminPermissions,
  sanitizeAnalyticsProperties
} from './index.js';

describe('Module 7 Shared RBAC & Analytics Taxonomy', () => {
  it('resolves role permissions accurately and grants platform owners full permissions', () => {
    const modPerms = resolveEffectiveAdminPermissions({
      isPlatformOwner: false,
      roles: ['moderator'],
      explicitPermissions: []
    });
    expect(hasAdminPermission(modPerms, 'analytics.read')).toBe(true);
    expect(hasAdminPermission(modPerms, 'contributions.review')).toBe(true);
    expect(hasAdminPermission(modPerms, 'roles.manage')).toBe(false);
    expect(hasAdminPermission(modPerms, 'accounts.manage')).toBe(false);

    const ownerPerms = resolveEffectiveAdminPermissions({
      isPlatformOwner: true,
      roles: [],
      explicitPermissions: []
    });
    expect(ownerPerms).toHaveLength(ADMIN_PERMISSIONS.length);
    expect(hasAdminPermission(ownerPerms, 'roles.manage')).toBe(true);

    const studentPerms = resolveEffectiveAdminPermissions({
      isPlatformOwner: false,
      roles: [],
      explicitPermissions: ['unknown.perm']
    });
    expect(studentPerms).toEqual([]);
  });

  it('strips forbidden private content, credentials, and raw search queries from analytics properties', () => {
    const sanitized = sanitizeAnalyticsProperties({
      step: 2,
      milestonePct: 50,
      courseCode: 'CSC 301',
      password: 'secret-password',
      token: 'eyJhbGciOi...',
      body: 'Private pod chat message',
      content_markdown: '# Private student note',
      note_title: 'My exam panic notes',
      signed_url: 'https://r2.example/signed',
      email: 'student@lasu.edu.ng',
      raw_query: 'sensitive query',
      intro_note: 'Hi want to study?',
      nestedObj: { shouldDrop: true }
    });

    expect(sanitized).toEqual({
      step: 2,
      milestonePct: 50,
      courseCode: 'CSC 301'
    });
  });

  it('validates predefined funnels against canonical taxonomy and rejects unknown event names', () => {
    const validSet = new Set<string>(ANALYTICS_EVENT_NAMES);
    expect(PREDEFINED_FUNNELS.length).toBe(8);
    expect(MEANINGFUL_ACTIVITY_EVENTS.length).toBeGreaterThan(20);

    for (const funnel of PREDEFINED_FUNNELS) {
      expect(funnel.steps.length).toBeGreaterThanOrEqual(3);
      for (const step of funnel.steps) {
        expect(validSet.has(step)).toBe(true);
      }
    }

    const ok = analyticsBatchInputSchema.safeParse({
      events: [
        {
          eventId: '11111111-1111-4111-8111-111111111111',
          eventName: 'onboarding_step_completed',
          properties: { step: 1 }
        }
      ]
    });
    expect(ok.success).toBe(true);

    const bad = analyticsBatchInputSchema.safeParse({
      events: [
        {
          eventId: '11111111-1111-4111-8111-111111111111',
          eventName: 'arbitrary_unlisted_event'
        }
      ]
    });
    expect(bad.success).toBe(false);
  });
});

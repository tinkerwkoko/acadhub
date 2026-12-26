import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROLE_PERMISSIONS,
  hasAdminPermission,
  resolveEffectiveAdminPermissions
} from '@acadhub/shared';
import { buildCsv, escapeCsvCell } from '../src/modules/admin/admin-platform.service';
import { SandboxPaymentAdapter } from '../src/modules/payments/payment-provider.adapter';

describe('Module 7 Complete RBAC, Privacy & Security Guarantees', () => {
  it('ensures student role resolves zero administrative permissions', () => {
    const perms = resolveEffectiveAdminPermissions({
      isPlatformOwner: false,
      roles: [],
      explicitPermissions: []
    });
    expect(perms).toEqual([]);
    expect(hasAdminPermission(perms, 'analytics.read')).toBe(false);
    expect(hasAdminPermission(perms, 'accounts.read')).toBe(false);
    expect(hasAdminPermission(perms, 'finance.read')).toBe(false);
    expect(hasAdminPermission(perms, 'system.config')).toBe(false);
  });

  it('prevents moderators from performing admin-only finance, role, or account-manage actions', () => {
    const modPerms = resolveEffectiveAdminPermissions({
      isPlatformOwner: false,
      roles: ['moderator'],
      explicitPermissions: []
    });
    expect(hasAdminPermission(modPerms, 'moderation.act')).toBe(true);
    expect(hasAdminPermission(modPerms, 'contributions.review')).toBe(true);
    expect(hasAdminPermission(modPerms, 'finance.read')).toBe(false);
    expect(hasAdminPermission(modPerms, 'refunds.manage')).toBe(false);
    expect(hasAdminPermission(modPerms, 'roles.manage')).toBe(false);
    expect(hasAdminPermission(modPerms, 'accounts.manage')).toBe(false);
    expect(hasAdminPermission(modPerms, 'system.config')).toBe(false);
  });

  it('prevents course_rep from accessing analytics, finance, or moderation queues', () => {
    const repPerms = DEFAULT_ROLE_PERMISSIONS.course_rep;
    expect(hasAdminPermission(repPerms, 'catalogue.read')).toBe(true);
    expect(hasAdminPermission(repPerms, 'catalogue.propose_review')).toBe(true);
    expect(hasAdminPermission(repPerms, 'analytics.read')).toBe(false);
    expect(hasAdminPermission(repPerms, 'moderation.read')).toBe(false);
    expect(hasAdminPermission(repPerms, 'finance.read')).toBe(false);
  });

  it('rejects unknown/tampered payment webhook signatures and protects CSV exports', () => {
    const adapter = new SandboxPaymentAdapter();
    expect(
      adapter.verifyWebhookSignature({
        rawBody: '{"eventId":"1","eventType":"charge.succeeded","data":{"reference":"r","amountMinor":100}}',
        signatureHeader: 'deadbeef',
        secret: 'secret-value-at-least-32-bytes-long!'
      })
    ).toBe(false);

    const csv = buildCsv(['note'], [{ note: '=HYPERLINK("http://evil")' }]);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(escapeCsvCell('-10+20')).toBe('"\'-10+20"');
  });
});

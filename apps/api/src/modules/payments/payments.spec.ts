import * as crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ADMIN_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, METRIC_DICTIONARY } from '@acadhub/shared';
import { buildCsv, escapeCsvCell } from '../admin/admin-platform.service';
import { SandboxPaymentAdapter } from './payment-provider.adapter';

describe('SandboxPaymentAdapter', () => {
  const adapter = new SandboxPaymentAdapter();
  const secret = 'test_webhook_secret_32_bytes_long_value';
  const payload = JSON.stringify({
    eventId: 'evt_test_001',
    eventType: 'charge.succeeded',
    data: { reference: 'REF-123', amountMinor: 50000, currency: 'NGN' }
  });

  it('verifies valid HMAC-SHA256 webhook signatures', () => {
    const signature = crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
    expect(adapter.verifyWebhookSignature({ rawBody: payload, signatureHeader: signature, secret })).toBe(true);
  });

  it('rejects tampered or missing webhook signatures', () => {
    const signature = crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
    expect(adapter.verifyWebhookSignature({ rawBody: payload + ' ', signatureHeader: signature, secret })).toBe(false);
    expect(adapter.verifyWebhookSignature({ rawBody: payload, signatureHeader: undefined, secret })).toBe(false);
    expect(adapter.verifyWebhookSignature({ rawBody: payload, signatureHeader: 'bad', secret })).toBe(false);
  });

  it('parses webhook payloads and computes fees', () => {
    const parsed = adapter.parseWebhookPayload(payload);
    expect(parsed.providerEventId).toBe('evt_test_001');
    expect(parsed.status).toBe('succeeded');
    expect(parsed.amountMinor).toBe(50000);
    expect(parsed.feeMinor).toBe(750);
  });
});

describe('Admin CSV export hardening', () => {
  it('neutralizes spreadsheet formula injection prefixes', () => {
    expect(escapeCsvCell('=CMD()')).toBe('"\'=CMD()"');
    expect(escapeCsvCell('+1+1')).toBe('"\'+1+1"');
    expect(escapeCsvCell('@SUM(A1)')).toBe('"\'@SUM(A1)"');
    expect(escapeCsvCell('normal "quoted"')).toBe('"normal ""quoted"""');
  });

  it('builds CRLF-separated CSV with headers', () => {
    const csv = buildCsv(['a', 'b'], [{ a: '1', b: 'hello' }]);
    expect(csv).toBe('"a","b"\r\n"1","hello"');
  });
});

describe('RBAC permissions & Metric Dictionary', () => {
  it('ensures super_admin includes every defined permission', () => {
    expect(DEFAULT_ROLE_PERMISSIONS.super_admin.length).toBe(ADMIN_PERMISSIONS.length);
  });

  it('ensures every metric references a valid AdminPermission', () => {
    const valid = new Set<string>(ADMIN_PERMISSIONS);
    for (const metric of METRIC_DICTIONARY) {
      expect(valid.has(metric.requiredPermission)).toBe(true);
    }
  });
});

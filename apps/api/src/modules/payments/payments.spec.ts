import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, METRIC_DICTIONARY } from '@acadhub/shared';
import { buildCsv, escapeCsvCell } from '../admin/admin-platform.service';
import type { ApiEnvConfig } from '../../config/env';
import { DatabaseService } from '../../database/database.service';
import type { AnalyticsService } from '../analytics/analytics.service';
import { SandboxPaymentAdapter } from './payment-provider.adapter';
import { PaymentsService } from './payments.service';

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

describe('Payment webhook database access', () => {
  const secret = 'test_webhook_secret_32_bytes_long_value';
  const payload = JSON.stringify({
    eventId: 'evt_test_002',
    eventType: 'charge.succeeded',
    data: { reference: 'REF-456', amountMinor: 50000, currency: 'NGN' }
  });

  function setup() {
    vi.stubEnv('PAYMENT_WEBHOOK_SECRET', secret);
    const statements: string[] = [];
    const connect = vi.fn(async () => ({
      query: vi.fn(async (query: string | { text: string }) => {
        const text = typeof query === 'string' ? query : query.text;
        statements.push(text);
        return { rows: text.includes('process_payment_webhook_event') ? [{ outcome: 'processed' }] : [] };
      }),
      release: vi.fn()
    }));
    const database = new DatabaseService({ connect } as unknown as ConstructorParameters<typeof DatabaseService>[0], {} as ApiEnvConfig);
    const analytics = { getEnvironment: () => 'staging' } as unknown as AnalyticsService;
    return { service: new PaymentsService(database, analytics), connect, statements };
  }

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('records a verified webhook as service_role, never as anon', async () => {
    const { service, statements } = setup();
    const signature = crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');

    await expect(service.handleWebhook('sandbox', payload, signature)).resolves.toMatchObject({
      status: 'processed',
      providerEventId: 'evt_test_002'
    });
    expect(statements).toContain('SET LOCAL ROLE service_role');
    expect(statements).not.toContain('SET LOCAL ROLE anon');
    expect(statements.at(-1)).toBe('COMMIT');
  });

  it('never opens a database connection for a bad signature', async () => {
    const { service, connect } = setup();
    await expect(service.handleWebhook('sandbox', payload, 'bad')).rejects.toMatchObject({ status: 401 });
    expect(connect).not.toHaveBeenCalled();
  });

  it('leaves the RPC executable by service_role only in the latest migration that grants it', () => {
    const dir = path.resolve(__dirname, '../../../../../supabase/migrations');
    const latest = fs
      .readdirSync(dir)
      .sort()
      .map((name) => fs.readFileSync(path.join(dir, name), 'utf8'))
      .filter((text) => /grant execute on function public\.process_payment_webhook_event/.test(text))
      .at(-1);

    const grantee = latest?.match(
      /grant execute on function public\.process_payment_webhook_event\([^)]*\)\s+to ([^;]+);/
    )?.[1];
    expect(grantee?.trim()).toBe('service_role');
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

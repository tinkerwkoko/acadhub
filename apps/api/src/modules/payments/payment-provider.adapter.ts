import * as crypto from 'node:crypto';

export interface VerifyWebhookInput {
  rawBody: string;
  signatureHeader: string | undefined;
  secret: string;
}

export interface ParsedWebhookEvent {
  providerEventId: string;
  eventType: string;
  providerReference: string;
  amountMinor: number;
  feeMinor: number;
  currency: string;
  status: 'succeeded' | 'failed' | 'refunded' | 'disputed' | 'cancelled';
}

export interface PaymentProviderAdapter {
  readonly providerName: string;
  readonly isSandbox: boolean;
  verifyWebhookSignature(input: VerifyWebhookInput): boolean;
  parseWebhookPayload(rawBody: string): ParsedWebhookEvent;
  calculateFeeMinor(amountMinor: number): number;
}

/**
 * Provider-neutral HMAC-SHA256 sandbox adapter.
 * Used for staging verification and automated webhook/idempotency tests
 * until commercial approval and live provider credentials are configured.
 */
export class SandboxPaymentAdapter implements PaymentProviderAdapter {
  readonly providerName = 'sandbox';
  readonly isSandbox = true;

  verifyWebhookSignature(input: VerifyWebhookInput): boolean {
    if (!input.secret || !input.signatureHeader) {
      return false;
    }
    const provided = input.signatureHeader.trim().toLowerCase();
    const expected = crypto
      .createHmac('sha256', input.secret)
      .update(input.rawBody, 'utf8')
      .digest('hex')
      .toLowerCase();

    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) {
      return false;
    }
    return crypto.timingSafeEqual(a, b);
  }

  parseWebhookPayload(rawBody: string): ParsedWebhookEvent {
    const parsed = JSON.parse(rawBody) as Record<string, unknown>;
    const eventId = String(parsed.eventId ?? parsed.id ?? '').trim();
    const eventType = String(parsed.eventType ?? parsed.event ?? '').trim();
    const data = (parsed.data ?? parsed) as Record<string, unknown>;
    const reference = String(data.reference ?? '').trim();
    const amountMinor = Math.max(0, Math.round(Number(data.amountMinor ?? data.amount ?? 0)));
    const feeMinor =
      data.feeMinor !== undefined
        ? Math.max(0, Math.round(Number(data.feeMinor)))
        : this.calculateFeeMinor(amountMinor);
    const currency = String(data.currency ?? 'NGN').toUpperCase();

    let status: ParsedWebhookEvent['status'] = 'succeeded';
    if (eventType.includes('fail')) status = 'failed';
    else if (eventType.includes('refund')) status = 'refunded';
    else if (eventType.includes('dispute')) status = 'disputed';
    else if (eventType.includes('cancel')) status = 'cancelled';

    if (!eventId || !eventType || !reference) {
      throw new Error('INVALID_WEBHOOK_PAYLOAD');
    }

    return {
      providerEventId: eventId,
      eventType,
      providerReference: reference,
      amountMinor,
      feeMinor,
      currency,
      status
    };
  }

  calculateFeeMinor(amountMinor: number): number {
    if (amountMinor <= 0) return 0;
    // Example 1.5% sandbox fee calculation for reconciliation testing only.
    return Math.round(amountMinor * 0.015);
  }
}

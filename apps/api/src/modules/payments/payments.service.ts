import * as crypto from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { AnalyticsService } from '../analytics/analytics.service';
import { SandboxPaymentAdapter, type PaymentProviderAdapter } from './payment-provider.adapter';

@Injectable()
export class PaymentsService {
  private readonly adapters = new Map<string, PaymentProviderAdapter>();

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly analyticsService: AnalyticsService
  ) {
    const sandbox = new SandboxPaymentAdapter();
    this.adapters.set(sandbox.providerName, sandbox);
  }

  getAdapter(provider: string): PaymentProviderAdapter {
    const adapter = this.adapters.get(provider.trim().toLowerCase());
    if (!adapter) {
      throw new NotFoundException({
        code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
        message: `Payment provider "${provider}" is not configured.`
      });
    }
    return adapter;
  }

  async handleWebhook(
    provider: string,
    rawBody: string,
    signatureHeader: string | undefined
  ) {
    const adapter = this.getAdapter(provider);
    const secret =
      (process.env.PAYMENT_WEBHOOK_SECRET ?? process.env.SANDBOX_PAYMENT_WEBHOOK_SECRET ?? '').trim();

    if (!secret) {
      throw new BadRequestException({
        code: 'PAYMENT_WEBHOOK_SECRET_NOT_CONFIGURED',
        message: 'Payment webhook signing secret is not configured for this environment.'
      });
    }

    const verified = adapter.verifyWebhookSignature({
      rawBody,
      signatureHeader,
      secret
    });
    if (!verified) {
      throw new UnauthorizedException({
        code: 'INVALID_WEBHOOK_SIGNATURE',
        message: 'Webhook signature verification failed.'
      });
    }

    let event;
    try {
      event = adapter.parseWebhookPayload(rawBody);
    } catch {
      throw new BadRequestException({
        code: 'INVALID_WEBHOOK_PAYLOAD',
        message: 'Webhook payload is missing required fields.'
      });
    }

    const payloadHash = crypto.createHash('sha256').update(rawBody, 'utf8').digest('hex');
    const env = this.analyticsService.getEnvironment();

    return this.databaseService.withPaymentWebhookContext(async (tx) => {
      const res = await tx.execute(sql`
        select public.process_payment_webhook_event(
          ${adapter.providerName}::text,
          ${event.providerEventId}::text,
          ${event.eventType}::text,
          ${event.providerReference}::text,
          ${env}::text,
          ${event.amountMinor}::integer,
          ${event.feeMinor}::integer,
          ${event.currency}::text,
          ${event.status}::text,
          ${adapter.isSandbox}::boolean,
          ${payloadHash}::text
        ) as outcome
      `);

      const outcome = String(
        (res.rows[0] as { outcome?: unknown } | undefined)?.outcome ?? 'processed'
      );

      return {
        status: outcome,
        provider: adapter.providerName,
        providerEventId: event.providerEventId,
        providerReference: event.providerReference
      };
    });
  }

  async getFinanceOverview(user: AuthenticatedUser) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const settingRes = await tx.execute(sql`
        select value_json from public.platform_settings
        where setting_key = 'payments.live_collection_enabled'
          and environment = ${env}
        limit 1
      `);
      const liveEnabled =
        (settingRes.rows[0] as { value_json?: boolean } | undefined)?.value_json === true;

      const txRes = await tx.execute(sql`
        select
          count(*)::int as total_count,
          count(*) filter (where is_sandbox = false and status = 'succeeded')::int as live_succeeded_count,
          count(*) filter (where is_sandbox = true)::int as sandbox_count,
          coalesce(sum(amount_minor) filter (where is_sandbox = false and status = 'succeeded'), 0)::bigint as gross_live_minor,
          coalesce(sum(fee_minor) filter (where is_sandbox = false and status = 'succeeded'), 0)::bigint as fees_live_minor,
          coalesce(sum(net_minor) filter (where is_sandbox = false and status = 'succeeded'), 0)::bigint as net_live_minor
        from public.payment_transactions
        where environment = ${env}
      `);
      const refundsRes = await tx.execute(sql`
        select
          count(*)::int as total_refunds,
          coalesce(sum(r.amount_minor) filter (where r.status = 'succeeded' and t.is_sandbox = false), 0)::bigint as refunded_live_minor
        from public.payment_refunds r
        join public.payment_transactions t on t.id = r.transaction_id
        where t.environment = ${env}
      `);
      const disputesRes = await tx.execute(sql`
        select
          count(*)::int as total_disputes,
          count(*) filter (where d.status in ('open', 'under_review'))::int as open_disputes
        from public.payment_disputes d
        join public.payment_transactions t on t.id = d.transaction_id
        where t.environment = ${env}
      `);
      const webhookRes = await tx.execute(sql`
        select count(*)::int as total_webhooks,
               count(*) filter (where processing_status = 'failed')::int as failed_webhooks
        from public.payment_webhook_events
      `);

      const row = (txRes.rows[0] ?? {}) as Record<string, unknown>;
      const refRow = (refundsRes.rows[0] ?? {}) as Record<string, unknown>;
      const disRow = (disputesRes.rows[0] ?? {}) as Record<string, unknown>;
      const whRow = (webhookRes.rows[0] ?? {}) as Record<string, unknown>;

      return {
        environment: env,
        liveCollectionEnabled: liveEnabled,
        providerStatus: {
          sandboxAdapterReady: true,
          liveProviderConfigured: Boolean(process.env.LIVE_PAYMENT_SECRET_KEY),
          webhookSecretConfigured: Boolean(
            process.env.PAYMENT_WEBHOOK_SECRET || process.env.SANDBOX_PAYMENT_WEBHOOK_SECRET
          )
        },
        summary: {
          currency: 'NGN',
          totalTransactions: Number(row.total_count ?? 0),
          liveSucceededTransactions: Number(row.live_succeeded_count ?? 0),
          sandboxTransactions: Number(row.sandbox_count ?? 0),
          grossLiveMinor: Number(row.gross_live_minor ?? 0),
          feesLiveMinor: Number(row.fees_live_minor ?? 0),
          netLiveMinor: Number(row.net_live_minor ?? 0),
          refundedLiveMinor: Number(refRow.refunded_live_minor ?? 0),
          totalRefunds: Number(refRow.total_refunds ?? 0),
          totalDisputes: Number(disRow.total_disputes ?? 0),
          openDisputes: Number(disRow.open_disputes ?? 0),
          totalWebhooks: Number(whRow.total_webhooks ?? 0),
          failedWebhooks: Number(whRow.failed_webhooks ?? 0),
          mrrMinor: liveEnabled ? 0 : null,
          arrMinor: liveEnabled ? 0 : null
        }
      };
    });
  }

  async listTransactions(user: AuthenticatedUser, limit = 50) {
    const env = this.analyticsService.getEnvironment();
    const bounded = Math.max(1, Math.min(limit, 200));
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        select
          pt.id,
          pt.user_id,
          p.full_name as student_name,
          pt.plan_code,
          pt.provider,
          pt.provider_reference,
          pt.amount_minor,
          pt.fee_minor,
          pt.net_minor,
          pt.currency,
          pt.status,
          pt.is_sandbox,
          pt.paid_at,
          pt.created_at
        from public.payment_transactions pt
        left join public.profiles p on p.id = pt.user_id
        where pt.environment = ${env}
        order by pt.created_at desc
        limit ${bounded}
      `);
      return { transactions: res.rows };
    });
  }

  async listDisputesAndRefunds(user: AuthenticatedUser) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const refunds = await tx.execute(sql`
        select r.id, r.transaction_id, t.provider_reference, r.amount_minor, r.currency, r.reason, r.status, r.created_at
        from public.payment_refunds r
        join public.payment_transactions t on t.id = r.transaction_id
        where t.environment = ${env}
        order by r.created_at desc
        limit 100
      `);
      const disputes = await tx.execute(sql`
        select d.id, d.transaction_id, t.provider_reference, d.provider_dispute_id, d.reason, d.amount_minor, d.currency, d.status, d.due_at, d.created_at
        from public.payment_disputes d
        join public.payment_transactions t on t.id = d.transaction_id
        where t.environment = ${env}
        order by d.created_at desc
        limit 100
      `);
      const webhooks = await tx.execute(sql`
        select id, provider, provider_event_id, event_type, signature_verified, processing_status, error_summary, received_at, processed_at
        from public.payment_webhook_events
        order by received_at desc
        limit 50
      `);
      return { refunds: refunds.rows, disputes: disputes.rows, webhooks: webhooks.rows };
    });
  }

  async createRefundRequest(
    user: AuthenticatedUser,
    input: { transactionId: string; amountMinor: number; reason: string },
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const txCheck = await tx.execute(sql`
        select id, amount_minor, currency, status from public.payment_transactions
        where id = ${input.transactionId}::uuid and environment = ${env}
        limit 1
      `);
      const target = txCheck.rows[0] as
        | { id: string; amount_minor: number; currency: string; status: string }
        | undefined;
      if (!target) {
        throw new NotFoundException({ code: 'TRANSACTION_NOT_FOUND', message: 'Transaction not found.' });
      }
      if (input.amountMinor <= 0 || input.amountMinor > target.amount_minor) {
        throw new BadRequestException({
          code: 'INVALID_REFUND_AMOUNT',
          message: 'Refund amount must be positive and cannot exceed transaction amount.'
        });
      }

      const inserted = await tx.execute(sql`
        insert into public.payment_refunds (transaction_id, amount_minor, currency, reason, status, initiated_by)
        values (${target.id}::uuid, ${input.amountMinor}, ${target.currency}, ${input.reason}, 'requested', ${user.id}::uuid)
        returning id, transaction_id, amount_minor, currency, reason, status, created_at
      `);

      await tx.execute(sql`
        select public.write_admin_audit_log(
          'payment_refund_requested',
          'payment_refunds',
          ${String((inserted.rows[0] as { id: string }).id)}::text,
          'admin'::text,
          ${env}::text,
          null::jsonb,
          jsonb_build_object('transactionId', ${target.id}, 'amountMinor', ${input.amountMinor})::jsonb,
          ${input.reason}::text,
          'success'::text,
          ${correlationId ?? null}::text,
          '{}'::jsonb
        )
      `);

      return inserted.rows[0];
    });
  }
}

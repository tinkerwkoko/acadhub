import { Body, Controller, Get, Headers, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { RequireAdminPermissions, RequireAdminReauth } from '../admin/admin.decorators';
import { AdminPermissionGuard } from '../admin/admin-permission.guard';
import type { AdminAuthenticatedRequest } from '../admin/admin.types';
import { PaymentsService } from './payments.service';

const createRefundSchema = z.object({
  transactionId: z.string().uuid(),
  amountMinor: z.number().int().positive(),
  reason: z.string().trim().min(5).max(500)
});

@ApiTags('Payments & Finance')
@Controller()
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('payments/webhooks/:provider')
  @ApiOperation({ summary: 'Provider-neutral idempotent payment webhook receiver (HMAC-SHA256 verified)' })
  handleWebhook(
    @Param('provider') provider: string,
    @Headers('x-acadhub-signature') signature: string | undefined,
    @Body() body: unknown
  ) {
    const rawBody = typeof body === 'string' ? body : JSON.stringify(body ?? {});
    return this.paymentsService.handleWebhook(provider, rawBody, signature);
  }

  @Get('admin/finance/overview')
  @ApiBearerAuth()
  @UseGuards(SupabaseAuthGuard, AdminPermissionGuard)
  @RequireAdminPermissions('finance.read')
  @ApiOperation({ summary: 'Verified finance KPIs, provider status, and reconciliation summary (zero fake revenue)' })
  getOverview(@Req() req: AdminAuthenticatedRequest) {
    return this.paymentsService.getFinanceOverview(req.user!);
  }

  @Get('admin/finance/transactions')
  @ApiBearerAuth()
  @UseGuards(SupabaseAuthGuard, AdminPermissionGuard)
  @RequireAdminPermissions('finance.read')
  @ApiOperation({ summary: 'List payment transactions scoped to environment' })
  listTransactions(
    @Req() req: AdminAuthenticatedRequest,
    @Query('limit') limit?: string
  ) {
    const parsedLimit = limit ? Number(limit) : 50;
    return this.paymentsService.listTransactions(
      req.user!,
      Number.isFinite(parsedLimit) ? parsedLimit : 50
    );
  }

  @Get('admin/finance/disputes-refunds')
  @ApiBearerAuth()
  @UseGuards(SupabaseAuthGuard, AdminPermissionGuard)
  @RequireAdminPermissions('finance.read')
  @ApiOperation({ summary: 'List refunds, disputes, and recent webhook processing logs' })
  listDisputesAndRefunds(@Req() req: AdminAuthenticatedRequest) {
    return this.paymentsService.listDisputesAndRefunds(req.user!);
  }

  @Post('admin/finance/refunds')
  @ApiBearerAuth()
  @UseGuards(SupabaseAuthGuard, AdminPermissionGuard)
  @RequireAdminPermissions('refunds.manage')
  @RequireAdminReauth()
  @ApiOperation({ summary: 'Request a full or partial refund (requires confirmation & audited)' })
  createRefund(
    @Req() req: AdminAuthenticatedRequest,
    @Body(new ZodValidationPipe(createRefundSchema)) body: z.infer<typeof createRefundSchema>
  ) {
    const correlationId = typeof req.id === 'string' ? req.id : null;
    return this.paymentsService.createRefundRequest(req.user!, body, correlationId);
  }
}

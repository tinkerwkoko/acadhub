import { Body, Controller, HttpException, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { DatabaseService } from '../../database/database.service';

const contactMessageSchema = z.object({
  requestId: z.string().uuid(),
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().max(254).email(),
  message: z.string().trim().min(1).max(4000)
});

function isContactRateLimit(err: unknown): boolean {
  for (let current = err, depth = 0; current instanceof Error && depth < 3; depth += 1) {
    if (current.message === 'CONTACT_RATE_LIMITED') return true;
    current = current.cause;
  }
  return false;
}

@ApiTags('Support')
@Controller('support/contact')
export class ContactController {
  constructor(private readonly databaseService: DatabaseService) {}

  @Post()
  @ApiOperation({ summary: 'Send a public contact message to the support inbox (no sign-in needed)' })
  @ApiResponse({ status: 201, description: 'Message saved. Repeating a requestId returns the same reference.' })
  async submit(
    @Body(new ZodValidationPipe(contactMessageSchema)) body: z.infer<typeof contactMessageSchema>
  ): Promise<{ reference: string }> {
    try {
      const res = await this.databaseService.withAnonymousRpcContext((tx) =>
        tx.execute(sql`
          select public.submit_contact_message(
            ${body.requestId}::uuid,
            ${body.name}::text,
            ${body.email}::text,
            ${body.message}::text
          ) as reference
        `)
      );
      return { reference: (res.rows[0] as { reference: string }).reference };
    } catch (err) {
      if (isContactRateLimit(err)) {
        throw new HttpException(
          'Too many messages have been sent in the last hour. Please try again later.',
          HttpStatus.TOO_MANY_REQUESTS
        );
      }
      throw err;
    }
  }
}

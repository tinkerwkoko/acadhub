import { BadRequestException, type PipeTransform } from '@nestjs/common';
import type { ZodType, ZodTypeDef } from 'zod';

/**
 * Shared NestJS validation pipe backed by Zod.
 * Returns structured 400 Bad Request field-level validation messages without
 * exposing internal implementation details or stack traces.
 */
export class ZodValidationPipe<TOutput> implements PipeTransform<unknown, TOutput> {
  constructor(private readonly schema: ZodType<TOutput, ZodTypeDef, unknown>) {}

  transform(value: unknown): TOutput {
    const parsed = this.schema.safeParse(value);
    if (!parsed.success) {
      const messages = parsed.error.issues.map((issue) => {
        const path = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
        return `${path}${issue.message}`;
      });

      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: messages.length > 0 ? messages : ['Validation failed.']
      });
    }

    return parsed.data;
  }
}

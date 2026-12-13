import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

interface FastifyLikeError {
  statusCode?: unknown;
  code?: unknown;
  name?: unknown;
  message?: unknown;
}

const HTTP_ERROR_LABELS: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  409: 'Conflict',
  413: 'Payload Too Large',
  415: 'Unsupported Media Type',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
  500: 'Internal Server Error'
};

const SAFE_FASTIFY_CLIENT_MESSAGES: Record<string, string> = {
  FST_ERR_CTP_INVALID_JSON_BODY: 'Invalid JSON request body.',
  FST_ERR_CTP_EMPTY_JSON_BODY: 'Request body cannot be empty for application/json.',
  FST_ERR_CTP_INVALID_MEDIA_TYPE: 'Unsupported Content-Type header.',
  FST_ERR_CTP_BODY_TOO_LARGE: 'Request body is too large.',
  FST_ERR_CTP_INVALID_CONTENT_LENGTH: 'Invalid Content-Length header.'
};

function sanitizePath(rawUrl: string | undefined): string {
  if (!rawUrl) return '/';
  const queryIndex = rawUrl.indexOf('?');
  return queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl;
}

function getErrorLabel(statusCode: number): string {
  return HTTP_ERROR_LABELS[statusCode] ?? (statusCode >= 500 ? 'Internal Server Error' : 'Error');
}

function extractSafeCode(exception: unknown): string {
  if (exception && typeof exception === 'object' && 'code' in exception) {
    const code = (exception as FastifyLikeError).code;
    if (typeof code === 'string' && /^[A-Z0-9_]{1,40}$/i.test(code)) {
      return code;
    }
  }
  return 'UNKNOWN';
}

function extractErrorName(exception: unknown): string {
  if (exception instanceof Error && exception.name) {
    return exception.name;
  }
  return 'UnknownError';
}

export function formatSanitizedFastifyError(error: unknown): {
  statusCode: number;
  error: string;
  message: string;
} {
  const candidate = error as FastifyLikeError | null | undefined;
  if (
    candidate &&
    typeof candidate === 'object' &&
    typeof candidate.statusCode === 'number' &&
    candidate.statusCode >= 400 &&
    candidate.statusCode < 500
  ) {
    const statusCode = candidate.statusCode;
    const code = typeof candidate.code === 'string' ? candidate.code : '';
    return {
      statusCode,
      error: getErrorLabel(statusCode),
      message: SAFE_FASTIFY_CLIENT_MESSAGES[code] ?? getErrorLabel(statusCode)
    };
  }

  return {
    statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
    error: 'Internal Server Error',
    message: 'Internal server error.'
  };
}

/**
 * Global NestJS/Fastify exception filter that preserves structured 4xx/HttpException
 * responses (including future validation errors) while guaranteeing that unexpected
 * 5xx/database/driver exceptions never expose SQL text, stack traces, internal file
 * paths, or credentials to HTTP clients or application logs.
 */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();

    const method = request?.method ?? 'UNKNOWN';
    const path = sanitizePath(request?.url);
    const requestId = typeof request?.id === 'string' ? request.id : 'unknown';

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const response = exception.getResponse();

      if (statusCode >= 500) {
        this.logger.error(
          `HTTP ${statusCode} on ${method} ${path} (reqId=${requestId}, error=${extractErrorName(exception)})`
        );
        void reply.status(statusCode).send({
          statusCode,
          error: getErrorLabel(statusCode),
          message: 'Internal server error.'
        });
        return;
      }

      if (typeof response === 'string') {
        void reply.status(statusCode).send({
          statusCode,
          error: getErrorLabel(statusCode),
          message: response
        });
        return;
      }

      if (response && typeof response === 'object') {
        const body = response as Record<string, unknown>;
        const message =
          typeof body.message === 'string' || Array.isArray(body.message)
            ? body.message
            : getErrorLabel(statusCode);
        const error =
          typeof body.error === 'string' ? body.error : getErrorLabel(statusCode);

        void reply.status(statusCode).send({
          statusCode,
          error,
          message
        });
        return;
      }

      void reply.status(statusCode).send({
        statusCode,
        error: getErrorLabel(statusCode),
        message: getErrorLabel(statusCode)
      });
      return;
    }

    // Handle Fastify native 4xx errors (e.g. malformed JSON body, unsupported media type, body too large)
    const fastifyErr = exception as FastifyLikeError | null;
    if (
      fastifyErr &&
      typeof fastifyErr === 'object' &&
      typeof fastifyErr.statusCode === 'number' &&
      fastifyErr.statusCode >= 400 &&
      fastifyErr.statusCode < 500
    ) {
      const statusCode = fastifyErr.statusCode;
      const code = typeof fastifyErr.code === 'string' ? fastifyErr.code : '';
      const message =
        SAFE_FASTIFY_CLIENT_MESSAGES[code] ?? getErrorLabel(statusCode);

      void reply.status(statusCode).send({
        statusCode,
        error: getErrorLabel(statusCode),
        message
      });
      return;
    }

    // All unexpected errors (PostgreSQL/Drizzle failures, network errors, runtime bugs):
    // Log minimal safe diagnostics (never SQL, parameters, stack traces, or secrets).
    const safeCode = extractSafeCode(exception);
    const errorName = extractErrorName(exception);
    this.logger.error(
      `Unhandled exception on ${method} ${path} (reqId=${requestId}, name=${errorName}, code=${safeCode})`
    );

    void reply.status(HttpStatus.INTERNAL_SERVER_ERROR).send({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'Internal server error.'
    });
  }
}

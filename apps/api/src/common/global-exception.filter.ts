import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  API_ERROR_CODES,
  classifyDatabaseFailure,
  defaultCodeForHttpStatus,
  isValidApiErrorCode,
  type ApiErrorCode,
  type StandardApiErrorResponse
} from './api-errors';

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
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
  504: 'Gateway Timeout'
};

const SAFE_FASTIFY_CLIENT_ERRORS: Record<string, { message: string; code: ApiErrorCode }> = {
  FST_ERR_CTP_INVALID_JSON_BODY: {
    message: 'Invalid JSON request body.',
    code: API_ERROR_CODES.INVALID_JSON_BODY
  },
  FST_ERR_CTP_EMPTY_JSON_BODY: {
    message: 'Request body cannot be empty for application/json.',
    code: API_ERROR_CODES.INVALID_JSON_BODY
  },
  FST_ERR_CTP_INVALID_MEDIA_TYPE: {
    message: 'Unsupported Content-Type header.',
    code: API_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE
  },
  FST_ERR_CTP_BODY_TOO_LARGE: {
    message: 'Request body is too large.',
    code: API_ERROR_CODES.PAYLOAD_TOO_LARGE
  },
  FST_ERR_CTP_INVALID_CONTENT_LENGTH: {
    message: 'Invalid Content-Length header.',
    code: API_ERROR_CODES.BAD_REQUEST
  }
};

const SAFE_CONTROLLED_5XX_CODES = new Set<ApiErrorCode>([
  API_ERROR_CODES.AUTH_PROVIDER_UNAVAILABLE,
  API_ERROR_CODES.DATABASE_UNAVAILABLE,
  API_ERROR_CODES.DATABASE_TIMEOUT,
  API_ERROR_CODES.SERVICE_UNAVAILABLE,
  API_ERROR_CODES.GATEWAY_TIMEOUT
]);

export function sanitizeRequestPath(rawUrl: string | undefined): string {
  if (!rawUrl) return '/';
  const queryIndex = rawUrl.indexOf('?');
  return queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl;
}

function getErrorLabel(statusCode: number): string {
  return HTTP_ERROR_LABELS[statusCode] ?? (statusCode >= 500 ? 'Internal Server Error' : 'Error');
}

function extractSafeCode(exception: unknown): string {
  let current: unknown = exception;
  let depth = 0;
  while (current && depth < 3) {
    if (typeof current === 'object' && 'code' in current) {
      const code = (current as FastifyLikeError).code;
      if (typeof code === 'string' && /^[A-Z0-9_]{1,40}$/i.test(code)) {
        return code;
      }
    }
    if (typeof current === 'object' && 'cause' in current) {
      current = (current as { cause?: unknown }).cause;
    } else {
      break;
    }
    depth += 1;
  }
  return 'UNKNOWN';
}

function extractErrorName(exception: unknown): string {
  if (exception instanceof Error && exception.name) {
    return exception.name;
  }
  return 'UnknownError';
}

function sendIfUnsent(
  reply: FastifyReply | undefined,
  statusCode: number,
  body: StandardApiErrorResponse
): void {
  if (!reply || reply.sent) {
    return;
  }
  if (typeof reply.header === 'function') {
    reply.header('X-Request-Id', body.requestId);
  }
  void reply.status(statusCode).send(body);
}

/**
 * Global NestJS/Fastify exception filter that standardizes error payloads with
 * stable machine-readable `code` and correlation `requestId` fields while
 * guaranteeing that unexpected 5xx/database/driver exceptions never expose SQL
 * text, stack traces, internal file paths, query parameters, or credentials.
 */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();

    const method = request?.method ?? 'UNKNOWN';
    const path = sanitizeRequestPath(request?.url);
    const requestId = typeof request?.id === 'string' && request.id.trim() ? request.id : 'unknown';

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const response = exception.getResponse();

      if (statusCode >= 500) {
        const bodyObj =
          response && typeof response === 'object'
            ? (response as Record<string, unknown>)
            : undefined;
        const explicitCode = isValidApiErrorCode(bodyObj?.code) ? bodyObj.code : undefined;

        // Preserve deliberate, safe 503/504 dependency-unavailability messages while
        // scrubbing all generic 500 InternalServerError exceptions.
        const isSafeDependency5xx =
          (statusCode === HttpStatus.SERVICE_UNAVAILABLE ||
            statusCode === HttpStatus.GATEWAY_TIMEOUT) &&
          explicitCode !== undefined &&
          SAFE_CONTROLLED_5XX_CODES.has(explicitCode);

        const resolvedCode = explicitCode ?? defaultCodeForHttpStatus(statusCode);
        const safeMessage =
          isSafeDependency5xx && typeof bodyObj?.message === 'string'
            ? bodyObj.message
            : statusCode === HttpStatus.SERVICE_UNAVAILABLE
              ? 'Service is temporarily unavailable. Please try again shortly.'
              : statusCode === HttpStatus.GATEWAY_TIMEOUT
                ? 'The request timed out. Please try again.'
                : 'Internal server error.';

        this.logger.error(
          `HTTP ${statusCode} on ${method} ${path} (reqId=${requestId}, errorCode=${resolvedCode}, error=${extractErrorName(exception)})`
        );

        sendIfUnsent(reply, statusCode, {
          statusCode,
          error: getErrorLabel(statusCode),
          code: resolvedCode,
          message: safeMessage,
          requestId
        });
        return;
      }

      if (typeof response === 'string') {
        sendIfUnsent(reply, statusCode, {
          statusCode,
          error: getErrorLabel(statusCode),
          code: defaultCodeForHttpStatus(statusCode),
          message: response,
          requestId
        });
        return;
      }

      if (response && typeof response === 'object') {
        const body = response as Record<string, unknown>;
        const message =
          typeof body.message === 'string' || Array.isArray(body.message)
            ? (body.message as string | string[])
            : getErrorLabel(statusCode);
        const error =
          typeof body.error === 'string' ? body.error : getErrorLabel(statusCode);
        const code = isValidApiErrorCode(body.code)
          ? body.code
          : defaultCodeForHttpStatus(statusCode, Array.isArray(body.message));

        sendIfUnsent(reply, statusCode, {
          statusCode,
          error,
          code,
          message,
          requestId
        });
        return;
      }

      sendIfUnsent(reply, statusCode, {
        statusCode,
        error: getErrorLabel(statusCode),
        code: defaultCodeForHttpStatus(statusCode),
        message: getErrorLabel(statusCode),
        requestId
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
      const rawCode = typeof fastifyErr.code === 'string' ? fastifyErr.code : '';
      const mapped = SAFE_FASTIFY_CLIENT_ERRORS[rawCode];

      sendIfUnsent(reply, statusCode, {
        statusCode,
        error: getErrorLabel(statusCode),
        code: mapped?.code ?? defaultCodeForHttpStatus(statusCode),
        message: mapped?.message ?? getErrorLabel(statusCode),
        requestId
      });
      return;
    }

    // Classify transient PostgreSQL / pool / network failures into safe 503 or 504
    const safeCode = extractSafeCode(exception);
    const errorName = extractErrorName(exception);
    const dbFailure = classifyDatabaseFailure(exception);
    if (dbFailure) {
      this.logger.error(
        `Database failure on ${method} ${path} (reqId=${requestId}, status=${dbFailure.statusCode}, errorCode=${dbFailure.code}, name=${errorName}, code=${safeCode})`
      );
      sendIfUnsent(reply, dbFailure.statusCode, {
        statusCode: dbFailure.statusCode,
        error: dbFailure.error,
        code: dbFailure.code,
        message: dbFailure.message,
        requestId
      });
      return;
    }

    // All other unexpected errors: log minimal safe diagnostics (never SQL, parameters, stack traces, or secrets).
    this.logger.error(
      `Unhandled exception on ${method} ${path} (reqId=${requestId}, errorCode=${API_ERROR_CODES.INTERNAL_ERROR}, name=${errorName}, code=${safeCode})`
    );

    sendIfUnsent(reply, HttpStatus.INTERNAL_SERVER_ERROR, {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      code: API_ERROR_CODES.INTERNAL_ERROR,
      message: 'Internal server error.',
      requestId
    });
  }
}

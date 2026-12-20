import { HttpStatus } from '@nestjs/common';

export const API_ERROR_CODES = {
  BAD_REQUEST: 'BAD_REQUEST',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_JSON_BODY: 'INVALID_JSON_BODY',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  UNSUPPORTED_MEDIA_TYPE: 'UNSUPPORTED_MEDIA_TYPE',
  AUTH_MISSING_TOKEN: 'AUTH_MISSING_TOKEN',
  AUTH_INVALID_HEADER: 'AUTH_INVALID_HEADER',
  AUTH_TOKEN_EXPIRED: 'AUTH_TOKEN_EXPIRED',
  AUTH_INVALID_TOKEN: 'AUTH_INVALID_TOKEN',
  AUTH_UNAUTHORIZED: 'AUTH_UNAUTHORIZED',
  AUTH_FORBIDDEN: 'AUTH_FORBIDDEN',
  AUTH_PROVIDER_UNAVAILABLE: 'AUTH_PROVIDER_UNAVAILABLE',
  RESOURCE_NOT_FOUND: 'RESOURCE_NOT_FOUND',
  METHOD_NOT_ALLOWED: 'METHOD_NOT_ALLOWED',
  RESOURCE_CONFLICT: 'RESOURCE_CONFLICT',
  UNPROCESSABLE_ENTITY: 'UNPROCESSABLE_ENTITY',
  RATE_LIMITED: 'RATE_LIMITED',
  DATABASE_UNAVAILABLE: 'DATABASE_UNAVAILABLE',
  DATABASE_TIMEOUT: 'DATABASE_TIMEOUT',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  GATEWAY_TIMEOUT: 'GATEWAY_TIMEOUT',
  INTERNAL_ERROR: 'INTERNAL_ERROR'
} as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES];

export interface StandardApiErrorResponse {
  statusCode: number;
  error: string;
  code: ApiErrorCode;
  message: string | string[];
  requestId: string;
  retryAfterSeconds?: number;
}

const PG_TIMEOUT_CODES = new Set(['57014']);

const PG_UNAVAILABLE_CODES = new Set([
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '08007',
  '08P01',
  '53300', // too_many_connections
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now
  'ECONNREFUSED',
  'ECONNRESET',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH'
]);

const DB_TIMEOUT_MESSAGE_PATTERNS = [
  /query read timeout/i,
  /statement timeout/i,
  /canceling statement due to statement timeout/i,
  /database readiness probe timed out/i
];

const DB_UNAVAILABLE_MESSAGE_PATTERNS = [
  /timeout exceeded when trying to connect/i,
  /connection terminated unexpectedly/i,
  /connection ended unexpectedly/i,
  /cannot use a pool after calling end/i,
  /sorry, too many clients already/i,
  /remaining connection slots are reserved/i,
  /the database system is starting up/i,
  /the database system is shutting down/i,
  /getaddrinfo\s+(enotfound|eai_again)/i,
  /connect\s+(econnrefused|etimedout|ehostunreach|enetunreach)/i
];

function extractCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string') {
      return code.trim();
    }
  }
  return '';
}

function extractMessage(err: unknown): string {
  if (err instanceof Error && typeof err.message === 'string') {
    return err.message;
  }
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string') {
      return msg;
    }
  }
  return '';
}

function getCauseChain(err: unknown, maxDepth = 3): unknown[] {
  const chain: unknown[] = [];
  let current: unknown = err;
  let depth = 0;
  while (current && depth < maxDepth) {
    chain.push(current);
    if (typeof current === 'object' && 'cause' in current) {
      current = (current as { cause?: unknown }).cause;
    } else {
      break;
    }
    depth += 1;
  }
  return chain;
}

export interface ClassifiedInfraError {
  statusCode: number;
  error: string;
  code: ApiErrorCode;
  message: string;
}

/**
 * Classifies transient database / pool / network failures into safe 503 or 504
 * responses so callers and monitoring can distinguish dependency outages and
 * timeouts from application bugs (500).
 */
export function classifyDatabaseFailure(err: unknown): ClassifiedInfraError | null {
  for (const item of getCauseChain(err)) {
    const code = extractCode(item).toUpperCase();
    const msg = extractMessage(item);

    if (PG_TIMEOUT_CODES.has(code) || DB_TIMEOUT_MESSAGE_PATTERNS.some((p) => p.test(msg))) {
      return {
        statusCode: HttpStatus.GATEWAY_TIMEOUT,
        error: 'Gateway Timeout',
        code: API_ERROR_CODES.DATABASE_TIMEOUT,
        message: 'The request timed out while waiting for the database. Please try again.'
      };
    }

    if (
      PG_UNAVAILABLE_CODES.has(code) ||
      DB_UNAVAILABLE_MESSAGE_PATTERNS.some((p) => p.test(msg))
    ) {
      return {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        error: 'Service Unavailable',
        code: API_ERROR_CODES.DATABASE_UNAVAILABLE,
        message: 'Database service is temporarily unavailable. Please try again shortly.'
      };
    }
  }

  return null;
}

/**
 * Returns true when a database error indicates a broken socket or timed-out
 * connection that must be destroyed via `client.release(err)` instead of being
 * returned to the pg Pool.
 */
export function isFatalConnectionError(err: unknown): boolean {
  return classifyDatabaseFailure(err) !== null;
}

export function defaultCodeForHttpStatus(statusCode: number, isValidationArray = false): ApiErrorCode {
  switch (statusCode) {
    case HttpStatus.BAD_REQUEST:
      return isValidationArray ? API_ERROR_CODES.VALIDATION_ERROR : API_ERROR_CODES.BAD_REQUEST;
    case HttpStatus.UNAUTHORIZED:
      return API_ERROR_CODES.AUTH_UNAUTHORIZED;
    case HttpStatus.FORBIDDEN:
      return API_ERROR_CODES.AUTH_FORBIDDEN;
    case HttpStatus.NOT_FOUND:
      return API_ERROR_CODES.RESOURCE_NOT_FOUND;
    case HttpStatus.METHOD_NOT_ALLOWED:
      return API_ERROR_CODES.METHOD_NOT_ALLOWED;
    case HttpStatus.CONFLICT:
      return API_ERROR_CODES.RESOURCE_CONFLICT;
    case HttpStatus.PAYLOAD_TOO_LARGE:
      return API_ERROR_CODES.PAYLOAD_TOO_LARGE;
    case HttpStatus.UNSUPPORTED_MEDIA_TYPE:
      return API_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE;
    case HttpStatus.UNPROCESSABLE_ENTITY:
      return API_ERROR_CODES.UNPROCESSABLE_ENTITY;
    case HttpStatus.TOO_MANY_REQUESTS:
      return API_ERROR_CODES.RATE_LIMITED;
    case HttpStatus.SERVICE_UNAVAILABLE:
      return API_ERROR_CODES.SERVICE_UNAVAILABLE;
    case HttpStatus.GATEWAY_TIMEOUT:
      return API_ERROR_CODES.GATEWAY_TIMEOUT;
    default:
      return statusCode >= 500 ? API_ERROR_CODES.INTERNAL_ERROR : API_ERROR_CODES.BAD_REQUEST;
  }
}

export function isValidApiErrorCode(value: unknown): value is ApiErrorCode {
  return (
    typeof value === 'string' &&
    (Object.values(API_ERROR_CODES) as string[]).includes(value)
  );
}

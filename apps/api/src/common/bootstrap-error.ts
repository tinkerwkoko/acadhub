/**
 * Formats an API startup error safely for stderr logging by stripping any
 * embedded database or HTTP(S) URLs that could contain credentials or tokens.
 */
export function formatSafeBootstrapError(err: unknown): string {
  const raw = err instanceof Error && err.message.trim().length > 0 ? err.message : 'Unknown startup error';
  return raw.replace(/(postgres(?:ql)?|https?):\/\/[^\s]+/gi, '$1://[REDACTED]');
}

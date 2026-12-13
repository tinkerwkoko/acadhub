// Shared strict CORS allowlist for Supabase Edge Functions (never wildcard '*')

const ALLOWED_ORIGINS = new Set<string>([
  'https://acadhub.study',
  'https://admin.acadhub.study',
  'https://staging.acadhub.study',
  'http://localhost:5173',
  'http://localhost:5174'
]);

export function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allowedOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://acadhub.study';
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin'
  };
}

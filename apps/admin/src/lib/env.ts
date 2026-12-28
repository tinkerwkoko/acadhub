/**
 * Validated public browser configuration for AcadHub Admin (Next.js App Router).
 * Never place private server secrets in NEXT_PUBLIC_* variables.
 */
export interface AdminPublicEnv {
  apiBaseUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  appEnv: string;
}

export function getAdminPublicEnv(): AdminPublicEnv {
  return {
    apiBaseUrl: (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').trim().replace(/\/+$/, ''),
    supabaseUrl: (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim(),
    supabaseAnonKey: (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '').trim(),
    appEnv: (process.env.NEXT_PUBLIC_APP_ENV ?? 'staging').trim()
  };
}

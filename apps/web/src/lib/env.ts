/**
 * Validated public browser configuration for AcadHub Student App (Next.js App Router).
 * Never place private server secrets in NEXT_PUBLIC_* variables.
 */
export interface WebPublicEnv {
  apiBaseUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  googleClientId: string;
}

export function getWebPublicEnv(): WebPublicEnv {
  return {
    apiBaseUrl: (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').trim().replace(/\/+$/, ''),
    supabaseUrl: (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim(),
    supabaseAnonKey: (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '').trim(),
    googleClientId: (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '').trim()
  };
}

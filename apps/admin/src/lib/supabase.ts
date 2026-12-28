import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getAdminPublicEnv } from './env';

const { supabaseUrl, supabaseAnonKey } = getAdminPublicEnv();

export const isAdminSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const adminSupabase: SupabaseClient | null = isAdminSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: 'acadhub_admin_auth_v1'
      }
    })
  : null;

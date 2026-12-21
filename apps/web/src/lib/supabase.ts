import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;

export async function invokeAiGenerate(payload: {
  topicId: string;
  mode: 'note' | 'quiz';
  forceRefresh?: boolean;
}) {
  if (!supabase) {
    throw new Error('Supabase client is not configured yet.');
  }
  const { data, error } = await supabase.functions.invoke('ai-generate', { body: payload });
  if (error) throw error;
  return data;
}

export async function invokeMatchPartners() {
  if (!supabase) {
    throw new Error('Supabase client is not configured yet.');
  }
  const { data, error } = await supabase.functions.invoke('match-partners', { body: {} });
  if (error) throw error;
  return data;
}

export async function invokeMediaSign(payload: {
  kind: 'material' | 'voice_note';
  resourceId: string;
}): Promise<{ url: string; expiresAt: string }> {
  if (!supabase) {
    throw new Error('Supabase client is not configured yet.');
  }
  const { data, error } = await supabase.functions.invoke('media-sign', { body: payload });
  if (error) throw error;
  return data as { url: string; expiresAt: string };
}

export async function invokeDeleteAccount(): Promise<{ deleted: boolean }> {
  if (!supabase) {
    throw new Error('Supabase client is not configured yet.');
  }
  const { data, error } = await supabase.functions.invoke('delete-account', { body: {} });
  if (error) throw error;
  return data as { deleted: boolean };
}

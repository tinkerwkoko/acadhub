// Supabase Edge Function: delete-account
// Self-serve NDPA permanent account deletion: removes private pod files from R2, then deletes
// the auth user and cascades all user data.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { buildCorsHeaders } from '../_shared/cors.ts';
import { removePodFilesForAccount, type PodFileStore } from '../_shared/podFileCleanup.ts';

const FILE_BATCH_SIZE = 100;

Deno.serve(async (req) => {
  const CORS_HEADERS = buildCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return Response.json({ error: 'Missing Authorization header' }, { status: 401, headers: CORS_HEADERS });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } }
    });
    const {
      data: { user },
      error: authErr
    } = await userClient.auth.getUser();

    if (authErr || !user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401, headers: CORS_HEADERS });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);

    // No default base URL: signing against the wrong environment could report files as deleted
    // while the real objects remain.
    const mediaBaseUrl = (Deno.env.get('ACADHUB_MEDIA_BASE_URL') ?? '').trim();
    const signingSecret = (Deno.env.get('R2_MEDIA_SIGNING_SECRET') ?? '').trim();

    const listFiles = async (column: 'uploaded_by' | 'course_pods.created_by') => {
      const { data, error } = await admin
        .from('pod_shared_files')
        .select('id, storage_object_key, course_pods!inner(created_by)')
        .eq(column, user.id)
        .limit(FILE_BATCH_SIZE);
      if (error) throw error;
      return (data ?? []).map((row: { id: string; storage_object_key: string }) => ({
        id: row.id,
        storageObjectKey: row.storage_object_key
      }));
    };

    const store: PodFileStore = {
      async listRemaining() {
        const uploaded = await listFiles('uploaded_by');
        return uploaded.length > 0 ? uploaded : listFiles('course_pods.created_by');
      },
      async deleteRecords(ids) {
        const { error } = await admin.from('pod_shared_files').delete().in('id', ids);
        if (error) throw error;
      }
    };

    try {
      await removePodFilesForAccount(
        store,
        mediaBaseUrl && signingSecret ? { baseUrl: mediaBaseUrl, signingSecret } : null
      );
    } catch (err) {
      console.error('delete-account file cleanup error:', err);
      return Response.json(
        { error: 'Your files could not be removed, so your account was not deleted. Please try again.' },
        { status: 503, headers: CORS_HEADERS }
      );
    }

    const { error: deleteErr } = await admin.auth.admin.deleteUser(user.id);
    if (deleteErr) {
      return Response.json({ error: deleteErr.message }, { status: 500, headers: CORS_HEADERS });
    }

    return Response.json({ deleted: true }, { headers: CORS_HEADERS });
  } catch (err) {
    console.error('delete-account error:', err);
    return Response.json({ error: 'Internal server error' }, { status: 500, headers: CORS_HEADERS });
  }
});

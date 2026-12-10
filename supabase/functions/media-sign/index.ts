// Supabase Edge Function: media-sign
// Issues short-lived HMAC-SHA256 URLs for Cloudflare Worker /api/media/* R2 streaming.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};

async function signMediaPath(secret: string, objectKey: string, expUnix: number): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(`${objectKey}:${expUnix}`));
  return Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req) => {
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
    const signingSecret = Deno.env.get('R2_MEDIA_SIGNING_SECRET') ?? '';
    const mediaBaseUrl = Deno.env.get('ACADHUB_MEDIA_BASE_URL') ?? 'https://acadhub.study';

    if (!signingSecret) {
      return Response.json({ error: 'Signing secret not configured' }, { status: 500, headers: CORS_HEADERS });
    }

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

    const body = (await req.json()) as { kind?: 'material' | 'voice_note'; resourceId?: string };
    if (!body.kind || !body.resourceId) {
      return Response.json({ error: 'kind and resourceId are required' }, { status: 400, headers: CORS_HEADERS });
    }

    let objectKey: string | null = null;

    if (body.kind === 'material') {
      // RLS ensures user can only read verified materials they have access to
      const { data, error } = await userClient
        .from('course_materials')
        .select('r2_object_key')
        .eq('id', body.resourceId)
        .single();
      if (error || !data?.r2_object_key) {
        return Response.json({ error: 'Material not found or access denied' }, { status: 404, headers: CORS_HEADERS });
      }
      objectKey = data.r2_object_key;
    } else if (body.kind === 'voice_note') {
      // RLS on chat_messages ensures caller is a member of the pod or 1-to-1 thread
      const { data, error } = await userClient
        .from('chat_messages')
        .select('voice_note_r2_key')
        .eq('id', body.resourceId)
        .single();
      if (error || !data?.voice_note_r2_key) {
        return Response.json({ error: 'Voice note not found or access denied' }, { status: 404, headers: CORS_HEADERS });
      }
      objectKey = data.voice_note_r2_key;
    }

    if (!objectKey) {
      return Response.json({ error: 'Unsupported media kind' }, { status: 400, headers: CORS_HEADERS });
    }

    const ttlSeconds = 300; // 5-minute signed streaming link
    const expUnix = Math.floor(Date.now() / 1000) + ttlSeconds;
    const token = await signMediaPath(signingSecret, objectKey, expUnix);
    const signedUrl = `${mediaBaseUrl.replace(/\/$/, '')}/api/media/${encodeURIComponent(objectKey)}?exp=${expUnix}&token=${token}`;

    return Response.json(
      {
        url: signedUrl,
        expiresAt: new Date(expUnix * 1000).toISOString()
      },
      { headers: CORS_HEADERS }
    );
  } catch (err) {
    console.error('media-sign error:', err);
    return Response.json({ error: 'Internal server error' }, { status: 500, headers: CORS_HEADERS });
  }
});

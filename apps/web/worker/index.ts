// Cloudflare Worker Edge API for private R2 streaming (Watermarked PDFs & Voice Notes)
// Runs ahead of Workers Static Assets exclusively for /api/* routes.

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  MEDIA_BUCKET: {
    get(key: string): Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string } } | null>;
    put(
      key: string,
      value: ReadableStream | ArrayBuffer,
      options?: { httpMetadata?: { contentType?: string } }
    ): Promise<void>;
  };
  R2_MEDIA_SIGNING_SECRET?: string;
}

async function verifyMediaToken(secret: string, objectKey: string, exp: number, tokenHex: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(`${objectKey}:${exp}`));
  const expectedHex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  if (expectedHex.length !== tokenHex.length) return false;
  let diff = 0;
  for (let i = 0; i < expectedHex.length; i++) {
    diff |= expectedHex.charCodeAt(i) ^ tokenHex.charCodeAt(i);
  }
  return diff === 0;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Canonical host redirect: www.acadhub.study -> acadhub.study (301 permanent)
    if (url.hostname === 'www.acadhub.study') {
      url.hostname = 'acadhub.study';
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }

    if (url.pathname === '/api/health') {
      console.log(JSON.stringify({ level: 'info', event: 'health_check', path: url.pathname }));
      return Response.json({ ok: true, service: 'acadhub-edge', timestamp: new Date().toISOString() });
    }

    if (url.pathname.startsWith('/api/media/')) {
      const objectKey = decodeURIComponent(url.pathname.replace('/api/media/', ''));
      const token = url.searchParams.get('token');
      const exp = Number(url.searchParams.get('exp') ?? '0');

      if (!token || !exp || Date.now() > exp * 1000) {
        console.log(JSON.stringify({ level: 'warn', event: 'media_token_expired', objectKey }));
        return Response.json({ error: 'Signed link expired or missing' }, { status: 403 });
      }

      if (!env.R2_MEDIA_SIGNING_SECRET) {
        console.log(JSON.stringify({ level: 'error', event: 'media_secret_missing' }));
        return Response.json({ error: 'Media signing secret not configured' }, { status: 500 });
      }

      const valid = await verifyMediaToken(env.R2_MEDIA_SIGNING_SECRET, objectKey, exp, token);
      if (!valid) {
        console.log(JSON.stringify({ level: 'warn', event: 'media_token_invalid', objectKey }));
        return Response.json({ error: 'Invalid media signature' }, { status: 403 });
      }

      const object = await env.MEDIA_BUCKET.get(objectKey);
      if (!object) {
        return Response.json({ error: 'File not found' }, { status: 404 });
      }

      return new Response(object.body, {
        headers: {
          'Content-Type': object.httpMetadata?.contentType ?? 'application/octet-stream',
          'Cache-Control': 'private, max-age=300',
          'X-Content-Type-Options': 'nosniff'
        }
      });
    }

    return env.ASSETS.fetch(request);
  }
};

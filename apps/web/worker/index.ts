// Cloudflare Worker Edge API for private R2 streaming & authenticated pod file storage.
// Runs ahead of Workers Static Assets exclusively for /api/* routes.

const MAX_POD_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MiB
const ALLOWED_POD_CONTENT_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain'
]);

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  MEDIA_BUCKET: {
    get(key: string): Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string } } | null>;
    put(
      key: string,
      value: ReadableStream | ArrayBuffer,
      options?: { httpMetadata?: { contentType?: string } }
    ): Promise<void>;
    delete(key: string): Promise<void>;
  };
  R2_MEDIA_SIGNING_SECRET?: string;
}

async function computeHmacHex(secret: string, payload: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function verifyMediaToken(
  secret: string,
  payload: string,
  tokenHex: string
): Promise<boolean> {
  const expectedHex = await computeHmacHex(secret, payload);
  return timingSafeEqualHex(expectedHex, tokenHex);
}

function isSafePodObjectKey(objectKey: string): boolean {
  return /^pods\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|png|jpg|webp|txt)$/i.test(objectKey);
}

function sanitizeAttachmentFilename(raw: string | null): string {
  const clean = (raw ?? 'file')
    .replace(/[\r\n"\\/:*?<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  return clean || 'file';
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
      const token = url.searchParams.get('token') ?? '';
      const exp = Number(url.searchParams.get('exp') ?? '0');

      if (!objectKey || objectKey.includes('..') || !token || !exp || Date.now() > exp * 1000) {
        console.log(JSON.stringify({ level: 'warn', event: 'media_token_expired', method: request.method }));
        return Response.json({ error: 'Signed link expired or missing' }, { status: 403 });
      }

      if (!env.R2_MEDIA_SIGNING_SECRET) {
        console.log(JSON.stringify({ level: 'error', event: 'media_secret_missing' }));
        return Response.json({ error: 'Media signing secret not configured' }, { status: 503 });
      }

      // Server-authenticated private pod file upload (strictly scoped to `pods/` prefix)
      if (request.method === 'PUT') {
        if (!isSafePodObjectKey(objectKey)) {
          return Response.json({ error: 'Invalid pod object key' }, { status: 400 });
        }
        const valid = await verifyMediaToken(
          env.R2_MEDIA_SIGNING_SECRET,
          `PUT:${objectKey}:${exp}`,
          token
        );
        if (!valid) {
          return Response.json({ error: 'Invalid media upload signature' }, { status: 403 });
        }

        const contentType = ((request.headers.get('content-type') ?? '').split(';')[0] ?? '')
          .trim()
          .toLowerCase();
        if (!ALLOWED_POD_CONTENT_TYPES.has(contentType)) {
          return Response.json({ error: 'Unsupported media content type' }, { status: 415 });
        }

        const bodyBuf = await request.arrayBuffer();
        if (bodyBuf.byteLength === 0 || bodyBuf.byteLength > MAX_POD_UPLOAD_BYTES) {
          return Response.json({ error: 'File size exceeds allowed limit' }, { status: 413 });
        }

        await env.MEDIA_BUCKET.put(objectKey, bodyBuf, {
          httpMetadata: { contentType }
        });
        return Response.json({ ok: true, sizeBytes: bodyBuf.byteLength }, { status: 201 });
      }

      // Server-authenticated private pod file cleanup
      if (request.method === 'DELETE') {
        if (!isSafePodObjectKey(objectKey)) {
          return Response.json({ error: 'Invalid pod object key' }, { status: 400 });
        }
        const valid = await verifyMediaToken(
          env.R2_MEDIA_SIGNING_SECRET,
          `DELETE:${objectKey}:${exp}`,
          token
        );
        if (!valid) {
          return Response.json({ error: 'Invalid media delete signature' }, { status: 403 });
        }
        await env.MEDIA_BUCKET.delete(objectKey);
        return Response.json({ ok: true, deleted: true });
      }

      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return Response.json({ error: 'Method not allowed' }, { status: 405 });
      }

      const valid = await verifyMediaToken(
        env.R2_MEDIA_SIGNING_SECRET,
        `${objectKey}:${exp}`,
        token
      );
      if (!valid) {
        console.log(JSON.stringify({ level: 'warn', event: 'media_token_invalid' }));
        return Response.json({ error: 'Invalid media signature' }, { status: 403 });
      }

      const object = await env.MEDIA_BUCKET.get(objectKey);
      if (!object) {
        return Response.json({ error: 'File not found' }, { status: 404 });
      }

      const headers = new Headers({
        'Content-Type': object.httpMetadata?.contentType ?? 'application/octet-stream',
        'Cache-Control': objectKey.startsWith('pods/') ? 'private, no-store' : 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox"
      });

      if (url.searchParams.get('download') === '1') {
        const filename = sanitizeAttachmentFilename(url.searchParams.get('filename'));
        headers.set('Content-Disposition', `attachment; filename="${filename}"`);
      }

      return new Response(request.method === 'HEAD' ? null : object.body, { headers });
    }

    return env.ASSETS.fetch(request);
  }
};

import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import worker from './index';

const TEST_SECRET = 'w'.repeat(48);
const SAMPLE_BYTES = new TextEncoder().encode('%PDF-1.7\nhello-world');

function sign(payload: string, secret = TEST_SECRET): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

function createFakeEnv(secret?: string) {
  return {
    ASSETS: {
      fetch: async () => new Response('static-asset', { status: 200 })
    },
    MEDIA_BUCKET: {
      get: async (
        key: string,
        options?: { range?: Headers | { offset?: number; length?: number; suffix?: number } }
      ) => {
        if (key !== 'courses/csc-301/staging-sample-study-guide.pdf') return null;
        const rangeHdr = options?.range instanceof Headers ? options.range.get('range') : null;
        if (rangeHdr === 'bytes=0-4') {
          const slice = SAMPLE_BYTES.slice(0, 5);
          return {
            body: new ReadableStream({
              start(controller) {
                controller.enqueue(slice);
                controller.close();
              }
            }),
            size: SAMPLE_BYTES.byteLength,
            range: { offset: 0, length: 5 },
            httpMetadata: { contentType: 'application/pdf' }
          };
        }
        return {
          body: new ReadableStream({
            start(controller) {
              controller.enqueue(SAMPLE_BYTES);
              controller.close();
            }
          }),
          size: SAMPLE_BYTES.byteLength,
          httpMetadata: { contentType: 'application/pdf' }
        };
      },
      put: async () => undefined,
      delete: async () => undefined
    },
    ...(secret ? { R2_MEDIA_SIGNING_SECRET: secret } : {})
  };
}

describe('Cloudflare Worker /api/media/* Security & Range Streaming', () => {
  const key = 'courses/csc-301/staging-sample-study-guide.pdf';
  const encodedKey = encodeURIComponent(key);

  it('rejects direct R2 media URL access without token, with invalid signature, or with expired exp', async () => {
    const env = createFakeEnv(TEST_SECRET);

    const noToken = await worker.fetch(
      new Request(`https://staging.acadhub.study/api/media/${encodedKey}`),
      env
    );
    expect(noToken.status).toBe(403);

    const futureExp = Math.floor(Date.now() / 1000) + 120;
    const wrongSig = await worker.fetch(
      new Request(
        `https://staging.acadhub.study/api/media/${encodedKey}?exp=${futureExp}&token=${'0'.repeat(64)}`
      ),
      env
    );
    expect(wrongSig.status).toBe(403);

    const pastExp = Math.floor(Date.now() / 1000) - 30;
    const expiredSig = sign(`${key}:${pastExp}`);
    const expired = await worker.fetch(
      new Request(
        `https://staging.acadhub.study/api/media/${encodedKey}?exp=${pastExp}&token=${expiredSig}`
      ),
      env
    );
    expect(expired.status).toBe(403);

    // Fails closed with 503 if signing secret is unconfigured
    const missingSecret = await worker.fetch(
      new Request(
        `https://staging.acadhub.study/api/media/${encodedKey}?exp=${futureExp}&token=${sign(`${key}:${futureExp}`)}`
      ),
      createFakeEnv(undefined)
    );
    expect(missingSecret.status).toBe(503);
  });

  it('serves authenticated inline full and 206 Range responses with private no-store headers and blocks PUT outside pods/', async () => {
    const env = createFakeEnv(TEST_SECRET);
    const futureExp = Math.floor(Date.now() / 1000) + 120;
    const token = sign(`${key}:${futureExp}`);

    const fullRes = await worker.fetch(
      new Request(
        `https://staging.acadhub.study/api/media/${encodedKey}?exp=${futureExp}&token=${token}`
      ),
      env
    );
    expect(fullRes.status).toBe(200);
    expect(fullRes.headers.get('content-disposition')).toBe('inline');
    expect(fullRes.headers.get('cache-control')).toBe('private, no-store, max-age=0');
    expect(fullRes.headers.get('accept-ranges')).toBe('bytes');

    const rangeRes = await worker.fetch(
      new Request(
        `https://staging.acadhub.study/api/media/${encodedKey}?exp=${futureExp}&token=${token}`,
        { headers: { Range: 'bytes=0-4' } }
      ),
      env
    );
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get('content-range')).toBe(`bytes 0-4/${SAMPLE_BYTES.byteLength}`);

    // PUT outside pods/ is always rejected with 400
    const badPutToken = sign(`PUT:${key}:${futureExp}`);
    const badPut = await worker.fetch(
      new Request(
        `https://staging.acadhub.study/api/media/${encodedKey}?exp=${futureExp}&token=${badPutToken}`,
        { method: 'PUT', headers: { 'content-type': 'application/pdf' }, body: SAMPLE_BYTES }
      ),
      env
    );
    expect(badPut.status).toBe(400);
  });
});

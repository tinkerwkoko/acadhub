import { describe, expect, it } from 'vitest';
import { generateGoogleNonce } from './googleIdentity';

describe('generateGoogleNonce', () => {
  it('generates a 64-char hex raw nonce and matching SHA-256 hex digest', async () => {
    const first = await generateGoogleNonce();
    const second = await generateGoogleNonce();

    expect(first.rawNonce).toMatch(/^[a-f0-9]{64}$/);
    expect(first.hashedNonce).toMatch(/^[a-f0-9]{64}$/);
    expect(first.rawNonce).not.toBe(first.hashedNonce);
    expect(first.rawNonce).not.toBe(second.rawNonce);

    const recomputedBuf = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(first.rawNonce)
    );
    const recomputedHex = Array.from(new Uint8Array(recomputedBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    expect(first.hashedNonce).toBe(recomputedHex);
  });
});

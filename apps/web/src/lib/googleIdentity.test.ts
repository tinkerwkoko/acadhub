import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildGoogleOAuthRequestConfig, generateGoogleNonce } from './googleIdentity';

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

describe('buildGoogleOAuthRequestConfig', () => {
  it('always configures Google OAuth with prompt=select_account (never prompt=consent) and /auth/callback redirect', () => {
    const stagingDefault = buildGoogleOAuthRequestConfig({
      origin: 'https://staging.acadhub.study/'
    });
    expect(stagingDefault).toEqual({
      provider: 'google',
      options: {
        redirectTo: 'https://staging.acadhub.study/auth/callback',
        queryParams: {
          prompt: 'select_account'
        }
      }
    });
    expect(stagingDefault.options.queryParams.prompt).not.toBe('consent');

    const withNext = buildGoogleOAuthRequestConfig({
      origin: 'https://staging.acadhub.study',
      nextPath: '/app/courses'
    });
    expect(withNext.options.redirectTo).toBe(
      'https://staging.acadhub.study/auth/callback?next=%2Fapp%2Fcourses'
    );

    // Default /app next path is omitted to keep callback URLs clean
    const withDefaultAppNext = buildGoogleOAuthRequestConfig({
      origin: 'http://localhost:5173',
      nextPath: '/app'
    });
    expect(withDefaultAppNext.options.redirectTo).toBe('http://localhost:5173/auth/callback');
  });

  it('wires PKCE flow in supabase.ts and signInWithOAuth(buildGoogleOAuthRequestConfig) in GoogleSignInButton', () => {
    const supabaseSource = readFileSync(resolve(process.cwd(), 'src/lib/supabase.ts'), 'utf8');
    const buttonSource = readFileSync(
      resolve(process.cwd(), 'src/components/GoogleSignInButton.tsx'),
      'utf8'
    );

    expect(supabaseSource).toContain("flowType: 'pkce'");
    expect(buttonSource).toContain('buildGoogleOAuthRequestConfig');
    expect(buttonSource).toContain('supabase.auth.signInWithOAuth');
    expect(buttonSource).not.toContain("prompt: 'consent'");
  });
});

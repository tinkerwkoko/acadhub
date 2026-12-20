import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const AUTH_FILES = [
  'src/context/SessionContext.tsx',
  'src/features/auth/LoginPage.tsx',
  'src/features/auth/SignupPage.tsx',
  'src/features/auth/VerifyOtpPage.tsx',
  'src/features/auth/ResetPasswordPage.tsx'
];

describe('auth security hygiene', () => {
  it('never references plaintext local account storage or stores password in pending signup', () => {
    for (const relPath of AUTH_FILES) {
      const content = readFileSync(resolve(process.cwd(), relPath), 'utf8');
      expect(content).not.toContain('acadhub_local_accounts_v1');
      expect(content).not.toContain('resetLocalPassword');
      expect(content).not.toContain('accountExistsLocally');
      expect(content).not.toMatch(/acadhub_pending_signup[\s\S]{0,120}\bpassword\b/);
    }
  });

  it('never infers isAuthenticated from localStorage workspace cache or persists unverified emails in localStorage', () => {
    const sessionCtx = readFileSync(resolve(process.cwd(), 'src/context/SessionContext.tsx'), 'utf8');
    const authLifecycle = readFileSync(resolve(process.cwd(), 'src/lib/authLifecycle.ts'), 'utf8');
    expect(sessionCtx).not.toMatch(/localStorage\.setItem\s*\(\s*UNVERIFIED/);
    expect(sessionCtx).not.toMatch(/parsed\.isAuthenticated/);
    expect(sessionCtx).toContain('useState<boolean>(false)');
    expect(sessionCtx).toContain('await executeSupabaseSignOut');
    expect(authLifecycle).toContain('await authClient.signOut');
  });

  it('revokes sessions globally on password reset, handles sign-out errors, and handles resend errors', () => {
    const resetPage = readFileSync(resolve(process.cwd(), 'src/features/auth/ResetPasswordPage.tsx'), 'utf8');
    const appLayout = readFileSync(resolve(process.cwd(), 'src/layouts/AppLayout.tsx'), 'utf8');
    const settingsPage = readFileSync(resolve(process.cwd(), 'src/features/settings/SettingsPage.tsx'), 'utf8');
    expect(resetPage).toContain("signOut({ scope: 'global'");
    expect(resetPage).toContain("signOut({ scope: 'local'");
    expect(resetPage).toContain('describeSignOutOutcome');
    expect(resetPage).toContain('if (resendErr)');
    expect(appLayout).toContain('describeSignOutOutcome');
    expect(settingsPage).toContain('describeSignOutOutcome');
  });

  it('does not auto-invoke the retired legacy match-partners Edge Function while preserving opt-in preferences', () => {
    const sessionCtx = readFileSync(resolve(process.cwd(), 'src/context/SessionContext.tsx'), 'utf8');
    expect(sessionCtx).not.toContain('invokeMatchPartners');
    expect(sessionCtx).toContain('completeMatchingOnboarding');
    expect(sessionCtx).toContain('updateProfilePreferences({ optInMatching: true })');
  });
});

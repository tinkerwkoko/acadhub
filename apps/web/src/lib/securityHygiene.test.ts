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
});

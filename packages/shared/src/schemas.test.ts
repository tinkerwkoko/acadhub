import { describe, expect, it } from 'vitest';
import {
  loginSchema,
  passwordSchema,
  resetPasswordConfirmSchema,
  resetPasswordRequestSchema,
  signupSchema
} from './schemas';

describe('passwordSchema & auth schemas', () => {
  it('accepts strong passwords with uppercase, lowercase, and number within 72 bytes', () => {
    expect(passwordSchema.safeParse('StudyPass2026').success).toBe(true);
    expect(passwordSchema.safeParse(`Aa1${'x'.repeat(69)}`).success).toBe(true); // exactly 72 UTF-8 bytes
  });

  it('rejects passwords exceeding the 72-byte bcrypt ceiling (ASCII and multi-byte UTF-8)', () => {
    expect(passwordSchema.safeParse(`Aa1${'x'.repeat(70)}`).success).toBe(false); // 73 bytes
    expect(passwordSchema.safeParse(`Aa1${'🔐'.repeat(18)}`).success).toBe(false); // 21 chars, 75 UTF-8 bytes
  });

  it('rejects passwords missing a lowercase letter', () => {
    expect(passwordSchema.safeParse('STUDYPASS2026').success).toBe(false);
  });

  it('rejects passwords missing an uppercase letter or number', () => {
    expect(passwordSchema.safeParse('studypass2026').success).toBe(false);
    expect(passwordSchema.safeParse('StudyPassword').success).toBe(false);
  });

  it('validates login, signup, and password reset schemas consistently', () => {
    expect(loginSchema.safeParse({ email: 'student@acadhub.study', password: 'StudyPass2026' }).success).toBe(true);
    expect(loginSchema.safeParse({ email: 'student@acadhub.study', password: '' }).success).toBe(false);
    expect(
      signupSchema.safeParse({
        fullName: 'Ada Student',
        email: 'ada@acadhub.study',
        password: 'StudyPass2026',
        acceptedNdpa: true
      }).success
    ).toBe(true);
    expect(resetPasswordRequestSchema.safeParse({ email: 'ada@acadhub.study' }).success).toBe(true);
    expect(
      resetPasswordConfirmSchema.safeParse({
        email: 'ada@acadhub.study',
        token: '123456',
        newPassword: 'StudyPass2026'
      }).success
    ).toBe(true);
  });

  it('allows existing long passwords (>72 UTF-8 bytes) at login while rejecting them for new passwords and resets', () => {
    const longAsciiPassword = `Aa1${'x'.repeat(80)}`; // 83 bytes
    const longUtf8Password = `Aa1${'🔐'.repeat(20)}`; // 23 chars, 83 UTF-8 bytes

    // Login must accept any non-empty password and defer credential checks to Supabase Auth
    expect(loginSchema.safeParse({ email: 'legacy@acadhub.study', password: longAsciiPassword }).success).toBe(true);
    expect(loginSchema.safeParse({ email: 'legacy@acadhub.study', password: longUtf8Password }).success).toBe(true);

    // New passwords (signup & password reset) still enforce the 72-byte bcrypt ceiling
    expect(passwordSchema.safeParse(longAsciiPassword).success).toBe(false);
    expect(passwordSchema.safeParse(longUtf8Password).success).toBe(false);
    expect(
      signupSchema.safeParse({
        fullName: 'Legacy User',
        email: 'legacy@acadhub.study',
        password: longAsciiPassword,
        acceptedNdpa: true
      }).success
    ).toBe(false);
    expect(
      resetPasswordConfirmSchema.safeParse({
        email: 'legacy@acadhub.study',
        token: '123456',
        newPassword: longUtf8Password
      }).success
    ).toBe(false);
  });
});

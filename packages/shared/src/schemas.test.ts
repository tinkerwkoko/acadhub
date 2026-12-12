import { describe, expect, it } from 'vitest';
import { passwordSchema } from './schemas';

describe('passwordSchema', () => {
  it('accepts strong passwords with uppercase, lowercase, and number', () => {
    expect(passwordSchema.safeParse('StudyPass2026').success).toBe(true);
  });

  it('rejects passwords missing a lowercase letter', () => {
    expect(passwordSchema.safeParse('STUDYPASS2026').success).toBe(false);
  });

  it('rejects passwords missing an uppercase letter or number', () => {
    expect(passwordSchema.safeParse('studypass2026').success).toBe(false);
    expect(passwordSchema.safeParse('StudyPassword').success).toBe(false);
  });
});

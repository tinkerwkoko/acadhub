import { describe, expect, it } from 'vitest';
import { calculateStudyTier, evaluatePasswordStrength, formatAuthError, PASSWORD_REQUIREMENT_COPY, prioritizeCoursesByExam } from './utils';

describe('evaluatePasswordStrength', () => {
  it('flags short passwords as invalid', () => {
    const res = evaluatePasswordStrength('abc');
    expect(res.isValid).toBe(false);
    expect(res.score).toBe(0);
  });

  it('validates 8+ chars with uppercase, lowercase, and number', () => {
    const res = evaluatePasswordStrength('StudyPass2026');
    expect(res.isValid).toBe(true);
    expect(res.score).toBe(4);
    expect(res.label).toBe('Strong');
  });

  it('rejects all-uppercase passwords missing a lowercase letter', () => {
    const res = evaluatePasswordStrength('STUDYPASS2026');
    expect(res.hasLowercase).toBe(false);
    expect(res.isValid).toBe(false);
  });

  it('rejects passwords exceeding the 72-byte bcrypt limit without silent truncation', () => {
    const overAscii = evaluatePasswordStrength(`Aa1${'a'.repeat(70)}`);
    expect(overAscii.withinMaxBytes).toBe(false);
    expect(overAscii.isValid).toBe(false);
    expect(overAscii.label).toBe('Too long');

    const overUtf8 = evaluatePasswordStrength(`Aa1${'🔐'.repeat(18)}`);
    expect(overUtf8.withinMaxBytes).toBe(false);
    expect(overUtf8.isValid).toBe(false);
  });

  it('formats raw Supabase password policy errors into clean human copy', () => {
    expect(
      formatAuthError(
        'Password should contain at least one character of each: abcdefghijklmnopqrstuvwxyz, ABCDEFGHIJKLMNOPQRSTUVWXYZ, 0123456789.'
      )
    ).toBe(PASSWORD_REQUIREMENT_COPY);
  });
});

describe('calculateStudyTier', () => {
  it('keeps new students in 14-day zero-judgement grace tier', () => {
    expect(calculateStudyTier({ accountAgeDays: 5, rollingFourWeekQualifyingDays: 0 })).toBe('New');
  });

  it('promotes steady 3-days/week students to Gold over 4 weeks', () => {
    expect(calculateStudyTier({ accountAgeDays: 30, rollingFourWeekQualifyingDays: 12 })).toBe('Gold');
    expect(calculateStudyTier({ accountAgeDays: 30, rollingFourWeekQualifyingDays: 9 })).toBe('Silver');
    expect(calculateStudyTier({ accountAgeDays: 30, rollingFourWeekQualifyingDays: 4 })).toBe('Bronze');
  });
});

describe('prioritizeCoursesByExam', () => {
  it('sorts courses by nearest exam and flags 7-day exam week', () => {
    const sorted = prioritizeCoursesByExam(
      [
        { id: '2', courseCode: 'CSC 311', courseTitle: 'Algorithms', examDate: '2026-12-23', examTime: '09:00 AM' },
        { id: '1', courseCode: 'CSC 301', courseTitle: 'Data Structures', examDate: '2026-12-16', examTime: '09:00 AM' }
      ],
      '2026-12-10'
    );
    expect(sorted[0]?.courseCode).toBe('CSC 301');
    expect(sorted[0]?.daysUntilExam).toBe(6);
    expect(sorted[0]?.isExamWeek).toBe(true);
    expect(sorted[1]?.isExamWeek).toBe(false);
  });
});

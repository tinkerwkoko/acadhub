import { describe, expect, it } from 'vitest';
import { calculateStudyTier, evaluatePasswordStrength, prioritizeCoursesByExam } from './utils';

describe('evaluatePasswordStrength', () => {
  it('flags short passwords as invalid', () => {
    const res = evaluatePasswordStrength('abc');
    expect(res.isValid).toBe(false);
    expect(res.score).toBe(0);
  });

  it('validates 8+ chars with uppercase and number', () => {
    const res = evaluatePasswordStrength('StudyPass2026');
    expect(res.isValid).toBe(true);
    expect(res.score).toBe(4);
    expect(res.label).toBe('Strong');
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

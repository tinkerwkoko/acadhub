import { ACADHUB_CONFIG, type StudyTier } from './constants';

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too short' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  hasMinLength: boolean;
  hasUppercase: boolean;
  hasNumber: boolean;
  hasExtraEntropy: boolean;
  isValid: boolean;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const hasMinLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasExtraEntropy = /[^A-Za-z0-9]/.test(password) || password.length >= 12;

  const rawScore = [hasMinLength, hasUppercase, hasNumber, hasExtraEntropy].filter(Boolean).length;
  const score = Math.min(4, Math.max(0, rawScore)) as 0 | 1 | 2 | 3 | 4;
  const labels: Record<0 | 1 | 2 | 3 | 4, PasswordStrengthResult['label']> = {
    0: 'Too short',
    1: 'Weak',
    2: 'Fair',
    3: 'Good',
    4: 'Strong'
  };

  return {
    score,
    label: labels[score],
    hasMinLength,
    hasUppercase,
    hasNumber,
    hasExtraEntropy,
    isValid: hasMinLength && hasUppercase && hasNumber
  };
}

export function calculateStudyTier(params: {
  accountAgeDays: number;
  rollingFourWeekQualifyingDays: number;
}): StudyTier {
  if (params.accountAgeDays < ACADHUB_CONFIG.newUserGraceDays) {
    return 'New';
  }
  if (params.rollingFourWeekQualifyingDays >= 12) {
    return 'Gold';
  }
  if (params.rollingFourWeekQualifyingDays >= 8) {
    return 'Silver';
  }
  return 'Bronze';
}

export interface ExamScheduleItem {
  id: string;
  courseCode: string;
  courseTitle: string;
  examDate: string; // YYYY-MM-DD
  examTime: string;
}

export function prioritizeCoursesByExam<T extends ExamScheduleItem>(
  items: readonly T[],
  referenceDateIso: string
): Array<T & { daysUntilExam: number; isExamWeek: boolean }> {
  const refMs = new Date(`${referenceDateIso}T00:00:00Z`).getTime();
  return [...items]
    .map((item) => {
      const targetMs = new Date(`${item.examDate}T00:00:00Z`).getTime();
      const diff = Math.max(0, Math.round((targetMs - refMs) / 86_400_000));
      return {
        ...item,
        daysUntilExam: diff,
        isExamWeek: diff <= ACADHUB_CONFIG.examWeekThresholdDays
      };
    })
    .sort((a, b) => a.daysUntilExam - b.daysUntilExam);
}

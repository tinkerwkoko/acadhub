import { ACADHUB_CONFIG, type StudyTier } from './constants';

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too short' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  hasMinLength: boolean;
  hasLowercase: boolean;
  hasUppercase: boolean;
  hasNumber: boolean;
  hasExtraEntropy: boolean;
  isValid: boolean;
}

export const PASSWORD_REQUIREMENT_COPY =
  'Use at least 8 characters with an uppercase letter, a lowercase letter, and a number.';

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const hasMinLength = password.length >= 8;
  const hasLowercase = /[a-z]/.test(password);
  const hasUppercase = /[A-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasExtraEntropy = /[^A-Za-z0-9]/.test(password) || password.length >= 12;

  const isValid = hasMinLength && hasLowercase && hasUppercase && hasNumber;

  let score: 0 | 1 | 2 | 3 | 4 = 0;
  if (!password.length) {
    score = 0;
  } else if (!hasMinLength) {
    score = 0;
  } else {
    const classesMet = [hasLowercase, hasUppercase, hasNumber].filter(Boolean).length;
    if (classesMet <= 1) score = 1;
    else if (classesMet === 2) score = 2;
    else if (classesMet === 3 && !hasExtraEntropy) score = 3;
    else score = 4;
  }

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
    hasLowercase,
    hasUppercase,
    hasNumber,
    hasExtraEntropy,
    isValid
  };
}

export function formatAuthError(rawMessage: string): string {
  const msg = (rawMessage || '').trim();
  const lower = msg.toLowerCase();

  if (
    lower.includes('password should contain') ||
    lower.includes('password should be at least') ||
    lower.includes('weak password')
  ) {
    return PASSWORD_REQUIREMENT_COPY;
  }
  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password. Double-check your details or reset your password.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please verify your email address using the 6-digit code sent to your inbox.';
  }
  if (lower.includes('already registered') || lower.includes('already exists')) {
    return 'An account with this email already exists. Log in instead.';
  }
  if (lower.includes('token has expired') || lower.includes('otp_expired') || lower.includes('invalid token')) {
    return 'That verification code is invalid or expired. Request a fresh code below.';
  }
  if (
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('for security purposes')
  ) {
    return 'Too many attempts. Please wait a moment before trying again.';
  }
  return msg || 'Something went wrong. Please try again.';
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

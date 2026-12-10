export const ACADHUB_CONFIG = {
  brandName: 'acadhub',
  canonicalUrl: 'https://acadhub.study',
  supportEmail: 'hello@acadhub.study',
  supportPhone: '+234 800 222 3482',
  defaultTimeZone: 'Africa/Lagos',
  otpExpiryMinutes: 10,
  otpResendCooldownSeconds: 45,
  offlineTtlDays: 60,
  podMaxMembers: 5,
  podInactivityArchiveDays: 30,
  maxAllocatedCourseTimers: 5,
  weeklyStreakQualifyingMinutes: 20,
  weeklyStreakTargetDays: 3,
  newUserGraceDays: 14,
  examWeekThresholdDays: 7,
  studentPlusPriceNgnMonthly: 500,
  freePastQuestionCourseAllowance: 3,
  dailyAiQuotaFree: 1,
  dailyAiQuotaPlus: 3,
  autoHideFlagThreshold: 3,
  matchingMinimumPoolSize: 4
} as const;

export type StudyTier = 'New' | 'Bronze' | 'Silver' | 'Gold';
export type ProgrammeType = 'full_time' | 'part_time';
export type StudyStyle = 'quiet' | 'discussion' | 'mixed';

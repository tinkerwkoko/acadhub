import { z } from 'zod';
import {
  getUtf8ByteLength,
  PASSWORD_MAX_BYTES,
  PASSWORD_MAX_LENGTH_COPY,
  PASSWORD_MIN_LENGTH
} from './utils.js';

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .regex(/[A-Z]/, 'Include at least 1 uppercase letter')
  .regex(/[a-z]/, 'Include at least 1 lowercase letter')
  .regex(/[0-9]/, 'Include at least 1 number')
  .refine((val) => getUtf8ByteLength(val) <= PASSWORD_MAX_BYTES, PASSWORD_MAX_LENGTH_COPY);

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password')
});

export const signupSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(80, 'Full name must be 80 characters or fewer'),
  email: z.string().trim().email('Enter a valid email address'),
  password: passwordSchema,
  acceptedNdpa: z.literal(true, {
    errorMap: () => ({ message: 'Please tick the box to accept the Terms & Conditions and Privacy Policy.' })
  })
});

export const otpVerifySchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  token: z.string().regex(/^\d{6}$/, 'Enter the 6-digit verification code')
});

export const resetPasswordRequestSchema = z.object({
  email: z.string().trim().email('Enter a valid account email address')
});

export const resetPasswordConfirmSchema = z.object({
  email: z.string().trim().email('Enter a valid account email address'),
  token: z.string().regex(/^\d{6}$/, 'Enter the 6-digit reset code'),
  newPassword: passwordSchema
});

export const onboardingSchema = z.object({
  institutionSlug: z.string().min(2),
  departmentSlug: z.string().min(2),
  programmeType: z.enum(['full_time', 'part_time']),
  academicLevel: z.enum(['100L', '200L', '300L', '400L', '500L']),
  semester: z.enum(['first', 'second']),
  selectedCourseCodes: z.array(z.string()).min(1, 'Select at least one course'),
  optInPartnerMatching: z.boolean().default(true),
  studyStyle: z.enum(['quiet', 'discussion', 'mixed']).default('mixed'),
  preferredSlot: z.string().default('Weekday Evenings')
});

export const examTimetableEntrySchema = z.object({
  courseCode: z.string().trim().min(3).max(16),
  courseTitle: z.string().trim().min(2).max(120),
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  examTime: z.string().min(3).max(20).default('09:00 AM')
});

export const courseTimerSchema = z.object({
  courseCode: z.string().trim().min(3).max(16),
  courseTitle: z.string().trim().min(2).max(120),
  allocatedMinutes: z.number().int().min(10).max(240)
});

export const createPodSchema = z.object({
  courseCode: z.string().trim().min(3).max(16),
  name: z.string().trim().min(3, 'Give your pod a clear name').max(64),
  checkInSlot: z.string().trim().min(3).max(48),
  joinPolicy: z.enum(['open', 'approval_required']).default('open')
});

export const podMessageSchema = z.object({
  threadId: z.string().min(1),
  kind: z.enum(['text', 'voice_note']),
  body: z.string().trim().max(1500).optional(),
  voiceNoteKey: z.string().optional(),
  voiceDurationSec: z.number().int().min(1).max(300).optional(),
  replyToMessageId: z.string().nullable().optional()
});

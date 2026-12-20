import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const EXAM_TIME_12H_PATTERN = /^(0?[1-9]|1[0-2]):([0-5]\d)\s*(AM|PM)$/i;
const EXAM_TIME_24H_PATTERN = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export function isValidCalendarDate(raw: string): boolean {
  const match = ISO_DATE_PATTERN.exec(raw);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function normalizeExamCourseCode(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toUpperCase();
}

export function normalizeExamTime(raw: string): string {
  const trimmed = raw.trim();
  const match12 = EXAM_TIME_12H_PATTERN.exec(trimmed);
  if (match12) {
    const hour = String(Number(match12[1])).padStart(2, '0');
    const minute = match12[2]!;
    const period = match12[3]!.toUpperCase();
    return `${hour}:${minute} ${period}`;
  }
  const match24 = EXAM_TIME_24H_PATTERN.exec(trimmed);
  if (match24) {
    const hour24 = Number(match24[1]);
    const minute = match24[2]!;
    const period = hour24 >= 12 ? 'PM' : 'AM';
    const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
    return `${String(hour12).padStart(2, '0')}:${minute} ${period}`;
  }
  return trimmed;
}

export function isValidExamTime(raw: string): boolean {
  const trimmed = raw.trim();
  return EXAM_TIME_12H_PATTERN.test(trimmed) || EXAM_TIME_24H_PATTERN.test(trimmed);
}

const examCourseCodeSchema = z
  .string()
  .trim()
  .min(2, 'courseCode must be at least 2 characters')
  .max(24, 'courseCode must be at most 24 characters')
  .regex(/^[A-Za-z0-9][A-Za-z0-9\s-]*$/, 'courseCode may only contain letters, numbers, spaces, or hyphens')
  .transform(normalizeExamCourseCode);

const examCourseTitleSchema = z
  .string()
  .trim()
  .min(2, 'courseTitle must be at least 2 characters')
  .max(140, 'courseTitle must be at most 140 characters');

const examDateSchema = z
  .string()
  .trim()
  .refine(isValidCalendarDate, 'examDate must be a valid calendar date in YYYY-MM-DD format');

const examTimeSchema = z
  .string()
  .trim()
  .refine(isValidExamTime, 'examTime must be a valid time (e.g. 09:00 AM or 14:30)')
  .transform(normalizeExamTime);

export const examIdParamSchema = z.string().uuid('examId must be a valid UUID');

export const createExamSchema = z
  .object({
    courseCode: examCourseCodeSchema,
    courseTitle: examCourseTitleSchema,
    examDate: examDateSchema,
    examTime: examTimeSchema.default('09:00 AM')
  })
  .strict();

export const updateExamSchema = z
  .object({
    courseCode: examCourseCodeSchema.optional(),
    courseTitle: examCourseTitleSchema.optional(),
    examDate: examDateSchema.optional(),
    examTime: examTimeSchema.optional()
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one updatable exam field.'
  });

export type CreateExamInput = z.infer<typeof createExamSchema>;
export type UpdateExamInput = z.infer<typeof updateExamSchema>;

export interface ExamEntryResponse {
  id: string;
  courseCode: string;
  courseTitle: string;
  examDate: string;
  examTime: string;
  daysUntilExam: number;
  isExamWeek: boolean;
  isPast: boolean;
  createdAt: string;
}

export interface ListExamsResponse {
  items: ExamEntryResponse[];
  referenceDateWat: string;
}

export interface DeleteExamResponse {
  deleted: true;
  id: string;
}

export class CreateExamRequestDto {
  @ApiProperty({ example: 'CSC 301' })
  courseCode!: string;

  @ApiProperty({ example: 'Data Structures & Algorithms' })
  courseTitle!: string;

  @ApiProperty({ example: '2026-12-28', description: 'Calendar date in YYYY-MM-DD format' })
  examDate!: string;

  @ApiPropertyOptional({ example: '09:00 AM', description: 'Exam time in 12h (09:00 AM) or 24h (14:30) format' })
  examTime?: string;
}

export class UpdateExamRequestDto {
  @ApiPropertyOptional({ example: 'CSC 301' })
  courseCode?: string;

  @ApiPropertyOptional({ example: 'Data Structures & Algorithms' })
  courseTitle?: string;

  @ApiPropertyOptional({ example: '2026-12-29' })
  examDate?: string;

  @ApiPropertyOptional({ example: '02:00 PM' })
  examTime?: string;
}

export class ExamEntryResponseDto implements ExamEntryResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'CSC 301' })
  courseCode!: string;

  @ApiProperty({ example: 'Data Structures & Algorithms' })
  courseTitle!: string;

  @ApiProperty({ example: '2026-12-28' })
  examDate!: string;

  @ApiProperty({ example: '09:00 AM' })
  examTime!: string;

  @ApiProperty({ example: 8 })
  daysUntilExam!: number;

  @ApiProperty({ example: false })
  isExamWeek!: boolean;

  @ApiProperty({ example: false })
  isPast!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class ListExamsResponseDto implements ListExamsResponse {
  @ApiProperty({ type: [ExamEntryResponseDto] })
  items!: ExamEntryResponseDto[];

  @ApiProperty({ example: '2026-12-20', description: 'Current Africa/Lagos (WAT) reference date' })
  referenceDateWat!: string;
}

export class DeleteExamResponseDto implements DeleteExamResponse {
  @ApiProperty({ example: true })
  deleted!: true;

  @ApiProperty({ format: 'uuid' })
  id!: string;
}

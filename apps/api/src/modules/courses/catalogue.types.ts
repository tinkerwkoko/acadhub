import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import { ACADEMIC_LEVEL_VALUES, ACADEMIC_SEMESTER_VALUES } from '../academic/academic.types';

export const DEFAULT_ACADEMIC_SESSION = '2025/2026';
export const PRD_MOST_STUDENTS_THRESHOLD = 5;

const SESSION_REGEX = /^[0-9]{4}\/[0-9]{4}$/;

export const getCourseSuggestionsQuerySchema = z.object({
  programmeId: z.string().uuid('programmeId must be a valid UUID').optional(),
  academicLevel: z.enum(ACADEMIC_LEVEL_VALUES).optional(),
  semester: z.enum(ACADEMIC_SEMESTER_VALUES).optional(),
  academicSession: z
    .string()
    .trim()
    .regex(SESSION_REGEX, 'academicSession must follow YYYY/YYYY format')
    .optional()
});
export type GetCourseSuggestionsQuery = z.infer<typeof getCourseSuggestionsQuerySchema>;

export const confirmCoursesSchema = z
  .object({
    courseOfferingIds: z
      .array(z.string().uuid('Each courseOfferingId must be a valid UUID'))
      .min(1, 'Select at least one course to confirm')
      .max(20, 'Confirm at most 20 courses at once'),
    academicSession: z
      .string()
      .trim()
      .regex(SESSION_REGEX, 'academicSession must follow YYYY/YYYY format')
      .optional()
  })
  .strict();
export type ConfirmCoursesInput = z.infer<typeof confirmCoursesSchema>;

export const proposeCourseSchema = z
  .object({
    programmeId: z.string().uuid('programmeId must be a valid UUID').optional(),
    courseCode: z
      .string()
      .trim()
      .min(3, 'Course code must be at least 3 characters')
      .max(24, 'Course code must be 24 characters or fewer'),
    title: z
      .string()
      .trim()
      .min(3, 'Course title must be at least 3 characters')
      .max(140, 'Course title must be 140 characters or fewer'),
    academicLevel: z.enum(ACADEMIC_LEVEL_VALUES),
    semester: z.enum(ACADEMIC_SEMESTER_VALUES),
    academicSession: z
      .string()
      .trim()
      .regex(SESSION_REGEX, 'academicSession must follow YYYY/YYYY format')
      .optional(),
    units: z.coerce.number().int().min(1).max(6).optional()
  })
  .strict();
export type ProposeCourseInput = z.infer<typeof proposeCourseSchema>;

export interface CourseSuggestionItem {
  courseOfferingId: string;
  canonicalCourseId: string;
  slug: string;
  courseCode: string;
  title: string;
  academicLevel: string;
  semester: 'first' | 'second';
  academicSession: string;
  units: number;
  verificationStatus: 'official' | 'curated' | 'student_proposed';
  sourceName: string | null;
  lastVerifiedAt: string | null;
  confirmationCount: number;
  isEnrolled: boolean;
  isConfirmedByMe: boolean;
  statusBadge: 'Confirmed' | 'Likely';
  isMostStudentsTaking: boolean;
  mostStudentsLabel: string | null;
}

export interface CourseSuggestionsResponse {
  academicLevel: string;
  semester: 'first' | 'second';
  academicSession: string;
  departmentName: string;
  programmeName: string | null;
  suggestionReason: string;
  mostStudentsThreshold: number;
  items: CourseSuggestionItem[];
}

export interface ConfirmCoursesResponse {
  confirmedCount: number;
  courseOfferingIds: string[];
  academicSession: string;
}

export interface ProposeCourseResponse {
  courseOfferingId: string;
  canonicalCourseId: string;
  slug: string;
  courseCode: string;
  title: string;
  academicLevel: string;
  semester: 'first' | 'second';
  academicSession: string;
  units: number;
  verificationStatus: 'official' | 'curated' | 'student_proposed';
  wasReused: boolean;
  detectedSignalType: string | null;
}

export interface CourseHistoryEntry {
  id: string;
  academicSession: string;
  courseCode: string;
  title: string;
  academicLevel: string;
  semester: 'first' | 'second';
  units: number;
  verificationStatus: 'official' | 'curated' | 'student_proposed';
  sourceName: string | null;
  recordedAt: string;
}

export interface CourseHistoryResponse {
  canonicalCourseId: string;
  courseCode: string;
  title: string;
  items: CourseHistoryEntry[];
}

export class ConfirmCoursesDto implements ConfirmCoursesInput {
  @ApiProperty({ type: [String], format: 'uuid' })
  courseOfferingIds!: string[];

  @ApiPropertyOptional({ example: '2025/2026' })
  academicSession?: string;
}

export const COURSE_FLAG_SIGNAL_TYPES = [
  'code_change',
  'title_change',
  'semester_change',
  'level_change',
  'potential_equivalence',
  'missing_course'
] as const;

export const flagCourseIssueSchema = z
  .object({
    signalType: z.enum(COURSE_FLAG_SIGNAL_TYPES),
    note: z
      .string()
      .trim()
      .min(5, 'Describe the course discrepancy in at least 5 characters')
      .max(400, 'Note must be 400 characters or fewer')
  })
  .strict();
export type FlagCourseIssueInput = z.infer<typeof flagCourseIssueSchema>;

export interface FlagCourseIssueResponse {
  signalId: string;
  courseOfferingId: string;
  signalType: (typeof COURSE_FLAG_SIGNAL_TYPES)[number];
  createdAt: string;
}

export class FlagCourseIssueDto implements FlagCourseIssueInput {
  @ApiProperty({ enum: COURSE_FLAG_SIGNAL_TYPES, example: 'semester_change' })
  signalType!: (typeof COURSE_FLAG_SIGNAL_TYPES)[number];

  @ApiProperty({ example: 'This course was moved to Second Semester in 2025/2026.' })
  note!: string;
}

export class ProposeCourseDto implements ProposeCourseInput {
  @ApiPropertyOptional({ format: 'uuid' })
  programmeId?: string;

  @ApiProperty({ example: 'CSC 315' })
  courseCode!: string;

  @ApiProperty({ example: 'Compiler Construction' })
  title!: string;

  @ApiProperty({ enum: ACADEMIC_LEVEL_VALUES, example: '300L' })
  academicLevel!: (typeof ACADEMIC_LEVEL_VALUES)[number];

  @ApiProperty({ enum: ACADEMIC_SEMESTER_VALUES, example: 'second' })
  semester!: (typeof ACADEMIC_SEMESTER_VALUES)[number];

  @ApiPropertyOptional({ example: '2025/2026' })
  academicSession?: string;

  @ApiPropertyOptional({ example: 3 })
  units?: number;
}

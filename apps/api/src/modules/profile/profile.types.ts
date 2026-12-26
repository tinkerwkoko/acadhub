import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import { ACADEMIC_LEVEL_VALUES, ACADEMIC_SEMESTER_VALUES } from '../academic/academic.types';

export const STUDY_STYLE_VALUES = ['quiet', 'discussion', 'mixed'] as const;
export const COURSE_SELECTION_STATUS_VALUES = ['not_started', 'skipped', 'confirmed'] as const;
export type CourseSelectionStatus = (typeof COURSE_SELECTION_STATUS_VALUES)[number];

// Confirmed from frontend PR #6 (commit fbcf076): exam timetable is optional,
// leaving 6 required onboarding steps.
export const ONBOARDING_TOTAL_STEPS = 6;

const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

export const updateProfileSchema = z
  .object({
    fullName: z.string().trim().min(2, 'fullName must be at least 2 characters').max(80).optional(),
    academicLevel: z.enum(ACADEMIC_LEVEL_VALUES).nullable().optional(),
    activeSemester: z.enum(ACADEMIC_SEMESTER_VALUES).nullable().optional(),
    studyStyle: z.enum(STUDY_STYLE_VALUES).nullable().optional(),
    preferredSlot: z.string().trim().min(1).max(60).nullable().optional(),
    optInMatching: z.boolean().optional(),
    contactHandle: z.string().trim().min(1).max(64).nullable().optional(),
    ndpaAnalyticsConsent: z.boolean().optional(),
    quietHoursStart: z
      .string()
      .regex(TIME_24H_REGEX, 'quietHoursStart must be a valid 24-hour time (HH:MM or HH:MM:SS)')
      .optional(),
    quietHoursEnd: z
      .string()
      .regex(TIME_24H_REGEX, 'quietHoursEnd must be a valid 24-hour time (HH:MM or HH:MM:SS)')
      .optional(),
    courseSelectionStatus: z.enum(['not_started', 'skipped']).optional()
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one updatable profile field.'
  });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const completeOnboardingSchema = z
  .object({
    institutionId: z.string().uuid('institutionId must be a valid UUID'),
    departmentId: z.string().uuid('departmentId must be a valid UUID'),
    programmeId: z.string().uuid('programmeId must be a valid UUID'),
    academicLevel: z.enum(ACADEMIC_LEVEL_VALUES),
    activeSemester: z.enum(ACADEMIC_SEMESTER_VALUES),
    studyStyle: z.enum(STUDY_STYLE_VALUES).optional(),
    preferredSlot: z.string().trim().min(1).max(60).optional(),
    optInMatching: z.boolean().optional(),
    courseOfferingIds: z
      .array(z.string().uuid('Each courseOfferingId must be a valid UUID'))
      .min(1, 'courseOfferingIds must contain at least one course offering UUID when supplied')
      .max(20, 'Select at most 20 course offerings')
      .optional()
  })
  .strict();

export type CompleteOnboardingInput = z.infer<typeof completeOnboardingSchema>;

export class UpdateProfileRequestDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 80, example: 'Adaeze Okafor' })
  fullName?: string;

  @ApiPropertyOptional({ enum: ACADEMIC_LEVEL_VALUES, nullable: true, example: '300L' })
  academicLevel?: (typeof ACADEMIC_LEVEL_VALUES)[number] | null;

  @ApiPropertyOptional({ enum: ACADEMIC_SEMESTER_VALUES, nullable: true, example: 'first' })
  activeSemester?: (typeof ACADEMIC_SEMESTER_VALUES)[number] | null;

  @ApiPropertyOptional({ enum: STUDY_STYLE_VALUES, nullable: true, example: 'mixed' })
  studyStyle?: (typeof STUDY_STYLE_VALUES)[number] | null;

  @ApiPropertyOptional({ maxLength: 60, nullable: true, example: 'Weekday Evenings' })
  preferredSlot?: string | null;

  @ApiPropertyOptional({ example: true })
  optInMatching?: boolean;

  @ApiPropertyOptional({ maxLength: 64, nullable: true, example: '@adaeze' })
  contactHandle?: string | null;

  @ApiPropertyOptional({ example: true })
  ndpaAnalyticsConsent?: boolean;

  @ApiPropertyOptional({ example: '22:00' })
  quietHoursStart?: string;

  @ApiPropertyOptional({ example: '06:00' })
  quietHoursEnd?: string;

  @ApiPropertyOptional({ enum: ['not_started', 'skipped'], example: 'skipped' })
  courseSelectionStatus?: 'not_started' | 'skipped';
}

export class CompleteOnboardingRequestDto {
  @ApiProperty({ format: 'uuid', example: '22222222-2222-4222-8222-222222222222' })
  institutionId!: string;

  @ApiProperty({ format: 'uuid', example: '33333333-3333-4333-8333-333333333333' })
  departmentId!: string;

  @ApiProperty({ format: 'uuid', example: '44444444-4444-4444-8444-444444444444' })
  programmeId!: string;

  @ApiProperty({ enum: ACADEMIC_LEVEL_VALUES, example: '300L' })
  academicLevel!: (typeof ACADEMIC_LEVEL_VALUES)[number];

  @ApiProperty({ enum: ACADEMIC_SEMESTER_VALUES, example: 'first' })
  activeSemester!: (typeof ACADEMIC_SEMESTER_VALUES)[number];

  @ApiPropertyOptional({
    enum: STUDY_STYLE_VALUES,
    example: 'mixed',
    description: 'Optional. Omit to preserve existing saved preference (or DB default for new profiles).'
  })
  studyStyle?: (typeof STUDY_STYLE_VALUES)[number];

  @ApiPropertyOptional({
    example: 'Weekday Evenings',
    description: 'Optional. Omit to preserve existing saved preference (or DB default for new profiles).'
  })
  preferredSlot?: string;

  @ApiPropertyOptional({
    example: true,
    description: 'Optional. Omit to preserve existing saved preference (or DB default for new profiles).'
  })
  optInMatching?: boolean;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: 20,
    description:
      'Optional non-empty list of course offering UUIDs belonging to the selected programme. When supplied, performs an atomic full replacement of the user\'s existing student_courses enrollments. Omit to preserve existing enrollments.'
  })
  courseOfferingIds?: string[];
}

export interface StudentInstitutionSummary {
  id: string;
  slug: string;
  name: string;
  shortName: string;
}

export class StudentInstitutionSummaryDto implements StudentInstitutionSummary {
  @ApiProperty({ format: 'uuid', example: '22222222-2222-4222-8222-222222222222' })
  id!: string;

  @ApiProperty({ example: 'unilag' })
  slug!: string;

  @ApiProperty({ example: 'University of Lagos' })
  name!: string;

  @ApiProperty({ example: 'UNILAG' })
  shortName!: string;
}

export interface StudentDepartmentSummary {
  id: string;
  slug: string;
  name: string;
}

export class StudentDepartmentSummaryDto implements StudentDepartmentSummary {
  @ApiProperty({ format: 'uuid', example: '33333333-3333-4333-8333-333333333333' })
  id!: string;

  @ApiProperty({ example: 'computer-science' })
  slug!: string;

  @ApiProperty({ example: 'Computer Science' })
  name!: string;
}

export interface StudentProgrammeSummary {
  id: string;
  slug: string;
  name: string;
  programmeType: 'full_time' | 'part_time';
}

export class StudentProgrammeSummaryDto implements StudentProgrammeSummary {
  @ApiProperty({ format: 'uuid', example: '44444444-4444-4444-8444-444444444444' })
  id!: string;

  @ApiProperty({ example: 'bsc-computer-science' })
  slug!: string;

  @ApiProperty({ example: 'B.Sc. Computer Science' })
  name!: string;

  @ApiProperty({ enum: ['full_time', 'part_time'], example: 'full_time' })
  programmeType!: 'full_time' | 'part_time';
}

export interface StudentEnrolledCourse {
  courseOfferingId: string;
  canonicalCourseId: string;
  slug: string;
  courseCode: string;
  title: string;
  academicLevel: string;
  semester: 'first' | 'second';
  units: number;
}

export class StudentEnrolledCourseDto implements StudentEnrolledCourse {
  @ApiProperty({ format: 'uuid', example: '55555555-5555-4555-8555-555555555555' })
  courseOfferingId!: string;

  @ApiProperty({ format: 'uuid', example: '66666666-6666-4666-8666-666666666666' })
  canonicalCourseId!: string;

  @ApiProperty({ example: 'csc-301' })
  slug!: string;

  @ApiProperty({ example: 'CSC 301' })
  courseCode!: string;

  @ApiProperty({ example: 'Data Structures & Algorithms' })
  title!: string;

  @ApiProperty({ enum: ACADEMIC_LEVEL_VALUES, example: '300L' })
  academicLevel!: string;

  @ApiProperty({ enum: ACADEMIC_SEMESTER_VALUES, example: 'first' })
  semester!: 'first' | 'second';

  @ApiProperty({ example: 3 })
  units!: number;
}

export interface StudentProfileResponse {
  id: string;
  fullName: string;
  firstName: string | null;
  role: 'student' | 'course_rep' | 'owner';
  academicLevel: string | null;
  activeSemester: 'first' | 'second' | null;
  studyStyle: 'quiet' | 'discussion' | 'mixed' | null;
  preferredSlot: string | null;
  optInMatching: boolean;
  contactHandle: string | null;
  studyTier: 'New' | 'Bronze' | 'Silver' | 'Gold';
  onboardingCompletedSteps: number;
  onboardingTotalSteps: number;
  courseSelectionStatus?: CourseSelectionStatus;
  ndpaAnalyticsConsent: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  institution: StudentInstitutionSummary | null;
  department: StudentDepartmentSummary | null;
  programme: StudentProgrammeSummary | null;
  enrolledCourses: StudentEnrolledCourse[];
  createdAt: string;
  updatedAt: string;
}

export class StudentProfileResponseDto implements StudentProfileResponse {
  @ApiProperty({ format: 'uuid', example: '11111111-2222-4333-8444-555555555555' })
  id!: string;

  @ApiProperty({ example: 'Adaeze Okafor' })
  fullName!: string;

  @ApiProperty({ type: String, nullable: true, example: 'Adaeze' })
  firstName!: string | null;

  @ApiProperty({ enum: ['student', 'course_rep', 'owner'], example: 'student' })
  role!: 'student' | 'course_rep' | 'owner';

  @ApiProperty({ type: String, nullable: true, example: '300L' })
  academicLevel!: string | null;

  @ApiProperty({ enum: ['first', 'second'], nullable: true, example: 'first' })
  activeSemester!: 'first' | 'second' | null;

  @ApiProperty({ enum: ['quiet', 'discussion', 'mixed'], nullable: true, example: 'mixed' })
  studyStyle!: 'quiet' | 'discussion' | 'mixed' | null;

  @ApiProperty({ type: String, nullable: true, example: 'evening' })
  preferredSlot!: string | null;

  @ApiProperty({ example: true })
  optInMatching!: boolean;

  @ApiProperty({ type: String, nullable: true, example: '@adaeze' })
  contactHandle!: string | null;

  @ApiProperty({ enum: ['New', 'Bronze', 'Silver', 'Gold'], example: 'Bronze' })
  studyTier!: 'New' | 'Bronze' | 'Silver' | 'Gold';

  @ApiProperty({ example: 4 })
  onboardingCompletedSteps!: number;

  @ApiProperty({ example: 6 })
  onboardingTotalSteps!: number;

  @ApiPropertyOptional({ enum: COURSE_SELECTION_STATUS_VALUES, example: 'confirmed' })
  courseSelectionStatus?: CourseSelectionStatus;

  @ApiProperty({ example: false })
  ndpaAnalyticsConsent!: boolean;

  @ApiProperty({ example: '22:00' })
  quietHoursStart!: string;

  @ApiProperty({ example: '07:00' })
  quietHoursEnd!: string;

  @ApiProperty({ type: StudentInstitutionSummaryDto, nullable: true })
  institution!: StudentInstitutionSummaryDto | null;

  @ApiProperty({ type: StudentDepartmentSummaryDto, nullable: true })
  department!: StudentDepartmentSummaryDto | null;

  @ApiProperty({ type: StudentProgrammeSummaryDto, nullable: true })
  programme!: StudentProgrammeSummaryDto | null;

  @ApiProperty({ type: [StudentEnrolledCourseDto] })
  enrolledCourses!: StudentEnrolledCourseDto[];

  @ApiProperty({ format: 'date-time', example: '2026-12-10T10:00:00.000Z' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time', example: '2026-12-13T18:30:00.000Z' })
  updatedAt!: string;
}

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import { ACADEMIC_SEMESTER_VALUES } from '../academic/academic.types';

export type AcademicSemester = (typeof ACADEMIC_SEMESTER_VALUES)[number];

export const POD_SCOPE_VALUES = ['mine', 'discover'] as const;
export const POD_JOIN_POLICY_VALUES = ['open', 'approval_required'] as const;
export const POD_STATUS_VALUES = ['active', 'inactive'] as const;
export const POD_MEMBER_ROLE_VALUES = ['leader', 'member'] as const;

export type PodScope = (typeof POD_SCOPE_VALUES)[number];
export type PodJoinPolicy = (typeof POD_JOIN_POLICY_VALUES)[number];
export type PodStatus = (typeof POD_STATUS_VALUES)[number];
export type PodMemberRole = (typeof POD_MEMBER_ROLE_VALUES)[number];

export const DEFAULT_PODS_LIMIT = 50;
export const MAX_PODS_LIMIT = 100;

const podsLimitQuerySchema = z.preprocess(
  (val) => (val === undefined ? String(DEFAULT_PODS_LIMIT) : val),
  z
    .string()
    .regex(/^[1-9]\d*$/, `limit must be an integer between 1 and ${MAX_PODS_LIMIT}`)
    .transform((val) => Number(val))
    .refine(
      (num) => Number.isSafeInteger(num) && num >= 1 && num <= MAX_PODS_LIMIT,
      `limit must be an integer between 1 and ${MAX_PODS_LIMIT}`
    )
);

export const podIdParamSchema = z
  .string()
  .uuid('podId must be a valid UUID');

export const memberUserIdParamSchema = z
  .string()
  .uuid('memberUserId must be a valid UUID');

export const listPodsQuerySchema = z
  .object({
    scope: z.enum(POD_SCOPE_VALUES).default('discover'),
    courseOfferingId: z.string().uuid('courseOfferingId must be a valid UUID').optional(),
    search: z
      .string()
      .trim()
      .max(80, 'search must be at most 80 characters')
      .optional(),
    limit: podsLimitQuerySchema
  })
  .strict();

export const createPodSchema = z
  .object({
    courseOfferingId: z.string().uuid('courseOfferingId must be a valid UUID'),
    name: z
      .string()
      .trim()
      .min(3, 'Pod name must be at least 3 characters')
      .max(80, 'Pod name must be at most 80 characters'),
    description: z
      .string()
      .trim()
      .max(280, 'Description must be at most 280 characters')
      .transform((val) => (val.length === 0 ? null : val))
      .nullable()
      .optional(),
    checkInSlot: z
      .string()
      .trim()
      .min(2, 'Check-in slot must be at least 2 characters')
      .max(80, 'Check-in slot must be at most 80 characters'),
    maxMembers: z
      .number()
      .int('maxMembers must be an integer')
      .min(2, 'maxMembers must be between 2 and 5')
      .max(5, 'maxMembers must be between 2 and 5')
      .default(5),
    // Approval-based pods are temporarily disabled until join-request workflows exist.
    joinPolicy: z
      .literal('open', {
        errorMap: () => ({
          message: 'Approval-based Course Pods are not yet available. Use open join policy.'
        })
      })
      .default('open')
  })
  .strict();

export const updatePodSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, 'Pod name must be at least 3 characters')
      .max(80, 'Pod name must be at most 80 characters')
      .optional(),
    description: z
      .string()
      .trim()
      .max(280, 'Description must be at most 280 characters')
      .transform((val) => (val.length === 0 ? null : val))
      .nullable()
      .optional(),
    checkInSlot: z
      .string()
      .trim()
      .min(2, 'Check-in slot must be at least 2 characters')
      .max(80, 'Check-in slot must be at most 80 characters')
      .optional(),
    maxMembers: z
      .number()
      .int('maxMembers must be an integer')
      .min(2, 'maxMembers must be between 2 and 5')
      .max(5, 'maxMembers must be between 2 and 5')
      .optional(),
    // Omitting joinPolicy preserves existing approval_required pods untouched without
    // silently converting them; switching to approval_required is disabled for now.
    joinPolicy: z
      .literal('open', {
        errorMap: () => ({
          message: 'Approval-based Course Pods are not yet available.'
        })
      })
      .optional(),
    status: z.enum(POD_STATUS_VALUES).optional()
  })
  .strict()
  .refine((val) => Object.keys(val).length > 0, {
    message: 'At least one updatable pod field must be provided'
  });

export type ListPodsQuery = z.infer<typeof listPodsQuerySchema>;
export type CreatePodInput = z.infer<typeof createPodSchema>;
export type UpdatePodInput = z.infer<typeof updatePodSchema>;

export interface PodCourseSummary {
  courseOfferingId: string;
  courseCode: string;
  title: string;
  academicLevel: string;
  semester: AcademicSemester;
}

export interface PodCreatorSummary {
  id: string;
  fullName: string;
  firstName: string | null;
  studyTier: 'New' | 'Bronze' | 'Silver' | 'Gold';
}

export interface CoursePodMemberResponse {
  userId: string;
  fullName: string;
  firstName: string | null;
  studyTier: 'New' | 'Bronze' | 'Silver' | 'Gold';
  role: PodMemberRole;
  joinedAt: string;
  isCreator: boolean;
}

export interface PodLatestMessagePreview {
  id: string;
  kind: 'text' | 'voice_note' | 'image';
  bodyPreview: string;
  senderFirstName: string;
  isMine: boolean;
  isDeleted: boolean;
  createdAt: string;
}

export interface CoursePodSummaryResponse {
  id: string;
  name: string;
  description: string | null;
  checkInSlot: string;
  joinPolicy: PodJoinPolicy;
  maxMembers: number;
  memberCount: number;
  isFull: boolean;
  status: PodStatus;
  course: PodCourseSummary;
  creator: PodCreatorSummary;
  isCreator: boolean;
  isMember: boolean;
  myRole: PodMemberRole | null;
  latestMessage?: PodLatestMessagePreview | null;
  lastActivityAt: string;
  createdAt: string;
}

export interface CoursePodDetailResponse extends CoursePodSummaryResponse {
  members: CoursePodMemberResponse[];
}

export interface ListCoursePodsResponse {
  items: CoursePodSummaryResponse[];
}

export interface LeaveCoursePodResponse {
  left: true;
  podId: string;
}

export class PodCourseSummaryDto implements PodCourseSummary {
  @ApiProperty({ format: 'uuid' })
  courseOfferingId!: string;

  @ApiProperty({ example: 'CSC 301' })
  courseCode!: string;

  @ApiProperty({ example: 'Data Structures & Algorithms' })
  title!: string;

  @ApiProperty({ example: '300L' })
  academicLevel!: string;

  @ApiProperty({ enum: ['first', 'second'], example: 'first' })
  semester!: AcademicSemester;
}

export class PodCreatorSummaryDto implements PodCreatorSummary {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Adaeze Okafor' })
  fullName!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Adaeze' })
  firstName!: string | null;

  @ApiProperty({ enum: ['New', 'Bronze', 'Silver', 'Gold'], example: 'New' })
  studyTier!: 'New' | 'Bronze' | 'Silver' | 'Gold';
}

export class CoursePodMemberDto implements CoursePodMemberResponse {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ example: 'Adaeze Okafor' })
  fullName!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Adaeze' })
  firstName!: string | null;

  @ApiProperty({ enum: ['New', 'Bronze', 'Silver', 'Gold'], example: 'New' })
  studyTier!: 'New' | 'Bronze' | 'Silver' | 'Gold';

  @ApiProperty({ enum: POD_MEMBER_ROLE_VALUES, example: 'leader' })
  role!: PodMemberRole;

  @ApiProperty({ format: 'date-time' })
  joinedAt!: string;

  @ApiProperty({ example: true })
  isCreator!: boolean;
}

export class CoursePodSummaryDto implements CoursePodSummaryResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'CSC 301 Algorithms Sprint' })
  name!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Weekly past questions & recursion drills.'
  })
  description!: string | null;

  @ApiProperty({ example: 'Tue & Thu · 7:00 PM' })
  checkInSlot!: string;

  @ApiProperty({ enum: POD_JOIN_POLICY_VALUES, example: 'open' })
  joinPolicy!: PodJoinPolicy;

  @ApiProperty({ example: 5 })
  maxMembers!: number;

  @ApiProperty({ example: 2 })
  memberCount!: number;

  @ApiProperty({ example: false })
  isFull!: boolean;

  @ApiProperty({ enum: POD_STATUS_VALUES, example: 'active' })
  status!: PodStatus;

  @ApiProperty({ type: PodCourseSummaryDto })
  course!: PodCourseSummaryDto;

  @ApiProperty({ type: PodCreatorSummaryDto })
  creator!: PodCreatorSummaryDto;

  @ApiProperty({ example: true })
  isCreator!: boolean;

  @ApiProperty({ example: true })
  isMember!: boolean;

  @ApiPropertyOptional({ enum: POD_MEMBER_ROLE_VALUES, nullable: true, example: 'leader' })
  myRole!: PodMemberRole | null;

  @ApiProperty({ format: 'date-time' })
  lastActivityAt!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class CoursePodDetailDto extends CoursePodSummaryDto implements CoursePodDetailResponse {
  @ApiProperty({ type: [CoursePodMemberDto] })
  members!: CoursePodMemberDto[];
}

export class ListCoursePodsResponseDto implements ListCoursePodsResponse {
  @ApiProperty({ type: [CoursePodSummaryDto] })
  items!: CoursePodSummaryDto[];
}

export class CreatePodRequestDto {
  @ApiProperty({ format: 'uuid' })
  courseOfferingId!: string;

  @ApiProperty({ example: 'CSC 301 Algorithms Sprint' })
  name!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Solve 2 past questions every Tuesday and Thursday.'
  })
  description?: string | null;

  @ApiProperty({ example: 'Tue & Thu · 7:00 PM' })
  checkInSlot!: string;

  @ApiPropertyOptional({ example: 5, minimum: 2, maximum: 5 })
  maxMembers?: number;

  @ApiPropertyOptional({ enum: POD_JOIN_POLICY_VALUES, example: 'open' })
  joinPolicy?: PodJoinPolicy;
}

export class UpdatePodRequestDto {
  @ApiPropertyOptional({ example: 'CSC 301 Algorithms Sprint' })
  name?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  description?: string | null;

  @ApiPropertyOptional({ example: 'Wed & Fri · 8:00 PM' })
  checkInSlot?: string;

  @ApiPropertyOptional({ example: 4, minimum: 2, maximum: 5 })
  maxMembers?: number;

  @ApiPropertyOptional({ enum: POD_JOIN_POLICY_VALUES })
  joinPolicy?: PodJoinPolicy;

  @ApiPropertyOptional({ enum: POD_STATUS_VALUES })
  status?: PodStatus;
}

export class LeaveCoursePodResponseDto implements LeaveCoursePodResponse {
  @ApiProperty({ example: true })
  left!: true;

  @ApiProperty({ format: 'uuid' })
  podId!: string;
}

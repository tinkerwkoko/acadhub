import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import { ACADEMIC_LEVEL_VALUES, ACADEMIC_SEMESTER_VALUES } from '../academic/academic.types';

export type AcademicSemester = (typeof ACADEMIC_SEMESTER_VALUES)[number];

export const courseSlugParamSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{0,79}$/, 'slug must be a valid course slug');

export const courseOfferingIdParamSchema = z
  .string()
  .uuid('courseOfferingId must be a valid UUID');

export const topicIdParamSchema = z
  .string()
  .uuid('topicId must be a valid UUID');

export const enrollCourseSchema = z
  .object({
    courseOfferingId: z.string().uuid('courseOfferingId must be a valid UUID')
  })
  .strict();

export const updateTopicProgressSchema = z
  .object({
    completed: z.boolean()
  })
  .strict();

export type EnrollCourseInput = z.infer<typeof enrollCourseSchema>;
export type UpdateTopicProgressInput = z.infer<typeof updateTopicProgressSchema>;

export interface CourseTopicProgressSummary {
  totalTopics: number;
  completedTopics: number;
  progressPercent: number;
}

export interface EnrolledCourseWithProgressResponse {
  courseOfferingId: string;
  canonicalCourseId: string;
  programmeId: string;
  slug: string;
  courseCode: string;
  title: string;
  description: string | null;
  academicLevel: string;
  semester: AcademicSemester;
  academicSession?: string;
  verificationStatus?: 'official' | 'curated' | 'student_proposed';
  sourceName?: string | null;
  units: number;
  totalTopics: number;
  completedTopics: number;
  progressPercent: number;
  enrolledAt: string;
}

export interface ListEnrolledCoursesResponse {
  items: EnrolledCourseWithProgressResponse[];
}

export interface DropCourseResponse {
  dropped: true;
  courseOfferingId: string;
}

export interface CourseTopicItemResponse {
  id: string;
  sortOrder: number;
  title: string;
  youtubeUrl: string | null;
  completed: boolean;
  updatedAt: string | null;
}

export interface CourseDetailResponse {
  courseOfferingId: string;
  canonicalCourseId: string;
  programmeId: string;
  slug: string;
  courseCode: string;
  title: string;
  description: string | null;
  academicLevel: string;
  semester: AcademicSemester;
  academicSession?: string;
  verificationStatus?: 'official' | 'curated' | 'student_proposed';
  sourceName?: string | null;
  units: number;
  isEnrolled: boolean;
  isSuggestedWeekOne: boolean;
  isOfficialReleased: boolean;
  topics: CourseTopicItemResponse[];
  progress: CourseTopicProgressSummary;
}

export interface CourseTopicsResponse {
  courseOfferingId: string;
  canonicalCourseId: string;
  slug: string;
  courseCode: string;
  isEnrolled: boolean;
  topics: CourseTopicItemResponse[];
  progress: CourseTopicProgressSummary;
}

export interface UpdateTopicProgressResponse {
  topic: CourseTopicItemResponse;
  progress: CourseTopicProgressSummary;
}

export class EnrollCourseRequestDto {
  @ApiProperty({ format: 'uuid', example: '55555555-5555-4555-8555-555555555555' })
  courseOfferingId!: string;
}

export class UpdateTopicProgressRequestDto {
  @ApiProperty({ example: true })
  completed!: boolean;
}

export class CourseTopicProgressSummaryDto implements CourseTopicProgressSummary {
  @ApiProperty({ example: 3 })
  totalTopics!: number;

  @ApiProperty({ example: 1 })
  completedTopics!: number;

  @ApiProperty({ example: 33 })
  progressPercent!: number;
}

export class EnrolledCourseWithProgressDto implements EnrolledCourseWithProgressResponse {
  @ApiProperty({ format: 'uuid' })
  courseOfferingId!: string;

  @ApiProperty({ format: 'uuid' })
  canonicalCourseId!: string;

  @ApiProperty({ format: 'uuid' })
  programmeId!: string;

  @ApiProperty({ example: 'csc-301' })
  slug!: string;

  @ApiProperty({ example: 'CSC 301' })
  courseCode!: string;

  @ApiProperty({ example: 'Data Structures & Algorithms' })
  title!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ enum: ACADEMIC_LEVEL_VALUES, example: '300L' })
  academicLevel!: string;

  @ApiProperty({ enum: ACADEMIC_SEMESTER_VALUES, example: 'first' })
  semester!: AcademicSemester;

  @ApiProperty({ example: 3 })
  units!: number;

  @ApiProperty({ example: 3 })
  totalTopics!: number;

  @ApiProperty({ example: 1 })
  completedTopics!: number;

  @ApiProperty({ example: 33 })
  progressPercent!: number;

  @ApiProperty({ format: 'date-time' })
  enrolledAt!: string;
}

export class ListEnrolledCoursesResponseDto implements ListEnrolledCoursesResponse {
  @ApiProperty({ type: [EnrolledCourseWithProgressDto] })
  items!: EnrolledCourseWithProgressDto[];
}

export class DropCourseResponseDto implements DropCourseResponse {
  @ApiProperty({ example: true })
  dropped!: true;

  @ApiProperty({ format: 'uuid' })
  courseOfferingId!: string;
}

export class CourseTopicItemDto implements CourseTopicItemResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 1 })
  sortOrder!: number;

  @ApiProperty({ example: 'Asymptotic Complexity & Recurrences' })
  title!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  youtubeUrl!: string | null;

  @ApiProperty({ example: false })
  completed!: boolean;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  updatedAt!: string | null;
}

export class CourseDetailResponseDto implements CourseDetailResponse {
  @ApiProperty({ format: 'uuid' })
  courseOfferingId!: string;

  @ApiProperty({ format: 'uuid' })
  canonicalCourseId!: string;

  @ApiProperty({ format: 'uuid' })
  programmeId!: string;

  @ApiProperty({ example: 'csc-301' })
  slug!: string;

  @ApiProperty({ example: 'CSC 301' })
  courseCode!: string;

  @ApiProperty({ example: 'Data Structures & Algorithms' })
  title!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ enum: ACADEMIC_LEVEL_VALUES, example: '300L' })
  academicLevel!: string;

  @ApiProperty({ enum: ACADEMIC_SEMESTER_VALUES, example: 'first' })
  semester!: AcademicSemester;

  @ApiProperty({ example: 3 })
  units!: number;

  @ApiProperty({ example: true })
  isEnrolled!: boolean;

  @ApiProperty({ example: true })
  isSuggestedWeekOne!: boolean;

  @ApiProperty({ example: true })
  isOfficialReleased!: boolean;

  @ApiProperty({ type: [CourseTopicItemDto] })
  topics!: CourseTopicItemDto[];

  @ApiProperty({ type: CourseTopicProgressSummaryDto })
  progress!: CourseTopicProgressSummaryDto;
}

export class CourseTopicsResponseDto implements CourseTopicsResponse {
  @ApiProperty({ format: 'uuid' })
  courseOfferingId!: string;

  @ApiProperty({ format: 'uuid' })
  canonicalCourseId!: string;

  @ApiProperty({ example: 'csc-301' })
  slug!: string;

  @ApiProperty({ example: 'CSC 301' })
  courseCode!: string;

  @ApiProperty({ example: true })
  isEnrolled!: boolean;

  @ApiProperty({ type: [CourseTopicItemDto] })
  topics!: CourseTopicItemDto[];

  @ApiProperty({ type: CourseTopicProgressSummaryDto })
  progress!: CourseTopicProgressSummaryDto;
}

export class UpdateTopicProgressResponseDto implements UpdateTopicProgressResponse {
  @ApiProperty({ type: CourseTopicItemDto })
  topic!: CourseTopicItemDto;

  @ApiProperty({ type: CourseTopicProgressSummaryDto })
  progress!: CourseTopicProgressSummaryDto;
}

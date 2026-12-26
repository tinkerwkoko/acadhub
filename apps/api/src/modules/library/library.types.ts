import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

export const libraryTopicIdParamSchema = z.string().uuid('Invalid topicId UUID.');
export const libraryNoteIdParamSchema = z.string().uuid('Invalid noteId UUID.');
export const libraryMaterialIdParamSchema = z.string().uuid('Invalid materialId UUID.');

export const createBookmarkSchema = z.object({
  topicId: z.string().uuid('topicId must be a valid UUID.')
});

export const createTopicNoteSchema = z
  .object({
    topicId: z.string().uuid('topicId must be a valid UUID.').nullable().optional(),
    canonicalCourseId: z.string().uuid('canonicalCourseId must be a valid UUID.').optional(),
    title: z
      .string()
      .trim()
      .min(1, 'Note title is required.')
      .max(140, 'Note title must be 140 characters or fewer.'),
    content: z
      .string()
      .trim()
      .min(1, 'Note content is required.')
      .max(20000, 'Note content must be 20,000 characters or fewer.')
  })
  .refine((value) => Boolean(value.topicId || value.canonicalCourseId), {
    message: 'Provide either a topicId or a canonicalCourseId for this note.'
  });

export const updateTopicNoteSchema = z
  .object({
    topicId: z.string().uuid('topicId must be a valid UUID.').nullable().optional(),
    title: z
      .string()
      .trim()
      .min(1, 'Note title cannot be empty.')
      .max(140, 'Note title must be 140 characters or fewer.')
      .optional(),
    content: z
      .string()
      .trim()
      .min(1, 'Note content cannot be empty.')
      .max(20000, 'Note content must be 20,000 characters or fewer.')
      .optional()
  })
  .refine(
    (value) =>
      value.title !== undefined || value.content !== undefined || value.topicId !== undefined,
    {
      message: 'Provide at least a title, content, or topicId to update.'
    }
  );

export const listNotesQuerySchema = z.object({
  topicId: z.string().uuid('topicId must be a valid UUID.').optional(),
  canonicalCourseId: z.string().uuid('canonicalCourseId must be a valid UUID.').optional(),
  courseSlug: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9-]+$/i, 'Invalid courseSlug format.')
    .optional(),
  search: z.string().trim().min(1).max(120).optional(),
  unassignedOnly: z
    .enum(['true', 'false', '1', '0'])
    .transform((v) => v === 'true' || v === '1')
    .optional()
});

export const listCourseBankQuerySchema = z.object({
  courseSlug: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9-]+$/i, 'Invalid courseSlug format.')
    .optional(),
  canonicalCourseId: z.string().uuid('canonicalCourseId must be a valid UUID.').optional(),
  topicId: z.string().uuid('topicId must be a valid UUID.').optional(),
  kind: z.enum(['past_question', 'lecture_note', 'handout', 'media']).optional(),
  semester: z.enum(['first', 'second']).optional(),
  academicSession: z.string().trim().min(1).max(20).optional(),
  search: z.string().trim().min(1).max(120).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(24),
  offset: z.coerce.number().int().min(0).max(500).default(0)
});

export type CreateBookmarkInput = z.infer<typeof createBookmarkSchema>;
export type CreateTopicNoteInput = z.infer<typeof createTopicNoteSchema>;
export type UpdateTopicNoteInput = z.infer<typeof updateTopicNoteSchema>;
export type ListNotesQuery = z.infer<typeof listNotesQuerySchema>;
export type ListCourseBankQuery = z.infer<typeof listCourseBankQuerySchema>;

export interface LibraryBookmarkItem {
  topicId: string;
  topicTitle: string;
  topicSortOrder: number;
  canonicalCourseId: string;
  courseCode: string;
  courseTitle: string;
  courseSlug: string;
  createdAt: string;
}

export interface LibraryNoteItem {
  id: string;
  topicId: string | null;
  topicTitle: string | null;
  topicSortOrder: number | null;
  canonicalCourseId: string;
  courseCode: string;
  courseTitle: string;
  courseSlug: string;
  semester?: 'first' | 'second' | null;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface LibraryMaterialItem {
  id: string;
  canonicalCourseId: string;
  courseOfferingId: string | null;
  topicId: string | null;
  topicTitle: string | null;
  courseCode: string;
  courseTitle: string;
  courseSlug: string;
  semester?: 'first' | 'second' | null;
  title: string;
  kind: 'past_question' | 'lecture_note' | 'handout' | 'media';
  academicSession: string | null;
  uploaderDisplayName: string | null;
  mimeType: string;
  fileSizeBytes: number;
  offlineTtlDays: number;
  isOwner: boolean;
  canView: boolean;
  canSaveOffline: boolean;
  canDownloadOriginal: boolean;
  downloadAvailable: boolean;
  createdAt: string;
}

export interface CourseBankFilterCourse {
  canonicalCourseId: string;
  courseCode: string;
  courseTitle: string;
  courseSlug: string;
}

export interface CourseBankResponse {
  total: number;
  limit: number;
  offset: number;
  offlineStorageConfigured: boolean;
  items: LibraryMaterialItem[];
  filters: {
    courses: CourseBankFilterCourse[];
    sessions: string[];
  };
}

export interface LibraryOverviewSummary {
  bookmarkedTopicCount: number;
  personalNoteCount: number;
  availableMaterialCount: number;
  enrolledCourseCount: number;
}

export interface LibraryOverviewResponse {
  summary: LibraryOverviewSummary;
  offlineStorageConfigured: boolean;
  bookmarks: LibraryBookmarkItem[];
  notes: LibraryNoteItem[];
  materials: LibraryMaterialItem[];
}

export interface LibraryMaterialAccessResponse {
  materialId: string;
  url: string;
  expiresAt: string;
  filename: string;
  mimeType: string;
  fileSizeBytes: number;
}

export interface DeleteLibraryItemResponse {
  id: string;
  removed: boolean;
}

export class CreateBookmarkRequestDto {
  @ApiProperty({ format: 'uuid' })
  topicId!: string;
}

export class CreateTopicNoteRequestDto {
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  topicId?: string | null;

  @ApiPropertyOptional({ format: 'uuid' })
  canonicalCourseId?: string;

  @ApiProperty({ example: 'Asymptotic notation summary' })
  title!: string;

  @ApiProperty({ example: 'Big-O bounds worst-case growth; Master Theorem solves T(n) = aT(n/b) + f(n).' })
  content!: string;
}

export class UpdateTopicNoteRequestDto {
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  topicId?: string | null;

  @ApiPropertyOptional({ example: 'Updated summary' })
  title?: string;

  @ApiPropertyOptional({ example: 'Revised recurrence steps.' })
  content?: string;
}

export class LibraryBookmarkItemDto implements LibraryBookmarkItem {
  @ApiProperty({ format: 'uuid' })
  topicId!: string;

  @ApiProperty()
  topicTitle!: string;

  @ApiProperty()
  topicSortOrder!: number;

  @ApiProperty({ format: 'uuid' })
  canonicalCourseId!: string;

  @ApiProperty()
  courseCode!: string;

  @ApiProperty()
  courseTitle!: string;

  @ApiProperty()
  courseSlug!: string;

  @ApiProperty()
  createdAt!: string;
}

export class LibraryNoteItemDto implements LibraryNoteItem {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  topicId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  topicTitle!: string | null;

  @ApiPropertyOptional({ nullable: true })
  topicSortOrder!: number | null;

  @ApiProperty({ format: 'uuid' })
  canonicalCourseId!: string;

  @ApiProperty()
  courseCode!: string;

  @ApiProperty()
  courseTitle!: string;

  @ApiProperty()
  courseSlug!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  content!: string;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  updatedAt!: string;
}

export class LibraryMaterialItemDto implements LibraryMaterialItem {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  canonicalCourseId!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  courseOfferingId!: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  topicId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  topicTitle!: string | null;

  @ApiProperty()
  courseCode!: string;

  @ApiProperty()
  courseTitle!: string;

  @ApiProperty()
  courseSlug!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ enum: ['past_question', 'lecture_note', 'handout', 'media'] })
  kind!: 'past_question' | 'lecture_note' | 'handout' | 'media';

  @ApiPropertyOptional({ nullable: true })
  academicSession!: string | null;

  @ApiPropertyOptional({ nullable: true })
  uploaderDisplayName!: string | null;

  @ApiProperty()
  mimeType!: string;

  @ApiProperty()
  fileSizeBytes!: number;

  @ApiProperty()
  offlineTtlDays!: number;

  @ApiProperty()
  isOwner!: boolean;

  @ApiProperty()
  canView!: boolean;

  @ApiProperty()
  canSaveOffline!: boolean;

  @ApiProperty()
  canDownloadOriginal!: boolean;

  @ApiProperty()
  downloadAvailable!: boolean;

  @ApiProperty()
  createdAt!: string;
}

export class LibraryOverviewSummaryDto implements LibraryOverviewSummary {
  @ApiProperty()
  bookmarkedTopicCount!: number;

  @ApiProperty()
  personalNoteCount!: number;

  @ApiProperty()
  availableMaterialCount!: number;

  @ApiProperty()
  enrolledCourseCount!: number;
}

export class LibraryOverviewResponseDto implements LibraryOverviewResponse {
  @ApiProperty({ type: LibraryOverviewSummaryDto })
  summary!: LibraryOverviewSummaryDto;

  @ApiProperty()
  offlineStorageConfigured!: boolean;

  @ApiProperty({ type: [LibraryBookmarkItemDto] })
  bookmarks!: LibraryBookmarkItemDto[];

  @ApiProperty({ type: [LibraryNoteItemDto] })
  notes!: LibraryNoteItemDto[];

  @ApiProperty({ type: [LibraryMaterialItemDto] })
  materials!: LibraryMaterialItemDto[];
}

export class ListLibraryNotesResponseDto {
  @ApiProperty({ type: [LibraryNoteItemDto] })
  items!: LibraryNoteItemDto[];
}

export class DeleteLibraryItemResponseDto implements DeleteLibraryItemResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  removed!: boolean;
}


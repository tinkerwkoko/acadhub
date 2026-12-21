import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

export const DEFAULT_POD_MESSAGES_LIMIT = 30;
export const MAX_POD_MESSAGES_LIMIT = 50;

export const workspaceResourceIdParamSchema = z.string().uuid('Invalid resource UUID.');

const safeHttpUrlSchema = z
  .string()
  .trim()
  .min(8, 'Enter a valid URL starting with http:// or https://.')
  .max(2048, 'URL must be 2,048 characters or fewer.')
  .refine((raw) => {
    try {
      const parsed = new URL(raw);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Only valid http:// or https:// URLs are allowed.');

export const createPodLinkSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Link title is required.')
    .max(140, 'Link title must be 140 characters or fewer.'),
  url: safeHttpUrlSchema,
  description: z
    .string()
    .trim()
    .max(400, 'Description must be 400 characters or fewer.')
    .nullable()
    .optional()
});

export const updatePodLinkSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Link title cannot be empty.')
      .max(140, 'Link title must be 140 characters or fewer.')
      .optional(),
    url: safeHttpUrlSchema.optional(),
    description: z
      .string()
      .trim()
      .max(400, 'Description must be 400 characters or fewer.')
      .nullable()
      .optional()
  })
  .refine(
    (value) =>
      value.title !== undefined || value.url !== undefined || value.description !== undefined,
    { message: 'Provide at least one field to update.' }
  );

export const createPodNoteSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Note title is required.')
    .max(140, 'Note title must be 140 characters or fewer.'),
  content: z
    .string()
    .trim()
    .min(1, 'Note content is required.')
    .max(8000, 'Note content must be 8,000 characters or fewer.')
});

export const updatePodNoteSchema = z
  .object({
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
      .max(8000, 'Note content must be 8,000 characters or fewer.')
      .optional()
  })
  .refine((value) => value.title !== undefined || value.content !== undefined, {
    message: 'Provide at least a title or content to update.'
  });

export const sharePodMaterialSchema = z.object({
  materialId: z.string().uuid('materialId must be a valid UUID.'),
  topicId: z.string().uuid('topicId must be a valid UUID.').nullable().optional(),
  note: z
    .string()
    .trim()
    .max(400, 'Note must be 400 characters or fewer.')
    .nullable()
    .optional()
});

export const listPodMessagesQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1, 'limit must be at least 1.')
    .max(MAX_POD_MESSAGES_LIMIT, `limit cannot exceed ${MAX_POD_MESSAGES_LIMIT}.`)
    .default(DEFAULT_POD_MESSAGES_LIMIT),
  beforeCreatedAt: z.string().datetime({ offset: true }).optional(),
  beforeId: z.string().uuid('beforeId must be a valid UUID.').optional(),
  afterCreatedAt: z.string().datetime({ offset: true }).optional(),
  aroundMessageId: z.string().uuid('aroundMessageId must be a valid UUID.').optional()
});

export const sendPodMessageSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty.')
    .max(2000, 'Message must be 2,000 characters or fewer.'),
  replyToMessageId: z.string().uuid('replyToMessageId must be a valid UUID.').nullable().optional()
});

export type CreatePodLinkInput = z.infer<typeof createPodLinkSchema>;
export type UpdatePodLinkInput = z.infer<typeof updatePodLinkSchema>;
export type CreatePodNoteInput = z.infer<typeof createPodNoteSchema>;
export type UpdatePodNoteInput = z.infer<typeof updatePodNoteSchema>;
export type SharePodMaterialInput = z.infer<typeof sharePodMaterialSchema>;
export type ListPodMessagesQuery = z.infer<typeof listPodMessagesQuerySchema>;
export type SendPodMessageInput = z.infer<typeof sendPodMessageSchema>;

export interface PodAuthorSummary {
  id: string;
  fullName: string;
  firstName: string;
  studyTier: 'New' | 'Bronze' | 'Silver' | 'Gold';
}

export interface PodSharedLinkItem {
  id: string;
  podId: string;
  title: string;
  url: string;
  description: string | null;
  sharedBy: PodAuthorSummary;
  canEdit: boolean;
  canDelete: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PodSharedNoteItem {
  id: string;
  podId: string;
  title: string;
  content: string;
  author: PodAuthorSummary;
  canEdit: boolean;
  canDelete: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PodSharedMaterialItem {
  id: string;
  podId: string;
  materialId: string;
  title: string;
  kind: 'past_question' | 'lecture_note' | 'handout' | 'media';
  academicSession: string | null;
  mimeType: string;
  fileSizeBytes: number;
  offlineTtlDays: number;
  isOwner: boolean;
  canView: boolean;
  canSaveOffline: boolean;
  canDownloadOriginal: boolean;
  downloadAvailable: boolean;
  topicId: string | null;
  topicTitle: string | null;
  note: string | null;
  sharedBy: PodAuthorSummary;
  canRemove: boolean;
  createdAt: string;
}

export interface PodAvailableCourseMaterial {
  id: string;
  title: string;
  kind: 'past_question' | 'lecture_note' | 'handout' | 'media';
  academicSession: string | null;
  fileSizeBytes: number;
  downloadAvailable: boolean;
  alreadyShared: boolean;
}

export interface ListPodMaterialsResponse {
  items: PodSharedMaterialItem[];
  availableCourseMaterials: PodAvailableCourseMaterial[];
}

export interface PodMessageReplySummary {
  id: string;
  senderName: string;
  bodyPreview: string;
  unavailable?: boolean;
}

export interface PodMessageItem {
  id: string;
  podId: string;
  threadId: string;
  kind: 'text' | 'voice_note';
  body: string;
  sender: PodAuthorSummary;
  isMine: boolean;
  replyTo: PodMessageReplySummary | null;
  createdAt: string;
}

export interface ListPodMessagesResponse {
  threadId: string;
  items: PodMessageItem[];
  hasMoreOlder: boolean;
  nextBeforeCursor: {
    createdAt: string;
    id: string;
  } | null;
}

export interface DeleteWorkspaceResourceResponse {
  id: string;
  removed: boolean;
}

export interface PodSharedFileItem {
  id: string;
  podId: string;
  title: string;
  originalFilename: string;
  mimeType: 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp' | 'text/plain';
  fileSizeBytes: number;
  description: string | null;
  uploadedBy: PodAuthorSummary;
  isOwner: boolean;
  canView: boolean;
  canSaveOffline: boolean;
  canDownloadOriginal: boolean;
  canDelete: boolean;
  createdAt: string;
}

export interface ListPodFilesResponse {
  items: PodSharedFileItem[];
  uploadConfigured: boolean;
  maxFileSizeBytes: number;
  allowedExtensions: readonly string[];
}

export interface PodFileAccessResponse {
  fileId: string;
  url: string;
  expiresAt: string;
  filename: string;
  mimeType: string;
  fileSizeBytes: number;
}

export class CreatePodLinkRequestDto {
  @ApiProperty({ example: 'MIT 6.006 Recurrence Notes' })
  title!: string;

  @ApiProperty({ example: 'https://ocw.mit.edu/courses/6-006-introduction-to-algorithms/' })
  url!: string;

  @ApiPropertyOptional({ nullable: true })
  description?: string | null;
}

export class UpdatePodLinkRequestDto {
  @ApiPropertyOptional()
  title?: string;

  @ApiPropertyOptional()
  url?: string;

  @ApiPropertyOptional({ nullable: true })
  description?: string | null;
}

export class CreatePodNoteRequestDto {
  @ApiProperty({ example: 'Week 4 Master Theorem Study Sheet' })
  title!: string;

  @ApiProperty({ example: 'Case 1, Case 2, and Case 3 worked examples from tonight check-in.' })
  content!: string;
}

export class UpdatePodNoteRequestDto {
  @ApiPropertyOptional()
  title?: string;

  @ApiPropertyOptional()
  content?: string;
}

export class SharePodMaterialRequestDto {
  @ApiProperty({ format: 'uuid' })
  materialId!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  topicId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  note?: string | null;
}

export class SendPodMessageRequestDto {
  @ApiProperty({ example: 'Are we solving questions 1-5 before Thursday check-in?' })
  body!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  replyToMessageId?: string | null;
}


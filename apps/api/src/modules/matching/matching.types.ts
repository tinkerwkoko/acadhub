import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import { STUDY_STYLE_VALUES } from '../profile/profile.types';

export const MATCHING_SCOPE_VALUES = ['all', 'programme', 'institution'] as const;
export type MatchingScope = (typeof MATCHING_SCOPE_VALUES)[number];
export const MIN_PROGRAMME_COHORT_SIZE = 4;

export const PARTNER_REQUEST_STATUS_VALUES = [
  'pending',
  'accepted',
  'declined',
  'cancelled',
  'expired',
  'unmatched'
] as const;
export type PartnerRequestStatus = (typeof PARTNER_REQUEST_STATUS_VALUES)[number];

export const COMPATIBILITY_TIER_VALUES = ['high', 'good', 'partial'] as const;
export type CompatibilityTier = (typeof COMPATIBILITY_TIER_VALUES)[number];

export const listSuggestionsQuerySchema = z.object({
  scope: z.enum(MATCHING_SCOPE_VALUES).default('all'),
  courseCode: z.string().trim().min(2).max(24).optional(),
  studyStyle: z.enum(STUDY_STYLE_VALUES).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(12),
  offset: z.coerce.number().int().min(0).max(200).default(0)
});
export type ListSuggestionsQuery = z.infer<typeof listSuggestionsQuerySchema>;

export const updateMatchingPreferencesSchema = z
  .object({
    optInMatching: z.boolean().optional(),
    studyStyle: z.enum(STUDY_STYLE_VALUES).optional(),
    preferredSlot: z.string().trim().min(1).max(60).optional(),
    matchingCrossInstitution: z.boolean().optional(),
    matchingPreferredCourses: z
      .array(z.string().trim().min(2).max(24))
      .max(10, 'Select at most 10 preferred course codes')
      .optional(),
    contactHandle: z.string().trim().max(64).nullable().optional()
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, {
    message: 'Provide at least one matching preference to update.'
  });
export type UpdateMatchingPreferencesInput = z.infer<typeof updateMatchingPreferencesSchema>;

export const createPartnerRequestSchema = z
  .object({
    recipientId: z.string().uuid('recipientId must be a valid UUID'),
    courseOfferingId: z.string().uuid('courseOfferingId must be a valid UUID').nullable().optional(),
    introNote: z
      .string()
      .trim()
      .max(140, 'Intro note must be 140 characters or fewer')
      .nullable()
      .optional()
  })
  .strict();
export type CreatePartnerRequestInput = z.infer<typeof createPartnerRequestSchema>;

export const requestIdParamSchema = z.object({
  requestId: z.string().uuid('requestId must be a valid UUID')
});

export const threadIdParamSchema = z.object({
  threadId: z.string().uuid('threadId must be a valid UUID')
});

export const threadMessageParamSchema = z.object({
  threadId: z.string().uuid('threadId must be a valid UUID'),
  messageId: z.string().uuid('messageId must be a valid UUID')
});

export const blockUserBodySchema = z
  .object({
    blockedUserId: z.string().uuid('blockedUserId must be a valid UUID')
  })
  .strict();
export type BlockUserInput = z.infer<typeof blockUserBodySchema>;

export const blockedUserIdParamSchema = z.object({
  blockedUserId: z.string().uuid('blockedUserId must be a valid UUID')
});

export const listPartnerDmMessagesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(40),
  beforeCreatedAt: z.string().datetime().optional(),
  beforeId: z.string().uuid().optional(),
  afterCreatedAt: z.string().datetime().optional(),
  afterId: z.string().uuid().optional(),
  aroundMessageId: z.string().uuid().optional()
});
export type ListPartnerDmMessagesQuery = z.infer<typeof listPartnerDmMessagesQuerySchema>;

export const sendPartnerDmMessageSchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(1, 'Message cannot be empty')
      .max(2000, 'Message must be 2000 characters or fewer'),
    replyToMessageId: z.string().uuid('replyToMessageId must be a valid UUID').nullable().optional(),
    clientMutationId: z
      .string()
      .trim()
      .min(8, 'clientMutationId must be at least 8 characters')
      .max(128, 'clientMutationId must be at most 128 characters')
      .optional()
  })
  .strict();
export type SendPartnerDmMessageInput = z.infer<typeof sendPartnerDmMessageSchema>;

export const editPartnerDmMessageSchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(1, 'Message cannot be empty')
      .max(2000, 'Message must be 2000 characters or fewer')
  })
  .strict();
export type EditPartnerDmMessageInput = z.infer<typeof editPartnerDmMessageSchema>;

// --- Response Interfaces ---

export interface MatchingPreferencesResponse {
  optInMatching: boolean;
  studyStyle: 'quiet' | 'discussion' | 'mixed';
  preferredSlot: string;
  matchingCrossInstitution: boolean;
  matchingPreferredCourses: string[];
  contactHandle: string | null;
  onboardingComplete: boolean;
}

export interface PartnerSuggestionItem {
  candidateId: string;
  displayName: string;
  firstName: string;
  initials: string;
  institutionName: string | null;
  institutionShortName: string | null;
  departmentName: string | null;
  programmeType: 'full_time' | 'part_time' | null;
  academicLevel: string | null;
  activeSemester: 'first' | 'second' | null;
  studyStyle: 'quiet' | 'discussion' | 'mixed' | null;
  preferredSlot: string | null;
  studyTier: 'New' | 'Bronze' | 'Silver' | 'Gold';
  sameInstitution: boolean;
  sameDepartment: boolean;
  sameProgramme: boolean;
  sharedCourses: string[];
  preferredCourseMatches: string[];
  compatibilityTier: CompatibilityTier;
  compatibilityLabel: string;
  compatibilityReasons: string[];
}

export interface PartnerSuggestionsResponse {
  matchingEnabled: boolean;
  onboardingComplete: boolean;
  programmePoolReady: boolean;
  programmeCohortCount: number;
  minProgrammeCohortSize: number;
  scope: MatchingScope;
  totalCandidates: number;
  hasMore: boolean;
  items: PartnerSuggestionItem[];
}

export interface PartnerPersonSummary {
  userId: string;
  displayName: string;
  firstName: string;
  initials: string;
  institutionShortName: string | null;
  departmentName: string | null;
  programmeType: 'full_time' | 'part_time' | null;
  academicLevel: string | null;
  studyStyle: 'quiet' | 'discussion' | 'mixed' | null;
  preferredSlot: string | null;
  studyTier: 'New' | 'Bronze' | 'Silver' | 'Gold';
  contactHandle: string | null;
}

export interface PartnerLatestMessagePreview {
  id: string;
  bodyPreview: string;
  senderFirstName: string;
  isMine: boolean;
  isDeleted: boolean;
  createdAt: string;
}

export interface PartnerRequestItem {
  id: string;
  direction: 'incoming' | 'outgoing';
  status: PartnerRequestStatus;
  introNote: string | null;
  courseOfferingId: string | null;
  courseCode: string | null;
  threadId: string | null;
  expiresAt: string;
  respondedAt: string | null;
  createdAt: string;
  updatedAt: string;
  partner: PartnerPersonSummary;
  latestMessage?: PartnerLatestMessagePreview | null;
}

export interface PartnerRequestsOverviewResponse {
  incoming: PartnerRequestItem[];
  outgoing: PartnerRequestItem[];
  partners: PartnerRequestItem[];
  history: PartnerRequestItem[];
}

export interface AcceptPartnerRequestResponse {
  requestId: string;
  status: 'accepted';
  threadId: string;
}

export interface BlockedUserItem {
  blockedUserId: string;
  displayName: string;
  initials: string;
  institutionShortName: string | null;
  academicLevel: string | null;
  blockedAt: string;
}

export interface PartnerDmThreadSummary {
  threadId: string;
  matchRequestId: string;
  courseCode: string | null;
  partner: PartnerPersonSummary;
  latestMessage: PartnerLatestMessagePreview | null;
  lastActivityAt: string;
  createdAt: string;
}

export interface PartnerDmMessageReplyPreview {
  id: string;
  senderFirstName: string;
  bodyPreview: string;
  isDeleted: boolean;
}

export interface PartnerDmMessageItem {
  id: string;
  threadId: string;
  senderId: string;
  senderFirstName: string;
  senderDisplayName: string;
  senderInitials: string;
  isMine: boolean;
  body: string | null;
  isDeleted: boolean;
  editedAt: string | null;
  deletedAt: string | null;
  replyToMessageId: string | null;
  replyTo: PartnerDmMessageReplyPreview | null;
  clientMutationId: string | null;
  canEdit: boolean;
  canDelete: boolean;
  createdAt: string;
}

export interface PartnerDmMessagesPageResponse {
  threadId: string;
  matchRequestId: string;
  partner: PartnerPersonSummary;
  items: PartnerDmMessageItem[];
  hasMoreOlder: boolean;
  hasMoreNewer: boolean;
  nextBeforeCursor: { createdAt: string; id: string } | null;
}

// --- Swagger DTOs ---

export class UpdateMatchingPreferencesDto implements UpdateMatchingPreferencesInput {
  @ApiPropertyOptional({ example: true })
  optInMatching?: boolean;

  @ApiPropertyOptional({ enum: STUDY_STYLE_VALUES, example: 'mixed' })
  studyStyle?: (typeof STUDY_STYLE_VALUES)[number];

  @ApiPropertyOptional({ example: 'Weekday Evenings' })
  preferredSlot?: string;

  @ApiPropertyOptional({ example: true })
  matchingCrossInstitution?: boolean;

  @ApiPropertyOptional({ type: [String], example: ['CSC 301', 'CSC 305'] })
  matchingPreferredCourses?: string[];

  @ApiPropertyOptional({ type: String, nullable: true, example: '@tunde_cs' })
  contactHandle?: string | null;
}

export class CreatePartnerRequestDto implements CreatePartnerRequestInput {
  @ApiProperty({ format: 'uuid' })
  recipientId!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  courseOfferingId?: string | null;

  @ApiPropertyOptional({ maxLength: 140, nullable: true })
  introNote?: string | null;
}

export class BlockUserDto implements BlockUserInput {
  @ApiProperty({ format: 'uuid' })
  blockedUserId!: string;
}

export class SendPartnerDmMessageDto implements SendPartnerDmMessageInput {
  @ApiProperty({ minLength: 1, maxLength: 2000 })
  body!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  replyToMessageId?: string | null;

  @ApiPropertyOptional({ minLength: 8, maxLength: 128 })
  clientMutationId?: string;
}

export class EditPartnerDmMessageDto implements EditPartnerDmMessageInput {
  @ApiProperty({ minLength: 1, maxLength: 2000 })
  body!: string;
}

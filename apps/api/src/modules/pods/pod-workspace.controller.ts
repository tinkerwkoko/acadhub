import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { ApiErrorResponseDto, SUPABASE_BEARER_AUTH_NAME } from '../../docs/openapi';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { PodWorkspaceService } from './pod-workspace.service';
import {
  CreatePodLinkRequestDto,
  createPodLinkSchema,
  CreatePodNoteRequestDto,
  createPodNoteSchema,
  DEFAULT_POD_MESSAGES_LIMIT,
  listPodMessagesQuerySchema,
  MAX_POD_MESSAGES_LIMIT,
  SendPodMessageRequestDto,
  sendPodMessageSchema,
  SharePodMaterialRequestDto,
  sharePodMaterialSchema,
  UpdatePodLinkRequestDto,
  updatePodLinkSchema,
  UpdatePodNoteRequestDto,
  updatePodNoteSchema,
  workspaceResourceIdParamSchema,
  type CreatePodLinkInput,
  type CreatePodNoteInput,
  type DeleteWorkspaceResourceResponse,
  type ListPodMaterialsResponse,
  type ListPodMessagesQuery,
  type ListPodMessagesResponse,
  type PodMessageItem,
  type PodSharedLinkItem,
  type PodSharedMaterialItem,
  type PodSharedNoteItem,
  type SendPodMessageInput,
  type SharePodMaterialInput,
  type UpdatePodLinkInput,
  type UpdatePodNoteInput
} from './pod-workspace.types';
import { podIdParamSchema } from './pods.types';

@ApiTags('Pods')
@ApiBearerAuth(SUPABASE_BEARER_AUTH_NAME)
@UseGuards(SupabaseAuthGuard)
@Controller('pods/:podId')
export class PodWorkspaceController {
  constructor(private readonly workspaceService: PodWorkspaceService) {}

  // --- Shared Materials ---

  @Get('materials')
  @ApiOperation({
    summary: 'List authorized course materials shared in a Course Pod (members only)'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiOkResponse({ description: 'Pod shared materials and eligible course materials.' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ description: 'Only pod members can access pod materials.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'Course Pod not found.', type: ApiErrorResponseDto })
  listMaterials(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string
  ): Promise<ListPodMaterialsResponse> {
    return this.workspaceService.listMaterials(user, podId);
  }

  @Post('materials')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Share an authorized published course material into a Course Pod (members only)'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiBody({ type: SharePodMaterialRequestDto })
  @ApiCreatedResponse({ description: 'Shared material reference added to pod.' })
  @ApiBadRequestResponse({ description: 'Validation failed or material not in course.', type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ description: 'Only active pod members can share materials.', type: ApiErrorResponseDto })
  @ApiConflictResponse({ description: 'Material already shared in pod.', type: ApiErrorResponseDto })
  shareMaterial(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Body(new ZodValidationPipe(sharePodMaterialSchema)) body: SharePodMaterialInput
  ): Promise<PodSharedMaterialItem> {
    return this.workspaceService.shareMaterial(user, podId, body);
  }

  @Delete('materials/:sharedMaterialId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Remove a shared material from a Course Pod (sharer or pod leader)'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiParam({ name: 'sharedMaterialId', format: 'uuid' })
  @ApiOkResponse({ description: 'Shared material removed.' })
  removeSharedMaterial(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Param('sharedMaterialId', new ZodValidationPipe(workspaceResourceIdParamSchema))
    sharedMaterialId: string
  ): Promise<DeleteWorkspaceResourceResponse> {
    return this.workspaceService.removeSharedMaterial(user, podId, sharedMaterialId);
  }

  // --- Shared Links ---

  @Get('links')
  @ApiOperation({ summary: 'List links shared in a Course Pod (members only)' })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiOkResponse({ description: 'Pod shared links.' })
  listLinks(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string
  ): Promise<{ items: PodSharedLinkItem[] }> {
    return this.workspaceService.listLinks(user, podId);
  }

  @Post('links')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Share a validated http/https link in a Course Pod (members only)' })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiBody({ type: CreatePodLinkRequestDto })
  @ApiCreatedResponse({ description: 'Shared link created.' })
  createLink(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Body(new ZodValidationPipe(createPodLinkSchema)) body: CreatePodLinkInput
  ): Promise<PodSharedLinkItem> {
    return this.workspaceService.createLink(user, podId, body);
  }

  @Patch('links/:linkId')
  @ApiOperation({ summary: 'Edit a shared link (author or pod leader)' })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiParam({ name: 'linkId', format: 'uuid' })
  @ApiBody({ type: UpdatePodLinkRequestDto })
  @ApiOkResponse({ description: 'Shared link updated.' })
  updateLink(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Param('linkId', new ZodValidationPipe(workspaceResourceIdParamSchema)) linkId: string,
    @Body(new ZodValidationPipe(updatePodLinkSchema)) body: UpdatePodLinkInput
  ): Promise<PodSharedLinkItem> {
    return this.workspaceService.updateLink(user, podId, linkId, body);
  }

  @Delete('links/:linkId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a shared link (author or pod leader)' })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiParam({ name: 'linkId', format: 'uuid' })
  @ApiOkResponse({ description: 'Shared link deleted.' })
  deleteLink(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Param('linkId', new ZodValidationPipe(workspaceResourceIdParamSchema)) linkId: string
  ): Promise<DeleteWorkspaceResourceResponse> {
    return this.workspaceService.deleteLink(user, podId, linkId);
  }

  // --- Shared Notes ---

  @Get('notes')
  @ApiOperation({ summary: 'List notes shared in a Course Pod (members only)' })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiOkResponse({ description: 'Pod shared notes.' })
  listNotes(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string
  ): Promise<{ items: PodSharedNoteItem[] }> {
    return this.workspaceService.listNotes(user, podId);
  }

  @Post('notes')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a shared note in a Course Pod (members only)' })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiBody({ type: CreatePodNoteRequestDto })
  @ApiCreatedResponse({ description: 'Shared pod note created.' })
  createNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Body(new ZodValidationPipe(createPodNoteSchema)) body: CreatePodNoteInput
  ): Promise<PodSharedNoteItem> {
    return this.workspaceService.createNote(user, podId, body);
  }

  @Patch('notes/:noteId')
  @ApiOperation({ summary: 'Update a shared pod note (author or pod leader)' })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiParam({ name: 'noteId', format: 'uuid' })
  @ApiBody({ type: UpdatePodNoteRequestDto })
  @ApiOkResponse({ description: 'Shared pod note updated.' })
  updateNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Param('noteId', new ZodValidationPipe(workspaceResourceIdParamSchema)) noteId: string,
    @Body(new ZodValidationPipe(updatePodNoteSchema)) body: UpdatePodNoteInput
  ): Promise<PodSharedNoteItem> {
    return this.workspaceService.updateNote(user, podId, noteId, body);
  }

  @Delete('notes/:noteId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a shared pod note (author or pod leader)' })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiParam({ name: 'noteId', format: 'uuid' })
  @ApiOkResponse({ description: 'Shared pod note deleted.' })
  deleteNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Param('noteId', new ZodValidationPipe(workspaceResourceIdParamSchema)) noteId: string
  ): Promise<DeleteWorkspaceResourceResponse> {
    return this.workspaceService.deleteNote(user, podId, noteId);
  }

  // --- Persistent Pod Messages ---

  @Get('messages')
  @ApiOperation({
    summary: 'List paginated conversation messages for a Course Pod (members only)',
    description:
      'Returns messages in chronological order with cursor pagination (beforeCreatedAt/beforeId) for scrolling upward through older history, or afterCreatedAt for incremental updates.'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: `Page size (default ${DEFAULT_POD_MESSAGES_LIMIT}, max ${MAX_POD_MESSAGES_LIMIT}).`
  })
  @ApiQuery({ name: 'beforeCreatedAt', required: false, type: String })
  @ApiQuery({ name: 'beforeId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'afterCreatedAt', required: false, type: String })
  @ApiOkResponse({ description: 'Paginated pod messages.' })
  listMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Query(new ZodValidationPipe(listPodMessagesQuerySchema)) query: ListPodMessagesQuery
  ): Promise<ListPodMessagesResponse> {
    return this.workspaceService.listMessages(user, podId, query);
  }

  @Post('messages')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Send a message in a Course Pod conversation (active members only)' })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiBody({ type: SendPodMessageRequestDto })
  @ApiCreatedResponse({ description: 'Message persisted and returned.' })
  sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Body(new ZodValidationPipe(sendPodMessageSchema)) body: SendPodMessageInput
  ): Promise<PodMessageItem> {
    return this.workspaceService.sendMessage(user, podId, body);
  }
}


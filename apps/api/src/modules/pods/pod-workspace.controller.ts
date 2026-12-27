import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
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
  EditPodMessageRequestDto,
  editPodMessageSchema,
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
  type EditPodMessageInput,
  type ListPodFilesResponse,
  type ListPodMaterialsResponse,
  type ListPodMessagesQuery,
  type ListPodMessagesResponse,
  type PodFileAccessResponse,
  type PodMessageItem,
  type PodSharedFileItem,
  type PodSharedLinkItem,
  type PodSharedMaterialItem,
  type PodSharedNoteItem,
  type SendPodMessageInput,
  type SharePodMaterialInput,
  type UpdatePodLinkInput,
  type UpdatePodNoteInput,
  type UploadedPodMessageMediaResponse
} from './pod-workspace.types';
import { podIdParamSchema } from './pods.types';

@ApiTags('Pods')
@ApiBearerAuth(SUPABASE_BEARER_AUTH_NAME)
@UseGuards(SupabaseAuthGuard)
@Controller('pods/:podId')
export class PodWorkspaceController {
  constructor(private readonly workspaceService: PodWorkspaceService) {}

  // --- Pod-Restricted File Uploads & Sharing (Current Members Only) ---

  @Get('files')
  @ApiOperation({
    summary: 'List private files uploaded into a Course Pod (members only)'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiOkResponse({ description: 'Pod shared files and upload policy.' })
  listFiles(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string
  ): Promise<ListPodFilesResponse> {
    return this.workspaceService.listFiles(user, podId);
  }

  @Post('files')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Upload a private study file into a Course Pod (active members only, max 10 MB)',
    description:
      'Accepts binary application/octet-stream with X-AcadHub-Filename header (URI-encoded). Validates magic bytes server-side (PDF, PNG, JPEG, WebP, plain text) and stores privately per pod.'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiCreatedResponse({ description: 'Uploaded pod file metadata.' })
  uploadFile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Req() request: FastifyRequest,
    @Headers('x-acadhub-filename') rawFilenameHeader?: string,
    @Headers('x-acadhub-title') rawTitleHeader?: string,
    @Headers('x-acadhub-description') rawDescHeader?: string
  ): Promise<PodSharedFileItem> {
    const rawBody = request.body;
    if (!Buffer.isBuffer(rawBody)) {
      throw new BadRequestException(
        'Send the file as binary application/octet-stream with an X-AcadHub-Filename header.'
      );
    }

    const safeDecode = (val: string | undefined): string | undefined => {
      if (!val) return undefined;
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    };

    return this.workspaceService.uploadFile(user, podId, {
      buffer: rawBody,
      rawFilename: safeDecode(rawFilenameHeader),
      rawTitle: safeDecode(rawTitleHeader),
      rawDescription: safeDecode(rawDescHeader)
    });
  }

  @Get('files/:fileId/view')
  @ApiOperation({
    summary: 'Stream a pod file inline for protected in-app viewing (current pod members only, supports Range)'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiParam({ name: 'fileId', format: 'uuid' })
  @ApiOkResponse({ description: 'Inline file stream for authenticated pod members.' })
  async viewPodFile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Param('fileId', new ZodValidationPipe(workspaceResourceIdParamSchema)) fileId: string,
    @Headers('range') rangeHeader: string | undefined,
    @Res() reply: FastifyReply
  ): Promise<void> {
    const streamed = await this.workspaceService.streamFileForView(user, podId, fileId, rangeHeader);
    reply
      .code(streamed.media.status)
      .header('Content-Type', streamed.media.contentType)
      .header('Content-Disposition', 'inline')
      .header('Cache-Control', 'private, no-store, max-age=0')
      .header('Accept-Ranges', streamed.media.acceptRanges)
      .header('X-AcadHub-Access-Mode', 'view');
    if (streamed.media.contentRange) {
      reply.header('Content-Range', streamed.media.contentRange);
    }
    if (streamed.media.status !== 416) {
      reply.header('Content-Length', String(streamed.media.contentLength));
    }
    reply.send(streamed.media.status === 416 ? null : streamed.media.buffer);
  }

  @Get('files/:fileId/offline')
  @ApiOperation({
    summary: 'Stream a pod PDF for controlled user-scoped offline reading in IndexedDB (current pod members only)'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiParam({ name: 'fileId', format: 'uuid' })
  @ApiOkResponse({ description: 'Controlled inline PDF stream for app-managed offline reading.' })
  async streamPodFileOffline(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Param('fileId', new ZodValidationPipe(workspaceResourceIdParamSchema)) fileId: string,
    @Res() reply: FastifyReply
  ): Promise<void> {
    const streamed = await this.workspaceService.streamFileForOffline(user, podId, fileId);
    reply
      .code(200)
      .header('Content-Type', streamed.media.contentType)
      .header('Content-Disposition', 'inline')
      .header('Cache-Control', 'private, no-store, max-age=0')
      .header('Content-Length', String(streamed.media.contentLength))
      .header('X-AcadHub-Access-Mode', 'offline')
      .send(streamed.media.buffer);
  }

  @Get('files/:fileId/download')
  @ApiOperation({
    summary: 'Download the original uploaded pod file (strictly uploader/owner only)'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiParam({ name: 'fileId', format: 'uuid' })
  @ApiOkResponse({ description: 'Original uploaded pod file stream (uploader only).' })
  async downloadOriginalPodFile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Param('fileId', new ZodValidationPipe(workspaceResourceIdParamSchema)) fileId: string,
    @Res() reply: FastifyReply
  ): Promise<void> {
    const streamed = await this.workspaceService.streamFileForOwnerDownload(user, podId, fileId);
    reply
      .code(200)
      .header('Content-Type', streamed.media.contentType)
      .header('Content-Disposition', `attachment; filename="${streamed.filename}"`)
      .header('Cache-Control', 'private, no-store, max-age=0')
      .header('Content-Length', String(streamed.media.contentLength))
      .header('X-AcadHub-Access-Mode', 'download')
      .send(streamed.media.buffer);
  }

  @Get('files/:fileId/access')
  @ApiOperation({
    summary: 'Issue a short-lived signed download URL for a pod file (strictly uploader/owner only)'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiParam({ name: 'fileId', format: 'uuid' })
  @ApiQuery({ name: 'download', required: false, type: String })
  @ApiOkResponse({ description: 'Short-lived signed file access URL.' })
  getFileAccessUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Param('fileId', new ZodValidationPipe(workspaceResourceIdParamSchema)) fileId: string,
    @Query('download') download?: string
  ): Promise<PodFileAccessResponse> {
    return this.workspaceService.getFileAccessUrl(user, podId, fileId, download !== '0');
  }

  @Delete('files/:fileId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Delete an uploaded pod file (uploader or pod leader only)'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiParam({ name: 'fileId', format: 'uuid' })
  @ApiOkResponse({ description: 'Pod file removed.' })
  deleteFile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Param('fileId', new ZodValidationPipe(workspaceResourceIdParamSchema)) fileId: string
  ): Promise<DeleteWorkspaceResourceResponse> {
    return this.workspaceService.deleteFile(user, podId, fileId);
  }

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
  @ApiQuery({ name: 'aroundMessageId', required: false, format: 'uuid' })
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
  @ApiOperation({
    summary: 'Send a text, image, or voice-note message in a Course Pod conversation (active members only)'
  })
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

  @Patch('messages/:messageId')
  @ApiOperation({ summary: 'Edit your own message in a Course Pod conversation (sender only)' })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiParam({ name: 'messageId', format: 'uuid' })
  @ApiBody({ type: EditPodMessageRequestDto })
  @ApiOkResponse({ description: 'Message updated.' })
  @ApiForbiddenResponse({ description: 'Only the message sender can edit this message.', type: ApiErrorResponseDto })
  editMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Param('messageId', new ZodValidationPipe(workspaceResourceIdParamSchema)) messageId: string,
    @Body(new ZodValidationPipe(editPodMessageSchema)) body: EditPodMessageInput
  ): Promise<PodMessageItem> {
    return this.workspaceService.editMessage(user, podId, messageId, body);
  }

  @Delete('messages/:messageId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Delete your own message in a Course Pod conversation (sender only; preserves quoted reply tombstone)'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiParam({ name: 'messageId', format: 'uuid' })
  @ApiOkResponse({ description: 'Message soft-deleted and attachments removed.' })
  @ApiForbiddenResponse({ description: 'Only the message sender can delete this message.', type: ApiErrorResponseDto })
  deleteMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Param('messageId', new ZodValidationPipe(workspaceResourceIdParamSchema)) messageId: string
  ): Promise<PodMessageItem> {
    return this.workspaceService.deleteMessage(user, podId, messageId);
  }

  @Post('messages/media')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Upload a private image or voice note attachment for a Course Pod message (active members only, max 5 MB)'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiCreatedResponse({ description: 'Uploaded message media metadata.' })
  uploadMessageMedia(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Req() request: FastifyRequest,
    @Headers('x-acadhub-media-kind') rawKindHeader?: string,
    @Headers('x-acadhub-filename') rawFilenameHeader?: string,
    @Headers('x-acadhub-duration-sec') rawDurationHeader?: string,
    @Headers('x-acadhub-width') rawWidthHeader?: string,
    @Headers('x-acadhub-height') rawHeightHeader?: string
  ): Promise<UploadedPodMessageMediaResponse> {
    const rawBody = request.body;
    if (!Buffer.isBuffer(rawBody)) {
      throw new BadRequestException(
        'Send media as binary application/octet-stream with X-AcadHub-Media-Kind and X-AcadHub-Filename headers.'
      );
    }

    const mediaKind =
      rawKindHeader === 'voice_note'
        ? 'voice_note'
        : rawKindHeader === 'image'
          ? 'image'
          : null;
    if (!mediaKind) {
      throw new BadRequestException(
        'X-AcadHub-Media-Kind header must be "image" or "voice_note".'
      );
    }

    const safeDecode = (val: string | undefined): string | undefined => {
      if (!val) return undefined;
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    };

    const parseOptionalInt = (val: string | undefined): number | null => {
      if (!val) return null;
      const num = Number(val);
      return Number.isInteger(num) ? num : null;
    };

    return this.workspaceService.uploadMessageMedia(user, podId, {
      buffer: rawBody,
      rawFilename: safeDecode(rawFilenameHeader),
      mediaKind,
      durationSec: parseOptionalInt(rawDurationHeader),
      width: parseOptionalInt(rawWidthHeader),
      height: parseOptionalInt(rawHeightHeader)
    });
  }

  @Delete('messages/media/:attachmentId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Discard an unsent staged message attachment (uploader only)' })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiParam({ name: 'attachmentId', format: 'uuid' })
  @ApiOkResponse({ description: 'Staged attachment discarded.' })
  discardMessageMedia(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Param('attachmentId', new ZodValidationPipe(workspaceResourceIdParamSchema))
    attachmentId: string
  ): Promise<DeleteWorkspaceResourceResponse> {
    return this.workspaceService.discardMessageMedia(user, podId, attachmentId);
  }

  @Get('messages/media/:attachmentId/stream')
  @ApiOperation({
    summary: 'Stream a private Course Pod message image or voice note (current pod members only, supports Range)'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiParam({ name: 'attachmentId', format: 'uuid' })
  @ApiOkResponse({ description: 'Authenticated inline media stream.' })
  async streamMessageMedia(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Param('attachmentId', new ZodValidationPipe(workspaceResourceIdParamSchema))
    attachmentId: string,
    @Headers('range') rangeHeader: string | undefined,
    @Res() reply: FastifyReply
  ): Promise<void> {
    const streamed = await this.workspaceService.streamMessageMedia(
      user,
      podId,
      attachmentId,
      rangeHeader
    );
    reply
      .code(streamed.media.status)
      .header('Content-Type', streamed.media.contentType)
      .header('Content-Disposition', 'inline')
      .header('Cache-Control', 'private, no-store, max-age=0')
      .header('Accept-Ranges', streamed.media.acceptRanges);
    if (streamed.media.contentRange) {
      reply.header('Content-Range', streamed.media.contentRange);
    }
    if (streamed.media.status !== 416) {
      reply.header('Content-Length', String(streamed.media.contentLength));
    }
    reply.send(streamed.media.status === 416 ? null : streamed.media.buffer);
  }
}


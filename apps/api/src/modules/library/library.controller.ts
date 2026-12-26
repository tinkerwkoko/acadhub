import {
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
  Res,
  UseGuards
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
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
import { LibraryService } from './library.service';
import {
  CreateBookmarkRequestDto,
  createBookmarkSchema,
  CreateTopicNoteRequestDto,
  createTopicNoteSchema,
  DeleteLibraryItemResponseDto,
  LibraryBookmarkItemDto,
  LibraryNoteItemDto,
  LibraryOverviewResponseDto,
  ListLibraryNotesResponseDto,
  libraryMaterialIdParamSchema,
  listCourseBankQuerySchema,
  listNotesQuerySchema,
  libraryNoteIdParamSchema,
  libraryTopicIdParamSchema,
  UpdateTopicNoteRequestDto,
  updateTopicNoteSchema,
  type CourseBankResponse,
  type CreateBookmarkInput,
  type CreateTopicNoteInput,
  type DeleteLibraryItemResponse,
  type LibraryBookmarkItem,
  type LibraryMaterialAccessResponse,
  type LibraryNoteItem,
  type LibraryOverviewResponse,
  type ListCourseBankQuery,
  type ListNotesQuery,
  type UpdateTopicNoteInput
} from './library.types';

@ApiTags('Library')
@ApiBearerAuth(SUPABASE_BEARER_AUTH_NAME)
@UseGuards(SupabaseAuthGuard)
@Controller('library')
export class LibraryController {
  constructor(private readonly libraryService: LibraryService) {}

  @Get('overview')
  @ApiOperation({
    summary: 'Get authenticated student Library overview',
    description:
      'Returns the student bookmarked topics, private personal topic notes, published materials for enrolled courses, and live summary counts.'
  })
  @ApiOkResponse({ description: 'Library overview.', type: LibraryOverviewResponseDto })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  getOverview(@CurrentUser() user: AuthenticatedUser): Promise<LibraryOverviewResponse> {
    return this.libraryService.getOverview(user);
  }

  @Get('bank')
  @ApiOperation({
    summary: 'Search and filter the Shared Course Bank for enrolled courses',
    description:
      'Returns published, moderated course materials scoped strictly to the authenticated student enrolled courses with course, topic, session, and keyword filters. Never exposes private Course Pod files or direct original downloads to non-owners.'
  })
  @ApiQuery({ name: 'courseSlug', required: false, type: String })
  @ApiQuery({ name: 'canonicalCourseId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'topicId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'kind', required: false, enum: ['past_question', 'lecture_note', 'handout', 'media'] })
  @ApiQuery({ name: 'semester', required: false, enum: ['first', 'second'] })
  @ApiQuery({ name: 'academicSession', required: false, type: String })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'offset', required: false, type: Number })
  @ApiOkResponse({ description: 'Filtered Shared Course Bank materials.' })
  @ApiBadRequestResponse({ description: 'Invalid filter query.', type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  listCourseBank(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(listCourseBankQuerySchema)) query: ListCourseBankQuery
  ): Promise<CourseBankResponse> {
    return this.libraryService.listCourseBank(user, query);
  }

  @Get('materials/:materialId/view')
  @ApiOperation({
    summary:
      'Stream a published course material inline for protected in-app reading (enrolled students only, supports Range)'
  })
  @ApiParam({ name: 'materialId', format: 'uuid' })
  @ApiOkResponse({ description: 'Inline PDF stream for authenticated in-app reading.' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ description: 'Student is not enrolled in this course.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'Course material not found.', type: ApiErrorResponseDto })
  async viewMaterial(
    @CurrentUser() user: AuthenticatedUser,
    @Param('materialId', new ZodValidationPipe(libraryMaterialIdParamSchema)) materialId: string,
    @Headers('range') rangeHeader: string | undefined,
    @Res() reply: FastifyReply
  ): Promise<void> {
    const streamed = await this.libraryService.streamMaterialForView(user, materialId, rangeHeader);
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

  @Get('materials/:materialId/offline')
  @ApiOperation({
    summary:
      'Stream a published course PDF for controlled user-scoped offline reading in IndexedDB (enrolled students only)'
  })
  @ApiParam({ name: 'materialId', format: 'uuid' })
  @ApiOkResponse({ description: 'Controlled inline PDF stream for app-managed offline reading.' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ description: 'Student is not enrolled in this course.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'Course material not found.', type: ApiErrorResponseDto })
  async streamOfflineMaterial(
    @CurrentUser() user: AuthenticatedUser,
    @Param('materialId', new ZodValidationPipe(libraryMaterialIdParamSchema)) materialId: string,
    @Res() reply: FastifyReply
  ): Promise<void> {
    const streamed = await this.libraryService.streamMaterialForOffline(user, materialId);
    reply
      .code(200)
      .header('Content-Type', streamed.media.contentType)
      .header('Content-Disposition', 'inline')
      .header('Cache-Control', 'private, no-store, max-age=0')
      .header('Content-Length', String(streamed.media.contentLength))
      .header('X-AcadHub-Access-Mode', 'offline')
      .header('X-AcadHub-Offline-Ttl-Days', String(streamed.offlineTtlDays))
      .send(streamed.media.buffer);
  }

  @Get('materials/:materialId/download')
  @ApiOperation({
    summary: 'Download the original published course material (strictly uploader/owner only)'
  })
  @ApiParam({ name: 'materialId', format: 'uuid' })
  @ApiOkResponse({ description: 'Original course material attachment stream (uploader only).' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  @ApiForbiddenResponse({
    description: 'Only the original uploader enrolled in this course can download the original file.',
    type: ApiErrorResponseDto
  })
  @ApiNotFoundResponse({ description: 'Course material not found.', type: ApiErrorResponseDto })
  async downloadOriginalMaterial(
    @CurrentUser() user: AuthenticatedUser,
    @Param('materialId', new ZodValidationPipe(libraryMaterialIdParamSchema)) materialId: string,
    @Res() reply: FastifyReply
  ): Promise<void> {
    const streamed = await this.libraryService.streamMaterialForOwnerDownload(user, materialId);
    reply
      .code(200)
      .header('Content-Type', streamed.media.contentType)
      .header('Content-Disposition', `attachment; filename="${streamed.filename}"`)
      .header('Cache-Control', 'private, no-store, max-age=0')
      .header('Content-Length', String(streamed.media.contentLength))
      .header('X-AcadHub-Access-Mode', 'download')
      .send(streamed.media.buffer);
  }

  @Get('materials/:materialId/access')
  @ApiOperation({
    summary: 'Issue a short-lived signed download URL for an authorized course material (strictly uploader/owner only)'
  })
  @ApiParam({ name: 'materialId', format: 'uuid' })
  @ApiQuery({ name: 'download', required: false, type: String })
  @ApiOkResponse({ description: 'Short-lived signed material access URL (uploader only).' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  @ApiForbiddenResponse({
    description: 'Only the original uploader can request direct download access.',
    type: ApiErrorResponseDto
  })
  @ApiNotFoundResponse({ description: 'Course material not found.', type: ApiErrorResponseDto })
  getMaterialAccessUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Param('materialId', new ZodValidationPipe(libraryMaterialIdParamSchema)) materialId: string,
    @Query('download') download?: string
  ): Promise<LibraryMaterialAccessResponse> {
    return this.libraryService.getMaterialAccessUrl(user, materialId, download !== '0');
  }

  @Post('bookmarks')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Bookmark a course topic for the authenticated student'
  })
  @ApiBody({ type: CreateBookmarkRequestDto })
  @ApiCreatedResponse({ description: 'Bookmarked topic.', type: LibraryBookmarkItemDto })
  @ApiBadRequestResponse({ description: 'Invalid topicId.', type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'Course topic not found.', type: ApiErrorResponseDto })
  addBookmark(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createBookmarkSchema)) body: CreateBookmarkInput
  ): Promise<LibraryBookmarkItem> {
    return this.libraryService.addBookmark(user, body);
  }

  @Delete('bookmarks/:topicId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Remove a bookmarked course topic for the authenticated student'
  })
  @ApiParam({ name: 'topicId', format: 'uuid' })
  @ApiOkResponse({ description: 'Bookmark removed.', type: DeleteLibraryItemResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid topicId.', type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  removeBookmark(
    @CurrentUser() user: AuthenticatedUser,
    @Param('topicId', new ZodValidationPipe(libraryTopicIdParamSchema)) topicId: string
  ): Promise<DeleteLibraryItemResponse> {
    return this.libraryService.removeBookmark(user, topicId);
  }

  @Get('notes')
  @ApiOperation({
    summary: 'List private personal course and topic notes for the authenticated student'
  })
  @ApiQuery({ name: 'topicId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'canonicalCourseId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'courseSlug', required: false, type: String })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'unassignedOnly', required: false, type: Boolean })
  @ApiOkResponse({ description: 'Personal course and topic notes.', type: ListLibraryNotesResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid filter query.', type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  listNotes(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(listNotesQuerySchema)) query: ListNotesQuery
  ): Promise<{ items: LibraryNoteItem[] }> {
    return this.libraryService.listNotes(user, query);
  }

  @Post('notes')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a private personal topic note'
  })
  @ApiBody({ type: CreateTopicNoteRequestDto })
  @ApiCreatedResponse({ description: 'Personal topic note created.', type: LibraryNoteItemDto })
  @ApiBadRequestResponse({ description: 'Validation failed.', type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'Course topic not found.', type: ApiErrorResponseDto })
  createNote(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createTopicNoteSchema)) body: CreateTopicNoteInput
  ): Promise<LibraryNoteItem> {
    return this.libraryService.createNote(user, body);
  }

  @Patch('notes/:noteId')
  @ApiOperation({
    summary: 'Update a private personal topic note'
  })
  @ApiParam({ name: 'noteId', format: 'uuid' })
  @ApiBody({ type: UpdateTopicNoteRequestDto })
  @ApiOkResponse({ description: 'Personal topic note updated.', type: LibraryNoteItemDto })
  @ApiBadRequestResponse({ description: 'Validation failed.', type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'Personal topic note not found.', type: ApiErrorResponseDto })
  updateNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('noteId', new ZodValidationPipe(libraryNoteIdParamSchema)) noteId: string,
    @Body(new ZodValidationPipe(updateTopicNoteSchema)) body: UpdateTopicNoteInput
  ): Promise<LibraryNoteItem> {
    return this.libraryService.updateNote(user, noteId, body);
  }

  @Delete('notes/:noteId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Delete a private personal topic note'
  })
  @ApiParam({ name: 'noteId', format: 'uuid' })
  @ApiOkResponse({ description: 'Personal topic note deleted.', type: DeleteLibraryItemResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid noteId.', type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'Personal topic note not found.', type: ApiErrorResponseDto })
  deleteNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('noteId', new ZodValidationPipe(libraryNoteIdParamSchema)) noteId: string
  ): Promise<DeleteLibraryItemResponse> {
    return this.libraryService.deleteNote(user, noteId);
  }
}


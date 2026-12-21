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
  ApiCreatedResponse,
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
  listNotesQuerySchema,
  libraryNoteIdParamSchema,
  libraryTopicIdParamSchema,
  UpdateTopicNoteRequestDto,
  updateTopicNoteSchema,
  type CreateBookmarkInput,
  type CreateTopicNoteInput,
  type DeleteLibraryItemResponse,
  type LibraryBookmarkItem,
  type LibraryMaterialAccessResponse,
  type LibraryNoteItem,
  type LibraryOverviewResponse,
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

  @Get('materials/:materialId/access')
  @ApiOperation({
    summary: 'Issue a short-lived signed download URL for an authorized course material (enrolled students only)'
  })
  @ApiParam({ name: 'materialId', format: 'uuid' })
  @ApiQuery({ name: 'download', required: false, type: String })
  @ApiOkResponse({ description: 'Short-lived signed material access URL.' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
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
    summary: 'List private personal topic notes for the authenticated student'
  })
  @ApiQuery({ name: 'topicId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'courseSlug', required: false, type: String })
  @ApiOkResponse({ description: 'Personal topic notes.', type: ListLibraryNotesResponseDto })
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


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
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags
} from '@nestjs/swagger';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { ApiErrorResponseDto, SUPABASE_BEARER_AUTH_NAME } from '../../docs/openapi';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { MatchingService } from './matching.service';
import { PartnerDmService } from './partner-dm.service';
import {
  BlockUserDto,
  blockUserBodySchema,
  blockedUserIdParamSchema,
  CreatePartnerRequestDto,
  createPartnerRequestSchema,
  EditPartnerDmMessageDto,
  editPartnerDmMessageSchema,
  listPartnerDmMessagesQuerySchema,
  listSuggestionsQuerySchema,
  MATCHING_SCOPE_VALUES,
  requestIdParamSchema,
  SendPartnerDmMessageDto,
  sendPartnerDmMessageSchema,
  threadIdParamSchema,
  threadMessageParamSchema,
  UpdateMatchingPreferencesDto,
  updateMatchingPreferencesSchema,
  type BlockUserInput,
  type CreatePartnerRequestInput,
  type EditPartnerDmMessageInput,
  type ListPartnerDmMessagesQuery,
  type ListSuggestionsQuery,
  type SendPartnerDmMessageInput,
  type UpdateMatchingPreferencesInput
} from './matching.types';

@ApiTags('Matching')
@ApiBearerAuth(SUPABASE_BEARER_AUTH_NAME)
@UseGuards(SupabaseAuthGuard)
@Controller('matching')
export class MatchingController {
  constructor(
    private readonly matchingService: MatchingService,
    private readonly partnerDmService: PartnerDmService
  ) {}

  // --- Discovery & Preferences ---

  @Get('suggestions')
  @ApiOperation({ summary: 'Discover compatible 1-to-1 study partner candidates' })
  @ApiQuery({ name: 'scope', required: false, enum: MATCHING_SCOPE_VALUES })
  @ApiQuery({ name: 'courseCode', required: false, type: String })
  @ApiQuery({ name: 'studyStyle', required: false, enum: ['quiet', 'discussion', 'mixed'] })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'offset', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'Ranked compatible study partner candidates' })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  async getSuggestions(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(listSuggestionsQuerySchema)) query: ListSuggestionsQuery
  ) {
    return this.matchingService.getSuggestions(user, query);
  }

  @Get('preferences')
  @ApiOperation({ summary: 'Get authenticated student matching preferences' })
  @ApiResponse({ status: 200, description: 'Current matching preferences' })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  async getPreferences(@CurrentUser() user: AuthenticatedUser) {
    return this.matchingService.getPreferences(user);
  }

  @Patch('preferences')
  @ApiOperation({ summary: 'Update authenticated student matching preferences' })
  @ApiBody({ type: UpdateMatchingPreferencesDto })
  @ApiResponse({ status: 200, description: 'Updated matching preferences' })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  async updatePreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateMatchingPreferencesSchema))
    body: UpdateMatchingPreferencesInput
  ) {
    return this.matchingService.updatePreferences(user, body);
  }

  // --- Partner Requests & Partnership Lifecycle ---

  @Get('requests')
  @ApiOperation({ summary: 'List incoming, outgoing, accepted, and historical partner requests' })
  @ApiResponse({ status: 200, description: 'Grouped partner requests and accepted partnerships' })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  async listRequests(@CurrentUser() user: AuthenticatedUser) {
    return this.matchingService.listRequests(user);
  }

  @Post('requests')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Send a 1-to-1 study partner request' })
  @ApiBody({ type: CreatePartnerRequestDto })
  @ApiResponse({ status: 201, description: 'Partner request created' })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  async createRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPartnerRequestSchema)) body: CreatePartnerRequestInput
  ) {
    return this.matchingService.createRequest(user, body);
  }

  @Post('requests/:requestId/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept a pending incoming study partner request and open 1-to-1 DM' })
  @ApiParam({ name: 'requestId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Partner request accepted and private DM created' })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  async acceptRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(requestIdParamSchema)) params: { requestId: string }
  ) {
    return this.matchingService.acceptRequest(user, params.requestId);
  }

  @Post('requests/:requestId/decline')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Decline a pending incoming study partner request' })
  @ApiParam({ name: 'requestId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Partner request declined' })
  async declineRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(requestIdParamSchema)) params: { requestId: string }
  ) {
    return this.matchingService.declineRequest(user, params.requestId);
  }

  @Post('requests/:requestId/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel an outgoing pending study partner request' })
  @ApiParam({ name: 'requestId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Partner request cancelled' })
  async cancelRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(requestIdParamSchema)) params: { requestId: string }
  ) {
    return this.matchingService.cancelRequest(user, params.requestId);
  }

  @Post('partners/:requestId/remove')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove an existing accepted study partner and revoke DM access' })
  @ApiParam({ name: 'requestId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Study partnership removed' })
  async removePartner(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(requestIdParamSchema)) params: { requestId: string }
  ) {
    return this.matchingService.removePartner(user, params.requestId);
  }

  // --- User Blocks ---

  @Get('blocks')
  @ApiOperation({ summary: 'List students blocked by the authenticated user' })
  @ApiResponse({ status: 200, description: 'Blocked users list' })
  async listBlocks(@CurrentUser() user: AuthenticatedUser) {
    return this.matchingService.listBlocks(user);
  }

  @Post('blocks')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Block a student and immediately revoke any partnership or requests' })
  @ApiBody({ type: BlockUserDto })
  @ApiResponse({ status: 200, description: 'User blocked' })
  async blockUser(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(blockUserBodySchema)) body: BlockUserInput
  ) {
    return this.matchingService.blockUser(user, body.blockedUserId);
  }

  @Delete('blocks/:blockedUserId')
  @ApiOperation({ summary: 'Unblock a previously blocked student' })
  @ApiParam({ name: 'blockedUserId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'User unblocked' })
  async unblockUser(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(blockedUserIdParamSchema)) params: { blockedUserId: string }
  ) {
    return this.matchingService.unblockUser(user, params.blockedUserId);
  }

  // --- Private 1-to-1 Partner Direct Messaging (Strictly separate from Course Pods) ---

  @Get('threads')
  @ApiOperation({ summary: 'List active 1-to-1 study partner DM conversations' })
  @ApiResponse({ status: 200, description: 'Active partner DM threads with latest previews' })
  async listThreads(@CurrentUser() user: AuthenticatedUser) {
    return this.partnerDmService.listThreads(user);
  }

  @Get('threads/:threadId/messages')
  @ApiOperation({ summary: 'Fetch paginated message history for an accepted 1-to-1 partner DM' })
  @ApiParam({ name: 'threadId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Partner DM message window' })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  async listThreadMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(threadIdParamSchema)) params: { threadId: string },
    @Query(new ZodValidationPipe(listPartnerDmMessagesQuerySchema))
    query: ListPartnerDmMessagesQuery
  ) {
    return this.partnerDmService.listMessages(user, params.threadId, query);
  }

  @Post('threads/:threadId/messages')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Send a text message in an accepted 1-to-1 partner DM' })
  @ApiParam({ name: 'threadId', format: 'uuid' })
  @ApiBody({ type: SendPartnerDmMessageDto })
  @ApiResponse({ status: 201, description: 'Message sent' })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  async sendThreadMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(threadIdParamSchema)) params: { threadId: string },
    @Body(new ZodValidationPipe(sendPartnerDmMessageSchema)) body: SendPartnerDmMessageInput
  ) {
    return this.partnerDmService.sendMessage(user, params.threadId, body);
  }

  @Patch('threads/:threadId/messages/:messageId')
  @ApiOperation({ summary: 'Edit your own message in an accepted 1-to-1 partner DM' })
  @ApiParam({ name: 'threadId', format: 'uuid' })
  @ApiParam({ name: 'messageId', format: 'uuid' })
  @ApiBody({ type: EditPartnerDmMessageDto })
  @ApiResponse({ status: 200, description: 'Message edited' })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  async editThreadMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(threadMessageParamSchema))
    params: { threadId: string; messageId: string },
    @Body(new ZodValidationPipe(editPartnerDmMessageSchema)) body: EditPartnerDmMessageInput
  ) {
    return this.partnerDmService.editMessage(user, params.threadId, params.messageId, body);
  }

  @Delete('threads/:threadId/messages/:messageId')
  @ApiOperation({ summary: 'Soft-delete your own message in an accepted 1-to-1 partner DM' })
  @ApiParam({ name: 'threadId', format: 'uuid' })
  @ApiParam({ name: 'messageId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Message soft-deleted' })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  async deleteThreadMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(threadMessageParamSchema))
    params: { threadId: string; messageId: string }
  ) {
    return this.partnerDmService.deleteMessage(user, params.threadId, params.messageId);
  }
}

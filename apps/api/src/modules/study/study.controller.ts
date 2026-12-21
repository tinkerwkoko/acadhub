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
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { StudyService } from './study.service';
import {
  completeStudyTimerSchema,
  createStudySessionSchema,
  createStudyTimerSchema,
  listStudySessionsQuerySchema,
  logTimerSegmentSchema,
  studyAnalyticsQuerySchema,
  timerIdParamSchema,
  updateStudyTimerSchema,
  type CompleteStudyTimerInput,
  type CompleteTimerResponse,
  type CreateStudySessionInput,
  type CreateStudySessionResponse,
  type CreateStudyTimerInput,
  type DeleteStudyTimerResponse,
  type ListStudySessionsQuery,
  type ListStudySessionsResponse,
  type ListStudyTimersResponse,
  type LogTimerSegmentInput,
  type LogTimerSegmentResponse,
  type StudyAnalyticsQuery,
  type StudyAnalyticsResponse,
  type StudyTimerResponse,
  type UpdateStudyTimerInput
} from './study.types';

@ApiTags('Study Timers, Sessions & Analytics')
@ApiBearerAuth(SUPABASE_BEARER_AUTH_NAME)
@UseGuards(SupabaseAuthGuard)
@Controller('study')
export class StudyController {
  constructor(private readonly studyService: StudyService) {}

  // --- Timers ---

  @Get('timers')
  @ApiOperation({
    summary: 'List authenticated student study timers with server-calculated remaining time'
  })
  @ApiOkResponse({ description: 'Student timers and server reference timestamp.' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  listTimers(@CurrentUser() user: AuthenticatedUser): Promise<ListStudyTimersResponse> {
    return this.studyService.listTimers(user);
  }

  @Post('timers')
  @ApiOperation({
    summary: 'Create a persistent study timer for an enrolled course (max 5 timers per student)'
  })
  @ApiCreatedResponse({ description: 'Created study timer.' })
  @ApiBadRequestResponse({ description: 'Invalid duration or course ID.', type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ description: 'Course is not in the student enrollments.', type: ApiErrorResponseDto })
  @ApiConflictResponse({ description: 'Maximum of 5 timers reached.', type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  createTimer(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createStudyTimerSchema)) body: CreateStudyTimerInput
  ): Promise<StudyTimerResponse> {
    return this.studyService.createTimer(user, body);
  }

  @Patch('timers/:timerId')
  @ApiOperation({ summary: 'Update a paused, idle, or completed study timer name or duration' })
  @ApiParam({ name: 'timerId', format: 'uuid' })
  @ApiOkResponse({ description: 'Updated study timer.' })
  @ApiConflictResponse({ description: 'Cannot edit while timer is running.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'Timer not found.', type: ApiErrorResponseDto })
  updateTimer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('timerId', new ZodValidationPipe(timerIdParamSchema)) timerId: string,
    @Body(new ZodValidationPipe(updateStudyTimerSchema)) body: UpdateStudyTimerInput
  ): Promise<StudyTimerResponse> {
    return this.studyService.updateTimer(user, timerId, body);
  }

  @Post('timers/:timerId/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start an idle or completed study timer (enforces single active running timer)' })
  @ApiParam({ name: 'timerId', format: 'uuid' })
  @ApiOkResponse({ description: 'Started study timer.' })
  @ApiConflictResponse({ description: 'Invalid transition or another timer is already running.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'Timer not found.', type: ApiErrorResponseDto })
  startTimer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('timerId', new ZodValidationPipe(timerIdParamSchema)) timerId: string
  ): Promise<StudyTimerResponse> {
    return this.studyService.startTimer(user, timerId);
  }

  @Post('timers/:timerId/pause')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Pause a running study timer and persist accumulated seconds' })
  @ApiParam({ name: 'timerId', format: 'uuid' })
  @ApiOkResponse({ description: 'Paused study timer.' })
  @ApiConflictResponse({ description: 'Timer is not currently running.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'Timer not found.', type: ApiErrorResponseDto })
  pauseTimer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('timerId', new ZodValidationPipe(timerIdParamSchema)) timerId: string
  ): Promise<StudyTimerResponse> {
    return this.studyService.pauseTimer(user, timerId);
  }

  @Post('timers/:timerId/resume')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resume a paused study timer' })
  @ApiParam({ name: 'timerId', format: 'uuid' })
  @ApiOkResponse({ description: 'Resumed study timer.' })
  @ApiConflictResponse({ description: 'Timer is not paused or another timer is running.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'Timer not found.', type: ApiErrorResponseDto })
  resumeTimer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('timerId', new ZodValidationPipe(timerIdParamSchema)) timerId: string
  ): Promise<StudyTimerResponse> {
    return this.studyService.resumeTimer(user, timerId);
  }

  @Post('timers/:timerId/reset')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel/reset a study timer back to idle without creating a study session' })
  @ApiParam({ name: 'timerId', format: 'uuid' })
  @ApiOkResponse({ description: 'Reset study timer.' })
  @ApiNotFoundResponse({ description: 'Timer not found.', type: ApiErrorResponseDto })
  resetTimer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('timerId', new ZodValidationPipe(timerIdParamSchema)) timerId: string
  ): Promise<StudyTimerResponse> {
    return this.studyService.resetTimer(user, timerId);
  }

  @Post('timers/:timerId/abandon')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Abandon/cancel an active or paused study block without converting unlogged time into a session'
  })
  @ApiParam({ name: 'timerId', format: 'uuid' })
  @ApiOkResponse({ description: 'Abandoned study block.' })
  @ApiConflictResponse({ description: 'Completed blocks cannot be abandoned.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'Timer not found.', type: ApiErrorResponseDto })
  abandonTimer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('timerId', new ZodValidationPipe(timerIdParamSchema)) timerId: string
  ): Promise<StudyTimerResponse> {
    return this.studyService.abandonTimer(user, timerId);
  }

  @Post('timers/:timerId/segments')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Log a completed study segment under the parent study block while keeping remaining allocated time resumable'
  })
  @ApiParam({ name: 'timerId', format: 'uuid' })
  @ApiCreatedResponse({ description: 'Logged study segment, updated parent block, and verified study tier.' })
  @ApiBadRequestResponse({ description: 'Elapsed duration too short or invalid key.', type: ApiErrorResponseDto })
  @ApiConflictResponse({ description: 'Study block is idle, completed, or abandoned.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'Timer not found.', type: ApiErrorResponseDto })
  logSegment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('timerId', new ZodValidationPipe(timerIdParamSchema)) timerId: string,
    @Body(new ZodValidationPipe(logTimerSegmentSchema)) body: LogTimerSegmentInput
  ): Promise<LogTimerSegmentResponse> {
    return this.studyService.logSegment(user, timerId, body);
  }

  @Post('timers/:timerId/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Atomically complete a running or paused timer, record a study session, and sync study tier'
  })
  @ApiParam({ name: 'timerId', format: 'uuid' })
  @ApiOkResponse({ description: 'Completed timer, recorded study session, and verified study tier.' })
  @ApiBadRequestResponse({ description: 'Elapsed duration too short or invalid key.', type: ApiErrorResponseDto })
  @ApiConflictResponse({ description: 'Timer is idle or already completed.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ description: 'Timer not found.', type: ApiErrorResponseDto })
  completeTimer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('timerId', new ZodValidationPipe(timerIdParamSchema)) timerId: string,
    @Body(new ZodValidationPipe(completeStudyTimerSchema)) body: CompleteStudyTimerInput
  ): Promise<CompleteTimerResponse> {
    return this.studyService.completeTimer(user, timerId, body);
  }

  @Delete('timers/:timerId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete an owned study timer without deleting historical study sessions' })
  @ApiParam({ name: 'timerId', format: 'uuid' })
  @ApiOkResponse({ description: 'Deleted timer confirmation.' })
  @ApiNotFoundResponse({ description: 'Timer not found.', type: ApiErrorResponseDto })
  deleteTimer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('timerId', new ZodValidationPipe(timerIdParamSchema)) timerId: string
  ): Promise<DeleteStudyTimerResponse> {
    return this.studyService.deleteTimer(user, timerId);
  }

  // --- Sessions ---

  @Get('sessions')
  @ApiOperation({ summary: 'List paginated completed study sessions for the authenticated student' })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'offset', required: false, type: Number })
  @ApiQuery({ name: 'courseCode', required: false, type: String })
  @ApiOkResponse({ description: 'Paginated study session history.' })
  listSessions(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(listStudySessionsQuerySchema)) query: ListStudySessionsQuery
  ): Promise<ListStudySessionsResponse> {
    return this.studyService.listSessions(user, query);
  }

  @Post('sessions')
  @ApiOperation({
    summary: 'Record an idempotent completed study session (Open Stopwatch or enrolled course) and sync study tier'
  })
  @ApiCreatedResponse({ description: 'Recorded study session and verified study tier.' })
  @ApiBadRequestResponse({ description: 'Invalid timestamps or duration.', type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ description: 'Course is not in student enrollments.', type: ApiErrorResponseDto })
  createSession(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createStudySessionSchema)) body: CreateStudySessionInput
  ): Promise<CreateStudySessionResponse> {
    return this.studyService.createSession(user, body);
  }

  // --- Analytics & Authoritative Study Tier ---

  @Get('analytics')
  @ApiOperation({
    summary: 'Get server-aggregated WAT study analytics, streaks, course breakdown, and authoritative study tier'
  })
  @ApiQuery({ name: 'range', required: false, enum: ['yesterday', '7d', '30d', 'custom'] })
  @ApiQuery({ name: 'from', required: false, type: String, description: 'YYYY-MM-DD (required when range=custom)' })
  @ApiQuery({ name: 'to', required: false, type: String, description: 'YYYY-MM-DD (required when range=custom)' })
  @ApiOkResponse({ description: 'Aggregated study analytics and verified study tier.' })
  @ApiBadRequestResponse({ description: 'Invalid date range parameters.', type: ApiErrorResponseDto })
  getAnalytics(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(studyAnalyticsQuerySchema)) query: StudyAnalyticsQuery
  ): Promise<StudyAnalyticsResponse> {
    return this.studyService.getAnalytics(user, query);
  }
}

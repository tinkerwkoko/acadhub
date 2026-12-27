import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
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
import { QuizzesService } from './quizzes.service';
import {
  attemptIdParamSchema,
  FlagQuizQuestionDto,
  flagQuizQuestionSchema,
  listQuizzesQuerySchema,
  questionIdParamSchema,
  quizIdParamSchema,
  SaveAttemptAnswersDto,
  saveAttemptAnswersSchema,
  SubmitQuizAttemptDto,
  submitQuizAttemptSchema,
  type FlagQuizQuestionInput,
  type ListQuizzesQuery,
  type SaveAttemptAnswersInput,
  type SubmitQuizAttemptInput
} from './quizzes.types';

@ApiTags('Quizzes')
@ApiBearerAuth(SUPABASE_BEARER_AUTH_NAME)
@UseGuards(SupabaseAuthGuard)
@Controller('quizzes')
export class QuizzesController {
  constructor(private readonly quizzesService: QuizzesService) {}

  @Get()
  @ApiOperation({ summary: 'Browse published practice quizzes for enrolled courses' })
  @ApiQuery({ name: 'courseSlug', required: false, type: String })
  @ApiQuery({ name: 'canonicalCourseId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'topicId', required: false, format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Available practice quizzes with attempt summaries' })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  listQuizzes(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(listQuizzesQuerySchema)) query: ListQuizzesQuery
  ) {
    return this.quizzesService.listQuizzes(user, query);
  }

  @Get('progress')
  @ApiOperation({ summary: 'Get honest practice quiz progress and topic accuracy summary' })
  @ApiResponse({ status: 200, description: 'Practice quiz progress summary' })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  getProgress(@CurrentUser() user: AuthenticatedUser) {
    return this.quizzesService.getProgress(user);
  }

  @Get('attempts/:attemptId')
  @ApiOperation({
    summary: 'Get own quiz attempt (reveals correct answers & explanations ONLY after submission)'
  })
  @ApiParam({ name: 'attemptId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Quiz attempt details' })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getAttempt(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(attemptIdParamSchema)) params: { attemptId: string }
  ) {
    return this.quizzesService.getAttemptDetail(user, params.attemptId);
  }

  @Put('attempts/:attemptId/answers')
  @ApiOperation({ summary: 'Save draft answer selections for an in-progress quiz attempt' })
  @ApiParam({ name: 'attemptId', format: 'uuid' })
  @ApiBody({ type: SaveAttemptAnswersDto })
  @ApiResponse({ status: 200, description: 'Draft answers saved' })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  saveAnswers(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(attemptIdParamSchema)) params: { attemptId: string },
    @Body(new ZodValidationPipe(saveAttemptAnswersSchema)) body: SaveAttemptAnswersInput
  ) {
    return this.quizzesService.saveAnswers(user, params.attemptId, body);
  }

  @Post('attempts/:attemptId/submit')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Atomically submit and server-side score a quiz attempt (immutable once submitted)'
  })
  @ApiParam({ name: 'attemptId', format: 'uuid' })
  @ApiBody({ type: SubmitQuizAttemptDto })
  @ApiResponse({ status: 200, description: 'Submitted and graded quiz attempt review' })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  submitAttempt(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(attemptIdParamSchema)) params: { attemptId: string },
    @Body(new ZodValidationPipe(submitQuizAttemptSchema)) body: SubmitQuizAttemptInput
  ) {
    return this.quizzesService.submitAttempt(user, params.attemptId, body);
  }

  @Post('questions/:questionId/flags')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Flag an inaccurate or unclear quiz question (3 distinct flags auto-hide)' })
  @ApiParam({ name: 'questionId', format: 'uuid' })
  @ApiBody({ type: FlagQuizQuestionDto })
  @ApiResponse({ status: 200, description: 'Question flagged' })
  flagQuestion(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(questionIdParamSchema)) params: { questionId: string },
    @Body(new ZodValidationPipe(flagQuizQuestionSchema)) body: FlagQuizQuestionInput
  ) {
    return this.quizzesService.flagQuestion(user, params.questionId, body);
  }

  @Get(':quizId')
  @ApiOperation({
    summary: 'Get practice quiz questions (answer keys protected before submission) and past attempts'
  })
  @ApiParam({ name: 'quizId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Quiz details and public questions' })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getQuizDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(quizIdParamSchema)) params: { quizId: string }
  ) {
    return this.quizzesService.getQuizDetail(user, params.quizId);
  }

  @Post(':quizId/attempts')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Start a new practice quiz attempt or resume an interrupted in-progress attempt' })
  @ApiParam({ name: 'quizId', format: 'uuid' })
  @ApiResponse({ status: 201, description: 'Started or resumed in-progress quiz attempt' })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  startAttempt(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(quizIdParamSchema)) params: { quizId: string }
  ) {
    return this.quizzesService.startOrResumeAttempt(user, params.quizId);
  }
}

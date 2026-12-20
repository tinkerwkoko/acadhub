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
  UseGuards
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { ApiErrorResponseDto, SUPABASE_BEARER_AUTH_NAME } from '../../docs/openapi';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { ExamsService } from './exams.service';
import {
  CreateExamRequestDto,
  createExamSchema,
  DeleteExamResponseDto,
  ExamEntryResponseDto,
  examIdParamSchema,
  ListExamsResponseDto,
  UpdateExamRequestDto,
  updateExamSchema,
  type CreateExamInput,
  type UpdateExamInput
} from './exams.types';

@ApiTags('Exams')
@ApiBearerAuth(SUPABASE_BEARER_AUTH_NAME)
@UseGuards(SupabaseAuthGuard)
@Controller('exams')
export class ExamsController {
  constructor(private readonly examsService: ExamsService) {}

  @Get()
  @ApiOperation({
    summary: 'List scheduled exam timetable entries for the authenticated student',
    description:
      'Returns the student persisted exam entries sorted chronologically with Africa/Lagos countdown metadata.'
  })
  @ApiOkResponse({
    description: 'Scheduled exam timetable entries.',
    type: ListExamsResponseDto
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, expired, or recovery-only JWT.',
    type: ApiErrorResponseDto
  })
  listExams(@CurrentUser() user: AuthenticatedUser): Promise<ListExamsResponseDto> {
    return this.examsService.listExams(user);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create an exam timetable entry',
    description:
      'Adds a new exam schedule entry for the signed-in student, rejecting duplicate course codes with 409.'
  })
  @ApiBody({ type: CreateExamRequestDto })
  @ApiCreatedResponse({
    description: 'Exam entry created.',
    type: ExamEntryResponseDto
  })
  @ApiBadRequestResponse({
    description: 'Invalid courseCode, courseTitle, examDate, or examTime.',
    type: ApiErrorResponseDto
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, expired, or recovery-only JWT.',
    type: ApiErrorResponseDto
  })
  @ApiConflictResponse({
    description: 'An exam entry for this course code already exists for the student.',
    type: ApiErrorResponseDto
  })
  createExam(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createExamSchema)) body: CreateExamInput
  ): Promise<ExamEntryResponseDto> {
    return this.examsService.createExam(user, body);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update an existing exam timetable entry',
    description:
      'Updates date, time, course code, or title on an exam entry owned by the authenticated student.'
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateExamRequestDto })
  @ApiOkResponse({
    description: 'Exam entry updated.',
    type: ExamEntryResponseDto
  })
  @ApiBadRequestResponse({
    description: 'Invalid examId UUID or update payload.',
    type: ApiErrorResponseDto
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, expired, or recovery-only JWT.',
    type: ApiErrorResponseDto
  })
  @ApiNotFoundResponse({
    description: 'Exam entry not found for the authenticated student.',
    type: ApiErrorResponseDto
  })
  @ApiConflictResponse({
    description: 'Updating courseCode conflicts with an existing exam entry.',
    type: ApiErrorResponseDto
  })
  updateExam(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(examIdParamSchema)) id: string,
    @Body(new ZodValidationPipe(updateExamSchema)) body: UpdateExamInput
  ): Promise<ExamEntryResponseDto> {
    return this.examsService.updateExam(user, id, body);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete an exam timetable entry',
    description: 'Deletes an exam entry owned by the authenticated student.'
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({
    description: 'Exam entry deleted.',
    type: DeleteExamResponseDto
  })
  @ApiBadRequestResponse({
    description: 'Invalid examId UUID.',
    type: ApiErrorResponseDto
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, expired, or recovery-only JWT.',
    type: ApiErrorResponseDto
  })
  @ApiNotFoundResponse({
    description: 'Exam entry not found for the authenticated student.',
    type: ApiErrorResponseDto
  })
  deleteExam(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(examIdParamSchema)) id: string
  ): Promise<DeleteExamResponseDto> {
    return this.examsService.deleteExam(user, id);
  }
}

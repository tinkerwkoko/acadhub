import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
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
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { ApiErrorResponseDto, SUPABASE_BEARER_AUTH_NAME } from '../../docs/openapi';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { CoursesService } from './courses.service';
import {
  CourseDetailResponseDto,
  courseOfferingIdParamSchema,
  courseSlugParamSchema,
  CourseTopicsResponseDto,
  DropCourseResponseDto,
  EnrollCourseRequestDto,
  enrollCourseSchema,
  EnrolledCourseWithProgressDto,
  ListEnrolledCoursesResponseDto,
  topicIdParamSchema,
  UpdateTopicProgressRequestDto,
  UpdateTopicProgressResponseDto,
  updateTopicProgressSchema,
  type EnrollCourseInput,
  type UpdateTopicProgressInput
} from './courses.types';

@ApiTags('Courses')
@ApiBearerAuth(SUPABASE_BEARER_AUTH_NAME)
@UseGuards(SupabaseAuthGuard)
@Controller('courses')
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Get('enrollments')
  @ApiOperation({
    summary: 'List authenticated student course enrollments with topic progress',
    description:
      'Returns the signed-in student enrolled courses joined with programme offering details and live syllabus topic completion progress.'
  })
  @ApiOkResponse({
    description: 'Authenticated student enrolled courses with progress.',
    type: ListEnrolledCoursesResponseDto
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, expired, or recovery-only JWT.',
    type: ApiErrorResponseDto
  })
  listEnrollments(@CurrentUser() user: AuthenticatedUser): Promise<ListEnrolledCoursesResponseDto> {
    return this.coursesService.listEnrollments(user);
  }

  @Post('enrollments')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Enroll the authenticated student in a course offering',
    description:
      'Enrolls the signed-in student in a valid catalogue course offering matching their active programme, rejecting duplicates with 409.'
  })
  @ApiBody({ type: EnrollCourseRequestDto })
  @ApiCreatedResponse({
    description: 'Course enrollment created.',
    type: EnrolledCourseWithProgressDto
  })
  @ApiBadRequestResponse({
    description: 'Invalid courseOfferingId or offering outside the student active programme.',
    type: ApiErrorResponseDto
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, expired, or recovery-only JWT.',
    type: ApiErrorResponseDto
  })
  @ApiNotFoundResponse({
    description: 'Course offering does not exist.',
    type: ApiErrorResponseDto
  })
  @ApiConflictResponse({
    description: 'Student is already enrolled in this course offering.',
    type: ApiErrorResponseDto
  })
  enrollInCourse(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(enrollCourseSchema)) body: EnrollCourseInput
  ): Promise<EnrolledCourseWithProgressDto> {
    return this.coursesService.enrollInCourse(user, body);
  }

  @Delete('enrollments/:courseOfferingId')
  @ApiOperation({
    summary: 'Drop an enrolled course for the authenticated student',
    description: 'Removes the specified course enrollment for the signed-in student only.'
  })
  @ApiParam({ name: 'courseOfferingId', format: 'uuid' })
  @ApiOkResponse({
    description: 'Course dropped successfully.',
    type: DropCourseResponseDto
  })
  @ApiBadRequestResponse({
    description: 'Invalid courseOfferingId UUID.',
    type: ApiErrorResponseDto
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, expired, or recovery-only JWT.',
    type: ApiErrorResponseDto
  })
  @ApiNotFoundResponse({
    description: 'Course enrollment not found for the authenticated student.',
    type: ApiErrorResponseDto
  })
  dropCourse(
    @CurrentUser() user: AuthenticatedUser,
    @Param('courseOfferingId', new ZodValidationPipe(courseOfferingIdParamSchema))
    courseOfferingId: string
  ): Promise<DropCourseResponseDto> {
    return this.coursesService.dropCourse(user, courseOfferingId);
  }

  @Get(':slug')
  @ApiOperation({
    summary: 'Get course details, syllabus topics, and topic completion progress',
    description:
      'Returns the requested course offering details, canonical syllabus topics, and authenticated student completion progress. Returns 404 for unknown slugs.'
  })
  @ApiParam({ name: 'slug', example: 'csc-301' })
  @ApiOkResponse({
    description: 'Course detail and syllabus progress.',
    type: CourseDetailResponseDto
  })
  @ApiBadRequestResponse({
    description: 'Invalid course slug format.',
    type: ApiErrorResponseDto
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, expired, or recovery-only JWT.',
    type: ApiErrorResponseDto
  })
  @ApiNotFoundResponse({
    description: 'Course not found.',
    type: ApiErrorResponseDto
  })
  getCourseDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('slug', new ZodValidationPipe(courseSlugParamSchema)) slug: string
  ): Promise<CourseDetailResponseDto> {
    return this.coursesService.getCourseDetail(user, slug);
  }

  @Get(':slug/topics')
  @ApiOperation({
    summary: 'List syllabus topics and completion progress for a course',
    description:
      'Returns ordered canonical syllabus topics and completion progress for the requested course slug.'
  })
  @ApiParam({ name: 'slug', example: 'csc-301' })
  @ApiOkResponse({
    description: 'Course syllabus topics and progress.',
    type: CourseTopicsResponseDto
  })
  @ApiBadRequestResponse({
    description: 'Invalid course slug format.',
    type: ApiErrorResponseDto
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, expired, or recovery-only JWT.',
    type: ApiErrorResponseDto
  })
  @ApiNotFoundResponse({
    description: 'Course not found.',
    type: ApiErrorResponseDto
  })
  getCourseTopics(
    @CurrentUser() user: AuthenticatedUser,
    @Param('slug', new ZodValidationPipe(courseSlugParamSchema)) slug: string
  ): Promise<CourseTopicsResponseDto> {
    return this.coursesService.getCourseTopics(user, slug);
  }

  @Put(':slug/topics/:topicId/progress')
  @ApiOperation({
    summary: 'Mark or unmark a course syllabus topic as completed',
    description:
      'Persists topic completion status for the authenticated student. Requires active enrollment in the course and validates that the topic belongs to the course.'
  })
  @ApiParam({ name: 'slug', example: 'csc-301' })
  @ApiParam({ name: 'topicId', format: 'uuid' })
  @ApiBody({ type: UpdateTopicProgressRequestDto })
  @ApiOkResponse({
    description: 'Topic completion updated with refreshed course progress.',
    type: UpdateTopicProgressResponseDto
  })
  @ApiBadRequestResponse({
    description: 'Invalid slug, topicId, or request body.',
    type: ApiErrorResponseDto
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, expired, or recovery-only JWT.',
    type: ApiErrorResponseDto
  })
  @ApiForbiddenResponse({
    description: 'Student is not enrolled in this course.',
    type: ApiErrorResponseDto
  })
  @ApiNotFoundResponse({
    description: 'Course or topic not found for this course.',
    type: ApiErrorResponseDto
  })
  updateTopicProgress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('slug', new ZodValidationPipe(courseSlugParamSchema)) slug: string,
    @Param('topicId', new ZodValidationPipe(topicIdParamSchema)) topicId: string,
    @Body(new ZodValidationPipe(updateTopicProgressSchema)) body: UpdateTopicProgressInput
  ): Promise<UpdateTopicProgressResponseDto> {
    return this.coursesService.updateTopicProgress(user, slug, topicId, body);
  }
}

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
import { PodsService } from './pods.service';
import {
  CoursePodDetailDto,
  CreatePodRequestDto,
  createPodSchema,
  DEFAULT_PODS_LIMIT,
  LeaveCoursePodResponseDto,
  ListCoursePodsResponseDto,
  listPodsQuerySchema,
  MAX_PODS_LIMIT,
  memberUserIdParamSchema,
  POD_SCOPE_VALUES,
  podIdParamSchema,
  UpdatePodRequestDto,
  updatePodSchema,
  type CoursePodDetailResponse,
  type CreatePodInput,
  type LeaveCoursePodResponse,
  type ListCoursePodsResponse,
  type ListPodsQuery,
  type UpdatePodInput
} from './pods.types';

@ApiTags('Pods')
@ApiBearerAuth(SUPABASE_BEARER_AUTH_NAME)
@UseGuards(SupabaseAuthGuard)
@Controller('pods')
export class PodsController {
  constructor(private readonly podsService: PodsService) {}

  @Get()
  @ApiOperation({
    summary: 'List Course Pods for the authenticated student',
    description:
      'Returns either pods the student has joined (scope=mine) or active pods associated with the student\'s enrolled courses (scope=discover) under PostgreSQL RLS.'
  })
  @ApiQuery({ name: 'scope', required: false, enum: POD_SCOPE_VALUES, example: 'discover' })
  @ApiQuery({ name: 'courseOfferingId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: `Maximum rows returned (default ${DEFAULT_PODS_LIMIT}, max ${MAX_PODS_LIMIT}).`
  })
  @ApiOkResponse({ description: 'List of Course Pods.', type: ListCoursePodsResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid query parameters.', type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  listPods(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(listPodsQuerySchema)) query: ListPodsQuery
  ): Promise<ListCoursePodsResponse> {
    return this.podsService.listPods(user, query);
  }

  @Get(':podId')
  @ApiOperation({
    summary: 'Get Course Pod details and member roster',
    description:
      'Returns full Course Pod metadata, course summary, creator summary, and members for enrolled classmates, pod members, or the pod creator.'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiOkResponse({ description: 'Course Pod details.', type: CoursePodDetailDto })
  @ApiBadRequestResponse({ description: 'Invalid podId UUID.', type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  @ApiForbiddenResponse({
    description: 'Student is not enrolled in this pod\'s course or not authorized to view it.',
    type: ApiErrorResponseDto
  })
  @ApiNotFoundResponse({ description: 'Course Pod not found.', type: ApiErrorResponseDto })
  getPodById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string
  ): Promise<CoursePodDetailResponse> {
    return this.podsService.getPodById(user, podId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a Course Pod for an enrolled course',
    description:
      'Creates an active Course Pod tied to a course offering the authenticated student is enrolled in and registers the creator as pod leader.'
  })
  @ApiBody({ type: CreatePodRequestDto })
  @ApiCreatedResponse({ description: 'Created Course Pod.', type: CoursePodDetailDto })
  @ApiBadRequestResponse({ description: 'Validation failed.', type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  @ApiForbiddenResponse({
    description: 'Student is not enrolled in the selected course.',
    type: ApiErrorResponseDto
  })
  @ApiConflictResponse({
    description: 'Student is already in an active pod for this course.',
    type: ApiErrorResponseDto
  })
  createPod(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPodSchema)) body: CreatePodInput
  ): Promise<CoursePodDetailResponse> {
    return this.podsService.createPod(user, body);
  }

  @Patch(':podId')
  @ApiOperation({
    summary: 'Update Course Pod details (creator only)',
    description:
      'Updates allowlisted pod fields (name, description, checkInSlot, maxMembers, joinPolicy, status). Only the pod creator is permitted to edit.'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiBody({ type: UpdatePodRequestDto })
  @ApiOkResponse({ description: 'Updated Course Pod.', type: CoursePodDetailDto })
  @ApiBadRequestResponse({ description: 'Validation failed.', type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  @ApiForbiddenResponse({
    description: 'Only the pod creator can edit this pod.',
    type: ApiErrorResponseDto
  })
  @ApiNotFoundResponse({ description: 'Course Pod not found.', type: ApiErrorResponseDto })
  @ApiConflictResponse({
    description: 'Reactivating conflicts with another active pod for the same course.',
    type: ApiErrorResponseDto
  })
  updatePod(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Body(new ZodValidationPipe(updatePodSchema)) body: UpdatePodInput
  ): Promise<CoursePodDetailResponse> {
    return this.podsService.updatePod(user, podId, body);
  }

  @Post(':podId/join')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Join an open active Course Pod',
    description:
      'Adds the authenticated student as a pod member when enrolled in the pod\'s course, subject to open join policy, single-pod-per-course rule, and capacity limit.'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiOkResponse({ description: 'Joined Course Pod details.', type: CoursePodDetailDto })
  @ApiBadRequestResponse({
    description: 'Invalid podId or pod is inactive.',
    type: ApiErrorResponseDto
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  @ApiForbiddenResponse({
    description: 'Student not enrolled in the course or pod requires approval.',
    type: ApiErrorResponseDto
  })
  @ApiNotFoundResponse({ description: 'Course Pod not found.', type: ApiErrorResponseDto })
  @ApiConflictResponse({
    description: 'Already a member, already in another active pod for this course, or pod is full.',
    type: ApiErrorResponseDto
  })
  joinPod(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string
  ): Promise<CoursePodDetailResponse> {
    return this.podsService.joinPod(user, podId);
  }

  @Delete(':podId/members/me')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Leave a Course Pod (non-creator members)',
    description:
      'Removes the authenticated student from the Course Pod. Pod creators must archive the pod instead of leaving.'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiOkResponse({ description: 'Left Course Pod.', type: LeaveCoursePodResponseDto })
  @ApiBadRequestResponse({
    description: 'Invalid podId or creator attempted to leave own pod.',
    type: ApiErrorResponseDto
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  @ApiNotFoundResponse({
    description: 'Course Pod or membership not found.',
    type: ApiErrorResponseDto
  })
  leavePod(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string
  ): Promise<LeaveCoursePodResponse> {
    return this.podsService.leavePod(user, podId);
  }

  @Delete(':podId/members/:memberUserId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Remove a member from a Course Pod (creator only)',
    description:
      'Allows the pod creator to remove another member from the Course Pod. Creators cannot remove themselves.'
  })
  @ApiParam({ name: 'podId', format: 'uuid' })
  @ApiParam({ name: 'memberUserId', format: 'uuid' })
  @ApiOkResponse({ description: 'Updated Course Pod after removal.', type: CoursePodDetailDto })
  @ApiBadRequestResponse({
    description: 'Invalid UUID or creator attempted self-removal.',
    type: ApiErrorResponseDto
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.', type: ApiErrorResponseDto })
  @ApiForbiddenResponse({
    description: 'Only the pod creator can remove members.',
    type: ApiErrorResponseDto
  })
  @ApiNotFoundResponse({
    description: 'Course Pod or target member not found.',
    type: ApiErrorResponseDto
  })
  removeMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('podId', new ZodValidationPipe(podIdParamSchema)) podId: string,
    @Param('memberUserId', new ZodValidationPipe(memberUserIdParamSchema)) memberUserId: string
  ): Promise<CoursePodDetailResponse> {
    return this.podsService.removeMember(user, podId, memberUserId);
  }
}

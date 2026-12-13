import { Body, Controller, Get, Patch, Put, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { ApiErrorResponseDto, SUPABASE_BEARER_AUTH_NAME } from '../../docs/openapi';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { ProfileService } from './profile.service';
import {
  CompleteOnboardingRequestDto,
  completeOnboardingSchema,
  StudentProfileResponseDto,
  UpdateProfileRequestDto,
  updateProfileSchema,
  type CompleteOnboardingInput,
  type StudentProfileResponse,
  type UpdateProfileInput
} from './profile.types';

@ApiTags('Profile')
@Controller('profile')
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  @Get('me')
  @UseGuards(SupabaseAuthGuard)
  @ApiBearerAuth(SUPABASE_BEARER_AUTH_NAME)
  @ApiOperation({
    summary: 'Get authenticated student profile',
    description:
      'Returns the authenticated student profile along with optional institution, department, and programme summaries under PostgreSQL RLS.'
  })
  @ApiOkResponse({
    description: 'Authenticated student profile.',
    type: StudentProfileResponseDto
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, expired, or password-recovery JWT.',
    type: ApiErrorResponseDto
  })
  @ApiNotFoundResponse({
    description: 'Profile record not found for the authenticated user.',
    type: ApiErrorResponseDto
  })
  getMyProfile(@CurrentUser() user: AuthenticatedUser): Promise<StudentProfileResponse> {
    return this.profileService.getOwnProfile(user);
  }

  @Patch('me')
  @UseGuards(SupabaseAuthGuard)
  @ApiBearerAuth(SUPABASE_BEARER_AUTH_NAME)
  @ApiOperation({
    summary: 'Update authenticated student profile',
    description:
      'Updates allowlisted mutable fields on the authenticated student profile under PostgreSQL RLS. Privileged fields (role, studyTier, id) are rejected.'
  })
  @ApiBody({ type: UpdateProfileRequestDto })
  @ApiOkResponse({
    description: 'Updated authenticated student profile.',
    type: StudentProfileResponseDto
  })
  @ApiBadRequestResponse({
    description: 'Validation failed or disallowed field supplied.',
    type: ApiErrorResponseDto
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, expired, or password-recovery JWT.',
    type: ApiErrorResponseDto
  })
  @ApiNotFoundResponse({
    description: 'Profile record not found for the authenticated user.',
    type: ApiErrorResponseDto
  })
  updateMyProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateProfileSchema)) body: UpdateProfileInput
  ): Promise<StudentProfileResponse> {
    return this.profileService.updateOwnProfile(user, body);
  }

  @Put('onboarding')
  @UseGuards(SupabaseAuthGuard)
  @ApiBearerAuth(SUPABASE_BEARER_AUTH_NAME)
  @ApiOperation({
    summary: 'Complete or update student academic onboarding',
    description:
      'Validates the institution -> department -> programme hierarchy and persists academic foreign keys on public.profiles with 6-step onboarding completion under PostgreSQL RLS. Omitted optional preferences (studyStyle, preferredSlot, optInMatching) preserve existing values. When courseOfferingIds is supplied (min 1 UUID), it atomically performs a full replacement of the user\'s existing student_courses enrollments; omitting courseOfferingIds preserves existing enrollments.'
  })
  @ApiBody({ type: CompleteOnboardingRequestDto })
  @ApiOkResponse({
    description: 'Updated student profile with academic hierarchy.',
    type: StudentProfileResponseDto
  })
  @ApiBadRequestResponse({
    description: 'Missing required fields, invalid UUIDs, or mismatched catalog hierarchy.',
    type: ApiErrorResponseDto
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, expired, or password-recovery JWT.',
    type: ApiErrorResponseDto
  })
  @ApiNotFoundResponse({
    description: 'Profile record not found for the authenticated user.',
    type: ApiErrorResponseDto
  })
  completeOnboarding(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(completeOnboardingSchema)) body: CompleteOnboardingInput
  ): Promise<StudentProfileResponse> {
    return this.profileService.completeOnboarding(user, body);
  }
}

import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';
import { ApiErrorResponseDto, SUPABASE_BEARER_AUTH_NAME } from '../../docs/openapi';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { ProfileService } from './profile.service';
import { StudentProfileResponseDto, type StudentProfileResponse } from './profile.types';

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
}

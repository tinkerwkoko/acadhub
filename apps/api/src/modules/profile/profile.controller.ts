import { Controller, Get, UseGuards } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { ProfileService } from './profile.service';
import type { StudentProfileResponse } from './profile.types';

@Controller('profile')
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  @Get('me')
  @UseGuards(SupabaseAuthGuard)
  getMyProfile(@CurrentUser() user: AuthenticatedUser): Promise<StudentProfileResponse> {
    return this.profileService.getOwnProfile(user);
  }
}

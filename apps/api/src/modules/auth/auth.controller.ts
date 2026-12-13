import { Controller, Get, UseGuards } from '@nestjs/common';
import type { AuthenticatedUser, AuthMeResponse } from './auth.types';
import { CurrentUser } from './current-user.decorator';
import { SupabaseAuthGuard } from './supabase-auth.guard';

@Controller('auth')
export class AuthController {
  @Get('me')
  @UseGuards(SupabaseAuthGuard)
  getMe(@CurrentUser() user: AuthenticatedUser): AuthMeResponse {
    return {
      id: user.id,
      email: user.email ?? null,
      role: user.role ?? null,
      aal: user.aal ?? null,
      isAnonymous: user.isAnonymous ?? false
    };
  }
}

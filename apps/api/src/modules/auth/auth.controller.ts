import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';
import { ApiErrorResponseDto, SUPABASE_BEARER_AUTH_NAME } from '../../docs/openapi';
import { AuthMeResponseDto, type AuthenticatedUser, type AuthMeResponse } from './auth.types';
import { CurrentUser } from './current-user.decorator';
import { SupabaseAuthGuard } from './supabase-auth.guard';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  @Get('me')
  @UseGuards(SupabaseAuthGuard)
  @ApiBearerAuth(SUPABASE_BEARER_AUTH_NAME)
  @ApiOperation({
    summary: 'Get authenticated JWT identity',
    description:
      'Verifies the Supabase Auth Bearer JWT and returns the authenticated user claims.'
  })
  @ApiOkResponse({
    description: 'Verified authenticated user identity.',
    type: AuthMeResponseDto
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, expired, or password-recovery JWT.',
    type: ApiErrorResponseDto
  })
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

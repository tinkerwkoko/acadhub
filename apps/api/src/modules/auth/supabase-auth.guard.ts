import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { AuthenticatedRequest } from './auth.types';
import { SupabaseJwtService } from './supabase-jwt.service';

@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  constructor(private readonly supabaseJwtService: SupabaseJwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = await this.supabaseJwtService.verifyAuthorizationHeader(
      request.headers.authorization
    );
    request.user = user;
    return true;
  }
}

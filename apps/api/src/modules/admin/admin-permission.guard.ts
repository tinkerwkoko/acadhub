import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ADMIN_ROLE_KEYS,
  hasAdminPermission,
  resolveEffectiveAdminPermissions,
  type AdminPermission,
  type AdminRoleKey
} from '@acadhub/shared';
import { sql } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import {
  ADMIN_PERMISSIONS_METADATA_KEY,
  ADMIN_REAUTH_METADATA_KEY
} from './admin.decorators';
import type { AdminAuthenticatedRequest, VerifiedAdminAccess } from './admin.types';

function toTextArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map((v) => String(v));
  if (typeof val === 'string' && val.startsWith('{') && val.endsWith('}')) {
    const inner = val.slice(1, -1).trim();
    if (!inner) return [];
    return inner
      .split(',')
      .map((s) => s.replace(/^"|"$/g, '').trim())
      .filter(Boolean);
  }
  return [];
}

@Injectable()
export class AdminPermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly databaseService: DatabaseService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AdminAuthenticatedRequest>();
    const user = req.user;
    if (!user?.id) {
      throw new UnauthorizedException('Authentication required for administrative access.');
    }

    const access = await this.loadVerifiedAdminAccess(user);
    if (!access || access.roles.length === 0 || access.accountStatus !== 'active') {
      throw new ForbiddenException('Administrative access is not authorized for this account.');
    }

    const requiredPermissions =
      this.reflector.getAllAndOverride<AdminPermission[]>(ADMIN_PERMISSIONS_METADATA_KEY, [
        context.getHandler(),
        context.getClass()
      ]) ?? [];

    for (const perm of requiredPermissions) {
      if (!hasAdminPermission(access.permissions, perm)) {
        throw new ForbiddenException(`Missing required administrative permission: ${perm}.`);
      }
    }

    const requiresReauth =
      this.reflector.getAllAndOverride<boolean>(ADMIN_REAUTH_METADATA_KEY, [
        context.getHandler(),
        context.getClass()
      ]) ?? false;

    if (requiresReauth) {
      const confirmed = String(req.headers['x-admin-reauth-confirmed'] ?? '').toLowerCase();
      if (confirmed !== 'true') {
        throw new ForbiddenException(
          'Explicit confirmation header (X-Admin-Reauth-Confirmed: true) is required for this high-risk administrative action.'
        );
      }
    }

    req.adminAccess = access;
    return true;
  }

  async loadVerifiedAdminAccess(
    user: NonNullable<AdminAuthenticatedRequest['user']>
  ): Promise<VerifiedAdminAccess | null> {
    const row = await this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`select * from public.get_my_admin_access()`);
      return (res.rows[0] as Record<string, unknown> | undefined) ?? null;
    });

    if (!row) return null;

    const isPlatformOwner = Boolean(row.is_platform_owner);
    const rawRoles = toTextArray(row.roles).filter((r): r is AdminRoleKey =>
      (ADMIN_ROLE_KEYS as readonly string[]).includes(r)
    );
    const explicitPermissions = toTextArray(row.permissions);
    const effectivePermissions = resolveEffectiveAdminPermissions({
      isPlatformOwner,
      roles: rawRoles,
      explicitPermissions
    });

    return {
      userId: String(row.user_id),
      fullName: String(row.full_name ?? 'Admin'),
      profileRole: String(row.profile_role ?? 'student'),
      accountStatus: String(row.account_status ?? 'active'),
      isPlatformOwner,
      roles: rawRoles,
      permissions: effectivePermissions,
      scopeInstitutionIds: toTextArray(row.scope_institution_ids),
      scopeDepartmentIds: toTextArray(row.scope_department_ids),
      scopeProgrammeIds: toTextArray(row.scope_programme_ids)
    };
  }
}

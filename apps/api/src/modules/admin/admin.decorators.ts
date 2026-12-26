import { SetMetadata } from '@nestjs/common';
import type { AdminPermission } from '@acadhub/shared';

export const ADMIN_PERMISSIONS_METADATA_KEY = 'acadhub:admin:permissions';
export const ADMIN_REAUTH_METADATA_KEY = 'acadhub:admin:reauth';

export const RequireAdminPermissions = (...permissions: AdminPermission[]) =>
  SetMetadata(ADMIN_PERMISSIONS_METADATA_KEY, permissions);

export const RequireAdminReauth = () => SetMetadata(ADMIN_REAUTH_METADATA_KEY, true);

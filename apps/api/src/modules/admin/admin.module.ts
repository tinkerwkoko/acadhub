import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminController } from './admin.controller';
import { AdminPermissionGuard } from './admin-permission.guard';
import { AdminPlatformController } from './admin-platform.controller';
import { AdminPlatformService } from './admin-platform.service';
import { AdminService } from './admin.service';

@Module({
  imports: [AuthModule],
  controllers: [AdminController, AdminPlatformController],
  providers: [AdminService, AdminPlatformService, AdminPermissionGuard],
  exports: [AdminService, AdminPlatformService, AdminPermissionGuard]
})
export class AdminModule {}

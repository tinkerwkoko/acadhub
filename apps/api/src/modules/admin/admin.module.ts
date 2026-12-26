import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminController } from './admin.controller';
import { AdminPermissionGuard } from './admin-permission.guard';
import { AdminService } from './admin.service';

@Module({
  imports: [AuthModule],
  controllers: [AdminController],
  providers: [AdminService, AdminPermissionGuard],
  exports: [AdminService, AdminPermissionGuard]
})
export class AdminModule {}

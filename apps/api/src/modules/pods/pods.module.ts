import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PodFilesStorageService } from './pod-files-storage.service';
import { PodWorkspaceController } from './pod-workspace.controller';
import { PodWorkspaceService } from './pod-workspace.service';
import { PodsController } from './pods.controller';
import { PodsService } from './pods.service';

@Module({
  imports: [AuthModule],
  controllers: [PodsController, PodWorkspaceController],
  providers: [PodsService, PodWorkspaceService, PodFilesStorageService],
  exports: [PodsService, PodWorkspaceService, PodFilesStorageService]
})
export class PodsModule {}

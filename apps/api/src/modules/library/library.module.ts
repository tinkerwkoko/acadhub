import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PodsModule } from '../pods/pods.module';
import { LibraryController } from './library.controller';
import { LibraryService } from './library.service';

@Module({
  imports: [AuthModule, PodsModule],
  controllers: [LibraryController],
  providers: [LibraryService],
  exports: [LibraryService]
})
export class LibraryModule {}


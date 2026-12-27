import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CatalogueService } from './catalogue.service';
import { CoursesController } from './courses.controller';
import { CoursesService } from './courses.service';

@Module({
  imports: [AuthModule],
  controllers: [CoursesController],
  providers: [CoursesService, CatalogueService],
  exports: [CoursesService, CatalogueService]
})
export class CoursesModule {}

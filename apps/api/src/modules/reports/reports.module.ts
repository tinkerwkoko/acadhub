import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ContributionsController } from './contributions.controller';
import { ReportsController } from './reports.controller';

@Module({
  imports: [AuthModule],
  controllers: [ReportsController, ContributionsController]
})
export class ReportsModule {}

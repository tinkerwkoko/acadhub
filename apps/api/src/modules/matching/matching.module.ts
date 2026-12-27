import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MatchingController } from './matching.controller';
import { MatchingService } from './matching.service';
import { PartnerDmService } from './partner-dm.service';

@Module({
  imports: [AuthModule],
  controllers: [MatchingController],
  providers: [MatchingService, PartnerDmService],
  exports: [MatchingService, PartnerDmService]
})
export class MatchingModule {}

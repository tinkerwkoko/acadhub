import { Module, type DynamicModule } from '@nestjs/common';
import { AppConfigModule } from './config/config.module';
import type { ApiEnvConfig } from './config/env';
import { DatabaseModule } from './database/database.module';
import { AcademicModule } from './modules/academic/academic.module';
import { AdminModule } from './modules/admin/admin.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AuthModule } from './modules/auth/auth.module';
import { CoursesModule } from './modules/courses/courses.module';
import { ExamsModule } from './modules/exams/exams.module';
import { HealthModule } from './modules/health/health.module';
import { LibraryModule } from './modules/library/library.module';
import { MatchingModule } from './modules/matching/matching.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { PodsModule } from './modules/pods/pods.module';
import { ProfileModule } from './modules/profile/profile.module';
import { QuizzesModule } from './modules/quizzes/quizzes.module';
import { ReportsModule } from './modules/reports/reports.module';
import { StudyModule } from './modules/study/study.module';

@Module({})
export class AppModule {
  static forRoot(config?: ApiEnvConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        AppConfigModule.forRoot(config),
        DatabaseModule,
        AnalyticsModule,
        AdminModule,
        HealthModule,
        AuthModule,
        AcademicModule,
        CoursesModule,
        ExamsModule,
        LibraryModule,
        MatchingModule,
        PaymentsModule,
        ProfileModule,
        PodsModule,
        QuizzesModule,
        ReportsModule,
        StudyModule
      ]
    };
  }
}

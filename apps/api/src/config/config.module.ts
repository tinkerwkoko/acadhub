import { Global, Module, type DynamicModule } from '@nestjs/common';
import { API_ENV_CONFIG, parseApiEnv, type ApiEnvConfig } from './env';

@Global()
@Module({})
export class AppConfigModule {
  static forRoot(config?: ApiEnvConfig): DynamicModule {
    return {
      module: AppConfigModule,
      providers: [
        {
          provide: API_ENV_CONFIG,
          useFactory: () => config ?? parseApiEnv()
        }
      ],
      exports: [API_ENV_CONFIG]
    };
  }
}

import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { API_ERROR_CODES } from '../../common/api-errors';
import { DatabaseService } from '../../database/database.service';

export interface HealthResponse {
  status: 'ok';
  service: 'acadhub-api';
  version: 'v1';
  timestamp: string;
}

export interface ReadinessChecks {
  database: 'ok' | 'unavailable';
}

export interface ReadinessResponse {
  status: 'ok';
  service: 'acadhub-api';
  version: 'v1';
  timestamp: string;
  checks: ReadinessChecks;
}

export class HealthResponseDto implements HealthResponse {
  @ApiProperty({ enum: ['ok'], example: 'ok' })
  status!: 'ok';

  @ApiProperty({ enum: ['acadhub-api'], example: 'acadhub-api' })
  service!: 'acadhub-api';

  @ApiProperty({ enum: ['v1'], example: 'v1' })
  version!: 'v1';

  @ApiProperty({ format: 'date-time', example: '2026-12-13T20:00:00.000Z' })
  timestamp!: string;
}

export class ReadinessChecksDto implements ReadinessChecks {
  @ApiProperty({ enum: ['ok', 'unavailable'], example: 'ok' })
  database!: 'ok' | 'unavailable';
}

export class ReadinessResponseDto implements ReadinessResponse {
  @ApiProperty({ enum: ['ok'], example: 'ok' })
  status!: 'ok';

  @ApiProperty({ enum: ['acadhub-api'], example: 'acadhub-api' })
  service!: 'acadhub-api';

  @ApiProperty({ enum: ['v1'], example: 'v1' })
  version!: 'v1';

  @ApiProperty({ format: 'date-time', example: '2026-12-13T20:00:00.000Z' })
  timestamp!: string;

  @ApiProperty({ type: ReadinessChecksDto })
  checks!: ReadinessChecksDto;
}

@Injectable()
export class HealthService {
  constructor(private readonly databaseService: DatabaseService) {}

  getStatus(): HealthResponse {
    return {
      status: 'ok',
      service: 'acadhub-api',
      version: 'v1',
      timestamp: new Date().toISOString()
    };
  }

  async getReadiness(): Promise<ReadinessResponse> {
    const dbCheck = await this.databaseService.checkReadiness();

    if (dbCheck.status !== 'ok') {
      throw new ServiceUnavailableException({
        statusCode: 503,
        error: 'Service Unavailable',
        code: API_ERROR_CODES.DATABASE_UNAVAILABLE,
        message: 'Service dependencies are not ready.'
      });
    }

    return {
      status: 'ok',
      service: 'acadhub-api',
      version: 'v1',
      timestamp: new Date().toISOString(),
      checks: {
        database: 'ok'
      }
    };
  }
}

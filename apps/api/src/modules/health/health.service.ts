import { Injectable } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';

export interface HealthResponse {
  status: 'ok';
  service: 'acadhub-api';
  version: 'v1';
  timestamp: string;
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

@Injectable()
export class HealthService {
  getStatus(): HealthResponse {
    return {
      status: 'ok',
      service: 'acadhub-api',
      version: 'v1',
      timestamp: new Date().toISOString()
    };
  }
}

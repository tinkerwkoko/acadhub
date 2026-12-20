import { Controller, Get } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags
} from '@nestjs/swagger';
import { ApiErrorResponseDto } from '../../docs/openapi';
import {
  HealthResponseDto,
  HealthService,
  ReadinessResponseDto,
  type HealthResponse,
  type ReadinessResponse
} from './health.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({
    summary: 'Check API process liveness',
    description:
      'Returns basic liveness status for the AcadHub API process without probing external dependencies.'
  })
  @ApiOkResponse({
    description: 'API process is running.',
    type: HealthResponseDto
  })
  getHealth(): HealthResponse {
    return this.healthService.getStatus();
  }

  @Get('live')
  @ApiOperation({
    summary: 'Explicit liveness probe',
    description:
      'Confirms the AcadHub API process is running without probing external dependencies.'
  })
  @ApiOkResponse({
    description: 'API process is live.',
    type: HealthResponseDto
  })
  getLiveness(): HealthResponse {
    return this.healthService.getStatus();
  }

  @Get('ready')
  @ApiOperation({
    summary: 'Check API readiness',
    description:
      'Verifies that critical service dependencies (PostgreSQL connection pool) are reachable via a bounded, read-only probe without exposing internal infrastructure details.'
  })
  @ApiOkResponse({
    description: 'API dependencies are ready to accept traffic.',
    type: ReadinessResponseDto
  })
  @ApiServiceUnavailableResponse({
    description: 'One or more critical dependencies are currently unavailable.',
    type: ApiErrorResponseDto
  })
  getReadiness(): Promise<ReadinessResponse> {
    return this.healthService.getReadiness();
  }
}

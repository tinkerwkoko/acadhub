import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthResponseDto, HealthService, type HealthResponse } from './health.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({
    summary: 'Check API process health',
    description:
      'Returns basic liveness status for the AcadHub API process without probing external services.'
  })
  @ApiOkResponse({
    description: 'API process is running.',
    type: HealthResponseDto
  })
  getHealth(): HealthResponse {
    return this.healthService.getStatus();
  }
}

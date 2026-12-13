import { Injectable } from '@nestjs/common';

export interface HealthResponse {
  status: 'ok';
  service: 'acadhub-api';
  version: 'v1';
  timestamp: string;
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

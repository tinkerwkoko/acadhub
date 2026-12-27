import { ApiProperty, DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

export const SUPABASE_BEARER_AUTH_NAME = 'supabase-jwt';
export const API_DOCS_PATH = 'docs';
export const OPENAPI_JSON_PATH = 'openapi.json';

export class ApiErrorResponseDto {
  @ApiProperty({ example: 401 })
  statusCode!: number;

  @ApiProperty({ example: 'Unauthorized', required: false })
  error?: string;

  @ApiProperty({ example: 'AUTH_INVALID_TOKEN' })
  code!: string;

  @ApiProperty({ example: 'Invalid or missing authentication token.' })
  message!: string;

  @ApiProperty({ example: '7b7e5f26-3f1d-4e92-835f-5c6876d50a11' })
  requestId!: string;

  @ApiProperty({ example: 60, required: false })
  retryAfterSeconds?: number;
}

export function createOpenApiDocument(app: NestFastifyApplication): OpenAPIObject {
  const documentConfig = new DocumentBuilder()
    .setTitle('AcadHub API')
    .setDescription(
      'Versioned REST API for AcadHub. Protected endpoints require a valid Supabase Auth Bearer JWT (password-recovery session tokens are rejected).'
    )
    .setVersion('1.0.0')
    .addTag('Health', 'Service liveness and readiness endpoints')
    .addTag('Academic', 'Public read-only academic catalog endpoints')
    .addTag('Auth', 'Authenticated session identity endpoints')
    .addTag('Profile', 'Authenticated student profile and onboarding endpoints')
    .addTag('Courses', 'Authenticated student course enrollments, details, and syllabus topic progress')
    .addTag('Exams', 'Authenticated student exam timetable management endpoints')
    .addTag('Pods', 'Authenticated Course Pods discovery, creation, and membership endpoints')
    .addTag(
      'Matching',
      'Authenticated 1-to-1 Study Partner discovery, request lifecycle, blocks, and private Partner DMs'
    )
    .addTag(
      'Quizzes',
      'Authenticated MCQ practice quizzes, server-scored attempts, post-submission explanations, and progress tracking'
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description:
          'Supabase Auth access token passed in the Authorization header as `Bearer <token>`. Password-recovery tokens are rejected.'
      },
      SUPABASE_BEARER_AUTH_NAME
    )
    .build();

  return SwaggerModule.createDocument(app, documentConfig, {
    extraModels: [ApiErrorResponseDto]
  });
}

export function setupApiDocs(app: NestFastifyApplication): OpenAPIObject {
  const document = createOpenApiDocument(app);

  SwaggerModule.setup(API_DOCS_PATH, app, document, {
    useGlobalPrefix: false,
    raw: ['json'],
    jsonDocumentUrl: OPENAPI_JSON_PATH,
    customSiteTitle: 'AcadHub API Documentation',
    swaggerOptions: {
      persistAuthorization: false,
      displayRequestDuration: true
    }
  });

  return document;
}

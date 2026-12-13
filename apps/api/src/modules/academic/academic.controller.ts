import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags
} from '@nestjs/swagger';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { ApiErrorResponseDto } from '../../docs/openapi';
import { AcademicService } from './academic.service';
import {
  ACADEMIC_LEVEL_VALUES,
  ACADEMIC_SEMESTER_VALUES,
  AcademicCourseOfferingListResponseDto,
  AcademicDepartmentListResponseDto,
  AcademicInstitutionListResponseDto,
  AcademicProgrammeListResponseDto,
  listCourseOfferingsQuerySchema,
  listDepartmentsQuerySchema,
  listInstitutionsQuerySchema,
  listProgrammesQuerySchema,
  PROGRAMME_TYPE_VALUES,
  type ListCourseOfferingsQuery,
  type ListDepartmentsQuery,
  type ListInstitutionsQuery,
  type ListProgrammesQuery
} from './academic.types';

@ApiTags('Academic')
@Controller('academic')
export class AcademicController {
  constructor(private readonly academicService: AcademicService) {}

  @Get('institutions')
  @ApiOperation({
    summary: 'List supported academic institutions',
    description: 'Public, read-only list of academic institutions with allowlisted fields.'
  })
  @ApiQuery({ name: 'pilotOnly', required: false, enum: ['true', 'false'] })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Maximum rows to return (integer 1..200, default 100).'
  })
  @ApiOkResponse({
    description: 'List of academic institutions.',
    type: AcademicInstitutionListResponseDto
  })
  @ApiBadRequestResponse({
    description: 'Invalid query parameter.',
    type: ApiErrorResponseDto
  })
  listInstitutions(
    @Query(new ZodValidationPipe(listInstitutionsQuerySchema)) query: ListInstitutionsQuery
  ): Promise<AcademicInstitutionListResponseDto> {
    return this.academicService.listInstitutions(query);
  }

  @Get('departments')
  @ApiOperation({
    summary: 'List academic departments',
    description: 'Public, read-only list of departments optionally filtered by institutionId.'
  })
  @ApiQuery({ name: 'institutionId', required: false, format: 'uuid' })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Maximum rows to return (integer 1..200, default 100).'
  })
  @ApiOkResponse({
    description: 'List of academic departments.',
    type: AcademicDepartmentListResponseDto
  })
  @ApiBadRequestResponse({
    description: 'Invalid institutionId UUID or unexpected query parameter.',
    type: ApiErrorResponseDto
  })
  listDepartments(
    @Query(new ZodValidationPipe(listDepartmentsQuerySchema)) query: ListDepartmentsQuery
  ): Promise<AcademicDepartmentListResponseDto> {
    return this.academicService.listDepartments(query);
  }

  @Get('programmes')
  @ApiOperation({
    summary: 'List academic programmes',
    description:
      'Public, read-only list of programmes (full_time / part_time) optionally filtered by departmentId and programmeType.'
  })
  @ApiQuery({ name: 'departmentId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'programmeType', required: false, enum: PROGRAMME_TYPE_VALUES })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Maximum rows to return (integer 1..200, default 100).'
  })
  @ApiOkResponse({
    description: 'List of academic programmes.',
    type: AcademicProgrammeListResponseDto
  })
  @ApiBadRequestResponse({
    description: 'Invalid query parameter.',
    type: ApiErrorResponseDto
  })
  listProgrammes(
    @Query(new ZodValidationPipe(listProgrammesQuerySchema)) query: ListProgrammesQuery
  ): Promise<AcademicProgrammeListResponseDto> {
    return this.academicService.listProgrammes(query);
  }

  @Get('course-offerings')
  @ApiOperation({
    summary: 'List programme-scoped course offerings',
    description:
      'Public, read-only list of course offerings optionally filtered by programmeId, academicLevel, semester, and suggestedWeekOneOnly.'
  })
  @ApiQuery({ name: 'programmeId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'academicLevel', required: false, enum: ACADEMIC_LEVEL_VALUES })
  @ApiQuery({ name: 'semester', required: false, enum: ACADEMIC_SEMESTER_VALUES })
  @ApiQuery({ name: 'suggestedWeekOneOnly', required: false, enum: ['true', 'false'] })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Maximum rows to return (integer 1..200, default 100).'
  })
  @ApiOkResponse({
    description: 'List of course offerings.',
    type: AcademicCourseOfferingListResponseDto
  })
  @ApiBadRequestResponse({
    description: 'Invalid query parameter.',
    type: ApiErrorResponseDto
  })
  listCourseOfferings(
    @Query(new ZodValidationPipe(listCourseOfferingsQuerySchema))
    query: ListCourseOfferingsQuery
  ): Promise<AcademicCourseOfferingListResponseDto> {
    return this.academicService.listCourseOfferings(query);
  }
}

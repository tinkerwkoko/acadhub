import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

const optionalBooleanQuerySchema = z
  .enum(['true', 'false'])
  .transform((val) => val === 'true')
  .optional();

export const DEFAULT_CATALOG_LIMIT = 100;
export const MAX_CATALOG_LIMIT = 200;

const catalogLimitQuerySchema = z.preprocess(
  (val) => (val === undefined ? String(DEFAULT_CATALOG_LIMIT) : val),
  z
    .string()
    .regex(/^[1-9]\d*$/, `limit must be an integer between 1 and ${MAX_CATALOG_LIMIT}`)
    .transform((val) => Number(val))
    .refine(
      (num) => Number.isSafeInteger(num) && num >= 1 && num <= MAX_CATALOG_LIMIT,
      `limit must be an integer between 1 and ${MAX_CATALOG_LIMIT}`
    )
);

export const ACADEMIC_LEVEL_VALUES = ['100L', '200L', '300L', '400L', '500L'] as const;
export const ACADEMIC_SEMESTER_VALUES = ['first', 'second'] as const;
export const PROGRAMME_TYPE_VALUES = ['full_time', 'part_time'] as const;

export const listInstitutionsQuerySchema = z
  .object({
    pilotOnly: optionalBooleanQuerySchema,
    limit: catalogLimitQuerySchema
  })
  .strict();

export const listDepartmentsQuerySchema = z
  .object({
    institutionId: z.string().uuid('institutionId must be a valid UUID').optional(),
    limit: catalogLimitQuerySchema
  })
  .strict();

export const listProgrammesQuerySchema = z
  .object({
    departmentId: z.string().uuid('departmentId must be a valid UUID').optional(),
    programmeType: z.enum(PROGRAMME_TYPE_VALUES).optional(),
    limit: catalogLimitQuerySchema
  })
  .strict();

export const listCourseOfferingsQuerySchema = z
  .object({
    programmeId: z.string().uuid('programmeId must be a valid UUID').optional(),
    academicLevel: z.enum(ACADEMIC_LEVEL_VALUES).optional(),
    semester: z.enum(ACADEMIC_SEMESTER_VALUES).optional(),
    suggestedWeekOneOnly: optionalBooleanQuerySchema,
    limit: catalogLimitQuerySchema
  })
  .strict();

export type ListInstitutionsQuery = z.infer<typeof listInstitutionsQuerySchema>;
export type ListDepartmentsQuery = z.infer<typeof listDepartmentsQuerySchema>;
export type ListProgrammesQuery = z.infer<typeof listProgrammesQuerySchema>;
export type ListCourseOfferingsQuery = z.infer<typeof listCourseOfferingsQuerySchema>;

export class AcademicInstitutionDto {
  @ApiProperty({ format: 'uuid', example: '22222222-2222-4222-8222-222222222222' })
  id!: string;

  @ApiProperty({ example: 'lasu' })
  slug!: string;

  @ApiProperty({ example: 'Lagos State University' })
  name!: string;

  @ApiProperty({ example: 'LASU' })
  shortName!: string;

  @ApiProperty({ example: true })
  isPilotActive!: boolean;
}

export class AcademicInstitutionListResponseDto {
  @ApiProperty({ type: [AcademicInstitutionDto] })
  items!: AcademicInstitutionDto[];
}

export class AcademicDepartmentDto {
  @ApiProperty({ format: 'uuid', example: '33333333-3333-4333-8333-333333333333' })
  id!: string;

  @ApiProperty({ format: 'uuid', example: '22222222-2222-4222-8222-222222222222' })
  institutionId!: string;

  @ApiProperty({ example: 'computer-science' })
  slug!: string;

  @ApiProperty({ example: 'Computer Science' })
  name!: string;
}

export class AcademicDepartmentListResponseDto {
  @ApiProperty({ type: [AcademicDepartmentDto] })
  items!: AcademicDepartmentDto[];
}

export class AcademicProgrammeDto {
  @ApiProperty({ format: 'uuid', example: '44444444-4444-4444-8444-444444444444' })
  id!: string;

  @ApiProperty({ format: 'uuid', example: '33333333-3333-4333-8333-333333333333' })
  departmentId!: string;

  @ApiProperty({ example: 'lasu-csc-full-time' })
  slug!: string;

  @ApiProperty({ example: 'B.Sc. Computer Science (Full-Time)' })
  name!: string;

  @ApiProperty({ enum: PROGRAMME_TYPE_VALUES, example: 'full_time' })
  programmeType!: 'full_time' | 'part_time';
}

export class AcademicProgrammeListResponseDto {
  @ApiProperty({ type: [AcademicProgrammeDto] })
  items!: AcademicProgrammeDto[];
}

export class AcademicCourseOfferingDto {
  @ApiProperty({ format: 'uuid', example: '55555555-5555-4555-8555-555555555555' })
  id!: string;

  @ApiProperty({ format: 'uuid', example: '44444444-4444-4444-8444-444444444444' })
  programmeId!: string;

  @ApiProperty({ format: 'uuid', example: '66666666-6666-4666-8666-666666666666' })
  canonicalCourseId!: string;

  @ApiProperty({ example: 'csc-301-data-structures' })
  slug!: string;

  @ApiProperty({ example: 'CSC 301' })
  courseCode!: string;

  @ApiProperty({ example: 'Data Structures and Algorithms' })
  title!: string;

  @ApiProperty({ enum: ACADEMIC_LEVEL_VALUES, example: '300L' })
  academicLevel!: string;

  @ApiProperty({ enum: ACADEMIC_SEMESTER_VALUES, example: 'first' })
  semester!: 'first' | 'second';

  @ApiProperty({ example: 3 })
  units!: number;

  @ApiProperty({ example: true })
  isSuggestedWeekOne!: boolean;

  @ApiProperty({ example: true })
  isOfficialReleased!: boolean;
}

export class AcademicCourseOfferingListResponseDto {
  @ApiProperty({ type: [AcademicCourseOfferingDto] })
  items!: AcademicCourseOfferingDto[];
}

import { ApiProperty } from '@nestjs/swagger';

export interface StudentInstitutionSummary {
  id: string;
  slug: string;
  name: string;
  shortName: string;
}

export class StudentInstitutionSummaryDto implements StudentInstitutionSummary {
  @ApiProperty({ format: 'uuid', example: '22222222-2222-4222-8222-222222222222' })
  id!: string;

  @ApiProperty({ example: 'unilag' })
  slug!: string;

  @ApiProperty({ example: 'University of Lagos' })
  name!: string;

  @ApiProperty({ example: 'UNILAG' })
  shortName!: string;
}

export interface StudentDepartmentSummary {
  id: string;
  slug: string;
  name: string;
}

export class StudentDepartmentSummaryDto implements StudentDepartmentSummary {
  @ApiProperty({ format: 'uuid', example: '33333333-3333-4333-8333-333333333333' })
  id!: string;

  @ApiProperty({ example: 'computer-science' })
  slug!: string;

  @ApiProperty({ example: 'Computer Science' })
  name!: string;
}

export interface StudentProgrammeSummary {
  id: string;
  slug: string;
  name: string;
  programmeType: 'full_time' | 'part_time';
}

export class StudentProgrammeSummaryDto implements StudentProgrammeSummary {
  @ApiProperty({ format: 'uuid', example: '44444444-4444-4444-8444-444444444444' })
  id!: string;

  @ApiProperty({ example: 'bsc-computer-science' })
  slug!: string;

  @ApiProperty({ example: 'B.Sc. Computer Science' })
  name!: string;

  @ApiProperty({ enum: ['full_time', 'part_time'], example: 'full_time' })
  programmeType!: 'full_time' | 'part_time';
}

export interface StudentProfileResponse {
  id: string;
  fullName: string;
  firstName: string | null;
  role: 'student' | 'course_rep' | 'owner';
  academicLevel: string | null;
  activeSemester: 'first' | 'second' | null;
  studyStyle: 'quiet' | 'discussion' | 'mixed' | null;
  preferredSlot: string | null;
  optInMatching: boolean;
  contactHandle: string | null;
  studyTier: 'New' | 'Bronze' | 'Silver' | 'Gold';
  onboardingCompletedSteps: number;
  onboardingTotalSteps: number;
  ndpaAnalyticsConsent: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  institution: StudentInstitutionSummary | null;
  department: StudentDepartmentSummary | null;
  programme: StudentProgrammeSummary | null;
  createdAt: string;
  updatedAt: string;
}

export class StudentProfileResponseDto implements StudentProfileResponse {
  @ApiProperty({ format: 'uuid', example: '11111111-2222-4333-8444-555555555555' })
  id!: string;

  @ApiProperty({ example: 'Adaeze Okafor' })
  fullName!: string;

  @ApiProperty({ type: String, nullable: true, example: 'Adaeze' })
  firstName!: string | null;

  @ApiProperty({ enum: ['student', 'course_rep', 'owner'], example: 'student' })
  role!: 'student' | 'course_rep' | 'owner';

  @ApiProperty({ type: String, nullable: true, example: '300L' })
  academicLevel!: string | null;

  @ApiProperty({ enum: ['first', 'second'], nullable: true, example: 'first' })
  activeSemester!: 'first' | 'second' | null;

  @ApiProperty({ enum: ['quiet', 'discussion', 'mixed'], nullable: true, example: 'mixed' })
  studyStyle!: 'quiet' | 'discussion' | 'mixed' | null;

  @ApiProperty({ type: String, nullable: true, example: 'evening' })
  preferredSlot!: string | null;

  @ApiProperty({ example: true })
  optInMatching!: boolean;

  @ApiProperty({ type: String, nullable: true, example: '@adaeze' })
  contactHandle!: string | null;

  @ApiProperty({ enum: ['New', 'Bronze', 'Silver', 'Gold'], example: 'Bronze' })
  studyTier!: 'New' | 'Bronze' | 'Silver' | 'Gold';

  @ApiProperty({ example: 4 })
  onboardingCompletedSteps!: number;

  @ApiProperty({ example: 6 })
  onboardingTotalSteps!: number;

  @ApiProperty({ example: false })
  ndpaAnalyticsConsent!: boolean;

  @ApiProperty({ example: '22:00' })
  quietHoursStart!: string;

  @ApiProperty({ example: '07:00' })
  quietHoursEnd!: string;

  @ApiProperty({ type: StudentInstitutionSummaryDto, nullable: true })
  institution!: StudentInstitutionSummaryDto | null;

  @ApiProperty({ type: StudentDepartmentSummaryDto, nullable: true })
  department!: StudentDepartmentSummaryDto | null;

  @ApiProperty({ type: StudentProgrammeSummaryDto, nullable: true })
  programme!: StudentProgrammeSummaryDto | null;

  @ApiProperty({ format: 'date-time', example: '2026-12-10T10:00:00.000Z' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time', example: '2026-12-13T18:30:00.000Z' })
  updatedAt!: string;
}

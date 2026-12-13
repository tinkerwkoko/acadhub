import { Injectable } from '@nestjs/common';
import { and, asc, eq, type SQL } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import { courseOfferings, departments, institutions, programmes } from '../../database/schema';
import type {
  AcademicCourseOfferingListResponseDto,
  AcademicDepartmentListResponseDto,
  AcademicInstitutionListResponseDto,
  AcademicProgrammeListResponseDto,
  ListCourseOfferingsQuery,
  ListDepartmentsQuery,
  ListInstitutionsQuery,
  ListProgrammesQuery
} from './academic.types';

@Injectable()
export class AcademicService {
  constructor(private readonly databaseService: DatabaseService) {}

  async listInstitutions(
    query: ListInstitutionsQuery
  ): Promise<AcademicInstitutionListResponseDto> {
    const items = await this.databaseService.withAnonymousContext(async (tx) => {
      const baseQuery = tx
        .select({
          id: institutions.id,
          slug: institutions.slug,
          name: institutions.name,
          shortName: institutions.shortName,
          isPilotActive: institutions.isPilotActive
        })
        .from(institutions);

      if (query.pilotOnly === true) {
        return baseQuery
          .where(eq(institutions.isPilotActive, true))
          .orderBy(asc(institutions.name))
          .limit(query.limit);
      }

      return baseQuery.orderBy(asc(institutions.name)).limit(query.limit);
    });

    return { items };
  }

  async listDepartments(
    query: ListDepartmentsQuery
  ): Promise<AcademicDepartmentListResponseDto> {
    const items = await this.databaseService.withAnonymousContext(async (tx) => {
      const baseQuery = tx
        .select({
          id: departments.id,
          institutionId: departments.institutionId,
          slug: departments.slug,
          name: departments.name
        })
        .from(departments);

      if (query.institutionId) {
        return baseQuery
          .where(eq(departments.institutionId, query.institutionId))
          .orderBy(asc(departments.name))
          .limit(query.limit);
      }

      return baseQuery.orderBy(asc(departments.name)).limit(query.limit);
    });

    return { items };
  }

  async listProgrammes(query: ListProgrammesQuery): Promise<AcademicProgrammeListResponseDto> {
    const items = await this.databaseService.withAnonymousContext(async (tx) => {
      const conditions: SQL[] = [];
      if (query.departmentId) {
        conditions.push(eq(programmes.departmentId, query.departmentId));
      }
      if (query.programmeType) {
        conditions.push(eq(programmes.programmeType, query.programmeType));
      }

      const baseQuery = tx
        .select({
          id: programmes.id,
          departmentId: programmes.departmentId,
          slug: programmes.slug,
          name: programmes.name,
          programmeType: programmes.programmeType
        })
        .from(programmes);

      if (conditions.length > 0) {
        return baseQuery
          .where(and(...conditions))
          .orderBy(asc(programmes.name))
          .limit(query.limit);
      }

      return baseQuery.orderBy(asc(programmes.name)).limit(query.limit);
    });

    return { items };
  }

  async listCourseOfferings(
    query: ListCourseOfferingsQuery
  ): Promise<AcademicCourseOfferingListResponseDto> {
    const items = await this.databaseService.withAnonymousContext(async (tx) => {
      const conditions: SQL[] = [];
      if (query.programmeId) {
        conditions.push(eq(courseOfferings.programmeId, query.programmeId));
      }
      if (query.academicLevel) {
        conditions.push(eq(courseOfferings.academicLevel, query.academicLevel));
      }
      if (query.semester) {
        conditions.push(eq(courseOfferings.semester, query.semester));
      }
      if (query.suggestedWeekOneOnly === true) {
        conditions.push(eq(courseOfferings.isSuggestedWeekOne, true));
      }

      const baseQuery = tx
        .select({
          id: courseOfferings.id,
          programmeId: courseOfferings.programmeId,
          canonicalCourseId: courseOfferings.canonicalCourseId,
          slug: courseOfferings.slug,
          courseCode: courseOfferings.courseCode,
          title: courseOfferings.title,
          academicLevel: courseOfferings.academicLevel,
          semester: courseOfferings.semester,
          units: courseOfferings.units,
          isSuggestedWeekOne: courseOfferings.isSuggestedWeekOne,
          isOfficialReleased: courseOfferings.isOfficialReleased
        })
        .from(courseOfferings);

      if (conditions.length > 0) {
        return baseQuery
          .where(and(...conditions))
          .orderBy(
            asc(courseOfferings.academicLevel),
            asc(courseOfferings.semester),
            asc(courseOfferings.courseCode)
          )
          .limit(query.limit);
      }

      return baseQuery
        .orderBy(
          asc(courseOfferings.academicLevel),
          asc(courseOfferings.semester),
          asc(courseOfferings.courseCode)
        )
        .limit(query.limit);
    });

    return { items };
  }
}

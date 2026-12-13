import { Injectable, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import { departments, institutions, profiles, programmes } from '../../database/schema';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { StudentProfileResponse } from './profile.types';

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

@Injectable()
export class ProfileService {
  constructor(private readonly databaseService: DatabaseService) {}

  async getOwnProfile(user: AuthenticatedUser): Promise<StudentProfileResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const rows = await tx
        .select({
          id: profiles.id,
          fullName: profiles.fullName,
          firstName: profiles.firstName,
          role: profiles.role,
          academicLevel: profiles.academicLevel,
          activeSemester: profiles.activeSemester,
          studyStyle: profiles.studyStyle,
          preferredSlot: profiles.preferredSlot,
          optInMatching: profiles.optInMatching,
          contactHandle: profiles.contactHandle,
          studyTier: profiles.studyTier,
          onboardingCompletedSteps: profiles.onboardingCompletedSteps,
          onboardingTotalSteps: profiles.onboardingTotalSteps,
          ndpaAnalyticsConsent: profiles.ndpaAnalyticsConsent,
          quietHoursStart: profiles.quietHoursStart,
          quietHoursEnd: profiles.quietHoursEnd,
          createdAt: profiles.createdAt,
          updatedAt: profiles.updatedAt,
          institutionId: institutions.id,
          institutionSlug: institutions.slug,
          institutionName: institutions.name,
          institutionShortName: institutions.shortName,
          departmentId: departments.id,
          departmentSlug: departments.slug,
          departmentName: departments.name,
          programmeId: programmes.id,
          programmeSlug: programmes.slug,
          programmeName: programmes.name,
          programmeType: programmes.programmeType
        })
        .from(profiles)
        .leftJoin(institutions, eq(profiles.institutionId, institutions.id))
        .leftJoin(departments, eq(profiles.departmentId, departments.id))
        .leftJoin(programmes, eq(profiles.programmeId, programmes.id))
        .where(eq(profiles.id, user.id))
        .limit(1);

      const row = rows[0];
      if (!row) {
        throw new NotFoundException('Profile not found.');
      }

      return {
        id: row.id,
        fullName: row.fullName,
        firstName: row.firstName,
        role: row.role,
        academicLevel: row.academicLevel,
        activeSemester: row.activeSemester,
        studyStyle: row.studyStyle,
        preferredSlot: row.preferredSlot,
        optInMatching: row.optInMatching,
        contactHandle: row.contactHandle,
        studyTier: row.studyTier,
        onboardingCompletedSteps: row.onboardingCompletedSteps,
        onboardingTotalSteps: row.onboardingTotalSteps,
        ndpaAnalyticsConsent: row.ndpaAnalyticsConsent,
        quietHoursStart: row.quietHoursStart,
        quietHoursEnd: row.quietHoursEnd,
        institution:
          row.institutionId && row.institutionSlug && row.institutionName && row.institutionShortName
            ? {
                id: row.institutionId,
                slug: row.institutionSlug,
                name: row.institutionName,
                shortName: row.institutionShortName
              }
            : null,
        department:
          row.departmentId && row.departmentSlug && row.departmentName
            ? {
                id: row.departmentId,
                slug: row.departmentSlug,
                name: row.departmentName
              }
            : null,
        programme:
          row.programmeId && row.programmeSlug && row.programmeName && row.programmeType
            ? {
                id: row.programmeId,
                slug: row.programmeSlug,
                name: row.programmeName,
                programmeType: row.programmeType
              }
            : null,
        createdAt: toIsoString(row.createdAt),
        updatedAt: toIsoString(row.updatedAt)
      };
    });
  }
}

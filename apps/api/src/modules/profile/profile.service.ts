import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { DatabaseService, type UserScopedDatabase } from '../../database/database.service';
import {
  courseOfferingConfirmations,
  courseOfferings,
  departments,
  institutions,
  profiles,
  programmes,
  studentCourses
} from '../../database/schema';
import { DEFAULT_ACADEMIC_SESSION } from '../courses/catalogue.types';
import { AnalyticsService } from '../analytics/analytics.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  ONBOARDING_TOTAL_STEPS,
  type CompleteOnboardingInput,
  type StudentProfileResponse,
  type UpdateProfileInput
} from './profile.types';

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

@Injectable()
export class ProfileService {
  constructor(
    private readonly databaseService: DatabaseService,
    @Optional() private readonly analyticsService?: AnalyticsService
  ) {}

  async getOwnProfile(user: AuthenticatedUser): Promise<StudentProfileResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      return this.loadProfileById(tx, user.id);
    });
  }

  async updateOwnProfile(
    user: AuthenticatedUser,
    input: UpdateProfileInput
  ): Promise<StudentProfileResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      // Explicit allowlist of student-mutable profile columns only.
      // Never accepts or updates role, studyTier, id, firstName (generated), or createdAt.
      const updatePayload: Partial<typeof profiles.$inferInsert> = {
        updatedAt: new Date()
      };

      if (input.fullName !== undefined) updatePayload.fullName = input.fullName;
      if (input.academicLevel !== undefined) updatePayload.academicLevel = input.academicLevel;
      if (input.activeSemester !== undefined) updatePayload.activeSemester = input.activeSemester;
      if (input.studyStyle !== undefined) updatePayload.studyStyle = input.studyStyle;
      if (input.preferredSlot !== undefined) updatePayload.preferredSlot = input.preferredSlot;
      if (input.optInMatching !== undefined) updatePayload.optInMatching = input.optInMatching;
      if (input.contactHandle !== undefined) updatePayload.contactHandle = input.contactHandle;
      if (input.ndpaAnalyticsConsent !== undefined) {
        updatePayload.ndpaAnalyticsConsent = input.ndpaAnalyticsConsent;
      }
      if (input.quietHoursStart !== undefined) {
        updatePayload.quietHoursStart = input.quietHoursStart;
      }
      if (input.quietHoursEnd !== undefined) {
        updatePayload.quietHoursEnd = input.quietHoursEnd;
      }
      if (input.courseSelectionStatus !== undefined) {
        updatePayload.courseSelectionStatus = input.courseSelectionStatus;
      }

      const updated = await tx
        .update(profiles)
        .set(updatePayload)
        .where(eq(profiles.id, user.id))
        .returning({ id: profiles.id });

      if (updated.length === 0) {
        throw new NotFoundException('Profile not found.');
      }

      return this.loadProfileById(tx, user.id);
    });
  }

  async completeOnboarding(
    user: AuthenticatedUser,
    input: CompleteOnboardingInput
  ): Promise<StudentProfileResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      // 1. Validate that institution -> department -> programme hierarchy exists and matches
      const hierarchyRows = await tx
        .select({
          programmeId: programmes.id,
          departmentId: departments.id,
          institutionId: institutions.id
        })
        .from(programmes)
        .innerJoin(departments, eq(programmes.departmentId, departments.id))
        .innerJoin(institutions, eq(departments.institutionId, institutions.id))
        .where(
          and(
            eq(programmes.id, input.programmeId),
            eq(departments.id, input.departmentId),
            eq(institutions.id, input.institutionId)
          )
        )
        .limit(1);

      if (hierarchyRows.length === 0) {
        throw new BadRequestException(
          'Invalid academic selection: institution, department, and programme do not match existing catalog records.'
        );
      }

      // 2. If course offerings are provided, validate every offering belongs to the selected programme
      const uniqueOfferingIds =
        input.courseOfferingIds !== undefined ? Array.from(new Set(input.courseOfferingIds)) : undefined;

      if (uniqueOfferingIds && uniqueOfferingIds.length > 0) {
        const validOfferings = await tx
          .select({ id: courseOfferings.id })
          .from(courseOfferings)
          .where(
            and(
              eq(courseOfferings.programmeId, input.programmeId),
              inArray(courseOfferings.id, uniqueOfferingIds)
            )
          );

        if (validOfferings.length !== uniqueOfferingIds.length) {
          throw new BadRequestException(
            'One or more courseOfferingIds are invalid or do not belong to the selected programme.'
          );
        }
      }

      // 3. Persist validated academic FKs and 6-step onboarding completion strictly for user.id.
      // Only update optional preferences when explicitly supplied so existing values (or DB
      // defaults on newly created profiles) are preserved when omitted.
      const onboardingUpdate: Partial<typeof profiles.$inferInsert> = {
        institutionId: input.institutionId,
        departmentId: input.departmentId,
        programmeId: input.programmeId,
        academicLevel: input.academicLevel,
        activeSemester: input.activeSemester,
        onboardingCompletedSteps: ONBOARDING_TOTAL_STEPS,
        onboardingTotalSteps: ONBOARDING_TOTAL_STEPS,
        updatedAt: new Date()
      };

      if (uniqueOfferingIds && uniqueOfferingIds.length > 0) {
        onboardingUpdate.courseSelectionStatus = 'confirmed';
      } else {
        const existingCourses = await tx
          .select({ id: studentCourses.id })
          .from(studentCourses)
          .where(eq(studentCourses.userId, user.id))
          .limit(1);
        onboardingUpdate.courseSelectionStatus =
          existingCourses.length > 0 ? 'confirmed' : 'skipped';
      }

      if (input.studyStyle !== undefined) {
        onboardingUpdate.studyStyle = input.studyStyle;
      }
      if (input.preferredSlot !== undefined) {
        onboardingUpdate.preferredSlot = input.preferredSlot;
      }
      if (input.optInMatching !== undefined) {
        onboardingUpdate.optInMatching = input.optInMatching;
      }

      const updated = await tx
        .update(profiles)
        .set(onboardingUpdate)
        .where(eq(profiles.id, user.id))
        .returning({ id: profiles.id });

      if (updated.length === 0) {
        throw new NotFoundException('Profile not found.');
      }

      // 4. When courseOfferingIds is explicitly supplied (validated non-empty), atomically
      // replace the user's student_courses selection inside the same RLS transaction.
      // Omitting courseOfferingIds preserves existing enrollments untouched.
      if (uniqueOfferingIds !== undefined && uniqueOfferingIds.length > 0) {
        await tx.delete(studentCourses).where(eq(studentCourses.userId, user.id));
        await tx.insert(studentCourses).values(
          uniqueOfferingIds.map((courseOfferingId) => ({
            userId: user.id,
            courseOfferingId
          }))
        );
        for (const courseOfferingId of uniqueOfferingIds) {
          await tx
            .insert(courseOfferingConfirmations)
            .values({
              courseOfferingId,
              userId: user.id,
              academicSession: DEFAULT_ACADEMIC_SESSION
            })
            .onConflictDoNothing();
        }
      }

      return this.loadProfileById(tx, user.id);
    }).then((profile) => {
      void this.analyticsService?.trackServerEvent(user, {
        eventName: 'profile_completed',
        properties: {
          academicLevel: input.academicLevel,
          activeSemester: input.activeSemester,
          courseCount: input.courseOfferingIds?.length ?? 0
        }
      });
      void this.analyticsService?.trackServerEvent(user, {
        eventName:
          profile.courseSelectionStatus === 'confirmed'
            ? 'course_selection_completed'
            : 'course_selection_skipped',
        properties: {
          courseCount: profile.enrolledCourses.length
        }
      });
      return profile;
    });
  }

  private async loadProfileById(
    tx: UserScopedDatabase,
    userId: string
  ): Promise<StudentProfileResponse> {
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
        programmeType: programmes.programmeType,
        courseSelectionStatus: profiles.courseSelectionStatus
      })
      .from(profiles)
      .leftJoin(institutions, eq(profiles.institutionId, institutions.id))
      .leftJoin(departments, eq(profiles.departmentId, departments.id))
      .leftJoin(programmes, eq(profiles.programmeId, programmes.id))
      .where(eq(profiles.id, userId))
      .limit(1);

    const row = rows[0];
    if (!row) {
      throw new NotFoundException('Profile not found.');
    }

    const enrolledCourses = await tx
      .select({
        courseOfferingId: courseOfferings.id,
        canonicalCourseId: courseOfferings.canonicalCourseId,
        slug: courseOfferings.slug,
        courseCode: courseOfferings.courseCode,
        title: courseOfferings.title,
        academicLevel: courseOfferings.academicLevel,
        semester: courseOfferings.semester,
        units: courseOfferings.units
      })
      .from(studentCourses)
      .innerJoin(courseOfferings, eq(studentCourses.courseOfferingId, courseOfferings.id))
      .where(eq(studentCourses.userId, userId))
      .orderBy(
        asc(courseOfferings.academicLevel),
        asc(courseOfferings.semester),
        asc(courseOfferings.courseCode)
      );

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
      courseSelectionStatus:
        row.courseSelectionStatus ??
        (enrolledCourses.length > 0
          ? 'confirmed'
          : row.onboardingCompletedSteps >= ONBOARDING_TOTAL_STEPS
            ? 'skipped'
            : 'not_started'),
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
      enrolledCourses,
      createdAt: toIsoString(row.createdAt),
      updatedAt: toIsoString(row.updatedAt)
    };
  }
}

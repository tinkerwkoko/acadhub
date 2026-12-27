import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import {
  analyticsEvents,
  courseOfferingConfirmations,
  courseOfferingHistory,
  courseOfferings,
  departments,
  institutions,
  profiles,
  programmes,
  studentCourses
} from '../../database/schema';
import { AnalyticsService } from '../analytics/analytics.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  DEFAULT_ACADEMIC_SESSION,
  PRD_MOST_STUDENTS_THRESHOLD,
  type ConfirmCoursesInput,
  type ConfirmCoursesResponse,
  type CourseHistoryResponse,
  type CourseSuggestionItem,
  type CourseSuggestionsResponse,
  type FlagCourseIssueInput,
  type FlagCourseIssueResponse,
  type GetCourseSuggestionsQuery,
  type ProposeCourseInput,
  type ProposeCourseResponse
} from './catalogue.types';

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function getPgError(err: unknown): { code?: string; message: string } {
  const e = err as { code?: string; message?: string; cause?: { code?: string; message?: string } };
  return {
    code: e?.code ?? e?.cause?.code,
    message: e?.cause?.message ?? e?.message ?? ''
  };
}

@Injectable()
export class CatalogueService {
  constructor(
    private readonly databaseService: DatabaseService,
    @Optional() private readonly analyticsService?: AnalyticsService
  ) {}

  async getSuggestions(
    user: AuthenticatedUser,
    query: GetCourseSuggestionsQuery
  ): Promise<CourseSuggestionsResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const [me] = await tx
        .select({
          programmeId: profiles.programmeId,
          academicLevel: profiles.academicLevel,
          activeSemester: profiles.activeSemester,
          departmentName: departments.name,
          programmeName: programmes.name,
          programmeType: programmes.programmeType,
          institutionSlug: institutions.slug
        })
        .from(profiles)
        .leftJoin(programmes, eq(profiles.programmeId, programmes.id))
        .leftJoin(departments, eq(profiles.departmentId, departments.id))
        .leftJoin(institutions, eq(profiles.institutionId, institutions.id))
        .where(eq(profiles.id, user.id))
        .limit(1);

      const programmeId = query.programmeId ?? me?.programmeId ?? null;
      const academicLevel = query.academicLevel ?? me?.academicLevel ?? '300L';
      const activeSemester = query.semester ?? me?.activeSemester ?? 'first';
      const academicSession = query.academicSession ?? DEFAULT_ACADEMIC_SESSION;
      let departmentName = me?.departmentName ?? 'Computer Science';
      let programmeName = me?.programmeName ?? null;

      // When caller passes an explicit programmeId (e.g. Onboarding Step 2 before profile is saved),
      // resolve its true department & programme name so suggestionReason always matches the chosen track.
      if (query.programmeId && query.programmeId !== me?.programmeId) {
        const [progMeta] = await tx
          .select({
            programmeName: programmes.name,
            departmentName: departments.name
          })
          .from(programmes)
          .innerJoin(departments, eq(programmes.departmentId, departments.id))
          .where(eq(programmes.id, query.programmeId))
          .limit(1);
        if (progMeta) {
          programmeName = progMeta.programmeName;
          departmentName = progMeta.departmentName;
        }
      }

      if (!programmeId) {
        return {
          academicLevel,
          semester: activeSemester,
          academicSession,
          departmentName,
          programmeName,
          suggestionReason: `Based on courses selected by other ${academicLevel} ${departmentName} students.`,
          mostStudentsThreshold: PRD_MOST_STUDENTS_THRESHOLD,
          items: []
        };
      }

      const conditions = [
        eq(courseOfferings.programmeId, programmeId),
        eq(courseOfferings.academicLevel, academicLevel),
        eq(courseOfferings.isActive, true)
      ];
      if (query.semester) {
        conditions.push(eq(courseOfferings.semester, query.semester));
      }

      const offerings = await tx
        .select({
          id: courseOfferings.id,
          canonicalCourseId: courseOfferings.canonicalCourseId,
          programmeId: courseOfferings.programmeId,
          slug: courseOfferings.slug,
          courseCode: courseOfferings.courseCode,
          title: courseOfferings.title,
          academicLevel: courseOfferings.academicLevel,
          semester: courseOfferings.semester,
          academicSession: courseOfferings.academicSession,
          units: courseOfferings.units,
          isSuggestedWeekOne: courseOfferings.isSuggestedWeekOne,
          verificationStatus: courseOfferings.verificationStatus,
          sourceName: courseOfferings.sourceName,
          lastVerifiedAt: courseOfferings.lastVerifiedAt
        })
        .from(courseOfferings)
        .where(and(...conditions))
        .orderBy(asc(courseOfferings.semester), asc(courseOfferings.courseCode))
        .limit(100);

      if (offerings.length === 0) {
        return {
          academicLevel,
          semester: activeSemester,
          academicSession,
          departmentName,
          programmeName,
          suggestionReason: `Based on courses selected by other ${academicLevel} ${departmentName} students.`,
          mostStudentsThreshold: PRD_MOST_STUDENTS_THRESHOLD,
          items: []
        };
      }

      const offeringIds = offerings.map((o) => o.id);
      const arrayLiteral = `{${offeringIds.join(',')}}`;

      const [countsRes, myEnrolledRows, myConfirmRows] = await Promise.all([
        tx.execute(
          sql`select * from public.get_course_offering_confirmation_counts(${arrayLiteral}::uuid[], ${academicSession})`
        ),
        tx
          .select({ courseOfferingId: studentCourses.courseOfferingId })
          .from(studentCourses)
          .where(
            and(
              eq(studentCourses.userId, user.id),
              inArray(studentCourses.courseOfferingId, offeringIds)
            )
          ),
        tx
          .select({ courseOfferingId: courseOfferingConfirmations.courseOfferingId })
          .from(courseOfferingConfirmations)
          .where(
            and(
              eq(courseOfferingConfirmations.userId, user.id),
              inArray(courseOfferingConfirmations.courseOfferingId, offeringIds)
            )
          )
      ]);

      const countMap = new Map<string, number>();
      for (const row of countsRes.rows as Array<{
        course_offering_id?: string;
        confirmation_count?: number;
      }>) {
        if (row.course_offering_id) {
          countMap.set(String(row.course_offering_id), Number(row.confirmation_count ?? 0));
        }
      }
      const enrolledSet = new Set(myEnrolledRows.map((r) => r.courseOfferingId));
      const confirmedSet = new Set(myConfirmRows.map((r) => r.courseOfferingId));

      const items: CourseSuggestionItem[] = offerings
        .map((off) => {
          const confirmationCount = countMap.get(off.id) ?? 0;
          const isEnrolled = enrolledSet.has(off.id);
          const isConfirmedByMe = confirmedSet.has(off.id) || isEnrolled;
          const isMostStudentsTaking = confirmationCount >= PRD_MOST_STUDENTS_THRESHOLD;

          return {
            courseOfferingId: off.id,
            canonicalCourseId: off.canonicalCourseId,
            slug: off.slug,
            courseCode: off.courseCode,
            title: off.title,
            academicLevel: off.academicLevel,
            semester: off.semester,
            academicSession: off.academicSession,
            units: off.units,
            verificationStatus: off.verificationStatus,
            sourceName: off.sourceName ?? null,
            lastVerifiedAt: off.lastVerifiedAt ? toIso(off.lastVerifiedAt) : null,
            confirmationCount,
            isEnrolled,
            isConfirmedByMe,
            statusBadge: isConfirmedByMe ? ('Confirmed' as const) : ('Likely' as const),
            isMostStudentsTaking,
            mostStudentsLabel: isMostStudentsTaking ? 'Most students are taking this' : null
          };
        })
        .sort((a, b) => {
          // Active semester first, then highest independent confirmation count, then course code
          const aActive = a.semester === activeSemester ? 0 : 1;
          const bActive = b.semester === activeSemester ? 0 : 1;
          if (aActive !== bActive) return aActive - bActive;
          if (b.confirmationCount !== a.confirmationCount) {
            return b.confirmationCount - a.confirmationCount;
          }
          return a.courseCode.localeCompare(b.courseCode);
        });

      // Best-effort PRD analytics event: courses_suggested
      try {
        await tx.insert(analyticsEvents).values({
          userId: user.id,
          eventName: 'courses_suggested',
          properties: {
            programmeId,
            academicLevel,
            semester: activeSemester,
            academicSession,
            suggestedCount: items.length
          }
        });
      } catch {
        // Non-blocking analytics
      }

      return {
        academicLevel,
        semester: activeSemester,
        academicSession,
        departmentName,
        programmeName,
        suggestionReason: `Based on courses selected by other ${academicLevel} ${departmentName} students.`,
        mostStudentsThreshold: PRD_MOST_STUDENTS_THRESHOLD,
        items
      };
    });
  }

  async confirmCourses(
    user: AuthenticatedUser,
    input: ConfirmCoursesInput
  ): Promise<ConfirmCoursesResponse> {
    const uniqueIds = Array.from(new Set(input.courseOfferingIds));
    const academicSession = input.academicSession ?? DEFAULT_ACADEMIC_SESSION;

    return this.databaseService.withUserContext(user, async (tx) => {
      const [me] = await tx
        .select({ programmeId: profiles.programmeId })
        .from(profiles)
        .where(eq(profiles.id, user.id))
        .limit(1);

      const validOfferings = await tx
        .select({
          id: courseOfferings.id,
          programmeId: courseOfferings.programmeId,
          academicSession: courseOfferings.academicSession
        })
        .from(courseOfferings)
        .where(and(inArray(courseOfferings.id, uniqueIds), eq(courseOfferings.isActive, true)));

      if (validOfferings.length !== uniqueIds.length) {
        throw new BadRequestException(
          'One or more selected courses do not exist or are no longer active.'
        );
      }
      if (
        me?.programmeId &&
        validOfferings.some((off) => off.programmeId !== me.programmeId)
      ) {
        throw new BadRequestException(
          'You can only confirm courses belonging to your active academic programme.'
        );
      }

      for (const off of validOfferings) {
        await tx
          .insert(studentCourses)
          .values({ userId: user.id, courseOfferingId: off.id })
          .onConflictDoNothing();

        await tx
          .insert(courseOfferingConfirmations)
          .values({
            courseOfferingId: off.id,
            userId: user.id,
            academicSession: off.academicSession || academicSession
          })
          .onConflictDoNothing();
      }

      // Mark student's semester course selection as explicitly confirmed
      await tx
        .update(profiles)
        .set({ courseSelectionStatus: 'confirmed', updatedAt: new Date() })
        .where(eq(profiles.id, user.id));

      try {
        await tx.insert(analyticsEvents).values({
          userId: user.id,
          eventName: 'courses_confirmed',
          properties: {
            academicSession,
            confirmedCount: uniqueIds.length,
            courseOfferingIds: uniqueIds
          }
        });
      } catch {
        // Non-blocking analytics
      }

      return {
        confirmedCount: uniqueIds.length,
        courseOfferingIds: uniqueIds,
        academicSession
      };
    }).then((result) => {
      void this.analyticsService?.trackServerEvent(user, {
        eventName: 'course_confirmed',
        properties: {
          confirmedCount: result.confirmedCount,
          academicSession: result.academicSession
        }
      });
      return result;
    });
  }

  async proposeCourse(
    user: AuthenticatedUser,
    input: ProposeCourseInput
  ): Promise<ProposeCourseResponse> {
    const academicSession = input.academicSession ?? DEFAULT_ACADEMIC_SESSION;
    const units = input.units ?? 3;

    return this.databaseService.withUserContext(user, async (tx) => {
      try {
        const res = await tx.execute(
          sql`select * from public.propose_student_course_offering(
            ${input.courseCode},
            ${input.title},
            ${input.academicLevel},
            ${input.semester}::public.academic_semester,
            ${academicSession},
            ${units}::integer,
            ${input.programmeId ?? null}::uuid
          )`
        );

        const row = res.rows[0] as Record<string, unknown> | undefined;
        if (!row?.course_offering_id) {
          throw new BadRequestException('Unable to save proposed course.');
        }

        await tx
          .update(profiles)
          .set({ courseSelectionStatus: 'confirmed', updatedAt: new Date() })
          .where(eq(profiles.id, user.id));

        try {
          await tx.insert(analyticsEvents).values({
            userId: user.id,
            eventName: 'course_added',
            properties: {
              source: 'student_proposal',
              courseOfferingId: String(row.course_offering_id),
              courseCode: String(row.course_code),
              academicLevel: String(row.academic_level),
              semester: String(row.semester),
              wasReused: Boolean(row.was_reused)
            }
          });
        } catch {
          // Non-blocking analytics
        }

        return {
          courseOfferingId: String(row.course_offering_id),
          canonicalCourseId: String(row.canonical_course_id),
          slug: String(row.slug),
          courseCode: String(row.course_code),
          title: String(row.title),
          academicLevel: String(row.academic_level),
          semester: row.semester as 'first' | 'second',
          academicSession: String(row.academic_session),
          units: Number(row.units ?? 3),
          verificationStatus: row.verification_status as 'official' | 'curated' | 'student_proposed',
          wasReused: Boolean(row.was_reused),
          detectedSignalType: row.detected_signal_type ? String(row.detected_signal_type) : null
        };
      } catch (err) {
        const pg = getPgError(err);
        if (pg.message.includes('PROPOSAL_NO_PROGRAMME')) {
          throw new BadRequestException(
            'Complete academic onboarding and select your programme before adding a missing course.'
          );
        }
        if (
          pg.message.includes('INVALID_COURSE_CODE') ||
          pg.message.includes('INVALID_COURSE_TITLE') ||
          pg.message.includes('INVALID_ACADEMIC_LEVEL') ||
          pg.message.includes('INVALID_ACADEMIC_SESSION')
        ) {
          throw new BadRequestException('Invalid course proposal fields provided.');
        }
        throw err;
      }
    });
  }

  async getCourseHistory(
    user: AuthenticatedUser,
    slug: string
  ): Promise<CourseHistoryResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const [offering] = await tx
        .select({
          canonicalCourseId: courseOfferings.canonicalCourseId,
          programmeId: courseOfferings.programmeId,
          courseCode: courseOfferings.courseCode,
          title: courseOfferings.title
        })
        .from(courseOfferings)
        .where(eq(courseOfferings.slug, slug))
        .limit(1);

      if (!offering) {
        throw new NotFoundException('Course not found.');
      }

      const historyRows = await tx
        .select({
          id: courseOfferingHistory.id,
          academicSession: courseOfferingHistory.academicSession,
          courseCode: courseOfferingHistory.courseCode,
          title: courseOfferingHistory.title,
          academicLevel: courseOfferingHistory.academicLevel,
          semester: courseOfferingHistory.semester,
          units: courseOfferingHistory.units,
          verificationStatus: courseOfferingHistory.verificationStatus,
          sourceName: courseOfferingHistory.sourceName,
          recordedAt: courseOfferingHistory.recordedAt
        })
        .from(courseOfferingHistory)
        .where(
          and(
            eq(courseOfferingHistory.canonicalCourseId, offering.canonicalCourseId),
            eq(courseOfferingHistory.programmeId, offering.programmeId)
          )
        )
        .orderBy(desc(courseOfferingHistory.academicSession), desc(courseOfferingHistory.recordedAt))
        .limit(30);

      return {
        canonicalCourseId: offering.canonicalCourseId,
        courseCode: offering.courseCode,
        title: offering.title,
        items: historyRows.map((r) => ({
          id: r.id,
          academicSession: r.academicSession,
          courseCode: r.courseCode,
          title: r.title,
          academicLevel: r.academicLevel,
          semester: r.semester,
          units: r.units,
          verificationStatus: r.verificationStatus,
          sourceName: r.sourceName ?? null,
          recordedAt: toIso(r.recordedAt)
        }))
      };
    });
  }

  async flagCourseIssue(
    user: AuthenticatedUser,
    courseOfferingId: string,
    input: FlagCourseIssueInput
  ): Promise<FlagCourseIssueResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      try {
        const res = await tx.execute(
          sql`select * from public.flag_course_offering_issue(
            ${courseOfferingId}::uuid,
            ${input.signalType},
            ${input.note}
          )`
        );
        const row = res.rows[0] as Record<string, unknown> | undefined;
        if (!row?.signal_id) {
          throw new BadRequestException('Unable to record course report.');
        }
        return {
          signalId: String(row.signal_id),
          courseOfferingId: String(row.course_offering_id),
          signalType: row.signal_type as FlagCourseIssueResponse['signalType'],
          createdAt: toIso(row.created_at as Date | string)
        };
      } catch (err) {
        const pg = getPgError(err);
        if (pg.message.includes('COURSE_OFFERING_NOT_FOUND') || pg.code === 'P0002') {
          throw new NotFoundException('Course offering not found.');
        }
        if (
          pg.message.includes('INVALID_SIGNAL_TYPE') ||
          pg.message.includes('INVALID_FLAG_NOTE')
        ) {
          throw new BadRequestException('Invalid course issue report.');
        }
        throw err;
      }
    }).then((result) => {
      void this.analyticsService?.trackServerEvent(user, {
        eventName: 'course_discrepancy_reported',
        properties: {
          signalType: result.signalType
        }
      });
      return result;
    });
  }
}

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { DatabaseService, type UserScopedDatabase } from '../../database/database.service';
import {
  analyticsEvents,
  canonicalCourses,
  courseOfferingConfirmations,
  courseOfferings,
  courseTopics,
  profiles,
  studentCourses,
  studentTopicProgress
} from '../../database/schema';
import { DEFAULT_ACADEMIC_SESSION } from './catalogue.types';
import type { AuthenticatedUser } from '../auth/auth.types';
import type {
  CourseDetailResponse,
  CourseTopicItemResponse,
  CourseTopicProgressSummary,
  CourseTopicsResponse,
  DropCourseResponse,
  EnrollCourseInput,
  EnrolledCourseWithProgressResponse,
  ListEnrolledCoursesResponse,
  UpdateTopicProgressInput,
  UpdateTopicProgressResponse
} from './courses.types';

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function computeProgress(totalTopics: number, completedTopics: number): CourseTopicProgressSummary {
  const safeTotal = Math.max(0, totalTopics);
  const safeCompleted = Math.max(0, Math.min(safeTotal, completedTopics));
  return {
    totalTopics: safeTotal,
    completedTopics: safeCompleted,
    progressPercent: safeTotal === 0 ? 0 : Math.round((safeCompleted / safeTotal) * 100)
  };
}

function getPgCodeFromCauseChain(err: unknown, maxDepth = 3): string {
  let current: unknown = err;
  let depth = 0;
  while (current && depth < maxDepth) {
    if (typeof current === 'object' && 'code' in current) {
      const code = (current as { code?: unknown }).code;
      if (typeof code === 'string' && code.trim()) {
        return code.trim();
      }
    }
    if (typeof current === 'object' && 'cause' in current) {
      current = (current as { cause?: unknown }).cause;
    } else {
      break;
    }
    depth += 1;
  }
  return '';
}

interface ResolvedOfferingRow {
  courseOfferingId: string;
  canonicalCourseId: string;
  programmeId: string;
  slug: string;
  courseCode: string;
  title: string;
  description: string | null;
  academicLevel: string;
  semester: 'first' | 'second';
  units: number;
  isSuggestedWeekOne: boolean;
  isOfficialReleased: boolean;
  academicSession?: string;
  verificationStatus?: 'official' | 'curated' | 'student_proposed';
  sourceName?: string | null;
}

@Injectable()
export class CoursesService {
  constructor(private readonly databaseService: DatabaseService) {}

  async listEnrollments(user: AuthenticatedUser): Promise<ListEnrolledCoursesResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const enrolledRows = await tx
        .select({
          courseOfferingId: courseOfferings.id,
          canonicalCourseId: courseOfferings.canonicalCourseId,
          programmeId: courseOfferings.programmeId,
          slug: courseOfferings.slug,
          courseCode: courseOfferings.courseCode,
          title: courseOfferings.title,
          description: canonicalCourses.description,
          academicLevel: courseOfferings.academicLevel,
          semester: courseOfferings.semester,
          units: courseOfferings.units,
          enrolledAt: studentCourses.createdAt,
          academicSession: courseOfferings.academicSession,
          verificationStatus: courseOfferings.verificationStatus,
          sourceName: courseOfferings.sourceName
        })
        .from(studentCourses)
        .innerJoin(courseOfferings, eq(studentCourses.courseOfferingId, courseOfferings.id))
        .innerJoin(canonicalCourses, eq(courseOfferings.canonicalCourseId, canonicalCourses.id))
        .where(eq(studentCourses.userId, user.id))
        .orderBy(
          asc(courseOfferings.academicLevel),
          asc(courseOfferings.semester),
          asc(courseOfferings.courseCode)
        );

      if (enrolledRows.length === 0) {
        return { items: [] };
      }

      const canonicalIds = Array.from(new Set(enrolledRows.map((row) => row.canonicalCourseId)));
      const progressByCanonical = await this.loadProgressMapByCanonicalIds(
        tx,
        user.id,
        canonicalIds
      );

      return {
        items: enrolledRows.map((row) => {
          const stats = progressByCanonical.get(row.canonicalCourseId) ?? computeProgress(0, 0);
          return {
            courseOfferingId: row.courseOfferingId,
            canonicalCourseId: row.canonicalCourseId,
            programmeId: row.programmeId,
            slug: row.slug,
            courseCode: row.courseCode,
            title: row.title,
            description: row.description,
            academicLevel: row.academicLevel,
            semester: row.semester,
            academicSession: row.academicSession ?? '2025/2026',
            verificationStatus: row.verificationStatus ?? 'curated',
            sourceName: row.sourceName ?? null,
            units: row.units,
            totalTopics: stats.totalTopics,
            completedTopics: stats.completedTopics,
            progressPercent: stats.progressPercent,
            enrolledAt: toIsoString(row.enrolledAt)
          };
        })
      };
    });
  }

  async enrollInCourse(
    user: AuthenticatedUser,
    input: EnrollCourseInput
  ): Promise<EnrolledCourseWithProgressResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const [offering] = await tx
        .select({
          courseOfferingId: courseOfferings.id,
          canonicalCourseId: courseOfferings.canonicalCourseId,
          programmeId: courseOfferings.programmeId,
          slug: courseOfferings.slug,
          courseCode: courseOfferings.courseCode,
          title: courseOfferings.title,
          description: canonicalCourses.description,
          academicLevel: courseOfferings.academicLevel,
          semester: courseOfferings.semester,
          units: courseOfferings.units,
          academicSession: courseOfferings.academicSession,
          verificationStatus: courseOfferings.verificationStatus,
          sourceName: courseOfferings.sourceName
        })
        .from(courseOfferings)
        .innerJoin(canonicalCourses, eq(courseOfferings.canonicalCourseId, canonicalCourses.id))
        .where(eq(courseOfferings.id, input.courseOfferingId))
        .limit(1);

      if (!offering) {
        throw new NotFoundException('Course offering not found.');
      }

      const [profileRow] = await tx
        .select({ programmeId: profiles.programmeId })
        .from(profiles)
        .where(eq(profiles.id, user.id))
        .limit(1);

      if (profileRow?.programmeId && profileRow.programmeId !== offering.programmeId) {
        throw new BadRequestException(
          'Selected course offering does not belong to your active academic programme.'
        );
      }

      const [existingEnrollment] = await tx
        .select({ id: studentCourses.id })
        .from(studentCourses)
        .where(
          and(
            eq(studentCourses.userId, user.id),
            eq(studentCourses.courseOfferingId, offering.courseOfferingId)
          )
        )
        .limit(1);

      if (existingEnrollment) {
        throw new ConflictException('You are already enrolled in this course.');
      }

      let insertedAt: Date | string;
      try {
        const [inserted] = await tx
          .insert(studentCourses)
          .values({
            userId: user.id,
            courseOfferingId: offering.courseOfferingId
          })
          .returning({ createdAt: studentCourses.createdAt });
        insertedAt = inserted?.createdAt ?? new Date();
      } catch (err) {
        if (getPgCodeFromCauseChain(err) === '23505') {
          throw new ConflictException('You are already enrolled in this course.');
        }
        throw err;
      }

      // Sync independent student confirmation and log PRD analytics event (course_added)
      await tx
        .insert(courseOfferingConfirmations)
        .values({
          courseOfferingId: offering.courseOfferingId,
          userId: user.id,
          academicSession: DEFAULT_ACADEMIC_SESSION
        })
        .onConflictDoNothing();

      await tx
        .update(profiles)
        .set({ courseSelectionStatus: 'confirmed', updatedAt: new Date() })
        .where(eq(profiles.id, user.id));

      await tx.insert(analyticsEvents).values({
        userId: user.id,
        eventName: 'course_added',
        properties: {
          source: 'enrollment',
          courseOfferingId: offering.courseOfferingId,
          courseCode: offering.courseCode
        }
      });

      const progressMap = await this.loadProgressMapByCanonicalIds(tx, user.id, [
        offering.canonicalCourseId
      ]);
      const stats = progressMap.get(offering.canonicalCourseId) ?? computeProgress(0, 0);

      return {
        courseOfferingId: offering.courseOfferingId,
        canonicalCourseId: offering.canonicalCourseId,
        programmeId: offering.programmeId,
        slug: offering.slug,
        courseCode: offering.courseCode,
        title: offering.title,
        description: offering.description,
        academicLevel: offering.academicLevel,
        semester: offering.semester,
        academicSession: offering.academicSession ?? '2025/2026',
        verificationStatus: offering.verificationStatus ?? 'curated',
        sourceName: offering.sourceName ?? null,
        units: offering.units,
        totalTopics: stats.totalTopics,
        completedTopics: stats.completedTopics,
        progressPercent: stats.progressPercent,
        enrolledAt: toIsoString(insertedAt)
      };
    });
  }

  async dropCourse(
    user: AuthenticatedUser,
    courseOfferingId: string
  ): Promise<DropCourseResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const deleted = await tx
        .delete(studentCourses)
        .where(
          and(
            eq(studentCourses.userId, user.id),
            eq(studentCourses.courseOfferingId, courseOfferingId)
          )
        )
        .returning({ id: studentCourses.id });

      if (deleted.length === 0) {
        throw new NotFoundException('Course enrollment not found.');
      }

      await tx
        .delete(courseOfferingConfirmations)
        .where(
          and(
            eq(courseOfferingConfirmations.userId, user.id),
            eq(courseOfferingConfirmations.courseOfferingId, courseOfferingId)
          )
        );

      await tx.insert(analyticsEvents).values({
        userId: user.id,
        eventName: 'course_removed',
        properties: {
          courseOfferingId
        }
      });

      const remainingEnrollments = await tx
        .select({ id: studentCourses.id })
        .from(studentCourses)
        .where(eq(studentCourses.userId, user.id))
        .limit(1);
      if (remainingEnrollments.length === 0) {
        await tx
          .update(profiles)
          .set({ courseSelectionStatus: 'not_started', updatedAt: new Date() })
          .where(eq(profiles.id, user.id));
      }

      return {
        dropped: true,
        courseOfferingId
      };
    });
  }

  async getCourseDetail(user: AuthenticatedUser, slug: string): Promise<CourseDetailResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const { offering, isEnrolled } = await this.resolveCourseBySlug(tx, user.id, slug);
      const { topics, progress } = await this.loadTopicsAndProgress(
        tx,
        user.id,
        offering.canonicalCourseId
      );

      return {
        courseOfferingId: offering.courseOfferingId,
        canonicalCourseId: offering.canonicalCourseId,
        programmeId: offering.programmeId,
        slug: offering.slug,
        courseCode: offering.courseCode,
        title: offering.title,
        description: offering.description,
        academicLevel: offering.academicLevel,
        semester: offering.semester,
        units: offering.units,
        isEnrolled,
        isSuggestedWeekOne: offering.isSuggestedWeekOne,
        isOfficialReleased: offering.isOfficialReleased,
        academicSession: offering.academicSession ?? '2025/2026',
        verificationStatus: offering.verificationStatus ?? (offering.isOfficialReleased ? 'official' : 'curated'),
        sourceName: offering.sourceName ?? null,
        topics,
        progress
      };
    });
  }

  async getCourseTopics(user: AuthenticatedUser, slug: string): Promise<CourseTopicsResponse> {
    const detail = await this.getCourseDetail(user, slug);
    return {
      courseOfferingId: detail.courseOfferingId,
      canonicalCourseId: detail.canonicalCourseId,
      slug: detail.slug,
      courseCode: detail.courseCode,
      isEnrolled: detail.isEnrolled,
      topics: detail.topics,
      progress: detail.progress
    };
  }

  async updateTopicProgress(
    user: AuthenticatedUser,
    slug: string,
    topicId: string,
    input: UpdateTopicProgressInput
  ): Promise<UpdateTopicProgressResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const { offering, isEnrolled } = await this.resolveCourseBySlug(tx, user.id, slug);
      if (!isEnrolled) {
        throw new ForbiddenException('Enroll in this course before updating topic progress.');
      }

      const [topicRow] = await tx
        .select({
          id: courseTopics.id,
          canonicalCourseId: courseTopics.canonicalCourseId,
          sortOrder: courseTopics.sortOrder,
          title: courseTopics.title,
          youtubeUrl: courseTopics.youtubeUrl
        })
        .from(courseTopics)
        .where(
          and(
            eq(courseTopics.id, topicId),
            eq(courseTopics.canonicalCourseId, offering.canonicalCourseId)
          )
        )
        .limit(1);

      if (!topicRow) {
        throw new NotFoundException('Topic not found for this course.');
      }

      const now = new Date();
      const [saved] = await tx
        .insert(studentTopicProgress)
        .values({
          userId: user.id,
          topicId: topicRow.id,
          completed: input.completed,
          updatedAt: now
        })
        .onConflictDoUpdate({
          target: [studentTopicProgress.userId, studentTopicProgress.topicId],
          set: {
            completed: input.completed,
            updatedAt: now
          }
        })
        .returning({
          completed: studentTopicProgress.completed,
          updatedAt: studentTopicProgress.updatedAt
        });

      const { progress } = await this.loadTopicsAndProgress(
        tx,
        user.id,
        offering.canonicalCourseId
      );

      return {
        topic: {
          id: topicRow.id,
          sortOrder: topicRow.sortOrder,
          title: topicRow.title,
          youtubeUrl: topicRow.youtubeUrl,
          completed: saved ? Boolean(saved.completed) : input.completed,
          updatedAt: saved?.updatedAt ? toIsoString(saved.updatedAt) : now.toISOString()
        },
        progress
      };
    });
  }

  private async resolveCourseBySlug(
    tx: UserScopedDatabase,
    userId: string,
    slug: string
  ): Promise<{ offering: ResolvedOfferingRow; isEnrolled: boolean }> {
    const candidates = await tx
      .select({
        courseOfferingId: courseOfferings.id,
        canonicalCourseId: courseOfferings.canonicalCourseId,
        programmeId: courseOfferings.programmeId,
        slug: courseOfferings.slug,
        courseCode: courseOfferings.courseCode,
        title: courseOfferings.title,
        description: canonicalCourses.description,
        academicLevel: courseOfferings.academicLevel,
        semester: courseOfferings.semester,
        units: courseOfferings.units,
        isSuggestedWeekOne: courseOfferings.isSuggestedWeekOne,
        isOfficialReleased: courseOfferings.isOfficialReleased,
        academicSession: courseOfferings.academicSession,
        verificationStatus: courseOfferings.verificationStatus,
        sourceName: courseOfferings.sourceName
      })
      .from(courseOfferings)
      .innerJoin(canonicalCourses, eq(courseOfferings.canonicalCourseId, canonicalCourses.id))
      .where(eq(courseOfferings.slug, slug));

    if (candidates.length === 0) {
      throw new NotFoundException('Course not found.');
    }

    const candidateIds = candidates.map((c) => c.courseOfferingId);
    const enrolledRows = await tx
      .select({ courseOfferingId: studentCourses.courseOfferingId })
      .from(studentCourses)
      .where(
        and(
          eq(studentCourses.userId, userId),
          inArray(studentCourses.courseOfferingId, candidateIds)
        )
      );
    const enrolledSet = new Set(enrolledRows.map((r) => r.courseOfferingId));

    const enrolledMatch = candidates.find((c) => enrolledSet.has(c.courseOfferingId));
    if (enrolledMatch) {
      return { offering: enrolledMatch, isEnrolled: true };
    }

    const [profileRow] = await tx
      .select({ programmeId: profiles.programmeId })
      .from(profiles)
      .where(eq(profiles.id, userId))
      .limit(1);

    if (profileRow?.programmeId) {
      const programmeMatch = candidates.find((c) => c.programmeId === profileRow.programmeId);
      if (programmeMatch) {
        return { offering: programmeMatch, isEnrolled: false };
      }
      throw new NotFoundException('Course not found in your active academic programme.');
    }

    return { offering: candidates[0]!, isEnrolled: false };
  }

  private async loadTopicsAndProgress(
    tx: UserScopedDatabase,
    userId: string,
    canonicalCourseId: string
  ): Promise<{ topics: CourseTopicItemResponse[]; progress: CourseTopicProgressSummary }> {
    const topicRows = await tx
      .select({
        id: courseTopics.id,
        sortOrder: courseTopics.sortOrder,
        title: courseTopics.title,
        youtubeUrl: courseTopics.youtubeUrl
      })
      .from(courseTopics)
      .where(eq(courseTopics.canonicalCourseId, canonicalCourseId))
      .orderBy(asc(courseTopics.sortOrder), asc(courseTopics.createdAt));

    if (topicRows.length === 0) {
      return { topics: [], progress: computeProgress(0, 0) };
    }

    const topicIds = topicRows.map((t) => t.id);
    const progressRows = await tx
      .select({
        topicId: studentTopicProgress.topicId,
        completed: studentTopicProgress.completed,
        updatedAt: studentTopicProgress.updatedAt
      })
      .from(studentTopicProgress)
      .where(
        and(
          eq(studentTopicProgress.userId, userId),
          inArray(studentTopicProgress.topicId, topicIds)
        )
      );

    const progressMap = new Map(progressRows.map((p) => [p.topicId, p]));
    let completedCount = 0;

    const topics: CourseTopicItemResponse[] = topicRows.map((t) => {
      const saved = progressMap.get(t.id);
      const completed = Boolean(saved?.completed);
      if (completed) completedCount += 1;
      return {
        id: t.id,
        sortOrder: t.sortOrder,
        title: t.title,
        youtubeUrl: t.youtubeUrl,
        completed,
        updatedAt: saved?.updatedAt ? toIsoString(saved.updatedAt) : null
      };
    });

    return {
      topics,
      progress: computeProgress(topics.length, completedCount)
    };
  }

  private async loadProgressMapByCanonicalIds(
    tx: UserScopedDatabase,
    userId: string,
    canonicalCourseIds: string[]
  ): Promise<Map<string, CourseTopicProgressSummary>> {
    const result = new Map<string, CourseTopicProgressSummary>();
    if (canonicalCourseIds.length === 0) {
      return result;
    }

    const topicRows = await tx
      .select({
        id: courseTopics.id,
        canonicalCourseId: courseTopics.canonicalCourseId
      })
      .from(courseTopics)
      .where(inArray(courseTopics.canonicalCourseId, canonicalCourseIds));

    if (topicRows.length === 0) {
      for (const cid of canonicalCourseIds) {
        result.set(cid, computeProgress(0, 0));
      }
      return result;
    }

    const topicIds = topicRows.map((t) => t.id);
    const progressRows = await tx
      .select({
        topicId: studentTopicProgress.topicId,
        completed: studentTopicProgress.completed
      })
      .from(studentTopicProgress)
      .where(
        and(
          eq(studentTopicProgress.userId, userId),
          inArray(studentTopicProgress.topicId, topicIds)
        )
      );

    const completedSet = new Set(
      progressRows.filter((p) => p.completed).map((p) => p.topicId)
    );

    const countsByCanonical = new Map<string, { total: number; completed: number }>();
    for (const cid of canonicalCourseIds) {
      countsByCanonical.set(cid, { total: 0, completed: 0 });
    }
    for (const topic of topicRows) {
      const entry = countsByCanonical.get(topic.canonicalCourseId);
      if (!entry) continue;
      entry.total += 1;
      if (completedSet.has(topic.id)) {
        entry.completed += 1;
      }
    }

    for (const [cid, counts] of countsByCanonical.entries()) {
      result.set(cid, computeProgress(counts.total, counts.completed));
    }

    return result;
  }
}

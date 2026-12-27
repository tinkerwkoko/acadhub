import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { DatabaseService, type UserScopedDatabase } from '../../database/database.service';
import {
  canonicalCourses,
  courseOfferings,
  courseTopics,
  practiceQuizzes,
  quizAttemptAnswers,
  quizAttempts,
  quizQuestionFlags,
  sharedQuizQuestions,
  studentCourses
} from '../../database/schema';
import type { AuthenticatedUser } from '../auth/auth.types';
import type {
  FlagQuizQuestionInput,
  GradedQuizQuestionReview,
  ListQuizzesQuery,
  PracticeQuizDetailResponse,
  PracticeQuizQuestionPublic,
  PracticeQuizSummaryItem,
  QuizAttemptDetailResponse,
  QuizAttemptSummary,
  QuizProgressResponse,
  SaveAttemptAnswersInput,
  StartedQuizAttemptResponse,
  SubmitQuizAttemptInput,
  TopicQuizPerformanceItem
} from './quizzes.types';

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toCourseSlug(code: string): string {
  return code
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function toOptionsArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item));
  }
  return [];
}

function getPgError(err: unknown): { code?: string; message: string } {
  const e = err as { code?: string; message?: string; cause?: { code?: string; message?: string } };
  return {
    code: e?.code ?? e?.cause?.code,
    message: e?.cause?.message ?? e?.message ?? ''
  };
}

interface EnrolledCanonicalInfo {
  canonicalCourseId: string;
  courseCode: string;
  courseTitle: string;
  courseSlug: string;
}

@Injectable()
export class QuizzesService {
  constructor(private readonly databaseService: DatabaseService) {}

  async listQuizzes(
    user: AuthenticatedUser,
    query: ListQuizzesQuery
  ): Promise<{ items: PracticeQuizSummaryItem[] }> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const enrolledMap = await this.loadEnrolledCanonicalCourses(tx, user.id);
      const enrolledCanonicalIds = Array.from(enrolledMap.keys());
      if (enrolledCanonicalIds.length === 0) {
        return { items: [] };
      }

      const conditions = [
        eq(practiceQuizzes.isPublished, true),
        inArray(practiceQuizzes.canonicalCourseId, enrolledCanonicalIds)
      ];
      if (query.canonicalCourseId) {
        conditions.push(eq(practiceQuizzes.canonicalCourseId, query.canonicalCourseId));
      }
      if (query.topicId) {
        conditions.push(eq(practiceQuizzes.topicId, query.topicId));
      }

      const quizRows = await tx
        .select({
          id: practiceQuizzes.id,
          canonicalCourseId: practiceQuizzes.canonicalCourseId,
          topicId: practiceQuizzes.topicId,
          title: practiceQuizzes.title,
          instructions: practiceQuizzes.instructions,
          academicSession: practiceQuizzes.academicSession,
          createdAt: practiceQuizzes.createdAt,
          topicTitle: courseTopics.title
        })
        .from(practiceQuizzes)
        .leftJoin(courseTopics, eq(practiceQuizzes.topicId, courseTopics.id))
        .where(and(...conditions))
        .orderBy(desc(practiceQuizzes.createdAt))
        .limit(80);

      const filteredQuizzes = query.courseSlug
        ? quizRows.filter(
            (q) =>
              enrolledMap.get(q.canonicalCourseId)?.courseSlug.toLowerCase() ===
              query.courseSlug?.toLowerCase()
          )
        : quizRows;

      if (filteredQuizzes.length === 0) {
        return { items: [] };
      }

      const quizIds = filteredQuizzes.map((q) => q.id);

      // Select ONLY non-secret columns from shared_quiz_questions
      const [questionRows, attemptRows] = await Promise.all([
        tx
          .select({ id: sharedQuizQuestions.id, quizId: sharedQuizQuestions.quizId })
          .from(sharedQuizQuestions)
          .where(
            and(
              inArray(sharedQuizQuestions.quizId, quizIds),
              eq(sharedQuizQuestions.isHidden, false)
            )
          ),
        tx
          .select({
            id: quizAttempts.id,
            quizId: quizAttempts.quizId,
            status: quizAttempts.status,
            percentage: quizAttempts.percentage,
            submittedAt: quizAttempts.submittedAt,
            startedAt: quizAttempts.startedAt
          })
          .from(quizAttempts)
          .where(and(eq(quizAttempts.userId, user.id), inArray(quizAttempts.quizId, quizIds)))
          .orderBy(desc(quizAttempts.submittedAt), desc(quizAttempts.startedAt))
      ]);

      const questionCountByQuiz = new Map<string, number>();
      for (const q of questionRows) {
        if (!q.quizId) continue;
        questionCountByQuiz.set(q.quizId, (questionCountByQuiz.get(q.quizId) ?? 0) + 1);
      }

      const attemptsByQuiz = new Map<string, typeof attemptRows>();
      for (const att of attemptRows) {
        const list = attemptsByQuiz.get(att.quizId) ?? [];
        list.push(att);
        attemptsByQuiz.set(att.quizId, list);
      }

      return {
        items: filteredQuizzes
          .map((q) => {
            const enrolled = enrolledMap.get(q.canonicalCourseId)!;
            const myAttempts = attemptsByQuiz.get(q.id) ?? [];
            const submitted = myAttempts.filter((a) => a.status === 'submitted');
            const inProgress = myAttempts.find((a) => a.status === 'in_progress') ?? null;
            const percentages = submitted
              .map((a) => a.percentage)
              .filter((p): p is number => typeof p === 'number');

            return {
              id: q.id,
              canonicalCourseId: q.canonicalCourseId,
              courseCode: enrolled.courseCode,
              courseTitle: enrolled.courseTitle,
              courseSlug: enrolled.courseSlug,
              topicId: q.topicId ?? null,
              topicTitle: q.topicTitle ?? null,
              title: q.title,
              instructions: q.instructions,
              academicSession: q.academicSession ?? null,
              questionCount: questionCountByQuiz.get(q.id) ?? 0,
              attemptCount: submitted.length,
              bestPercentage: percentages.length > 0 ? Math.max(...percentages) : null,
              lastPercentage: percentages.length > 0 ? (percentages[0] ?? null) : null,
              inProgressAttemptId: inProgress?.id ?? null,
              createdAt: toIso(q.createdAt)
            };
          })
          .filter((item) => item.questionCount > 0)
      };
    });
  }

  async getQuizDetail(
    user: AuthenticatedUser,
    quizId: string
  ): Promise<PracticeQuizDetailResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const enrolledMap = await this.loadEnrolledCanonicalCourses(tx, user.id);

      const [quizRow] = await tx
        .select({
          id: practiceQuizzes.id,
          canonicalCourseId: practiceQuizzes.canonicalCourseId,
          topicId: practiceQuizzes.topicId,
          title: practiceQuizzes.title,
          instructions: practiceQuizzes.instructions,
          academicSession: practiceQuizzes.academicSession,
          isPublished: practiceQuizzes.isPublished,
          createdAt: practiceQuizzes.createdAt,
          topicTitle: courseTopics.title
        })
        .from(practiceQuizzes)
        .leftJoin(courseTopics, eq(practiceQuizzes.topicId, courseTopics.id))
        .where(and(eq(practiceQuizzes.id, quizId), eq(practiceQuizzes.isPublished, true)))
        .limit(1);

      if (!quizRow) {
        throw new NotFoundException('Practice quiz not found.');
      }

      const enrolled = enrolledMap.get(quizRow.canonicalCourseId);
      if (!enrolled) {
        throw new ForbiddenException(
          'Enroll in this course to access its practice quizzes.'
        );
      }

      // Strictly select ONLY non-secret public columns (NEVER correctIndex or explanation)
      const [questionRows, attemptRows] = await Promise.all([
        tx
          .select({
            id: sharedQuizQuestions.id,
            topicId: sharedQuizQuestions.topicId,
            sortOrder: sharedQuizQuestions.sortOrder,
            questionType: sharedQuizQuestions.questionType,
            sourceCategory: sharedQuizQuestions.sourceCategory,
            prompt: sharedQuizQuestions.prompt,
            options: sharedQuizQuestions.options
          })
          .from(sharedQuizQuestions)
          .where(
            and(eq(sharedQuizQuestions.quizId, quizId), eq(sharedQuizQuestions.isHidden, false))
          )
          .orderBy(asc(sharedQuizQuestions.sortOrder), asc(sharedQuizQuestions.createdAt)),
        tx
          .select({
            id: quizAttempts.id,
            quizId: quizAttempts.quizId,
            status: quizAttempts.status,
            score: quizAttempts.score,
            totalQuestions: quizAttempts.totalQuestions,
            percentage: quizAttempts.percentage,
            startedAt: quizAttempts.startedAt,
            submittedAt: quizAttempts.submittedAt
          })
          .from(quizAttempts)
          .where(and(eq(quizAttempts.quizId, quizId), eq(quizAttempts.userId, user.id)))
          .orderBy(desc(quizAttempts.submittedAt), desc(quizAttempts.startedAt))
          .limit(20)
      ]);

      const submitted = attemptRows.filter((a) => a.status === 'submitted');
      const inProgress = attemptRows.find((a) => a.status === 'in_progress') ?? null;
      const percentages = submitted
        .map((a) => a.percentage)
        .filter((p): p is number => typeof p === 'number');

      const questions: PracticeQuizQuestionPublic[] = questionRows.map((q) => ({
        id: q.id,
        topicId: q.topicId ?? null,
        sortOrder: q.sortOrder,
        questionType: q.questionType,
        sourceCategory: q.sourceCategory,
        prompt: q.prompt,
        options: toOptionsArray(q.options)
      }));

      const previousAttempts: QuizAttemptSummary[] = attemptRows.map((a) => ({
        id: a.id,
        quizId: a.quizId,
        quizTitle: quizRow.title,
        courseCode: enrolled.courseCode,
        courseSlug: enrolled.courseSlug,
        status: a.status,
        score: a.score ?? null,
        totalQuestions: a.totalQuestions,
        percentage: a.percentage ?? null,
        startedAt: toIso(a.startedAt),
        submittedAt: a.submittedAt ? toIso(a.submittedAt) : null
      }));

      return {
        quiz: {
          id: quizRow.id,
          canonicalCourseId: quizRow.canonicalCourseId,
          courseCode: enrolled.courseCode,
          courseTitle: enrolled.courseTitle,
          courseSlug: enrolled.courseSlug,
          topicId: quizRow.topicId ?? null,
          topicTitle: quizRow.topicTitle ?? null,
          title: quizRow.title,
          instructions: quizRow.instructions,
          academicSession: quizRow.academicSession ?? null,
          questionCount: questions.length,
          attemptCount: submitted.length,
          bestPercentage: percentages.length > 0 ? Math.max(...percentages) : null,
          lastPercentage: percentages.length > 0 ? (percentages[0] ?? null) : null,
          inProgressAttemptId: inProgress?.id ?? null,
          createdAt: toIso(quizRow.createdAt)
        },
        questions,
        previousAttempts
      };
    });
  }

  async startOrResumeAttempt(
    user: AuthenticatedUser,
    quizId: string
  ): Promise<StartedQuizAttemptResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const enrolledMap = await this.loadEnrolledCanonicalCourses(tx, user.id);

      const [quizRow] = await tx
        .select({
          id: practiceQuizzes.id,
          canonicalCourseId: practiceQuizzes.canonicalCourseId
        })
        .from(practiceQuizzes)
        .where(and(eq(practiceQuizzes.id, quizId), eq(practiceQuizzes.isPublished, true)))
        .limit(1);

      if (!quizRow) {
        throw new NotFoundException('Practice quiz not found.');
      }
      if (!enrolledMap.has(quizRow.canonicalCourseId)) {
        throw new ForbiddenException('Enroll in this course before starting a practice quiz.');
      }

      const questionRows = await tx
        .select({ id: sharedQuizQuestions.id })
        .from(sharedQuizQuestions)
        .where(and(eq(sharedQuizQuestions.quizId, quizId), eq(sharedQuizQuestions.isHidden, false)));

      if (questionRows.length === 0) {
        throw new BadRequestException('This quiz has no active questions yet.');
      }

      // Resume existing in-progress attempt safely (handles interrupted sessions cleanly)
      const [existingInProgress] = await tx
        .select({
          id: quizAttempts.id,
          totalQuestions: quizAttempts.totalQuestions,
          startedAt: quizAttempts.startedAt
        })
        .from(quizAttempts)
        .where(
          and(
            eq(quizAttempts.quizId, quizId),
            eq(quizAttempts.userId, user.id),
            eq(quizAttempts.status, 'in_progress')
          )
        )
        .limit(1);

      if (existingInProgress) {
        const savedRows = await tx
          .select({
            questionId: quizAttemptAnswers.questionId,
            selectedIndex: quizAttemptAnswers.selectedIndex
          })
          .from(quizAttemptAnswers)
          .where(eq(quizAttemptAnswers.attemptId, existingInProgress.id));

        const savedAnswers: Record<string, number> = {};
        for (const r of savedRows) {
          savedAnswers[r.questionId] = r.selectedIndex;
        }

        return {
          attemptId: existingInProgress.id,
          quizId,
          status: 'in_progress',
          resumed: true,
          totalQuestions: existingInProgress.totalQuestions || questionRows.length,
          savedAnswers,
          startedAt: toIso(existingInProgress.startedAt)
        };
      }

      const [created] = await tx
        .insert(quizAttempts)
        .values({
          quizId,
          userId: user.id,
          canonicalCourseId: quizRow.canonicalCourseId,
          status: 'in_progress',
          totalQuestions: questionRows.length
        })
        .returning({
          id: quizAttempts.id,
          totalQuestions: quizAttempts.totalQuestions,
          startedAt: quizAttempts.startedAt
        });

      if (!created) {
        throw new ConflictException('Unable to start quiz attempt.');
      }

      return {
        attemptId: created.id,
        quizId,
        status: 'in_progress',
        resumed: false,
        totalQuestions: created.totalQuestions,
        savedAnswers: {},
        startedAt: toIso(created.startedAt)
      };
    });
  }

  async saveAnswers(
    user: AuthenticatedUser,
    attemptId: string,
    input: SaveAttemptAnswersInput
  ): Promise<{ attemptId: string; savedCount: number }> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const [attempt] = await tx
        .select({
          id: quizAttempts.id,
          quizId: quizAttempts.quizId,
          userId: quizAttempts.userId,
          status: quizAttempts.status
        })
        .from(quizAttempts)
        .where(eq(quizAttempts.id, attemptId))
        .limit(1);

      if (!attempt || attempt.userId !== user.id) {
        throw new NotFoundException('Quiz attempt not found.');
      }
      if (attempt.status === 'submitted') {
        throw new ConflictException('Submitted quiz attempts cannot be modified.');
      }

      const validQuestionRows = await tx
        .select({ id: sharedQuizQuestions.id, options: sharedQuizQuestions.options })
        .from(sharedQuizQuestions)
        .where(
          and(
            eq(sharedQuizQuestions.quizId, attempt.quizId),
            eq(sharedQuizQuestions.isHidden, false)
          )
        );
      const validById = new Map(
        validQuestionRows.map((q) => [q.id, toOptionsArray(q.options).length])
      );

      for (const ans of input.answers) {
        const optionCount = validById.get(ans.questionId);
        if (optionCount === undefined) {
          throw new BadRequestException('Answer references a question outside this quiz.');
        }
        if (ans.selectedIndex < 0 || ans.selectedIndex >= Math.max(optionCount, 1)) {
          throw new BadRequestException('Selected answer option is out of bounds.');
        }

        await tx
          .insert(quizAttemptAnswers)
          .values({
            attemptId,
            questionId: ans.questionId,
            selectedIndex: ans.selectedIndex
          })
          .onConflictDoUpdate({
            target: [quizAttemptAnswers.attemptId, quizAttemptAnswers.questionId],
            set: {
              selectedIndex: ans.selectedIndex,
              updatedAt: new Date()
            }
          });
      }

      return { attemptId, savedCount: input.answers.length };
    });
  }

  async submitAttempt(
    user: AuthenticatedUser,
    attemptId: string,
    input: SubmitQuizAttemptInput
  ): Promise<QuizAttemptDetailResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const [attempt] = await tx
        .select({
          id: quizAttempts.id,
          quizId: quizAttempts.quizId,
          userId: quizAttempts.userId,
          status: quizAttempts.status,
          clientSubmissionId: quizAttempts.clientSubmissionId
        })
        .from(quizAttempts)
        .where(eq(quizAttempts.id, attemptId))
        .limit(1);

      if (!attempt || attempt.userId !== user.id) {
        throw new NotFoundException('Quiz attempt not found.');
      }

      // If final answers were passed in the submit payload and attempt is still in_progress, save them atomically first
      if (attempt.status === 'in_progress' && input.answers && input.answers.length > 0) {
        const validQuestionRows = await tx
          .select({ id: sharedQuizQuestions.id, options: sharedQuizQuestions.options })
          .from(sharedQuizQuestions)
          .where(
            and(
              eq(sharedQuizQuestions.quizId, attempt.quizId),
              eq(sharedQuizQuestions.isHidden, false)
            )
          );
        const validById = new Map(
          validQuestionRows.map((q) => [q.id, toOptionsArray(q.options).length])
        );

        for (const ans of input.answers) {
          const optionCount = validById.get(ans.questionId);
          if (optionCount === undefined || ans.selectedIndex >= Math.max(optionCount, 1)) {
            throw new BadRequestException('Invalid question or option index in submission.');
          }
          await tx
            .insert(quizAttemptAnswers)
            .values({
              attemptId,
              questionId: ans.questionId,
              selectedIndex: ans.selectedIndex
            })
            .onConflictDoUpdate({
              target: [quizAttemptAnswers.attemptId, quizAttemptAnswers.questionId],
              set: {
                selectedIndex: ans.selectedIndex,
                updatedAt: new Date()
              }
            });
        }
      }

      try {
        await tx.execute(
          sql`select * from public.score_quiz_attempt(${attemptId}::uuid, ${input.clientSubmissionId ?? null}::text)`
        );
      } catch (err) {
        const pg = getPgError(err);
        if (pg.message.includes('QUIZ_ATTEMPT_NOT_FOUND') || pg.code === 'P0002') {
          throw new NotFoundException('Quiz attempt not found.');
        }
        if (pg.message.includes('QUIZ_ATTEMPT_FORBIDDEN') || pg.code === '42501') {
          throw new ForbiddenException('You are not authorized to submit this quiz attempt.');
        }
        if (pg.message.includes('QUIZ_ATTEMPT_ALREADY_SUBMITTED') || pg.code === '23505') {
          throw new ConflictException('This quiz attempt has already been submitted.');
        }
        throw err;
      }

      return this.loadAttemptDetailInTx(tx, user.id, attemptId);
    });
  }

  async getAttemptDetail(
    user: AuthenticatedUser,
    attemptId: string
  ): Promise<QuizAttemptDetailResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      return this.loadAttemptDetailInTx(tx, user.id, attemptId);
    });
  }

  async getProgress(user: AuthenticatedUser): Promise<QuizProgressResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const enrolledMap = await this.loadEnrolledCanonicalCourses(tx, user.id);

      const attemptRows = await tx
        .select({
          id: quizAttempts.id,
          quizId: quizAttempts.quizId,
          canonicalCourseId: quizAttempts.canonicalCourseId,
          status: quizAttempts.status,
          score: quizAttempts.score,
          totalQuestions: quizAttempts.totalQuestions,
          percentage: quizAttempts.percentage,
          startedAt: quizAttempts.startedAt,
          submittedAt: quizAttempts.submittedAt,
          quizTitle: practiceQuizzes.title,
          canonicalCode: canonicalCourses.code
        })
        .from(quizAttempts)
        .innerJoin(practiceQuizzes, eq(quizAttempts.quizId, practiceQuizzes.id))
        .innerJoin(canonicalCourses, eq(quizAttempts.canonicalCourseId, canonicalCourses.id))
        .where(and(eq(quizAttempts.userId, user.id), eq(quizAttempts.status, 'submitted')))
        .orderBy(desc(quizAttempts.submittedAt))
        .limit(50);

      const totalSubmittedAttempts = attemptRows.length;
      const quizzesAttemptedCount = new Set(attemptRows.map((a) => a.quizId)).size;
      const validPcts = attemptRows
        .map((a) => a.percentage)
        .filter((p): p is number => typeof p === 'number');
      const averagePercentage =
        validPcts.length > 0
          ? Math.round(validPcts.reduce((sum, p) => sum + p, 0) / validPcts.length)
          : null;

      const recentAttempts: QuizAttemptSummary[] = attemptRows.slice(0, 10).map((a) => {
        const enrolled = enrolledMap.get(a.canonicalCourseId);
        return {
          id: a.id,
          quizId: a.quizId,
          quizTitle: a.quizTitle,
          courseCode: enrolled?.courseCode ?? a.canonicalCode,
          courseSlug: enrolled?.courseSlug ?? toCourseSlug(a.canonicalCode),
          status: a.status,
          score: a.score ?? null,
          totalQuestions: a.totalQuestions,
          percentage: a.percentage ?? null,
          startedAt: toIso(a.startedAt),
          submittedAt: a.submittedAt ? toIso(a.submittedAt) : null
        };
      });

      // Topic-level accuracy ONLY when >= 2 questions have been answered for that topic
      let topicPerformance: TopicQuizPerformanceItem[] = [];
      if (attemptRows.length > 0) {
        const submittedIds = attemptRows.map((a) => a.id);
        const answerRows = await tx
          .select({
            topicId: sharedQuizQuestions.topicId,
            isCorrect: quizAttemptAnswers.isCorrect,
            topicTitle: courseTopics.title,
            canonicalCode: canonicalCourses.code
          })
          .from(quizAttemptAnswers)
          .innerJoin(sharedQuizQuestions, eq(quizAttemptAnswers.questionId, sharedQuizQuestions.id))
          .innerJoin(courseTopics, eq(sharedQuizQuestions.topicId, courseTopics.id))
          .innerJoin(canonicalCourses, eq(courseTopics.canonicalCourseId, canonicalCourses.id))
          .where(inArray(quizAttemptAnswers.attemptId, submittedIds));

        const byTopic = new Map<
          string,
          { topicTitle: string; courseCode: string; answered: number; correct: number }
        >();
        for (const r of answerRows) {
          if (!r.topicId) continue;
          const entry = byTopic.get(r.topicId) ?? {
            topicTitle: r.topicTitle,
            courseCode: r.canonicalCode,
            answered: 0,
            correct: 0
          };
          entry.answered += 1;
          if (r.isCorrect) entry.correct += 1;
          byTopic.set(r.topicId, entry);
        }

        topicPerformance = Array.from(byTopic.entries())
          .filter(([, stats]) => stats.answered >= 2)
          .map(([topicId, stats]) => ({
            topicId,
            topicTitle: stats.topicTitle,
            courseCode: stats.courseCode,
            answeredCount: stats.answered,
            correctCount: stats.correct,
            accuracyPercent: Math.round((stats.correct / stats.answered) * 100)
          }))
          .sort((a, b) => a.accuracyPercent - b.accuracyPercent);
      }

      return {
        totalSubmittedAttempts,
        quizzesAttemptedCount,
        averagePercentage,
        recentAttempts,
        topicPerformance
      };
    });
  }

  async flagQuestion(
    user: AuthenticatedUser,
    questionId: string,
    input: FlagQuizQuestionInput
  ): Promise<{ questionId: string; flagged: boolean }> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const [q] = await tx
        .select({ id: sharedQuizQuestions.id })
        .from(sharedQuizQuestions)
        .where(eq(sharedQuizQuestions.id, questionId))
        .limit(1);

      if (!q) {
        throw new NotFoundException('Quiz question not found.');
      }

      await tx
        .insert(quizQuestionFlags)
        .values({
          questionId,
          userId: user.id,
          reason: input.reason
        })
        .onConflictDoNothing();

      return { questionId, flagged: true };
    });
  }

  private async loadAttemptDetailInTx(
    tx: UserScopedDatabase,
    userId: string,
    attemptId: string
  ): Promise<QuizAttemptDetailResponse> {
    const [row] = await tx
      .select({
        id: quizAttempts.id,
        quizId: quizAttempts.quizId,
        userId: quizAttempts.userId,
        canonicalCourseId: quizAttempts.canonicalCourseId,
        status: quizAttempts.status,
        score: quizAttempts.score,
        totalQuestions: quizAttempts.totalQuestions,
        percentage: quizAttempts.percentage,
        startedAt: quizAttempts.startedAt,
        submittedAt: quizAttempts.submittedAt,
        quizTitle: practiceQuizzes.title,
        canonicalCode: canonicalCourses.code
      })
      .from(quizAttempts)
      .innerJoin(practiceQuizzes, eq(quizAttempts.quizId, practiceQuizzes.id))
      .innerJoin(canonicalCourses, eq(quizAttempts.canonicalCourseId, canonicalCourses.id))
      .where(eq(quizAttempts.id, attemptId))
      .limit(1);

    if (!row || row.userId !== userId) {
      throw new NotFoundException('Quiz attempt not found.');
    }

    const savedRows = await tx
      .select({
        questionId: quizAttemptAnswers.questionId,
        selectedIndex: quizAttemptAnswers.selectedIndex
      })
      .from(quizAttemptAnswers)
      .where(eq(quizAttemptAnswers.attemptId, attemptId));

    const savedAnswers: Record<string, number> = {};
    for (const r of savedRows) {
      savedAnswers[r.questionId] = r.selectedIndex;
    }

    let review: GradedQuizQuestionReview[] | null = null;
    if (row.status === 'submitted') {
      const reviewRes = await tx.execute(
        sql`select * from public.get_submitted_quiz_attempt_review(${attemptId}::uuid)`
      );
      review = (reviewRes.rows as Array<Record<string, unknown>>).map((r) => ({
        questionId: String(r.question_id),
        topicId: r.topic_id ? String(r.topic_id) : null,
        sortOrder: Number(r.sort_order ?? 0),
        questionType: String(r.question_type ?? 'mcq'),
        sourceCategory: String(r.source_category ?? 'curriculum'),
        prompt: String(r.prompt ?? ''),
        options: toOptionsArray(r.options),
        selectedIndex:
          r.selected_index !== null && r.selected_index !== undefined
            ? Number(r.selected_index)
            : null,
        correctIndex: Number(r.correct_index ?? 0),
        isCorrect: Boolean(r.is_correct),
        explanation: String(r.explanation ?? '')
      }));
    }

    return {
      attemptId: row.id,
      quizId: row.quizId,
      quizTitle: row.quizTitle,
      courseCode: row.canonicalCode,
      courseSlug: toCourseSlug(row.canonicalCode),
      status: row.status,
      score: row.score ?? null,
      totalQuestions: row.totalQuestions,
      percentage: row.percentage ?? null,
      startedAt: toIso(row.startedAt),
      submittedAt: row.submittedAt ? toIso(row.submittedAt) : null,
      savedAnswers,
      review
    };
  }

  private async loadEnrolledCanonicalCourses(
    tx: UserScopedDatabase,
    userId: string
  ): Promise<Map<string, EnrolledCanonicalInfo>> {
    const rows = await tx
      .select({
        canonicalCourseId: courseOfferings.canonicalCourseId,
        courseCode: courseOfferings.courseCode,
        courseTitle: courseOfferings.title,
        slug: courseOfferings.slug,
        canonicalCode: canonicalCourses.code
      })
      .from(studentCourses)
      .innerJoin(courseOfferings, eq(studentCourses.courseOfferingId, courseOfferings.id))
      .innerJoin(canonicalCourses, eq(courseOfferings.canonicalCourseId, canonicalCourses.id))
      .where(eq(studentCourses.userId, userId));

    const map = new Map<string, EnrolledCanonicalInfo>();
    for (const r of rows) {
      map.set(r.canonicalCourseId, {
        canonicalCourseId: r.canonicalCourseId,
        courseCode: r.courseCode,
        courseTitle: r.courseTitle,
        courseSlug: r.slug || toCourseSlug(r.canonicalCode)
      });
    }
    return map;
  }
}

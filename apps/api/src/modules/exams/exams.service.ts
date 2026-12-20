import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import { examTimetableEntries } from '../../database/schema';
import type { AuthenticatedUser } from '../auth/auth.types';
import type {
  CreateExamInput,
  DeleteExamResponse,
  ExamEntryResponse,
  ListExamsResponse,
  UpdateExamInput
} from './exams.types';

const EXAM_WEEK_THRESHOLD_DAYS = 7;

export function getTodayWatIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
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

function mapExamRow(
  row: {
    id: string;
    courseCode: string;
    courseTitle: string;
    examDate: string;
    examTime: string;
    createdAt: Date | string;
  },
  referenceDateWat: string
): ExamEntryResponse {
  const refMs = new Date(`${referenceDateWat}T00:00:00Z`).getTime();
  const targetMs = new Date(`${row.examDate}T00:00:00Z`).getTime();
  const rawDiff = Math.round((targetMs - refMs) / 86_400_000);
  const isPast = rawDiff < 0;
  const daysUntilExam = Math.max(0, rawDiff);

  return {
    id: row.id,
    courseCode: row.courseCode,
    courseTitle: row.courseTitle,
    examDate: row.examDate,
    examTime: row.examTime,
    daysUntilExam,
    isExamWeek: !isPast && daysUntilExam <= EXAM_WEEK_THRESHOLD_DAYS,
    isPast,
    createdAt: toIsoString(row.createdAt)
  };
}

@Injectable()
export class ExamsService {
  constructor(private readonly databaseService: DatabaseService) {}

  async listExams(user: AuthenticatedUser): Promise<ListExamsResponse> {
    const referenceDateWat = getTodayWatIso();

    return this.databaseService.withUserContext(user, async (tx) => {
      const rows = await tx
        .select({
          id: examTimetableEntries.id,
          courseCode: examTimetableEntries.courseCode,
          courseTitle: examTimetableEntries.courseTitle,
          examDate: examTimetableEntries.examDate,
          examTime: examTimetableEntries.examTime,
          createdAt: examTimetableEntries.createdAt
        })
        .from(examTimetableEntries)
        .where(eq(examTimetableEntries.userId, user.id))
        .orderBy(
          asc(examTimetableEntries.examDate),
          asc(examTimetableEntries.examTime),
          asc(examTimetableEntries.courseCode)
        );

      return {
        items: rows.map((row) => mapExamRow(row, referenceDateWat)),
        referenceDateWat
      };
    });
  }

  async createExam(user: AuthenticatedUser, input: CreateExamInput): Promise<ExamEntryResponse> {
    const referenceDateWat = getTodayWatIso();

    return this.databaseService.withUserContext(user, async (tx) => {
      const [existing] = await tx
        .select({ id: examTimetableEntries.id })
        .from(examTimetableEntries)
        .where(
          and(
            eq(examTimetableEntries.userId, user.id),
            eq(examTimetableEntries.courseCode, input.courseCode)
          )
        )
        .limit(1);

      if (existing) {
        throw new ConflictException(
          `An exam entry for ${input.courseCode} already exists. Edit the existing entry instead.`
        );
      }

      try {
        const [inserted] = await tx
          .insert(examTimetableEntries)
          .values({
            userId: user.id,
            courseCode: input.courseCode,
            courseTitle: input.courseTitle,
            examDate: input.examDate,
            examTime: input.examTime
          })
          .returning({
            id: examTimetableEntries.id,
            courseCode: examTimetableEntries.courseCode,
            courseTitle: examTimetableEntries.courseTitle,
            examDate: examTimetableEntries.examDate,
            examTime: examTimetableEntries.examTime,
            createdAt: examTimetableEntries.createdAt
          });

        if (!inserted) {
          throw new NotFoundException('Unable to persist exam entry.');
        }

        return mapExamRow(inserted, referenceDateWat);
      } catch (err) {
        if (getPgCodeFromCauseChain(err) === '23505') {
          throw new ConflictException(
            `An exam entry for ${input.courseCode} already exists. Edit the existing entry instead.`
          );
        }
        throw err;
      }
    });
  }

  async updateExam(
    user: AuthenticatedUser,
    examId: string,
    input: UpdateExamInput
  ): Promise<ExamEntryResponse> {
    const referenceDateWat = getTodayWatIso();

    return this.databaseService.withUserContext(user, async (tx) => {
      const patch: Partial<typeof examTimetableEntries.$inferInsert> = {};
      if (input.courseCode !== undefined) patch.courseCode = input.courseCode;
      if (input.courseTitle !== undefined) patch.courseTitle = input.courseTitle;
      if (input.examDate !== undefined) patch.examDate = input.examDate;
      if (input.examTime !== undefined) patch.examTime = input.examTime;

      try {
        const [updated] = await tx
          .update(examTimetableEntries)
          .set(patch)
          .where(
            and(
              eq(examTimetableEntries.id, examId),
              eq(examTimetableEntries.userId, user.id)
            )
          )
          .returning({
            id: examTimetableEntries.id,
            courseCode: examTimetableEntries.courseCode,
            courseTitle: examTimetableEntries.courseTitle,
            examDate: examTimetableEntries.examDate,
            examTime: examTimetableEntries.examTime,
            createdAt: examTimetableEntries.createdAt
          });

        if (!updated) {
          throw new NotFoundException('Exam entry not found.');
        }

        return mapExamRow(updated, referenceDateWat);
      } catch (err) {
        if (getPgCodeFromCauseChain(err) === '23505') {
          throw new ConflictException(
            `An exam entry for ${input.courseCode ?? 'that course'} already exists.`
          );
        }
        throw err;
      }
    });
  }

  async deleteExam(user: AuthenticatedUser, examId: string): Promise<DeleteExamResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const deleted = await tx
        .delete(examTimetableEntries)
        .where(
          and(
            eq(examTimetableEntries.id, examId),
            eq(examTimetableEntries.userId, user.id)
          )
        )
        .returning({ id: examTimetableEntries.id });

      if (deleted.length === 0) {
        throw new NotFoundException('Exam entry not found.');
      }

      return {
        deleted: true,
        id: examId
      };
    });
  }
}

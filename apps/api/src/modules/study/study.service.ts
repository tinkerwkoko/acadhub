import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { ACADHUB_CONFIG, type StudyTier } from '@acadhub/shared';
import { and, asc, desc, eq, gte, lte, ne, sql } from 'drizzle-orm';
import { DatabaseService, type UserScopedDatabase } from '../../database/database.service';
import {
  canonicalCourses,
  courseOfferings,
  courseTimers,
  studentCourses,
  studySessions
} from '../../database/schema';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  buildAnalyticsSeries,
  buildStudyTierProgress,
  calculateWatStudyStreaks,
  computeEnrolledCourseHighlights,
  formatWatDate,
  getWatWeekStartMonday,
  getWeekdayShortLabel,
  isQualifyingStudyDay,
  resolveAnalyticsDateWindow,
  shiftIsoDate
} from './study.analytics';
import {
  MAX_SESSION_DURATION_SECONDS,
  MAX_STUDY_TIMERS,
  calculateScheduledBlockMinutes,
  findOverlappingStudyBlock,
  formatStudyBlockConflictMessage,
  parse12HourClockTime,
  type CompleteStudyTimerInput,
  type CompleteTimerResponse,
  type CreateStudySessionInput,
  type CreateStudySessionResponse,
  type CreateStudyTimerInput,
  type DeleteStudyTimerResponse,
  type ListStudySessionsQuery,
  type ListStudySessionsResponse,
  type ListStudyTimersResponse,
  type LogTimerSegmentInput,
  type LogTimerSegmentResponse,
  type StudyAnalyticsQuery,
  type StudyAnalyticsResponse,
  type StudyCourseBreakdownItem,
  type StudySessionMode,
  type StudySessionResponse,
  type StudyTierProgressResponse,
  type StudyTimerMode,
  type StudyTimerResponse,
  type StudyTimerStatus,
  type UpdateStudyTimerInput
} from './study.types';

const FUTURE_CLOCK_SKEW_MS = 5 * 60 * 1000; // 5 minutes tolerance for client clock skew

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toNullableIso(value: Date | string | null | undefined): string | null {
  return value ? toIsoString(value) : null;
}

function getPgCodeFromCauseChain(err: unknown, maxDepth = 4): string {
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

function getPgMessageFromCauseChain(err: unknown, maxDepth = 4): string {
  let current: unknown = err;
  let depth = 0;
  while (current && depth < maxDepth) {
    if (typeof current === 'object' && 'message' in current) {
      const msg = (current as { message?: unknown }).message;
      if (typeof msg === 'string' && msg.trim()) {
        return msg.trim();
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

interface RawTimerRow {
  id: string;
  userId: string;
  courseOfferingId: string | null;
  courseCode: string;
  courseTitle: string;
  name: string | null;
  scheduledDateWat: string | null;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  scheduledStartMinute: number | null;
  scheduledEndMinute: number | null;
  timerMode: string;
  allocatedMinutes: number;
  status: string;
  loggedSeconds: number;
  accumulatedSeconds: number;
  startedAt: Date | string | null;
  pausedAt: Date | string | null;
  completedAt: Date | string | null;
  abandonedAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

interface RawSessionRow {
  id: string;
  courseOfferingId: string | null;
  courseCode: string;
  courseTitle: string | null;
  timerId: string | null;
  mode: string;
  status: string;
  startedAt: Date | string;
  endedAt: Date | string | null;
  durationSeconds: number;
  studyDateWat: string;
  createdAt: Date | string;
}

export function computeLiveTimerSeconds(
  timer: {
    status: string;
    allocatedMinutes: number;
    loggedSeconds?: number;
    accumulatedSeconds: number;
    startedAt: Date | string | null;
  },
  now: Date
): {
  allocatedSeconds: number;
  loggedSeconds: number;
  unloggedElapsedSeconds: number;
  elapsedSeconds: number;
  remainingSeconds: number;
} {
  const allocatedSeconds = Math.max(60, timer.allocatedMinutes * 60);
  const loggedSeconds = Math.max(0, timer.loggedSeconds ?? 0);
  let unloggedElapsedSeconds = Math.max(0, timer.accumulatedSeconds);

  if (timer.status === 'running' && timer.startedAt) {
    const startMs =
      timer.startedAt instanceof Date
        ? timer.startedAt.getTime()
        : new Date(timer.startedAt).getTime();
    if (Number.isFinite(startMs)) {
      const runningDelta = Math.max(0, Math.floor((now.getTime() - startMs) / 1000));
      unloggedElapsedSeconds = Math.min(86400, unloggedElapsedSeconds + runningDelta);
    }
  }

  const elapsedSeconds = Math.min(86400, loggedSeconds + unloggedElapsedSeconds);
  const remainingSeconds = Math.max(0, allocatedSeconds - elapsedSeconds);
  return {
    allocatedSeconds,
    loggedSeconds,
    unloggedElapsedSeconds,
    elapsedSeconds,
    remainingSeconds
  };
}

function mapTimerRow(
  row: RawTimerRow,
  now: Date,
  completedSegmentsCount = 0
): StudyTimerResponse {
  const {
    allocatedSeconds,
    loggedSeconds,
    unloggedElapsedSeconds,
    elapsedSeconds,
    remainingSeconds
  } = computeLiveTimerSeconds(row, now);
  return {
    id: row.id,
    courseOfferingId: row.courseOfferingId,
    courseCode: row.courseCode,
    courseTitle: row.courseTitle,
    name: row.name,
    scheduledDateWat: row.scheduledDateWat ?? null,
    scheduledStartTime: row.scheduledStartTime,
    scheduledEndTime: row.scheduledEndTime,
    scheduledStartMinute: row.scheduledStartMinute ?? null,
    scheduledEndMinute: row.scheduledEndMinute ?? null,
    timerMode: (row.timerMode === 'countdown' ? 'countdown' : 'stopwatch') as StudyTimerMode,
    allocatedMinutes: row.allocatedMinutes,
    allocatedSeconds,
    status: row.status as StudyTimerStatus,
    loggedSeconds,
    accumulatedSeconds: row.accumulatedSeconds,
    unloggedElapsedSeconds,
    elapsedSeconds,
    remainingSeconds,
    completedSegmentsCount,
    startedAt: toNullableIso(row.startedAt),
    pausedAt: toNullableIso(row.pausedAt),
    completedAt: toNullableIso(row.completedAt),
    abandonedAt: toNullableIso(row.abandonedAt),
    createdAt: toIsoString(row.createdAt),
    updatedAt: toIsoString(row.updatedAt)
  };
}

function mapSessionRow(row: RawSessionRow): StudySessionResponse {
  const startedIso = toIsoString(row.startedAt);
  const endedIso = row.endedAt ? toIsoString(row.endedAt) : startedIso;
  return {
    id: row.id,
    courseOfferingId: row.courseOfferingId,
    courseCode: row.courseCode,
    courseTitle:
      row.courseTitle ?? (row.courseCode === 'OPEN' ? 'Open Stopwatch' : row.courseCode),
    timerId: row.timerId,
    mode: (row.mode === 'open_stopwatch' ? 'open_stopwatch' : 'course_timer') as StudySessionMode,
    status: 'completed',
    startedAt: startedIso,
    endedAt: endedIso,
    durationSeconds: row.durationSeconds,
    studyDateWat: row.studyDateWat,
    createdAt: toIsoString(row.createdAt)
  };
}

@Injectable()
export class StudyService {
  constructor(private readonly databaseService: DatabaseService) {}

  private async syncStudyTier(tx: UserScopedDatabase): Promise<StudyTierProgressResponse> {
    const result = await tx.execute(
      sql`select study_tier, account_age_days, rolling_four_week_qualifying_days from public.sync_my_study_tier()`
    );
    const row = (result.rows[0] ?? {}) as {
      study_tier?: string;
      account_age_days?: number | string;
      rolling_four_week_qualifying_days?: number | string;
    };

    const currentTier = (
      row.study_tier === 'Gold' ||
      row.study_tier === 'Silver' ||
      row.study_tier === 'Bronze' ||
      row.study_tier === 'New'
        ? row.study_tier
        : 'New'
    ) as StudyTier;

    return buildStudyTierProgress({
      currentTier,
      accountAgeDays: Number(row.account_age_days ?? 0),
      rollingFourWeekQualifyingDays: Number(row.rolling_four_week_qualifying_days ?? 0)
    });
  }

  private async requireEnrolledCourse(
    tx: UserScopedDatabase,
    userId: string,
    courseOfferingId: string
  ): Promise<{ courseOfferingId: string; courseCode: string; courseTitle: string }> {
    const [row] = await tx
      .select({
        courseOfferingId: courseOfferings.id,
        courseCode: canonicalCourses.code,
        courseTitle: canonicalCourses.title
      })
      .from(studentCourses)
      .innerJoin(courseOfferings, eq(courseOfferings.id, studentCourses.courseOfferingId))
      .innerJoin(canonicalCourses, eq(canonicalCourses.id, courseOfferings.canonicalCourseId))
      .where(
        and(
          eq(studentCourses.userId, userId),
          eq(studentCourses.courseOfferingId, courseOfferingId)
        )
      )
      .limit(1);

    if (!row) {
      throw new ForbiddenException(
        'You can only create timers or log course study sessions for courses you are enrolled in.'
      );
    }

    return row;
  }

  private async lockOwnedTimer(
    tx: UserScopedDatabase,
    userId: string,
    timerId: string
  ): Promise<RawTimerRow> {
    const [row] = await tx
      .select()
      .from(courseTimers)
      .where(and(eq(courseTimers.id, timerId), eq(courseTimers.userId, userId)))
      .for('update')
      .limit(1);

    if (!row) {
      throw new NotFoundException('Study timer not found.');
    }

    return row;
  }

  private async assertNoOtherRunningTimer(
    tx: UserScopedDatabase,
    userId: string,
    excludeTimerId?: string
  ): Promise<void> {
    const conditions = [eq(courseTimers.userId, userId), eq(courseTimers.status, 'running')];
    if (excludeTimerId) {
      conditions.push(ne(courseTimers.id, excludeTimerId));
    }

    const [running] = await tx
      .select({ id: courseTimers.id, courseCode: courseTimers.courseCode })
      .from(courseTimers)
      .where(and(...conditions))
      .limit(1);

    if (running) {
      throw new ConflictException(
        `Your ${running.courseCode} timer is already running. Pause or complete it before starting another timer.`
      );
    }
  }

  private async getSegmentCountForTimer(
    tx: UserScopedDatabase,
    userId: string,
    timerId: string
  ): Promise<number> {
    const [row] = await tx
      .select({ cnt: sql<number>`count(*)::int` })
      .from(studySessions)
      .where(
        and(
          eq(studySessions.userId, userId),
          eq(studySessions.timerId, timerId),
          eq(studySessions.status, 'completed')
        )
      );
    return Number(row?.cnt ?? 0);
  }

  async listTimers(user: AuthenticatedUser): Promise<ListStudyTimersResponse> {
    const now = new Date();
    return this.databaseService.withUserContext(user, async (tx) => {
      const rows = await tx
        .select()
        .from(courseTimers)
        .where(eq(courseTimers.userId, user.id))
        .orderBy(asc(courseTimers.createdAt), asc(courseTimers.id));

      const segmentCountRows = await tx
        .select({
          timerId: studySessions.timerId,
          cnt: sql<number>`count(*)::int`
        })
        .from(studySessions)
        .where(
          and(
            eq(studySessions.userId, user.id),
            eq(studySessions.status, 'completed'),
            sql`${studySessions.timerId} is not null`
          )
        )
        .groupBy(studySessions.timerId);

      const segmentCountByTimer = new Map<string, number>();
      for (const r of segmentCountRows) {
        if (r.timerId) {
          segmentCountByTimer.set(r.timerId, Number(r.cnt ?? 0));
        }
      }

      return {
        items: rows.map((row) => mapTimerRow(row, now, segmentCountByTimer.get(row.id) ?? 0)),
        maxTimers: MAX_STUDY_TIMERS,
        serverNowIso: now.toISOString()
      };
    });
  }

  /**
   * Acquires a transaction-scoped per-user advisory lock so two concurrent
   * create/edit requests for the same student serialize cleanly before checking
   * overlaps and inserting/updating. Paired with the DB GiST exclusion constraint
   * `excl_course_timers_no_overlap_per_user_day` for database-level safety.
   */
  private async lockUserScheduleTx(tx: UserScopedDatabase, userId: string): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`course_timers:${userId}`}))`);
  }

  private async assertNoOverlappingStudyBlock(
    tx: UserScopedDatabase,
    params: {
      userId: string;
      scheduledDateWat: string;
      startMinute: number;
      endMinute: number;
      excludeTimerId?: string;
    }
  ): Promise<void> {
    const existingRows = await tx
      .select({
        id: courseTimers.id,
        courseCode: courseTimers.courseCode,
        name: courseTimers.name,
        status: courseTimers.status,
        scheduledDateWat: courseTimers.scheduledDateWat,
        scheduledStartTime: courseTimers.scheduledStartTime,
        scheduledEndTime: courseTimers.scheduledEndTime,
        scheduledStartMinute: courseTimers.scheduledStartMinute,
        scheduledEndMinute: courseTimers.scheduledEndMinute
      })
      .from(courseTimers)
      .where(
        and(
          eq(courseTimers.userId, params.userId),
          eq(courseTimers.scheduledDateWat, params.scheduledDateWat),
          ne(courseTimers.status, 'abandoned')
        )
      );

    const conflict = findOverlappingStudyBlock({
      scheduledDateWat: params.scheduledDateWat,
      startMinute: params.startMinute,
      endMinute: params.endMinute,
      existingBlocks: existingRows,
      excludeTimerId: params.excludeTimerId
    });

    if (conflict) {
      throw new ConflictException(formatStudyBlockConflictMessage(conflict));
    }
  }

  async createTimer(
    user: AuthenticatedUser,
    input: CreateStudyTimerInput
  ): Promise<StudyTimerResponse> {
    const now = new Date();
    let scheduledDateWat: string | null = null;
    let scheduledStartTime: string | null = null;
    let scheduledEndTime: string | null = null;
    let scheduledStartMinute: number | null = null;
    let scheduledEndMinute: number | null = null;
    let allocatedMinutes = input.allocatedMinutes ?? 0;

    if (input.scheduledStartTime && input.scheduledEndTime) {
      const calc = calculateScheduledBlockMinutes(
        input.scheduledStartTime,
        input.scheduledEndTime
      );
      if (!calc.ok) {
        throw new BadRequestException(calc.error);
      }
      scheduledDateWat = input.scheduledDateWat ?? formatWatDate(now);
      scheduledStartTime = calc.normalizedStart;
      scheduledEndTime = calc.normalizedEnd;
      scheduledStartMinute = calc.startMinute;
      scheduledEndMinute = calc.endMinute;
      allocatedMinutes = calc.allocatedMinutes;
    }

    return this.databaseService.withUserContext(user, async (tx) => {
      await this.lockUserScheduleTx(tx, user.id);

      const enrolled = await this.requireEnrolledCourse(tx, user.id, input.courseOfferingId);

      const existing = await tx
        .select({ id: courseTimers.id })
        .from(courseTimers)
        .where(eq(courseTimers.userId, user.id));

      if (existing.length >= MAX_STUDY_TIMERS) {
        throw new ConflictException(
          `Maximum of ${MAX_STUDY_TIMERS} study blocks reached. Delete an existing block before creating a new one.`
        );
      }

      if (
        scheduledDateWat !== null &&
        scheduledStartMinute !== null &&
        scheduledEndMinute !== null
      ) {
        await this.assertNoOverlappingStudyBlock(tx, {
          userId: user.id,
          scheduledDateWat,
          startMinute: scheduledStartMinute,
          endMinute: scheduledEndMinute
        });
      }

      try {
        const [inserted] = await tx
          .insert(courseTimers)
          .values({
            userId: user.id,
            courseOfferingId: enrolled.courseOfferingId,
            courseCode: enrolled.courseCode,
            courseTitle: enrolled.courseTitle,
            name: input.name ?? null,
            scheduledDateWat,
            scheduledStartTime,
            scheduledEndTime,
            scheduledStartMinute,
            scheduledEndMinute,
            timerMode: input.timerMode ?? 'stopwatch',
            allocatedMinutes,
            status: 'idle',
            loggedSeconds: 0,
            accumulatedSeconds: 0,
            startedAt: null,
            pausedAt: null,
            completedAt: null,
            abandonedAt: null,
            updatedAt: now
          })
          .returning();

        if (!inserted) {
          throw new BadRequestException('Unable to create study block.');
        }

        return mapTimerRow(inserted, now, 0);
      } catch (err) {
        const pgCode = getPgCodeFromCauseChain(err);
        const pgMsg = getPgMessageFromCauseChain(err);
        if (pgCode === '23P01' || pgMsg.includes('excl_course_timers_no_overlap_per_user_day')) {
          throw new ConflictException(
            'This time overlaps an existing study block on the same date. Choose a non-overlapping time window.'
          );
        }
        if (pgMsg.includes('Maximum of 5 allocated course timers')) {
          throw new ConflictException(
            `Maximum of ${MAX_STUDY_TIMERS} study blocks reached. Delete an existing block before creating a new one.`
          );
        }
        throw err;
      }
    });
  }

  async updateTimer(
    user: AuthenticatedUser,
    timerId: string,
    input: UpdateStudyTimerInput
  ): Promise<StudyTimerResponse> {
    const now = new Date();
    return this.databaseService.withUserContext(user, async (tx) => {
      await this.lockUserScheduleTx(tx, user.id);

      const timer = await this.lockOwnedTimer(tx, user.id, timerId);
      if (timer.status === 'running') {
        throw new ConflictException(
          'Pause this running study block before changing its schedule, label, or mode.'
        );
      }

      let scheduledDateWat = timer.scheduledDateWat;
      let scheduledStartTime = timer.scheduledStartTime;
      let scheduledEndTime = timer.scheduledEndTime;
      let scheduledStartMinute = timer.scheduledStartMinute;
      let scheduledEndMinute = timer.scheduledEndMinute;
      let allocatedMinutes =
        input.allocatedMinutes !== undefined ? input.allocatedMinutes : timer.allocatedMinutes;

      if (input.scheduledDateWat !== undefined) {
        scheduledDateWat = input.scheduledDateWat;
      }

      if (input.scheduledStartTime !== undefined && input.scheduledEndTime !== undefined) {
        if (input.scheduledStartTime === null || input.scheduledEndTime === null) {
          scheduledDateWat = null;
          scheduledStartTime = null;
          scheduledEndTime = null;
          scheduledStartMinute = null;
          scheduledEndMinute = null;
        } else {
          const calc = calculateScheduledBlockMinutes(
            input.scheduledStartTime,
            input.scheduledEndTime
          );
          if (!calc.ok) {
            throw new BadRequestException(calc.error);
          }
          scheduledDateWat = scheduledDateWat ?? formatWatDate(now);
          scheduledStartTime = calc.normalizedStart;
          scheduledEndTime = calc.normalizedEnd;
          scheduledStartMinute = calc.startMinute;
          scheduledEndMinute = calc.endMinute;
          allocatedMinutes = calc.allocatedMinutes;
        }
      } else if (
        input.scheduledDateWat !== undefined &&
        scheduledDateWat !== null &&
        scheduledStartTime &&
        scheduledEndTime &&
        (scheduledStartMinute === null || scheduledEndMinute === null)
      ) {
        const parsedStart = parse12HourClockTime(scheduledStartTime);
        const parsedEnd = parse12HourClockTime(scheduledEndTime);
        if (parsedStart && parsedEnd && parsedEnd.minutesSinceMidnight > parsedStart.minutesSinceMidnight) {
          scheduledStartMinute = parsedStart.minutesSinceMidnight;
          scheduledEndMinute = parsedEnd.minutesSinceMidnight;
        }
      }

      if (
        timer.status !== 'abandoned' &&
        scheduledDateWat !== null &&
        scheduledStartMinute !== null &&
        scheduledEndMinute !== null
      ) {
        await this.assertNoOverlappingStudyBlock(tx, {
          userId: user.id,
          scheduledDateWat,
          startMinute: scheduledStartMinute,
          endMinute: scheduledEndMinute,
          excludeTimerId: timerId
        });
      }

      try {
        const [updated] = await tx
          .update(courseTimers)
          .set({
            name: input.name !== undefined ? input.name : timer.name,
            scheduledDateWat,
            scheduledStartTime,
            scheduledEndTime,
            scheduledStartMinute,
            scheduledEndMinute,
            timerMode: input.timerMode !== undefined ? input.timerMode : timer.timerMode,
            allocatedMinutes,
            updatedAt: now
          })
          .where(and(eq(courseTimers.id, timerId), eq(courseTimers.userId, user.id)))
          .returning();

        if (!updated) {
          throw new NotFoundException('Study block not found.');
        }

        const segCount = await this.getSegmentCountForTimer(tx, user.id, timerId);
        return mapTimerRow(updated, now, segCount);
      } catch (err) {
        const pgCode = getPgCodeFromCauseChain(err);
        const pgMsg = getPgMessageFromCauseChain(err);
        if (pgCode === '23P01' || pgMsg.includes('excl_course_timers_no_overlap_per_user_day')) {
          throw new ConflictException(
            'This time overlaps an existing study block on the same date. Choose a non-overlapping time window.'
          );
        }
        throw err;
      }
    });
  }

  async startTimer(user: AuthenticatedUser, timerId: string): Promise<StudyTimerResponse> {
    const now = new Date();
    return this.databaseService.withUserContext(user, async (tx) => {
      const timer = await this.lockOwnedTimer(tx, user.id, timerId);

      if (timer.status === 'running') {
        throw new ConflictException('This study block is already running.');
      }
      if (timer.status === 'paused') {
        throw new ConflictException(
          'This study block is paused with time remaining. Resume it to continue or reset it to start fresh.'
        );
      }

      await this.assertNoOtherRunningTimer(tx, user.id, timerId);

      try {
        const [updated] = await tx
          .update(courseTimers)
          .set({
            status: 'running',
            loggedSeconds: 0,
            accumulatedSeconds: 0,
            startedAt: now,
            pausedAt: null,
            completedAt: null,
            abandonedAt: null,
            updatedAt: now
          })
          .where(and(eq(courseTimers.id, timerId), eq(courseTimers.userId, user.id)))
          .returning();

        if (!updated) {
          throw new NotFoundException('Study block not found.');
        }

        const segCount = await this.getSegmentCountForTimer(tx, user.id, timerId);
        return mapTimerRow(updated, now, segCount);
      } catch (err) {
        if (getPgCodeFromCauseChain(err) === '23505') {
          throw new ConflictException(
            'Another study block is already running. Pause or log it before starting this one.'
          );
        }
        throw err;
      }
    });
  }

  async pauseTimer(user: AuthenticatedUser, timerId: string): Promise<StudyTimerResponse> {
    const now = new Date();
    return this.databaseService.withUserContext(user, async (tx) => {
      const timer = await this.lockOwnedTimer(tx, user.id, timerId);
      if (timer.status !== 'running' || !timer.startedAt) {
        throw new ConflictException('Only a running study block can be paused.');
      }

      const { unloggedElapsedSeconds } = computeLiveTimerSeconds(timer, now);

      const [updated] = await tx
        .update(courseTimers)
        .set({
          status: 'paused',
          accumulatedSeconds: unloggedElapsedSeconds,
          startedAt: null,
          pausedAt: now,
          updatedAt: now
        })
        .where(and(eq(courseTimers.id, timerId), eq(courseTimers.userId, user.id)))
        .returning();

      if (!updated) {
        throw new NotFoundException('Study block not found.');
      }

      const segCount = await this.getSegmentCountForTimer(tx, user.id, timerId);
      return mapTimerRow(updated, now, segCount);
    });
  }

  async resumeTimer(user: AuthenticatedUser, timerId: string): Promise<StudyTimerResponse> {
    const now = new Date();
    return this.databaseService.withUserContext(user, async (tx) => {
      const timer = await this.lockOwnedTimer(tx, user.id, timerId);
      if (timer.status !== 'paused') {
        throw new ConflictException('Only a paused study block can be resumed.');
      }

      await this.assertNoOtherRunningTimer(tx, user.id, timerId);

      try {
        const [updated] = await tx
          .update(courseTimers)
          .set({
            status: 'running',
            startedAt: now,
            pausedAt: null,
            updatedAt: now
          })
          .where(and(eq(courseTimers.id, timerId), eq(courseTimers.userId, user.id)))
          .returning();

        if (!updated) {
          throw new NotFoundException('Study block not found.');
        }

        const segCount = await this.getSegmentCountForTimer(tx, user.id, timerId);
        return mapTimerRow(updated, now, segCount);
      } catch (err) {
        if (getPgCodeFromCauseChain(err) === '23505') {
          throw new ConflictException(
            'Another study block is already running. Pause or log it before resuming this one.'
          );
        }
        throw err;
      }
    });
  }

  async resetTimer(user: AuthenticatedUser, timerId: string): Promise<StudyTimerResponse> {
    const now = new Date();
    return this.databaseService.withUserContext(user, async (tx) => {
      await this.lockOwnedTimer(tx, user.id, timerId);

      const [updated] = await tx
        .update(courseTimers)
        .set({
          status: 'idle',
          loggedSeconds: 0,
          accumulatedSeconds: 0,
          startedAt: null,
          pausedAt: null,
          completedAt: null,
          abandonedAt: null,
          updatedAt: now
        })
        .where(and(eq(courseTimers.id, timerId), eq(courseTimers.userId, user.id)))
        .returning();

      if (!updated) {
        throw new NotFoundException('Study block not found.');
      }

      const segCount = await this.getSegmentCountForTimer(tx, user.id, timerId);
      return mapTimerRow(updated, now, segCount);
    });
  }

  async abandonTimer(user: AuthenticatedUser, timerId: string): Promise<StudyTimerResponse> {
    const now = new Date();
    return this.databaseService.withUserContext(user, async (tx) => {
      const timer = await this.lockOwnedTimer(tx, user.id, timerId);
      if (timer.status === 'completed') {
        throw new ConflictException('A completed study block cannot be marked abandoned.');
      }

      const [updated] = await tx
        .update(courseTimers)
        .set({
          status: 'abandoned',
          accumulatedSeconds: 0,
          startedAt: null,
          pausedAt: null,
          abandonedAt: now,
          updatedAt: now
        })
        .where(and(eq(courseTimers.id, timerId), eq(courseTimers.userId, user.id)))
        .returning();

      if (!updated) {
        throw new NotFoundException('Study block not found.');
      }

      const segCount = await this.getSegmentCountForTimer(tx, user.id, timerId);
      return mapTimerRow(updated, now, segCount);
    });
  }

  /**
   * Logs the active/paused study segment into `study_sessions` WITHOUT closing
   * the parent study block when remaining allocated time exists.
   * Paused time is never counted; duplicate requests with the same idempotencyKey
   * return the existing segment without inflating analytics or study tier.
   */
  async logSegment(
    user: AuthenticatedUser,
    timerId: string,
    input: LogTimerSegmentInput
  ): Promise<LogTimerSegmentResponse> {
    const now = new Date();
    return this.databaseService.withUserContext(user, async (tx) => {
      const idempotencyKey = input.idempotencyKey ?? null;

      if (idempotencyKey) {
        const [existingSession] = await tx
          .select()
          .from(studySessions)
          .where(
            and(
              eq(studySessions.userId, user.id),
              eq(studySessions.idempotencyKey, idempotencyKey)
            )
          )
          .limit(1);

        if (existingSession) {
          const [currentTimer] = await tx
            .select()
            .from(courseTimers)
            .where(and(eq(courseTimers.id, timerId), eq(courseTimers.userId, user.id)))
            .limit(1);
          if (!currentTimer) {
            throw new NotFoundException('Study block not found.');
          }
          const segCount = await this.getSegmentCountForTimer(tx, user.id, timerId);
          const tier = await this.syncStudyTier(tx);
          return {
            timer: mapTimerRow(currentTimer, now, segCount),
            session: mapSessionRow(existingSession),
            tier,
            duplicate: true,
            blockCompleted: currentTimer.status === 'completed'
          };
        }
      }

      const timer = await this.lockOwnedTimer(tx, user.id, timerId);

      if (timer.status === 'idle') {
        throw new ConflictException('Start this study block before logging a study segment.');
      }
      if (timer.status === 'completed') {
        throw new ConflictException(
          'This study block is already completed. Start a fresh run to log additional study time.'
        );
      }
      if (timer.status === 'abandoned') {
        throw new ConflictException(
          'This study block was cancelled. Start a fresh run or create a new block.'
        );
      }

      const { allocatedSeconds, loggedSeconds, unloggedElapsedSeconds } = computeLiveTimerSeconds(
        timer,
        now
      );
      const boundedSegmentSeconds = Math.min(MAX_SESSION_DURATION_SECONDS, unloggedElapsedSeconds);
      if (boundedSegmentSeconds < 1) {
        throw new BadRequestException(
          'Study for at least 1 second before logging a segment. Your previously logged time is already saved.'
        );
      }

      const segmentStartedAt = new Date(now.getTime() - boundedSegmentSeconds * 1000);
      const studyDateWat = formatWatDate(now);
      const sessionMode: StudySessionMode = timer.courseOfferingId
        ? 'course_timer'
        : 'open_stopwatch';

      const [insertedSession] = await tx
        .insert(studySessions)
        .values({
          userId: user.id,
          courseOfferingId: timer.courseOfferingId,
          courseCode: timer.courseCode,
          courseTitle: timer.courseTitle,
          timerId: timer.id,
          mode: sessionMode,
          status: 'completed',
          startedAt: segmentStartedAt,
          endedAt: now,
          durationSeconds: boundedSegmentSeconds,
          studyDateWat,
          idempotencyKey
        })
        .returning();

      if (!insertedSession) {
        throw new BadRequestException('Could not record study segment.');
      }

      const nextLoggedSeconds = Math.min(86400, loggedSeconds + boundedSegmentSeconds);
      const blockCompleted =
        timer.timerMode === 'countdown' && nextLoggedSeconds >= allocatedSeconds;

      const [updatedTimer] = await tx
        .update(courseTimers)
        .set({
          status: blockCompleted ? 'completed' : 'paused',
          loggedSeconds: nextLoggedSeconds,
          accumulatedSeconds: 0,
          startedAt: null,
          pausedAt: blockCompleted ? null : now,
          completedAt: blockCompleted ? now : null,
          updatedAt: now
        })
        .where(and(eq(courseTimers.id, timerId), eq(courseTimers.userId, user.id)))
        .returning();

      if (!updatedTimer) {
        throw new NotFoundException('Study block not found.');
      }

      const segCount = await this.getSegmentCountForTimer(tx, user.id, timerId);
      const tier = await this.syncStudyTier(tx);

      return {
        timer: mapTimerRow(updatedTimer, now, segCount),
        session: mapSessionRow(insertedSession),
        tier,
        duplicate: false,
        blockCompleted
      };
    });
  }

  async completeTimer(
    user: AuthenticatedUser,
    timerId: string,
    input: CompleteStudyTimerInput
  ): Promise<CompleteTimerResponse> {
    const now = new Date();
    return this.databaseService.withUserContext(user, async (tx) => {
      const idempotencyKey = input.idempotencyKey ?? null;

      if (idempotencyKey) {
        const [existingSession] = await tx
          .select()
          .from(studySessions)
          .where(
            and(
              eq(studySessions.userId, user.id),
              eq(studySessions.idempotencyKey, idempotencyKey)
            )
          )
          .limit(1);

        if (existingSession) {
          const [currentTimer] = await tx
            .select()
            .from(courseTimers)
            .where(and(eq(courseTimers.id, timerId), eq(courseTimers.userId, user.id)))
            .limit(1);
          if (!currentTimer) {
            throw new NotFoundException('Study block not found.');
          }
          const segCount = await this.getSegmentCountForTimer(tx, user.id, timerId);
          const tier = await this.syncStudyTier(tx);
          return {
            timer: mapTimerRow(currentTimer, now, segCount),
            session: mapSessionRow(existingSession),
            tier,
            duplicate: true
          };
        }
      }

      const timer = await this.lockOwnedTimer(tx, user.id, timerId);

      if (timer.status === 'idle') {
        throw new ConflictException('Start this study block before completing it.');
      }
      if (timer.status === 'completed') {
        throw new ConflictException(
          'This study block has already been completed. Start a fresh run to log more time.'
        );
      }
      if (timer.status === 'abandoned') {
        throw new ConflictException('An abandoned study block cannot be completed.');
      }

      const { loggedSeconds, unloggedElapsedSeconds } = computeLiveTimerSeconds(timer, now);
      const boundedSegmentSeconds = Math.min(MAX_SESSION_DURATION_SECONDS, unloggedElapsedSeconds);

      if (boundedSegmentSeconds < 1 && loggedSeconds < 1) {
        throw new BadRequestException(
          'Study for at least 1 second before completing and logging this study block.'
        );
      }

      let insertedSession: RawSessionRow | null = null;
      if (boundedSegmentSeconds >= 1) {
        const sessionStartedAt = new Date(now.getTime() - boundedSegmentSeconds * 1000);
        const studyDateWat = formatWatDate(now);
        const sessionMode: StudySessionMode = timer.courseOfferingId
          ? 'course_timer'
          : 'open_stopwatch';

        const [created] = await tx
          .insert(studySessions)
          .values({
            userId: user.id,
            courseOfferingId: timer.courseOfferingId,
            courseCode: timer.courseCode,
            courseTitle: timer.courseTitle,
            timerId: timer.id,
            mode: sessionMode,
            status: 'completed',
            startedAt: sessionStartedAt,
            endedAt: now,
            durationSeconds: boundedSegmentSeconds,
            studyDateWat,
            idempotencyKey
          })
          .returning();

        if (!created) {
          throw new BadRequestException('Could not record completed study session.');
        }
        insertedSession = created;
      }

      const nextLoggedSeconds = Math.min(86400, loggedSeconds + boundedSegmentSeconds);

      const [updatedTimer] = await tx
        .update(courseTimers)
        .set({
          status: 'completed',
          loggedSeconds: nextLoggedSeconds,
          accumulatedSeconds: 0,
          startedAt: null,
          pausedAt: null,
          completedAt: now,
          updatedAt: now
        })
        .where(and(eq(courseTimers.id, timerId), eq(courseTimers.userId, user.id)))
        .returning();

      if (!updatedTimer) {
        throw new NotFoundException('Study block not found.');
      }

      const segCount = await this.getSegmentCountForTimer(tx, user.id, timerId);
      const tier = await this.syncStudyTier(tx);

      return {
        timer: mapTimerRow(updatedTimer, now, segCount),
        session: insertedSession ? mapSessionRow(insertedSession) : null,
        tier,
        duplicate: false
      };
    });
  }

  async deleteTimer(
    user: AuthenticatedUser,
    timerId: string
  ): Promise<DeleteStudyTimerResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const deleted = await tx
        .delete(courseTimers)
        .where(and(eq(courseTimers.id, timerId), eq(courseTimers.userId, user.id)))
        .returning({ id: courseTimers.id });

      if (deleted.length === 0) {
        throw new NotFoundException('Study timer not found.');
      }

      return {
        deleted: true,
        timerId
      };
    });
  }

  async createSession(
    user: AuthenticatedUser,
    input: CreateStudySessionInput
  ): Promise<CreateStudySessionResponse> {
    const now = new Date();
    const startDate = new Date(input.startedAt);
    const endDate = new Date(input.endedAt);

    if (endDate.getTime() > now.getTime() + FUTURE_CLOCK_SKEW_MS) {
      throw new BadRequestException('Session end time cannot be in the future.');
    }

    const durationSeconds = Math.floor((endDate.getTime() - startDate.getTime()) / 1000);
    if (durationSeconds < 1) {
      throw new BadRequestException('Study session must last at least 1 second.');
    }
    if (durationSeconds > MAX_SESSION_DURATION_SECONDS) {
      throw new BadRequestException('A single study session cannot exceed 12 hours.');
    }

    return this.databaseService.withUserContext(user, async (tx) => {
      const idempotencyKey = input.idempotencyKey ?? null;

      if (idempotencyKey) {
        const [existing] = await tx
          .select()
          .from(studySessions)
          .where(
            and(
              eq(studySessions.userId, user.id),
              eq(studySessions.idempotencyKey, idempotencyKey)
            )
          )
          .limit(1);

        if (existing) {
          const tier = await this.syncStudyTier(tx);
          return {
            session: mapSessionRow(existing),
            tier,
            duplicate: true
          };
        }
      }

      let courseOfferingId: string | null = null;
      let courseCode = 'OPEN';
      let courseTitle = 'Open Stopwatch';

      if (input.courseOfferingId) {
        const enrolled = await this.requireEnrolledCourse(tx, user.id, input.courseOfferingId);
        courseOfferingId = enrolled.courseOfferingId;
        courseCode = enrolled.courseCode;
        courseTitle = enrolled.courseTitle;
      }

      const studyDateWat = formatWatDate(endDate);

      try {
        const [inserted] = await tx
          .insert(studySessions)
          .values({
            userId: user.id,
            courseOfferingId,
            courseCode,
            courseTitle,
            timerId: null,
            mode: input.mode,
            status: 'completed',
            startedAt: startDate,
            endedAt: endDate,
            durationSeconds,
            studyDateWat,
            idempotencyKey
          })
          .returning();

        if (!inserted) {
          throw new BadRequestException('Unable to save study session.');
        }

        const tier = await this.syncStudyTier(tx);
        return {
          session: mapSessionRow(inserted),
          tier,
          duplicate: false
        };
      } catch (err) {
        if (idempotencyKey && getPgCodeFromCauseChain(err) === '23505') {
          const [existing] = await tx
            .select()
            .from(studySessions)
            .where(
              and(
                eq(studySessions.userId, user.id),
                eq(studySessions.idempotencyKey, idempotencyKey)
              )
            )
            .limit(1);

          if (existing) {
            const tier = await this.syncStudyTier(tx);
            return {
              session: mapSessionRow(existing),
              tier,
              duplicate: true
            };
          }
        }
        throw err;
      }
    });
  }

  async listSessions(
    user: AuthenticatedUser,
    query: ListStudySessionsQuery
  ): Promise<ListStudySessionsResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const conditions = [
        eq(studySessions.userId, user.id),
        eq(studySessions.status, 'completed')
      ];
      if (query.courseCode) {
        conditions.push(eq(studySessions.courseCode, query.courseCode.toUpperCase()));
      }

      const whereClause = and(...conditions);

      const [countRow] = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(studySessions)
        .where(whereClause);

      const rows = await tx
        .select()
        .from(studySessions)
        .where(whereClause)
        .orderBy(desc(studySessions.endedAt), desc(studySessions.createdAt))
        .limit(query.limit)
        .offset(query.offset);

      const totalCount = Number(countRow?.total ?? 0);

      return {
        items: rows.map(mapSessionRow),
        totalCount,
        limit: query.limit,
        offset: query.offset,
        hasMore: query.offset + rows.length < totalCount
      };
    });
  }

  async getAnalytics(
    user: AuthenticatedUser,
    query: StudyAnalyticsQuery
  ): Promise<StudyAnalyticsResponse> {
    const now = new Date();
    const todayDateWat = formatWatDate(now);
    const { fromDateWat, toDateWat, windowDays } = resolveAnalyticsDateWindow({
      range: query.range,
      todayWat: todayDateWat,
      from: query.from,
      to: query.to
    });

    const weekStartWat = getWatWeekStartMonday(todayDateWat);
    const sevenDaysStartWat = shiftIsoDate(todayDateWat, -6);
    const thirtyDaysStartWat = shiftIsoDate(todayDateWat, -29);

    return this.databaseService.withUserContext(user, async (tx) => {
      const tier = await this.syncStudyTier(tx);

      // 1. Aggregated daily totals across history (1 row per active WAT day — avoids loading all raw sessions)
      const allDailyRows = await tx
        .select({
          studyDateWat: studySessions.studyDateWat,
          totalSeconds: sql<number>`coalesce(sum(${studySessions.durationSeconds}), 0)::int`,
          sessionCount: sql<number>`count(*)::int`
        })
        .from(studySessions)
        .where(
          and(eq(studySessions.userId, user.id), eq(studySessions.status, 'completed'))
        )
        .groupBy(studySessions.studyDateWat)
        .orderBy(asc(studySessions.studyDateWat));

      let totalAllTimeSeconds = 0;
      let totalAllTimeSessions = 0;
      let todaySeconds = 0;
      let todaySessions = 0;
      let currentWeekSeconds = 0;
      let currentWeekQualifyingDays = 0;
      let last7DaysSeconds = 0;
      let last30DaysSeconds = 0;
      const currentWeekActiveWeekdaysSet = new Set<string>();
      const qualifyingDatesWat: string[] = [];
      const rangeDailyRows: Array<{
        studyDateWat: string;
        totalSeconds: number;
        sessionCount: number;
      }> = [];

      for (const row of allDailyRows) {
        const secs = Number(row.totalSeconds ?? 0);
        const cnt = Number(row.sessionCount ?? 0);
        const day = row.studyDateWat;

        totalAllTimeSeconds += secs;
        totalAllTimeSessions += cnt;

        if (day === todayDateWat) {
          todaySeconds = secs;
          todaySessions = cnt;
        }
        if (day >= weekStartWat && day <= todayDateWat) {
          currentWeekSeconds += secs;
          if (secs > 0) {
            currentWeekActiveWeekdaysSet.add(getWeekdayShortLabel(day));
          }
          if (isQualifyingStudyDay(secs)) {
            currentWeekQualifyingDays += 1;
          }
        }
        if (day >= sevenDaysStartWat && day <= todayDateWat) {
          last7DaysSeconds += secs;
        }
        if (day >= thirtyDaysStartWat && day <= todayDateWat) {
          last30DaysSeconds += secs;
        }
        if (isQualifyingStudyDay(secs)) {
          qualifyingDatesWat.push(day);
        }
        if (day >= fromDateWat && day <= toDateWat) {
          rangeDailyRows.push({ studyDateWat: day, totalSeconds: secs, sessionCount: cnt });
        }
      }

      const streaks = calculateWatStudyStreaks({
        qualifyingDatesWat,
        todayWat: todayDateWat
      });

      // 2. For `yesterday`, fetch only yesterday's sessions for hourly WAT buckets
      let yesterdaySessions: Array<{ endedAt: Date; durationSeconds: number }> = [];
      if (query.range === 'yesterday') {
        const yRows = await tx
          .select({
            endedAt: studySessions.endedAt,
            startedAt: studySessions.startedAt,
            durationSeconds: studySessions.durationSeconds
          })
          .from(studySessions)
          .where(
            and(
              eq(studySessions.userId, user.id),
              eq(studySessions.status, 'completed'),
              eq(studySessions.studyDateWat, fromDateWat)
            )
          );
        yesterdaySessions = yRows.map((r) => ({
          endedAt: new Date(r.endedAt ?? r.startedAt),
          durationSeconds: r.durationSeconds
        }));
      }

      const series = buildAnalyticsSeries({
        range: query.range,
        fromDateWat,
        toDateWat,
        dailyRows: rangeDailyRows,
        yesterdaySessions
      });

      const rangeTotalSeconds = rangeDailyRows.reduce((sum, r) => sum + r.totalSeconds, 0);
      const rangeSessionCount = rangeDailyRows.reduce((sum, r) => sum + r.sessionCount, 0);
      const rangeActiveQualifyingDays = rangeDailyRows.filter((r) =>
        isQualifyingStudyDay(r.totalSeconds)
      ).length;

      // 3. Course-level SQL aggregation for the selected range
      const rawCourseAgg = await tx
        .select({
          courseCode: studySessions.courseCode,
          courseTitle: sql<string>`max(coalesce(${studySessions.courseTitle}, ${studySessions.courseCode}))`,
          courseOfferingId: sql<string | null>`max(${studySessions.courseOfferingId}::text)`,
          totalSeconds: sql<number>`coalesce(sum(${studySessions.durationSeconds}), 0)::int`,
          sessionCount: sql<number>`count(*)::int`
        })
        .from(studySessions)
        .where(
          and(
            eq(studySessions.userId, user.id),
            eq(studySessions.status, 'completed'),
            gte(studySessions.studyDateWat, fromDateWat),
            lte(studySessions.studyDateWat, toDateWat)
          )
        )
        .groupBy(studySessions.courseCode)
        .orderBy(desc(sql`sum(${studySessions.durationSeconds})`), asc(studySessions.courseCode));

      const courseBreakdown: StudyCourseBreakdownItem[] = rawCourseAgg.map((row) => {
        const secs = Number(row.totalSeconds ?? 0);
        return {
          courseOfferingId: row.courseOfferingId ?? null,
          courseCode: row.courseCode,
          courseTitle:
            row.courseCode === 'OPEN'
              ? 'Open Stopwatch'
              : row.courseTitle || row.courseCode,
          totalSeconds: secs,
          hours: +(secs / 3600).toFixed(2),
          sessionCount: Number(row.sessionCount ?? 0),
          sharePercent:
            rangeTotalSeconds > 0 ? Math.round((secs / rangeTotalSeconds) * 100) : 0
        };
      });

      // 4. Enrolled courses for least-studied enrolled highlight
      const enrolledRows = await tx
        .select({
          courseOfferingId: courseOfferings.id,
          courseCode: canonicalCourses.code,
          courseTitle: canonicalCourses.title
        })
        .from(studentCourses)
        .innerJoin(courseOfferings, eq(courseOfferings.id, studentCourses.courseOfferingId))
        .innerJoin(canonicalCourses, eq(canonicalCourses.id, courseOfferings.canonicalCourseId))
        .where(eq(studentCourses.userId, user.id))
        .orderBy(asc(canonicalCourses.code));

      const { mostStudiedCourse, leastStudiedEnrolledCourse } = computeEnrolledCourseHighlights({
        courseBreakdown,
        enrolledCourses: enrolledRows
      });

      // 5. Latest 10 completed sessions for history preview
      const recentRows = await tx
        .select()
        .from(studySessions)
        .where(
          and(eq(studySessions.userId, user.id), eq(studySessions.status, 'completed'))
        )
        .orderBy(desc(studySessions.endedAt), desc(studySessions.createdAt))
        .limit(10);

      const orderedWeekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].filter((d) =>
        currentWeekActiveWeekdaysSet.has(d)
      );

      return {
        range: query.range,
        fromDateWat,
        toDateWat,
        todayDateWat,
        timeZone: 'Africa/Lagos',
        overview: {
          totalAllTimeSeconds,
          totalAllTimeSessions,
          todaySeconds,
          todaySessions,
          currentWeekSeconds,
          currentWeekQualifyingDays,
          currentWeekTargetDays: ACADHUB_CONFIG.weeklyStreakTargetDays,
          currentWeekActiveWeekdays: orderedWeekdays,
          last7DaysSeconds,
          last30DaysSeconds
        },
        streaks: {
          currentStreakDays: streaks.currentStreakDays,
          longestStreakDays: streaks.longestStreakDays,
          qualifyingDayThresholdMinutes: ACADHUB_CONFIG.weeklyStreakQualifyingMinutes
        },
        tier,
        selectedRange: {
          totalSeconds: rangeTotalSeconds,
          sessionCount: rangeSessionCount,
          activeQualifyingDays: rangeActiveQualifyingDays,
          windowDays,
          series,
          courseBreakdown,
          mostStudiedCourse,
          leastStudiedEnrolledCourse
        },
        recentSessions: recentRows.map(mapSessionRow)
      };
    });
  }
}

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { DatabaseService, type UserScopedDatabase } from '../../database/database.service';
import {
  courseOfferings,
  coursePodMembers,
  coursePods,
  studentCourses
} from '../../database/schema';
import type { AuthenticatedUser } from '../auth/auth.types';
import type {
  CoursePodDetailResponse,
  CoursePodMemberResponse,
  CoursePodSummaryResponse,
  CreatePodInput,
  LeaveCoursePodResponse,
  ListCoursePodsResponse,
  ListPodsQuery,
  PodCreatorSummary,
  PodLatestMessagePreview,
  PodMemberRole,
  UpdatePodInput
} from './pods.types';

interface PodLatestMessageRow {
  pod_id: string;
  message_id: string;
  sender_id: string;
  kind: 'text' | 'voice_note' | 'image';
  body: string | null;
  voice_duration_sec: number | null;
  deleted_at: Date | string | null;
  created_at: Date | string;
}

interface PodCountRow {
  pod_id: string;
  member_count: number | string;
}

interface PodCreatorRow {
  pod_id: string;
  creator_id: string;
  full_name: string;
  first_name: string | null;
  study_tier: 'New' | 'Bronze' | 'Silver' | 'Gold';
}

interface PodMemberDirectoryRow {
  user_id: string;
  full_name: string;
  first_name: string | null;
  study_tier: 'New' | 'Bronze' | 'Silver' | 'Gold';
  role: PodMemberRole;
  joined_at: Date | string;
  is_creator: boolean;
}

interface RawPodWithCourseRow {
  id: string;
  courseOfferingId: string;
  name: string;
  agenda: string | null;
  checkInSlot: string;
  joinPolicy: 'open' | 'approval_required';
  maxMembers: number;
  createdBy: string;
  status: 'active' | 'inactive';
  lastActivityAt: Date | string;
  createdAt: Date | string;
  courseCode: string;
  courseTitle: string;
  academicLevel: string;
  semester: 'first' | 'second';
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function extractRows<T>(result: unknown): T[] {
  if (result && typeof result === 'object' && 'rows' in result) {
    const rows = (result as { rows?: unknown }).rows;
    if (Array.isArray(rows)) {
      return rows as T[];
    }
  }
  return Array.isArray(result) ? (result as T[]) : [];
}

function getErrorCauseChain(err: unknown, maxDepth = 3): unknown[] {
  const chain: unknown[] = [];
  let current: unknown = err;
  let depth = 0;
  while (current && depth < maxDepth) {
    chain.push(current);
    if (typeof current === 'object' && 'cause' in current) {
      current = (current as { cause?: unknown }).cause;
    } else {
      break;
    }
    depth += 1;
  }
  return chain;
}

function mapPgPodError(err: unknown): never {
  for (const item of getErrorCauseChain(err)) {
    if (!item || typeof item !== 'object') {
      continue;
    }

    const code = 'code' in item ? String((item as { code?: unknown }).code ?? '') : '';
    const hint = 'hint' in item ? String((item as { hint?: unknown }).hint ?? '') : '';
    const message =
      'message' in item ? String((item as { message?: unknown }).message ?? '') : '';

    if (/already in another active course pod/i.test(message)) {
      throw new ConflictException(
        'Cannot reactivate this Course Pod because a member is already in another active pod for this course.'
      );
    }
    if (
      hint === 'ACADHUB_ACTIVE_POD_PER_COURSE_CONFLICT' ||
      /already a member of an active course pod/i.test(message)
    ) {
      throw new ConflictException(
        'You are already a member of an active Course Pod for this course.'
      );
    }
    if (code === '23505') {
      throw new ConflictException('You are already a member of this pod.');
    }
    if (message.toLowerCase().includes('maximum capacity')) {
      throw new ConflictException('This Course Pod has reached its maximum capacity.');
    }
    if (message.toLowerCase().includes('cannot be less than current member count')) {
      throw new BadRequestException(
        'Maximum members cannot be lower than the current member count.'
      );
    }
    if (code === '42501') {
      throw new ForbiddenException(
        'You are not authorized to perform this action on this Course Pod.'
      );
    }
  }
  throw err;
}

@Injectable()
export class PodsService {
  constructor(private readonly databaseService: DatabaseService) {}

  async listPods(
    user: AuthenticatedUser,
    query: ListPodsQuery
  ): Promise<ListCoursePodsResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const searchLower = query.search?.trim().toLowerCase() || '';

      if (query.scope === 'mine') {
        const myMembershipRows = await tx
          .select({
            podId: coursePodMembers.podId,
            role: coursePodMembers.role
          })
          .from(coursePodMembers)
          .where(eq(coursePodMembers.userId, user.id));

        if (myMembershipRows.length === 0) {
          return { items: [] };
        }

        const roleByPodId = new Map<string, PodMemberRole>();
        for (const row of myMembershipRows) {
          roleByPodId.set(row.podId, row.role);
        }

        const podIds = Array.from(roleByPodId.keys());
        const conditions = [inArray(coursePods.id, podIds)];
        if (query.courseOfferingId) {
          conditions.push(eq(coursePods.courseOfferingId, query.courseOfferingId));
        }

        const rawPods = await this.selectPodsWithCourse(tx, conditions, query.limit);
        const filtered = this.filterBySearch(rawPods, searchLower);
        const items = await this.hydratePodSummaries(tx, user.id, filtered, roleByPodId, true);
        items.sort((a, b) => {
          const aTime = Date.parse(a.latestMessage?.createdAt ?? a.lastActivityAt);
          const bTime = Date.parse(b.latestMessage?.createdAt ?? b.lastActivityAt);
          return bTime - aTime;
        });
        return { items };
      }

      // scope === 'discover': active pods tied to the student's enrolled courses
      const enrolledRows = await tx
        .select({ courseOfferingId: studentCourses.courseOfferingId })
        .from(studentCourses)
        .where(eq(studentCourses.userId, user.id));

      const enrolledCourseIds = Array.from(
        new Set(enrolledRows.map((row) => row.courseOfferingId))
      );
      if (enrolledCourseIds.length === 0) {
        return { items: [] };
      }

      let targetCourseIds = enrolledCourseIds;
      if (query.courseOfferingId) {
        if (!enrolledCourseIds.includes(query.courseOfferingId)) {
          return { items: [] };
        }
        targetCourseIds = [query.courseOfferingId];
      }

      const myMembershipRows = await tx
        .select({
          podId: coursePodMembers.podId,
          role: coursePodMembers.role
        })
        .from(coursePodMembers)
        .where(eq(coursePodMembers.userId, user.id));

      const roleByPodId = new Map<string, PodMemberRole>();
      for (const row of myMembershipRows) {
        roleByPodId.set(row.podId, row.role);
      }

      const rawPods = await this.selectPodsWithCourse(
        tx,
        [eq(coursePods.status, 'active'), inArray(coursePods.courseOfferingId, targetCourseIds)],
        query.limit
      );

      // Discover lists pods the student has not already joined.
      const discoverable = rawPods.filter((pod) => !roleByPodId.has(pod.id));
      const filtered = this.filterBySearch(discoverable, searchLower);
      const items = await this.hydratePodSummaries(tx, user.id, filtered, roleByPodId);
      return { items };
    });
  }

  async getPodById(user: AuthenticatedUser, podId: string): Promise<CoursePodDetailResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      return this.loadPodDetail(tx, user.id, podId);
    });
  }

  async createPod(
    user: AuthenticatedUser,
    input: CreatePodInput
  ): Promise<CoursePodDetailResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      try {
        // 1. Verify student is enrolled in the target course offering
        const enrollment = await tx
          .select({ courseOfferingId: studentCourses.courseOfferingId })
          .from(studentCourses)
          .where(
            and(
              eq(studentCourses.userId, user.id),
              eq(studentCourses.courseOfferingId, input.courseOfferingId)
            )
          )
          .limit(1);

        if (enrollment.length === 0) {
          throw new ForbiddenException(
            'You must be enrolled in this course to create a Course Pod.'
          );
        }

        // 2. Enforce max 1 active pod per course for this student
        await this.assertNoOtherActivePodForCourse(tx, user.id, input.courseOfferingId);

        // 3. Create the pod under authenticated RLS
        const insertedPods = await tx
          .insert(coursePods)
          .values({
            courseOfferingId: input.courseOfferingId,
            name: input.name,
            agenda: input.description ?? null,
            checkInSlot: input.checkInSlot,
            joinPolicy: input.joinPolicy,
            maxMembers: input.maxMembers,
            createdBy: user.id,
            status: 'active',
            lastActivityAt: new Date()
          })
          .returning({ id: coursePods.id });

        const createdPodId = insertedPods[0]?.id;
        if (!createdPodId) {
          throw new BadRequestException('Failed to create Course Pod.');
        }

        // 4. Add creator as pod leader
        await tx.insert(coursePodMembers).values({
          podId: createdPodId,
          userId: user.id,
          role: 'leader'
        });

        return this.loadPodDetail(tx, user.id, createdPodId);
      } catch (err) {
        if (
          err instanceof BadRequestException ||
          err instanceof ConflictException ||
          err instanceof ForbiddenException ||
          err instanceof NotFoundException
        ) {
          throw err;
        }
        mapPgPodError(err);
      }
    });
  }

  async updatePod(
    user: AuthenticatedUser,
    podId: string,
    input: UpdatePodInput
  ): Promise<CoursePodDetailResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      try {
        const existing = await this.selectSinglePodWithCourse(tx, podId);
        if (!existing) {
          throw new NotFoundException('Course Pod not found.');
        }

        if (existing.createdBy !== user.id) {
          throw new ForbiddenException('Only the pod creator can edit this Course Pod.');
        }

        if (input.maxMembers !== undefined) {
          const countMap = await this.loadMemberCounts(tx, [podId]);
          const currentCount = countMap.get(podId) ?? 0;
          if (input.maxMembers < currentCount) {
            throw new BadRequestException(
              `Maximum members cannot be lower than the current member count (${currentCount}).`
            );
          }
        }

        if (input.status === 'active' && existing.status === 'inactive') {
          await this.assertNoOtherActivePodForCourse(
            tx,
            user.id,
            existing.courseOfferingId,
            podId
          );
        }

        const updatePayload: Partial<typeof coursePods.$inferInsert> = {
          lastActivityAt: new Date()
        };

        if (input.name !== undefined) updatePayload.name = input.name;
        if (input.description !== undefined) updatePayload.agenda = input.description;
        if (input.checkInSlot !== undefined) updatePayload.checkInSlot = input.checkInSlot;
        if (input.maxMembers !== undefined) updatePayload.maxMembers = input.maxMembers;
        if (input.joinPolicy !== undefined) updatePayload.joinPolicy = input.joinPolicy;
        if (input.status !== undefined) updatePayload.status = input.status;

        const updated = await tx
          .update(coursePods)
          .set(updatePayload)
          .where(and(eq(coursePods.id, podId), eq(coursePods.createdBy, user.id)))
          .returning({ id: coursePods.id });

        if (updated.length === 0) {
          throw new ForbiddenException('Only the pod creator can edit this Course Pod.');
        }

        return this.loadPodDetail(tx, user.id, podId);
      } catch (err) {
        if (
          err instanceof BadRequestException ||
          err instanceof ConflictException ||
          err instanceof ForbiddenException ||
          err instanceof NotFoundException
        ) {
          throw err;
        }
        mapPgPodError(err);
      }
    });
  }

  async joinPod(user: AuthenticatedUser, podId: string): Promise<CoursePodDetailResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      try {
        const pod = await this.selectSinglePodWithCourse(tx, podId);
        if (!pod) {
          throw new NotFoundException('Course Pod not found.');
        }

        if (pod.status !== 'active') {
          throw new BadRequestException('Cannot join an archived or inactive Course Pod.');
        }

        // Verify enrollment in pod's course
        const enrollment = await tx
          .select({ courseOfferingId: studentCourses.courseOfferingId })
          .from(studentCourses)
          .where(
            and(
              eq(studentCourses.userId, user.id),
              eq(studentCourses.courseOfferingId, pod.courseOfferingId)
            )
          )
          .limit(1);

        if (enrollment.length === 0) {
          throw new ForbiddenException(
            'You must be enrolled in this course to join this Course Pod.'
          );
        }

        // Check if already a member of this pod
        const existingMembership = await tx
          .select({ podId: coursePodMembers.podId })
          .from(coursePodMembers)
          .where(and(eq(coursePodMembers.podId, podId), eq(coursePodMembers.userId, user.id)))
          .limit(1);

        if (existingMembership.length > 0) {
          throw new ConflictException('You are already a member of this pod.');
        }

        if (pod.joinPolicy !== 'open') {
          throw new ForbiddenException('This Course Pod requires creator approval to join.');
        }

        // Enforce max 1 active pod per course
        await this.assertNoOtherActivePodForCourse(tx, user.id, pod.courseOfferingId, podId);

        // Pre-check capacity (authoritatively serialized in DB by trg_enforce_pod_member_cap)
        const countMap = await this.loadMemberCounts(tx, [podId]);
        const currentCount = countMap.get(podId) ?? 0;
        if (currentCount >= pod.maxMembers) {
          throw new ConflictException('This Course Pod has reached its maximum capacity.');
        }

        await tx.insert(coursePodMembers).values({
          podId,
          userId: user.id,
          role: 'member'
        });

        return this.loadPodDetail(tx, user.id, podId);
      } catch (err) {
        if (
          err instanceof BadRequestException ||
          err instanceof ConflictException ||
          err instanceof ForbiddenException ||
          err instanceof NotFoundException
        ) {
          throw err;
        }
        mapPgPodError(err);
      }
    });
  }

  async leavePod(user: AuthenticatedUser, podId: string): Promise<LeaveCoursePodResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      try {
        const pod = await this.selectSinglePodWithCourse(tx, podId);
        if (!pod) {
          throw new NotFoundException('Course Pod not found.');
        }

        if (pod.createdBy === user.id) {
          throw new BadRequestException(
            'Pod creators cannot leave their own pod. Archive the pod instead.'
          );
        }

        const deleted = await tx
          .delete(coursePodMembers)
          .where(and(eq(coursePodMembers.podId, podId), eq(coursePodMembers.userId, user.id)))
          .returning({ userId: coursePodMembers.userId });

        if (deleted.length === 0) {
          throw new NotFoundException('You are not a member of this Course Pod.');
        }

        return { left: true, podId };
      } catch (err) {
        if (
          err instanceof BadRequestException ||
          err instanceof ConflictException ||
          err instanceof ForbiddenException ||
          err instanceof NotFoundException
        ) {
          throw err;
        }
        mapPgPodError(err);
      }
    });
  }

  async removeMember(
    user: AuthenticatedUser,
    podId: string,
    memberUserId: string
  ): Promise<CoursePodDetailResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      try {
        const pod = await this.selectSinglePodWithCourse(tx, podId);
        if (!pod) {
          throw new NotFoundException('Course Pod not found.');
        }

        if (pod.createdBy !== user.id) {
          throw new ForbiddenException('Only the pod creator can remove members.');
        }

        if (memberUserId === user.id) {
          throw new BadRequestException(
            'Pod creators cannot remove themselves. Archive the pod instead.'
          );
        }

        const deleted = await tx
          .delete(coursePodMembers)
          .where(
            and(
              eq(coursePodMembers.podId, podId),
              eq(coursePodMembers.userId, memberUserId)
            )
          )
          .returning({ userId: coursePodMembers.userId });

        if (deleted.length === 0) {
          throw new NotFoundException('Member not found in this Course Pod.');
        }

        return this.loadPodDetail(tx, user.id, podId);
      } catch (err) {
        if (
          err instanceof BadRequestException ||
          err instanceof ConflictException ||
          err instanceof ForbiddenException ||
          err instanceof NotFoundException
        ) {
          throw err;
        }
        mapPgPodError(err);
      }
    });
  }

  private async selectPodsWithCourse(
    tx: UserScopedDatabase,
    conditions: Parameters<typeof and>,
    limit: number
  ): Promise<RawPodWithCourseRow[]> {
    return tx
      .select({
        id: coursePods.id,
        courseOfferingId: coursePods.courseOfferingId,
        name: coursePods.name,
        agenda: coursePods.agenda,
        checkInSlot: coursePods.checkInSlot,
        joinPolicy: coursePods.joinPolicy,
        maxMembers: coursePods.maxMembers,
        createdBy: coursePods.createdBy,
        status: coursePods.status,
        lastActivityAt: coursePods.lastActivityAt,
        createdAt: coursePods.createdAt,
        courseCode: courseOfferings.courseCode,
        courseTitle: courseOfferings.title,
        academicLevel: courseOfferings.academicLevel,
        semester: courseOfferings.semester
      })
      .from(coursePods)
      .innerJoin(courseOfferings, eq(coursePods.courseOfferingId, courseOfferings.id))
      .where(and(...conditions))
      .orderBy(desc(coursePods.lastActivityAt), desc(coursePods.createdAt))
      .limit(limit);
  }

  private async selectSinglePodWithCourse(
    tx: UserScopedDatabase,
    podId: string
  ): Promise<RawPodWithCourseRow | null> {
    const rows = await this.selectPodsWithCourse(tx, [eq(coursePods.id, podId)], 1);
    return rows[0] ?? null;
  }

  private filterBySearch(
    pods: RawPodWithCourseRow[],
    searchLower: string
  ): RawPodWithCourseRow[] {
    if (!searchLower) return pods;
    return pods.filter((pod) =>
      `${pod.courseCode} ${pod.courseTitle} ${pod.name} ${pod.agenda ?? ''} ${pod.checkInSlot}`
        .toLowerCase()
        .includes(searchLower)
    );
  }

  private async assertNoOtherActivePodForCourse(
    tx: UserScopedDatabase,
    userId: string,
    courseOfferingId: string,
    excludePodId?: string
  ): Promise<void> {
    const activePods = await tx
      .select({ podId: coursePods.id })
      .from(coursePodMembers)
      .innerJoin(coursePods, eq(coursePodMembers.podId, coursePods.id))
      .where(
        and(
          eq(coursePodMembers.userId, userId),
          eq(coursePods.courseOfferingId, courseOfferingId),
          eq(coursePods.status, 'active')
        )
      )
      .limit(2);

    const conflict = activePods.find((row) => row.podId !== excludePodId);
    if (conflict) {
      throw new ConflictException(
        'You are already a member of an active Course Pod for this course.'
      );
    }
  }

  private async loadMemberCounts(
    tx: UserScopedDatabase,
    podIds: string[]
  ): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (podIds.length === 0) return counts;

    const idParams = sql.join(
      podIds.map((id) => sql`${id}::uuid`),
      sql`, `
    );
    const result = await tx.execute(
      sql`select pod_id, member_count from public.get_course_pod_member_counts(ARRAY[${idParams}]::uuid[])`
    );

    for (const row of extractRows<PodCountRow>(result)) {
      counts.set(row.pod_id, Number(row.member_count) || 0);
    }
    return counts;
  }

  private async loadCreators(
    tx: UserScopedDatabase,
    podIds: string[]
  ): Promise<Map<string, PodCreatorSummary>> {
    const creators = new Map<string, PodCreatorSummary>();
    if (podIds.length === 0) return creators;

    const idParams = sql.join(
      podIds.map((id) => sql`${id}::uuid`),
      sql`, `
    );
    const result = await tx.execute(
      sql`select pod_id, creator_id, full_name, first_name, study_tier from public.get_course_pod_creators(ARRAY[${idParams}]::uuid[])`
    );

    for (const row of extractRows<PodCreatorRow>(result)) {
      creators.set(row.pod_id, {
        id: row.creator_id,
        fullName: row.full_name,
        firstName: row.first_name ?? null,
        studyTier: row.study_tier
      });
    }
    return creators;
  }

  private async loadMembersDirectory(
    tx: UserScopedDatabase,
    podId: string
  ): Promise<CoursePodMemberResponse[]> {
    const result = await tx.execute(
      sql`select user_id, full_name, first_name, study_tier, role, joined_at, is_creator from public.get_course_pod_members_directory(${podId}::uuid)`
    );

    return extractRows<PodMemberDirectoryRow>(result).map((row) => ({
      userId: row.user_id,
      fullName: row.full_name,
      firstName: row.first_name ?? null,
      studyTier: row.study_tier,
      role: row.role,
      joinedAt: toIsoString(row.joined_at),
      isCreator: Boolean(row.is_creator)
    }));
  }

  private async loadLatestMessagesForPods(
    tx: UserScopedDatabase,
    userId: string,
    podIds: string[]
  ): Promise<Map<string, PodLatestMessagePreview>> {
    const latestMap = new Map<string, PodLatestMessagePreview>();
    if (podIds.length === 0) return latestMap;

    const idParams = sql.join(
      podIds.map((id) => sql`${id}::uuid`),
      sql`, `
    );

    let rows: PodLatestMessageRow[] = [];
    try {
      const result = await tx.execute(sql`
        select distinct on (ct.pod_id)
          ct.pod_id,
          cm.id as message_id,
          cm.sender_id,
          cm.kind,
          cm.body,
          cm.voice_duration_sec,
          cm.deleted_at,
          cm.created_at
        from public.chat_threads ct
        inner join public.chat_messages cm on cm.thread_id = ct.id
        where ct.kind = 'pod'
          and ct.pod_id = ANY(ARRAY[${idParams}]::uuid[])
        order by ct.pod_id, cm.created_at desc, cm.id desc
      `);
      rows = extractRows<PodLatestMessageRow>(result);
    } catch {
      return latestMap;
    }

    if (rows.length === 0) return latestMap;

    const formatDuration = (sec: number | null): string => {
      if (!sec || sec <= 0) return '0:01';
      const mins = Math.floor(sec / 60);
      const rem = sec % 60;
      return `${mins}:${String(rem).padStart(2, '0')}`;
    };

    const nameLookupByPod = new Map<string, Map<string, string>>();
    const podsNeedingNames = Array.from(
      new Set(
        rows
          .filter((r) => r.sender_id && r.sender_id.toLowerCase() !== userId.toLowerCase())
          .map((r) => r.pod_id)
      )
    );

    await Promise.all(
      podsNeedingNames.map(async (pId) => {
        try {
          const members = await this.loadMembersDirectory(tx, pId);
          const map = new Map<string, string>();
          for (const m of members) {
            const first = (m.firstName ?? m.fullName.split(/\s+/)[0] ?? 'Member').trim();
            map.set(m.userId.toLowerCase(), first || 'Member');
          }
          nameLookupByPod.set(pId, map);
        } catch {
          // Fallback to generic 'Member' if directory lookup fails
        }
      })
    );

    for (const row of rows) {
      if (!row.pod_id || !row.message_id) continue;
      const isMine =
        typeof row.sender_id === 'string' &&
        row.sender_id.toLowerCase() === userId.toLowerCase();
      const isDeleted = row.deleted_at !== null && row.deleted_at !== undefined;
      const senderFirstName = isMine
        ? 'You'
        : (nameLookupByPod.get(row.pod_id)?.get(row.sender_id.toLowerCase()) ?? 'Member');

      let bodyPreview = '';
      if (isDeleted) {
        bodyPreview = 'Message deleted';
      } else if (row.kind === 'voice_note') {
        const dur = formatDuration(row.voice_duration_sec);
        const text = (row.body ?? '').trim();
        bodyPreview = text ? `Voice note (${dur}) · ${text.slice(0, 80)}` : `Voice note (${dur})`;
      } else if (row.kind === 'image') {
        const text = (row.body ?? '').trim();
        bodyPreview = text ? `Photo · ${text.slice(0, 80)}` : 'Photo attachment';
      } else {
        bodyPreview = (row.body ?? '').trim().slice(0, 100);
      }

      latestMap.set(row.pod_id, {
        id: row.message_id,
        kind: row.kind,
        bodyPreview: bodyPreview || 'Message',
        senderFirstName,
        isMine,
        isDeleted,
        createdAt: toIsoString(row.created_at)
      });
    }

    return latestMap;
  }

  private async hydratePodSummaries(
    tx: UserScopedDatabase,
    userId: string,
    pods: RawPodWithCourseRow[],
    roleByPodId: Map<string, PodMemberRole>,
    includeLatestMessages = false
  ): Promise<CoursePodSummaryResponse[]> {
    if (pods.length === 0) return [];

    const podIds = pods.map((p) => p.id);
    const [countMap, creatorMap, latestMessageMap] = await Promise.all([
      this.loadMemberCounts(tx, podIds),
      this.loadCreators(tx, podIds),
      includeLatestMessages
        ? this.loadLatestMessagesForPods(tx, userId, podIds)
        : Promise.resolve(new Map<string, PodLatestMessagePreview>())
    ]);

    return pods.map((pod) => {
      const memberCount = countMap.get(pod.id) ?? 0;
      const myRole = roleByPodId.get(pod.id) ?? null;
      const creator = creatorMap.get(pod.id) ?? {
        id: pod.createdBy,
        fullName: 'Student',
        firstName: 'Student',
        studyTier: 'New' as const
      };

      return {
        id: pod.id,
        name: pod.name,
        description: pod.agenda ?? null,
        checkInSlot: pod.checkInSlot,
        joinPolicy: pod.joinPolicy,
        maxMembers: pod.maxMembers,
        memberCount,
        isFull: memberCount >= pod.maxMembers,
        status: pod.status,
        course: {
          courseOfferingId: pod.courseOfferingId,
          courseCode: pod.courseCode,
          title: pod.courseTitle,
          academicLevel: pod.academicLevel,
          semester: pod.semester
        },
        creator,
        isCreator: pod.createdBy === userId,
        isMember: myRole !== null,
        myRole,
        ...(includeLatestMessages ? { latestMessage: latestMessageMap.get(pod.id) ?? null } : {}),
        lastActivityAt: toIsoString(pod.lastActivityAt),
        createdAt: toIsoString(pod.createdAt)
      };
    });
  }

  private async loadPodDetail(
    tx: UserScopedDatabase,
    userId: string,
    podId: string
  ): Promise<CoursePodDetailResponse> {
    const pod = await this.selectSinglePodWithCourse(tx, podId);
    if (!pod) {
      throw new NotFoundException('Course Pod not found.');
    }

    const [membershipRows, enrollmentRows] = await Promise.all([
      tx
        .select({ role: coursePodMembers.role })
        .from(coursePodMembers)
        .where(and(eq(coursePodMembers.podId, podId), eq(coursePodMembers.userId, userId)))
        .limit(1),
      tx
        .select({ courseOfferingId: studentCourses.courseOfferingId })
        .from(studentCourses)
        .where(
          and(
            eq(studentCourses.userId, userId),
            eq(studentCourses.courseOfferingId, pod.courseOfferingId)
          )
        )
        .limit(1)
    ]);

    const myRole = membershipRows[0]?.role ?? null;
    const isCreator = pod.createdBy === userId;
    const isEnrolled = enrollmentRows.length > 0;

    if (!myRole && !isCreator && !(pod.status === 'active' && isEnrolled)) {
      throw new ForbiddenException(
        'You must be enrolled in this course to view this Course Pod.'
      );
    }

    const [creatorMap, members] = await Promise.all([
      this.loadCreators(tx, [podId]),
      this.loadMembersDirectory(tx, podId)
    ]);

    const creator = creatorMap.get(podId) ?? {
      id: pod.createdBy,
      fullName: 'Student',
      firstName: 'Student',
      studyTier: 'New' as const
    };
    const memberCount = members.length;

    return {
      id: pod.id,
      name: pod.name,
      description: pod.agenda ?? null,
      checkInSlot: pod.checkInSlot,
      joinPolicy: pod.joinPolicy,
      maxMembers: pod.maxMembers,
      memberCount,
      isFull: memberCount >= pod.maxMembers,
      status: pod.status,
      course: {
        courseOfferingId: pod.courseOfferingId,
        courseCode: pod.courseCode,
        title: pod.courseTitle,
        academicLevel: pod.academicLevel,
        semester: pod.semester
      },
      creator,
      isCreator,
      isMember: myRole !== null,
      myRole,
      lastActivityAt: toIsoString(pod.lastActivityAt),
      createdAt: toIsoString(pod.createdAt),
      members
    };
  }
}

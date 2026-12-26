import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { and, desc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import { DatabaseService, type UserScopedDatabase } from '../../database/database.service';
import {
  canonicalCourses,
  chatThreads,
  courseOfferings,
  partnerMatchRequests,
  profiles,
  programmes,
  studentCourses,
  userBlocks
} from '../../database/schema';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ONBOARDING_TOTAL_STEPS } from '../profile/profile.types';
import {
  rankPartnerCandidates,
  type CallerMatchingProfile,
  type RawCandidateRow
} from './matching-scoring';
import {
  MIN_PROGRAMME_COHORT_SIZE,
  type AcceptPartnerRequestResponse,
  type BlockedUserItem,
  type CreatePartnerRequestInput,
  type ListSuggestionsQuery,
  type MatchingPreferencesResponse,
  type PartnerLatestMessagePreview,
  type PartnerPersonSummary,
  type PartnerRequestItem,
  type PartnerRequestsOverviewResponse,
  type PartnerSuggestionsResponse,
  type UpdateMatchingPreferencesInput
} from './matching.types';

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string');
  }
  if (typeof value === 'string' && value.startsWith('{') && value.endsWith('}')) {
    const inner = value.slice(1, -1).trim();
    if (!inner) return [];
    return inner
      .split(',')
      .map((part) => part.replace(/^"|"$/g, '').trim())
      .filter(Boolean);
  }
  return [];
}

function getPgErrorInfo(err: unknown): { code?: string; message: string } {
  const e = err as { code?: string; message?: string; cause?: { code?: string; message?: string } };
  return {
    code: e?.code ?? e?.cause?.code,
    message: e?.cause?.message ?? e?.message ?? ''
  };
}

function fallbackPerson(userId: string): PartnerPersonSummary {
  return {
    userId,
    displayName: 'Student',
    firstName: 'Student',
    initials: 'ST',
    institutionShortName: null,
    departmentName: null,
    programmeType: null,
    academicLevel: null,
    studyStyle: null,
    preferredSlot: null,
    studyTier: 'New',
    contactHandle: null
  };
}

@Injectable()
export class MatchingService {
  constructor(private readonly databaseService: DatabaseService) {}

  async getPreferences(user: AuthenticatedUser): Promise<MatchingPreferencesResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const [row] = await tx
        .select({
          optInMatching: profiles.optInMatching,
          studyStyle: profiles.studyStyle,
          preferredSlot: profiles.preferredSlot,
          matchingCrossInstitution: profiles.matchingCrossInstitution,
          matchingPreferredCourses: profiles.matchingPreferredCourses,
          contactHandle: profiles.contactHandle,
          onboardingCompletedSteps: profiles.onboardingCompletedSteps
        })
        .from(profiles)
        .where(eq(profiles.id, user.id))
        .limit(1);

      if (!row) {
        throw new NotFoundException('Profile not found.');
      }

      return {
        optInMatching: row.optInMatching,
        studyStyle: row.studyStyle ?? 'mixed',
        preferredSlot: row.preferredSlot ?? 'Weekday Evenings',
        matchingCrossInstitution: row.matchingCrossInstitution ?? true,
        matchingPreferredCourses: toStringArray(row.matchingPreferredCourses),
        contactHandle: row.contactHandle ?? null,
        onboardingComplete: row.onboardingCompletedSteps >= ONBOARDING_TOTAL_STEPS
      };
    });
  }

  async updatePreferences(
    user: AuthenticatedUser,
    input: UpdateMatchingPreferencesInput
  ): Promise<MatchingPreferencesResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const updatePayload: Partial<typeof profiles.$inferInsert> = {
        updatedAt: new Date()
      };

      if (input.optInMatching !== undefined) {
        updatePayload.optInMatching = input.optInMatching;
      }
      if (input.studyStyle !== undefined) {
        updatePayload.studyStyle = input.studyStyle;
      }
      if (input.preferredSlot !== undefined) {
        updatePayload.preferredSlot = input.preferredSlot;
      }
      if (input.matchingCrossInstitution !== undefined) {
        updatePayload.matchingCrossInstitution = input.matchingCrossInstitution;
      }
      if (input.matchingPreferredCourses !== undefined) {
        updatePayload.matchingPreferredCourses = Array.from(
          new Set(input.matchingPreferredCourses.map((c) => c.trim().toUpperCase()).filter(Boolean))
        ).slice(0, 10);
      }
      if (input.contactHandle !== undefined) {
        const trimmed = input.contactHandle?.trim() ?? '';
        updatePayload.contactHandle = trimmed ? trimmed : null;
      }

      const updated = await tx
        .update(profiles)
        .set(updatePayload)
        .where(eq(profiles.id, user.id))
        .returning({
          optInMatching: profiles.optInMatching,
          studyStyle: profiles.studyStyle,
          preferredSlot: profiles.preferredSlot,
          matchingCrossInstitution: profiles.matchingCrossInstitution,
          matchingPreferredCourses: profiles.matchingPreferredCourses,
          contactHandle: profiles.contactHandle,
          onboardingCompletedSteps: profiles.onboardingCompletedSteps
        });

      const row = updated[0];
      if (!row) {
        throw new NotFoundException('Profile not found.');
      }

      return {
        optInMatching: row.optInMatching,
        studyStyle: row.studyStyle ?? 'mixed',
        preferredSlot: row.preferredSlot ?? 'Weekday Evenings',
        matchingCrossInstitution: row.matchingCrossInstitution ?? true,
        matchingPreferredCourses: toStringArray(row.matchingPreferredCourses),
        contactHandle: row.contactHandle ?? null,
        onboardingComplete: row.onboardingCompletedSteps >= ONBOARDING_TOTAL_STEPS
      };
    });
  }

  async getSuggestions(
    user: AuthenticatedUser,
    query: ListSuggestionsQuery
  ): Promise<PartnerSuggestionsResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const [me] = await tx
        .select({
          id: profiles.id,
          institutionId: profiles.institutionId,
          departmentId: profiles.departmentId,
          programmeId: profiles.programmeId,
          academicLevel: profiles.academicLevel,
          activeSemester: profiles.activeSemester,
          studyStyle: profiles.studyStyle,
          preferredSlot: profiles.preferredSlot,
          optInMatching: profiles.optInMatching,
          studyTier: profiles.studyTier,
          matchingCrossInstitution: profiles.matchingCrossInstitution,
          matchingPreferredCourses: profiles.matchingPreferredCourses,
          onboardingCompletedSteps: profiles.onboardingCompletedSteps,
          programmeType: programmes.programmeType
        })
        .from(profiles)
        .leftJoin(programmes, eq(profiles.programmeId, programmes.id))
        .where(eq(profiles.id, user.id))
        .limit(1);

      if (!me) {
        throw new NotFoundException('Profile not found.');
      }

      const cohortRes = await tx.execute(
        sql`select public.get_my_programme_matching_cohort_count() as cohort_count`
      );
      const programmeCohortCount = Number(
        (cohortRes.rows[0] as { cohort_count?: number } | undefined)?.cohort_count ?? 0
      );
      const programmePoolReady = programmeCohortCount >= MIN_PROGRAMME_COHORT_SIZE;

      const onboardingComplete = me.onboardingCompletedSteps >= ONBOARDING_TOTAL_STEPS;
      if (!onboardingComplete || !me.optInMatching) {
        return {
          matchingEnabled: me.optInMatching,
          onboardingComplete,
          programmePoolReady,
          programmeCohortCount,
          minProgrammeCohortSize: MIN_PROGRAMME_COHORT_SIZE,
          scope: query.scope,
          totalCandidates: 0,
          hasMore: false,
          items: []
        };
      }

      // Lazily expire any overdue pending requests involving caller so expired peers reappear
      await this.expireOverdueRequestsForUser(tx, user.id);

      const enrolledRows = await tx
        .select({ code: canonicalCourses.code })
        .from(studentCourses)
        .innerJoin(courseOfferings, eq(studentCourses.courseOfferingId, courseOfferings.id))
        .innerJoin(canonicalCourses, eq(courseOfferings.canonicalCourseId, canonicalCourses.id))
        .where(eq(studentCourses.userId, user.id));

      const callerProfile: CallerMatchingProfile = {
        userId: me.id,
        institutionId: me.institutionId,
        departmentId: me.departmentId,
        programmeId: me.programmeId,
        programmeType: me.programmeType ?? null,
        academicLevel: me.academicLevel,
        activeSemester: me.activeSemester,
        studyStyle: me.studyStyle,
        preferredSlot: me.preferredSlot,
        studyTier: me.studyTier,
        matchingCrossInstitution: me.matchingCrossInstitution ?? true,
        matchingPreferredCourses: toStringArray(me.matchingPreferredCourses),
        enrolledCanonicalCodes: enrolledRows.map((r) => r.code)
      };

      const candidateResult = await tx.execute(
        sql`select * from public.get_partner_matching_candidates()`
      );

      const rawCandidates: RawCandidateRow[] = (
        candidateResult.rows as Array<Record<string, unknown>>
      ).map((r) => ({
        userId: String(r.user_id),
        firstName: String(r.first_name ?? 'Student'),
        displayAlias: String(r.display_alias ?? r.first_name ?? 'Student'),
        initials: String(r.initials ?? 'ST'),
        institutionId: r.institution_id ? String(r.institution_id) : null,
        institutionName: r.institution_name ? String(r.institution_name) : null,
        institutionShortName: r.institution_short_name ? String(r.institution_short_name) : null,
        departmentId: r.department_id ? String(r.department_id) : null,
        departmentName: r.department_name ? String(r.department_name) : null,
        programmeId: r.programme_id ? String(r.programme_id) : null,
        programmeName: r.programme_name ? String(r.programme_name) : null,
        programmeType: (r.programme_type as 'full_time' | 'part_time' | null) ?? null,
        academicLevel: r.academic_level ? String(r.academic_level) : null,
        activeSemester: (r.active_semester as 'first' | 'second' | null) ?? null,
        studyStyle: (r.study_style as 'quiet' | 'discussion' | 'mixed' | null) ?? null,
        preferredSlot: r.preferred_slot ? String(r.preferred_slot) : null,
        studyTier: (r.study_tier as 'New' | 'Bronze' | 'Silver' | 'Gold') ?? 'New',
        matchingCrossInstitution: r.matching_cross_institution !== false,
        matchingPreferredCourses: toStringArray(r.matching_preferred_courses),
        enrolledCanonicalCodes: toStringArray(r.enrolled_canonical_codes)
      }));

      const ranked = rankPartnerCandidates(callerProfile, rawCandidates, {
        scope: query.scope,
        programmePoolReady,
        courseCode: query.courseCode,
        studyStyle: query.studyStyle
      });

      const pageItems = ranked
        .slice(query.offset, query.offset + query.limit)
        .map((entry) => entry.suggestion);

      return {
        matchingEnabled: true,
        onboardingComplete: true,
        programmePoolReady,
        programmeCohortCount,
        minProgrammeCohortSize: MIN_PROGRAMME_COHORT_SIZE,
        scope: query.scope,
        totalCandidates: ranked.length,
        hasMore: query.offset + pageItems.length < ranked.length,
        items: pageItems
      };
    });
  }

  async listRequests(user: AuthenticatedUser): Promise<PartnerRequestsOverviewResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      await this.expireOverdueRequestsForUser(tx, user.id);

      const rows = await tx
        .select({
          id: partnerMatchRequests.id,
          requesterId: partnerMatchRequests.requesterId,
          recipientId: partnerMatchRequests.recipientId,
          courseOfferingId: partnerMatchRequests.courseOfferingId,
          introNote: partnerMatchRequests.introNote,
          status: partnerMatchRequests.status,
          expiresAt: partnerMatchRequests.expiresAt,
          respondedAt: partnerMatchRequests.respondedAt,
          createdAt: partnerMatchRequests.createdAt,
          updatedAt: partnerMatchRequests.updatedAt,
          courseCode: courseOfferings.courseCode,
          threadId: chatThreads.id
        })
        .from(partnerMatchRequests)
        .leftJoin(courseOfferings, eq(partnerMatchRequests.courseOfferingId, courseOfferings.id))
        .leftJoin(
          chatThreads,
          and(
            eq(chatThreads.matchRequestId, partnerMatchRequests.id),
            eq(chatThreads.kind, 'partner_dm')
          )
        )
        .where(
          or(
            eq(partnerMatchRequests.requesterId, user.id),
            eq(partnerMatchRequests.recipientId, user.id)
          )
        )
        .orderBy(desc(partnerMatchRequests.updatedAt), desc(partnerMatchRequests.createdAt))
        .limit(120);

      const otherUserIds = Array.from(
        new Set(rows.map((r) => (r.requesterId === user.id ? r.recipientId : r.requesterId)))
      );
      const directory = await this.loadDirectoryProfiles(tx, otherUserIds);

      const acceptedThreadIds = rows
        .filter((r) => r.status === 'accepted' && r.threadId)
        .map((r) => r.threadId!);
      const latestByThread = await this.loadLatestMessagePreviews(
        tx,
        user.id,
        acceptedThreadIds,
        directory
      );

      const incoming: PartnerRequestItem[] = [];
      const outgoing: PartnerRequestItem[] = [];
      const partners: PartnerRequestItem[] = [];
      const history: PartnerRequestItem[] = [];

      for (const row of rows) {
        const direction: 'incoming' | 'outgoing' =
          row.requesterId === user.id ? 'outgoing' : 'incoming';
        const partnerUserId = direction === 'outgoing' ? row.recipientId : row.requesterId;
        const threadId = row.status === 'accepted' ? (row.threadId ?? null) : null;

        const item: PartnerRequestItem = {
          id: row.id,
          direction,
          status: row.status,
          introNote: row.introNote ?? null,
          courseOfferingId: row.courseOfferingId ?? null,
          courseCode: row.courseCode ?? null,
          threadId,
          expiresAt: toIso(row.expiresAt),
          respondedAt: row.respondedAt ? toIso(row.respondedAt) : null,
          createdAt: toIso(row.createdAt),
          updatedAt: toIso(row.updatedAt),
          partner: directory.get(partnerUserId) ?? fallbackPerson(partnerUserId),
          ...(threadId ? { latestMessage: latestByThread.get(threadId) ?? null } : {})
        };

        if (row.status === 'pending') {
          if (direction === 'incoming') incoming.push(item);
          else outgoing.push(item);
        } else if (row.status === 'accepted') {
          partners.push(item);
        } else {
          history.push(item);
        }
      }

      return { incoming, outgoing, partners, history };
    });
  }

  async createRequest(
    user: AuthenticatedUser,
    input: CreatePartnerRequestInput
  ): Promise<PartnerRequestItem> {
    if (input.recipientId === user.id) {
      throw new BadRequestException('You cannot send a study partner request to yourself.');
    }

    return this.databaseService.withUserContext(user, async (tx) => {
      // 1. Verify caller has completed onboarding and opted into matching
      const [me] = await tx
        .select({
          optInMatching: profiles.optInMatching,
          onboardingCompletedSteps: profiles.onboardingCompletedSteps
        })
        .from(profiles)
        .where(eq(profiles.id, user.id))
        .limit(1);

      if (!me || me.onboardingCompletedSteps < ONBOARDING_TOTAL_STEPS) {
        throw new BadRequestException(
          'Complete your academic onboarding before sending study partner requests.'
        );
      }
      if (!me.optInMatching) {
        throw new BadRequestException(
          'Enable partner matching in your preferences before sending study partner requests.'
        );
      }

      // 2. Validate recipient eligibility (exists, onboarded, opted-in, not blocked)
      const targetRes = await tx.execute(
        sql`select * from public.validate_partner_request_target(${input.recipientId}::uuid)`
      );
      const target = (targetRes.rows[0] ?? null) as
        | {
            target_exists?: boolean;
            is_onboarded?: boolean;
            is_opted_in?: boolean;
            is_blocked?: boolean;
          }
        | null;

      if (!target?.target_exists) {
        throw new NotFoundException('Target student account was not found.');
      }
      if (target.is_blocked) {
        throw new ForbiddenException('You cannot send a partner request to this student.');
      }
      if (!target.is_onboarded || !target.is_opted_in) {
        throw new BadRequestException(
          'This student is not currently available for 1-to-1 partner matching.'
        );
      }

      // 3. Validate optional courseOfferingId exists in caller's enrollments
      let courseCode: string | null = null;
      if (input.courseOfferingId) {
        const [enrolled] = await tx
          .select({ courseCode: courseOfferings.courseCode })
          .from(studentCourses)
          .innerJoin(courseOfferings, eq(studentCourses.courseOfferingId, courseOfferings.id))
          .where(
            and(
              eq(studentCourses.userId, user.id),
              eq(studentCourses.courseOfferingId, input.courseOfferingId)
            )
          )
          .limit(1);

        if (!enrolled) {
          throw new BadRequestException(
            'Selected course offering must belong to your enrolled courses.'
          );
        }
        courseCode = enrolled.courseCode;
      }

      // 4. Lazily expire any overdue pending request between these two users
      await this.expireOverdueRequestsForUser(tx, user.id);

      // 5. Check for existing active pending / accepted / reciprocal request
      const existingActive = await tx
        .select({
          id: partnerMatchRequests.id,
          requesterId: partnerMatchRequests.requesterId,
          recipientId: partnerMatchRequests.recipientId,
          status: partnerMatchRequests.status
        })
        .from(partnerMatchRequests)
        .where(
          and(
            inArray(partnerMatchRequests.status, ['pending', 'accepted']),
            or(
              and(
                eq(partnerMatchRequests.requesterId, user.id),
                eq(partnerMatchRequests.recipientId, input.recipientId)
              ),
              and(
                eq(partnerMatchRequests.requesterId, input.recipientId),
                eq(partnerMatchRequests.recipientId, user.id)
              )
            )
          )
        )
        .limit(1);

      const conflictRow = existingActive[0];
      if (conflictRow) {
        if (conflictRow.status === 'accepted') {
          throw new ConflictException('You are already connected with this study partner.');
        }
        if (conflictRow.requesterId === input.recipientId) {
          throw new ConflictException(
            'This student has already sent you a pending study partner request. Accept their incoming request instead.'
          );
        }
        throw new ConflictException(
          'You already have a pending study partner request with this student.'
        );
      }

      // 6. Insert pending partner request (column-scoped RLS grant + unique active-pair index)
      const introNote = input.introNote?.trim() ? input.introNote.trim() : null;
      let created:
        | {
            id: string;
            status: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired' | 'unmatched';
            introNote: string | null;
            courseOfferingId: string | null;
            expiresAt: Date;
            respondedAt: Date | null;
            createdAt: Date;
            updatedAt: Date;
          }
        | undefined;

      try {
        // IMPORTANT: Use explicit 4-column INSERT matching the column-scoped least-privilege grant
        // `grant insert (requester_id, recipient_id, course_offering_id, intro_note) on public.partner_match_requests to authenticated`.
        // Drizzle's `.insert(...).values(...)` emits `default` for ungranted columns (id, status, expires_at,
        // responded_at, created_at, updated_at), which PostgreSQL rejects with 42501 permission denied.
        const insertedRes = await tx.execute(
          sql`insert into public.partner_match_requests (
                requester_id,
                recipient_id,
                course_offering_id,
                intro_note
              )
              values (
                ${user.id}::uuid,
                ${input.recipientId}::uuid,
                ${input.courseOfferingId ?? null}::uuid,
                ${introNote}
              )
              returning
                id,
                status,
                intro_note,
                course_offering_id,
                expires_at,
                responded_at,
                created_at,
                updated_at`
        );
        const row = insertedRes.rows[0] as Record<string, unknown> | undefined;
        if (row?.id) {
          created = {
            id: String(row.id),
            status: String(row.status) as
              | 'pending'
              | 'accepted'
              | 'declined'
              | 'cancelled'
              | 'expired'
              | 'unmatched',
            introNote: row.intro_note ? String(row.intro_note) : null,
            courseOfferingId: row.course_offering_id ? String(row.course_offering_id) : null,
            expiresAt:
              row.expires_at instanceof Date ? row.expires_at : new Date(String(row.expires_at)),
            respondedAt: row.responded_at
              ? row.responded_at instanceof Date
                ? row.responded_at
                : new Date(String(row.responded_at))
              : null,
            createdAt:
              row.created_at instanceof Date ? row.created_at : new Date(String(row.created_at)),
            updatedAt:
              row.updated_at instanceof Date ? row.updated_at : new Date(String(row.updated_at))
          };
        }
      } catch (err) {
        const pg = getPgErrorInfo(err);
        if (pg.code === '23505') {
          throw new ConflictException(
            'An active or pending partner request already exists between you and this student.'
          );
        }
        if (pg.code === '42501') {
          throw new ForbiddenException('You are not permitted to send a request to this student.');
        }
        throw err;
      }

      if (!created) {
        throw new ConflictException('Unable to create partner request.');
      }

      const directory = await this.loadDirectoryProfiles(tx, [input.recipientId]);
      return {
        id: created.id,
        direction: 'outgoing',
        status: created.status,
        introNote: created.introNote ?? null,
        courseOfferingId: created.courseOfferingId ?? null,
        courseCode,
        threadId: null,
        expiresAt: toIso(created.expiresAt),
        respondedAt: created.respondedAt ? toIso(created.respondedAt) : null,
        createdAt: toIso(created.createdAt),
        updatedAt: toIso(created.updatedAt),
        partner: directory.get(input.recipientId) ?? fallbackPerson(input.recipientId)
      };
    });
  }

  async acceptRequest(
    user: AuthenticatedUser,
    requestId: string
  ): Promise<AcceptPartnerRequestResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      try {
        const res = await tx.execute(
          sql`select * from public.accept_partner_match_request(${requestId}::uuid)`
        );
        const row = res.rows[0] as { request_id?: string; thread_id?: string } | undefined;
        if (!row?.request_id || !row?.thread_id) {
          throw new NotFoundException('Partner request not found.');
        }
        return {
          requestId: String(row.request_id),
          status: 'accepted',
          threadId: String(row.thread_id)
        };
      } catch (err) {
        const pg = getPgErrorInfo(err);
        if (pg.message.includes('PARTNER_REQUEST_NOT_FOUND') || pg.code === 'P0002') {
          throw new NotFoundException('Partner request not found.');
        }
        if (pg.message.includes('PARTNER_USER_BLOCKED')) {
          throw new ForbiddenException('Cannot accept a request while a user block is active.');
        }
        if (pg.message.includes('PARTNER_REQUEST_FORBIDDEN') || pg.code === '42501') {
          throw new ForbiddenException('Only the request recipient can accept this request.');
        }
        if (pg.message.includes('PARTNER_REQUEST_EXPIRED') || pg.code === '22023') {
          throw new ConflictException('This partner request has expired.');
        }
        if (pg.message.includes('PARTNER_REQUEST_NOT_PENDING') || pg.code === '23505') {
          throw new ConflictException('This partner request is no longer pending.');
        }
        throw err;
      }
    });
  }

  async declineRequest(
    user: AuthenticatedUser,
    requestId: string
  ): Promise<{ requestId: string; status: 'declined' }> {
    return this.transitionRequestStatus(user, requestId, 'recipient', 'pending', 'declined');
  }

  async cancelRequest(
    user: AuthenticatedUser,
    requestId: string
  ): Promise<{ requestId: string; status: 'cancelled' }> {
    return this.transitionRequestStatus(user, requestId, 'requester', 'pending', 'cancelled');
  }

  async removePartner(
    user: AuthenticatedUser,
    requestId: string
  ): Promise<{ requestId: string; status: 'unmatched' }> {
    return this.transitionRequestStatus(user, requestId, 'either', 'accepted', 'unmatched');
  }

  async listBlocks(user: AuthenticatedUser): Promise<{ items: BlockedUserItem[] }> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const rows = await tx
        .select({
          blockedId: userBlocks.blockedId,
          createdAt: userBlocks.createdAt
        })
        .from(userBlocks)
        .where(eq(userBlocks.blockerId, user.id))
        .orderBy(desc(userBlocks.createdAt));

      const directory = await this.loadDirectoryProfiles(
        tx,
        rows.map((r) => r.blockedId)
      );

      return {
        items: rows.map((row) => {
          const person = directory.get(row.blockedId) ?? fallbackPerson(row.blockedId);
          return {
            blockedUserId: row.blockedId,
            displayName: person.displayName,
            initials: person.initials,
            institutionShortName: person.institutionShortName,
            academicLevel: person.academicLevel,
            blockedAt: toIso(row.createdAt)
          };
        })
      };
    });
  }

  async blockUser(
    user: AuthenticatedUser,
    blockedUserId: string
  ): Promise<{ blockedUserId: string; revokedRequests: number }> {
    if (blockedUserId === user.id) {
      throw new BadRequestException('You cannot block yourself.');
    }

    return this.databaseService.withUserContext(user, async (tx) => {
      try {
        const res = await tx.execute(
          sql`select * from public.block_partner_user(${blockedUserId}::uuid)`
        );
        const row = res.rows[0] as
          | { blocked_user_id?: string; revoked_requests?: number }
          | undefined;
        return {
          blockedUserId: String(row?.blocked_user_id ?? blockedUserId),
          revokedRequests: Number(row?.revoked_requests ?? 0)
        };
      } catch (err) {
        const pg = getPgErrorInfo(err);
        if (pg.message.includes('TARGET_USER_NOT_FOUND') || pg.code === 'P0002') {
          throw new NotFoundException('User not found.');
        }
        if (pg.code === '22023') {
          throw new BadRequestException('You cannot block yourself.');
        }
        throw err;
      }
    });
  }

  async unblockUser(
    user: AuthenticatedUser,
    blockedUserId: string
  ): Promise<{ blockedUserId: string; unblocked: boolean }> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const deleted = await tx
        .delete(userBlocks)
        .where(and(eq(userBlocks.blockerId, user.id), eq(userBlocks.blockedId, blockedUserId)))
        .returning({ blockedId: userBlocks.blockedId });

      if (deleted.length === 0) {
        throw new NotFoundException('Block entry not found.');
      }
      return { blockedUserId, unblocked: true };
    });
  }

  // --- Shared internal helpers ---

  private async transitionRequestStatus<TStatus extends 'declined' | 'cancelled' | 'unmatched'>(
    user: AuthenticatedUser,
    requestId: string,
    actorRole: 'requester' | 'recipient' | 'either',
    expectedStatus: 'pending' | 'accepted',
    nextStatus: TStatus
  ): Promise<{ requestId: string; status: TStatus }> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const [existing] = await tx
        .select({
          id: partnerMatchRequests.id,
          requesterId: partnerMatchRequests.requesterId,
          recipientId: partnerMatchRequests.recipientId,
          status: partnerMatchRequests.status
        })
        .from(partnerMatchRequests)
        .where(eq(partnerMatchRequests.id, requestId))
        .limit(1);

      if (!existing) {
        throw new NotFoundException('Partner request not found.');
      }

      const isRequester = existing.requesterId === user.id;
      const isRecipient = existing.recipientId === user.id;

      if (
        (actorRole === 'requester' && !isRequester) ||
        (actorRole === 'recipient' && !isRecipient) ||
        (actorRole === 'either' && !isRequester && !isRecipient)
      ) {
        throw new ForbiddenException('You are not authorized to update this partner request.');
      }

      if (existing.status !== expectedStatus) {
        throw new ConflictException(
          expectedStatus === 'pending'
            ? 'This partner request is no longer pending.'
            : 'This study partnership is no longer active.'
        );
      }

      const updated = await tx
        .update(partnerMatchRequests)
        .set({ status: nextStatus })
        .where(
          and(eq(partnerMatchRequests.id, requestId), eq(partnerMatchRequests.status, expectedStatus))
        )
        .returning({ id: partnerMatchRequests.id });

      if (updated.length === 0) {
        throw new ConflictException('Partner request state changed concurrently. Please refresh.');
      }

      return { requestId, status: nextStatus };
    });
  }

  private async expireOverdueRequestsForUser(
    tx: UserScopedDatabase,
    userId: string
  ): Promise<void> {
    await tx
      .update(partnerMatchRequests)
      .set({ status: 'expired' })
      .where(
        and(
          eq(partnerMatchRequests.status, 'pending'),
          lt(partnerMatchRequests.expiresAt, new Date()),
          or(
            eq(partnerMatchRequests.requesterId, userId),
            eq(partnerMatchRequests.recipientId, userId)
          )
        )
      );
  }

  async loadDirectoryProfiles(
    tx: UserScopedDatabase,
    userIds: string[]
  ): Promise<Map<string, PartnerPersonSummary>> {
    const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
    const map = new Map<string, PartnerPersonSummary>();
    if (uniqueIds.length === 0) return map;

    const arrayLiteral = `{${uniqueIds.join(',')}}`;
    const res = await tx.execute(
      sql`select * from public.get_partner_directory_profiles(${arrayLiteral}::uuid[])`
    );

    for (const r of res.rows as Array<Record<string, unknown>>) {
      const uid = String(r.user_id);
      map.set(uid, {
        userId: uid,
        displayName: String(r.display_name ?? 'Student'),
        firstName: String(r.first_name ?? 'Student'),
        initials: String(r.initials ?? 'ST'),
        institutionShortName: r.institution_short_name ? String(r.institution_short_name) : null,
        departmentName: r.department_name ? String(r.department_name) : null,
        programmeType: (r.programme_type as 'full_time' | 'part_time' | null) ?? null,
        academicLevel: r.academic_level ? String(r.academic_level) : null,
        studyStyle: (r.study_style as 'quiet' | 'discussion' | 'mixed' | null) ?? null,
        preferredSlot: r.preferred_slot ? String(r.preferred_slot) : null,
        studyTier: (r.study_tier as 'New' | 'Bronze' | 'Silver' | 'Gold') ?? 'New',
        contactHandle: r.contact_handle ? String(r.contact_handle) : null
      });
    }

    return map;
  }

  async loadLatestMessagePreviews(
    tx: UserScopedDatabase,
    currentUserId: string,
    threadIds: string[],
    directory: Map<string, PartnerPersonSummary>
  ): Promise<Map<string, PartnerLatestMessagePreview>> {
    const map = new Map<string, PartnerLatestMessagePreview>();
    const uniqueIds = Array.from(new Set(threadIds.filter(Boolean)));
    if (uniqueIds.length === 0) return map;

    const arrayLiteral = `{${uniqueIds.join(',')}}`;
    const res = await tx.execute(sql`
      select distinct on (cm.thread_id)
        cm.thread_id,
        cm.id,
        cm.sender_id,
        cm.body,
        cm.deleted_at,
        cm.created_at
      from public.chat_messages cm
      where cm.thread_id = any(${arrayLiteral}::uuid[])
      order by cm.thread_id, cm.created_at desc, cm.id desc
    `);

    for (const row of res.rows as Array<Record<string, unknown>>) {
      const threadId = String(row.thread_id);
      const senderId = String(row.sender_id);
      const isMine = senderId === currentUserId;
      const isDeleted = row.deleted_at !== null && row.deleted_at !== undefined;
      const rawBody = typeof row.body === 'string' ? row.body.trim() : '';
      const bodyPreview = isDeleted
        ? 'Message deleted'
        : rawBody.length > 90
          ? `${rawBody.slice(0, 89)}…`
          : rawBody || 'Message';

      map.set(threadId, {
        id: String(row.id),
        bodyPreview,
        senderFirstName: isMine ? 'You' : (directory.get(senderId)?.firstName ?? 'Partner'),
        isMine,
        isDeleted,
        createdAt: toIso(row.created_at as Date | string)
      });
    }

    return map;
  }
}

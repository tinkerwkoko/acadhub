import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray, lt, or } from 'drizzle-orm';
import { DatabaseService, type UserScopedDatabase } from '../../database/database.service';
import {
  chatMessages,
  chatThreads,
  courseOfferings,
  partnerMatchRequests,
  profiles
} from '../../database/schema';
import type { AuthenticatedUser } from '../auth/auth.types';
import { MatchingService } from './matching.service';
import type {
  EditPartnerDmMessageInput,
  ListPartnerDmMessagesQuery,
  PartnerDmMessageItem,
  PartnerDmMessageReplyPreview,
  PartnerDmMessagesPageResponse,
  PartnerDmThreadSummary,
  PartnerPersonSummary,
  SendPartnerDmMessageInput
} from './matching.types';

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function summarizeReplyBody(body: string | null, isDeleted: boolean): string {
  if (isDeleted) return 'This message was deleted.';
  const trimmed = (body ?? '').trim();
  if (!trimmed) return 'Message';
  return trimmed.length > 100 ? `${trimmed.slice(0, 99)}…` : trimmed;
}

interface VerifiedPartnerThreadAccess {
  threadId: string;
  matchRequestId: string;
  partnerUserId: string;
  partner: PartnerPersonSummary;
  myFirstName: string;
  myDisplayName: string;
  myInitials: string;
}

@Injectable()
export class PartnerDmService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly matchingService: MatchingService
  ) {}

  async listThreads(user: AuthenticatedUser): Promise<{ items: PartnerDmThreadSummary[] }> {
    return this.databaseService.withUserContext(user, async (tx) => {
      // RLS on chat_threads + partner_match_requests ensures ONLY accepted, unblocked
      // partner_dm threads belonging to user.id are returned.
      const rows = await tx
        .select({
          threadId: chatThreads.id,
          threadCreatedAt: chatThreads.createdAt,
          matchRequestId: partnerMatchRequests.id,
          requesterId: partnerMatchRequests.requesterId,
          recipientId: partnerMatchRequests.recipientId,
          respondedAt: partnerMatchRequests.respondedAt,
          courseCode: courseOfferings.courseCode
        })
        .from(chatThreads)
        .innerJoin(
          partnerMatchRequests,
          eq(chatThreads.matchRequestId, partnerMatchRequests.id)
        )
        .leftJoin(courseOfferings, eq(partnerMatchRequests.courseOfferingId, courseOfferings.id))
        .where(
          and(
            eq(chatThreads.kind, 'partner_dm'),
            eq(partnerMatchRequests.status, 'accepted'),
            or(
              eq(partnerMatchRequests.requesterId, user.id),
              eq(partnerMatchRequests.recipientId, user.id)
            )
          )
        )
        .orderBy(desc(chatThreads.createdAt))
        .limit(100);

      const partnerIds = rows.map((r) =>
        r.requesterId === user.id ? r.recipientId : r.requesterId
      );
      const directory = await this.matchingService.loadDirectoryProfiles(tx, partnerIds);
      const latestMap = await this.matchingService.loadLatestMessagePreviews(
        tx,
        user.id,
        rows.map((r) => r.threadId),
        directory
      );

      const items: PartnerDmThreadSummary[] = rows
        .map((row) => {
          const partnerUserId =
            row.requesterId === user.id ? row.recipientId : row.requesterId;
          const partner = directory.get(partnerUserId);
          if (!partner) return null;
          const latest = latestMap.get(row.threadId) ?? null;
          const lastActivityAt =
            latest?.createdAt ??
            (row.respondedAt ? toIso(row.respondedAt) : toIso(row.threadCreatedAt));

          return {
            threadId: row.threadId,
            matchRequestId: row.matchRequestId,
            courseCode: row.courseCode ?? null,
            partner,
            latestMessage: latest,
            lastActivityAt,
            createdAt: toIso(row.threadCreatedAt)
          };
        })
        .filter((item): item is PartnerDmThreadSummary => item !== null)
        .sort((a, b) => Date.parse(b.lastActivityAt) - Date.parse(a.lastActivityAt));

      return { items };
    });
  }

  async listMessages(
    user: AuthenticatedUser,
    threadId: string,
    query: ListPartnerDmMessagesQuery
  ): Promise<PartnerDmMessagesPageResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requireActivePartnerThread(tx, user.id, threadId);
      const limit = query.limit ?? 40;

      // Mode 1: Jump around a specific message (e.g. quoted reply navigation)
      if (query.aroundMessageId) {
        const [target] = await tx
          .select({ id: chatMessages.id, createdAt: chatMessages.createdAt })
          .from(chatMessages)
          .where(and(eq(chatMessages.threadId, threadId), eq(chatMessages.id, query.aroundMessageId)))
          .limit(1);

        if (!target) {
          throw new NotFoundException('Quoted message not found in this conversation.');
        }

        const half = Math.max(10, Math.floor(limit / 2));
        const olderRows = await tx
          .select()
          .from(chatMessages)
          .where(
            and(
              eq(chatMessages.threadId, threadId),
              or(
                lt(chatMessages.createdAt, target.createdAt),
                and(eq(chatMessages.createdAt, target.createdAt), lt(chatMessages.id, target.id))
              )
            )
          )
          .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
          .limit(half + 1);

        const newerRows = await tx
          .select()
          .from(chatMessages)
          .where(
            and(
              eq(chatMessages.threadId, threadId),
              or(
                gt(chatMessages.createdAt, target.createdAt),
                and(eq(chatMessages.createdAt, target.createdAt), gt(chatMessages.id, target.id))
              )
            )
          )
          .orderBy(asc(chatMessages.createdAt), asc(chatMessages.id))
          .limit(half + 1);

        const [anchorRow] = await tx
          .select()
          .from(chatMessages)
          .where(eq(chatMessages.id, target.id))
          .limit(1);

        const hasMoreOlder = olderRows.length > half;
        const hasMoreNewer = newerRows.length > half;
        const combined = [
          ...olderRows.slice(0, half).reverse(),
          ...(anchorRow ? [anchorRow] : []),
          ...newerRows.slice(0, half)
        ];

        const items = await this.hydrateMessages(tx, access, user.id, combined);
        const oldest = items[0];
        return {
          threadId,
          matchRequestId: access.matchRequestId,
          partner: access.partner,
          items,
          hasMoreOlder,
          hasMoreNewer,
          nextBeforeCursor:
            hasMoreOlder && oldest ? { createdAt: oldest.createdAt, id: oldest.id } : null
        };
      }

      // Mode 2: Incremental forward poll (`afterCreatedAt`)
      if (query.afterCreatedAt) {
        const afterDate = new Date(query.afterCreatedAt);
        const afterCondition = query.afterId
          ? or(
              gt(chatMessages.createdAt, afterDate),
              and(eq(chatMessages.createdAt, afterDate), gt(chatMessages.id, query.afterId))
            )
          : gt(chatMessages.createdAt, afterDate);

        const rows = await tx
          .select()
          .from(chatMessages)
          .where(and(eq(chatMessages.threadId, threadId), afterCondition))
          .orderBy(asc(chatMessages.createdAt), asc(chatMessages.id))
          .limit(limit);

        const items = await this.hydrateMessages(tx, access, user.id, rows);
        return {
          threadId,
          matchRequestId: access.matchRequestId,
          partner: access.partner,
          items,
          hasMoreOlder: false,
          hasMoreNewer: false,
          nextBeforeCursor: null
        };
      }

      // Mode 3: Latest window or paginate older (`beforeCreatedAt`)
      const conditions = [eq(chatMessages.threadId, threadId)];
      if (query.beforeCreatedAt) {
        const beforeDate = new Date(query.beforeCreatedAt);
        conditions.push(
          query.beforeId
            ? or(
                lt(chatMessages.createdAt, beforeDate),
                and(eq(chatMessages.createdAt, beforeDate), lt(chatMessages.id, query.beforeId))
              )!
            : lt(chatMessages.createdAt, beforeDate)
        );
      }

      const descRows = await tx
        .select()
        .from(chatMessages)
        .where(and(...conditions))
        .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
        .limit(limit + 1);

      const hasMoreOlder = descRows.length > limit;
      const ordered = descRows.slice(0, limit).reverse();
      const items = await this.hydrateMessages(tx, access, user.id, ordered);
      const oldest = items[0];

      return {
        threadId,
        matchRequestId: access.matchRequestId,
        partner: access.partner,
        items,
        hasMoreOlder,
        hasMoreNewer: false,
        nextBeforeCursor:
          hasMoreOlder && oldest ? { createdAt: oldest.createdAt, id: oldest.id } : null
      };
    });
  }

  async sendMessage(
    user: AuthenticatedUser,
    threadId: string,
    input: SendPartnerDmMessageInput
  ): Promise<PartnerDmMessageItem> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requireActivePartnerThread(tx, user.id, threadId);

      // Idempotent deduplication by clientMutationId
      if (input.clientMutationId) {
        const [existing] = await tx
          .select()
          .from(chatMessages)
          .where(
            and(
              eq(chatMessages.threadId, threadId),
              eq(chatMessages.senderId, user.id),
              eq(chatMessages.clientMutationId, input.clientMutationId)
            )
          )
          .limit(1);

        if (existing) {
          const [hydrated] = await this.hydrateMessages(tx, access, user.id, [existing]);
          if (hydrated) return hydrated;
        }
      }

      // Validate replyToMessageId belongs to this exact DM thread (prevent cross-thread spoofing)
      if (input.replyToMessageId) {
        const [replyRow] = await tx
          .select({ id: chatMessages.id })
          .from(chatMessages)
          .where(
            and(eq(chatMessages.id, input.replyToMessageId), eq(chatMessages.threadId, threadId))
          )
          .limit(1);

        if (!replyRow) {
          throw new BadRequestException('Replied message does not belong to this conversation.');
        }
      }

      const [inserted] = await tx
        .insert(chatMessages)
        .values({
          threadId,
          senderId: user.id,
          kind: 'text',
          body: input.body,
          replyToMessageId: input.replyToMessageId ?? null,
          clientMutationId: input.clientMutationId ?? null
        })
        .returning();

      if (!inserted) {
        throw new ConflictException('Unable to send message.');
      }

      const [hydrated] = await this.hydrateMessages(tx, access, user.id, [inserted]);
      if (!hydrated) {
        throw new ConflictException('Unable to load sent message.');
      }
      return hydrated;
    });
  }

  async editMessage(
    user: AuthenticatedUser,
    threadId: string,
    messageId: string,
    input: EditPartnerDmMessageInput
  ): Promise<PartnerDmMessageItem> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requireActivePartnerThread(tx, user.id, threadId);

      const [existing] = await tx
        .select()
        .from(chatMessages)
        .where(and(eq(chatMessages.id, messageId), eq(chatMessages.threadId, threadId)))
        .limit(1);

      if (!existing) {
        throw new NotFoundException('Message not found.');
      }
      if (existing.senderId !== user.id) {
        throw new ForbiddenException('You can only edit your own messages.');
      }
      if (existing.deletedAt) {
        throw new BadRequestException('Deleted messages cannot be edited.');
      }

      const [updated] = await tx
        .update(chatMessages)
        .set({
          body: input.body,
          editedAt: new Date()
        })
        .where(and(eq(chatMessages.id, messageId), eq(chatMessages.senderId, user.id)))
        .returning();

      if (!updated) {
        throw new NotFoundException('Message not found.');
      }

      const [hydrated] = await this.hydrateMessages(tx, access, user.id, [updated]);
      if (!hydrated) {
        throw new NotFoundException('Message not found.');
      }
      return hydrated;
    });
  }

  async deleteMessage(
    user: AuthenticatedUser,
    threadId: string,
    messageId: string
  ): Promise<PartnerDmMessageItem> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requireActivePartnerThread(tx, user.id, threadId);

      const [existing] = await tx
        .select()
        .from(chatMessages)
        .where(and(eq(chatMessages.id, messageId), eq(chatMessages.threadId, threadId)))
        .limit(1);

      if (!existing) {
        throw new NotFoundException('Message not found.');
      }
      if (existing.senderId !== user.id) {
        throw new ForbiddenException('You can only delete your own messages.');
      }
      if (existing.deletedAt) {
        const [hydrated] = await this.hydrateMessages(tx, access, user.id, [existing]);
        if (hydrated) return hydrated;
      }

      const [deleted] = await tx
        .update(chatMessages)
        .set({
          body: null,
          deletedAt: new Date()
        })
        .where(and(eq(chatMessages.id, messageId), eq(chatMessages.senderId, user.id)))
        .returning();

      if (!deleted) {
        throw new NotFoundException('Message not found.');
      }

      const [hydrated] = await this.hydrateMessages(tx, access, user.id, [deleted]);
      if (!hydrated) {
        throw new NotFoundException('Message not found.');
      }
      return hydrated;
    });
  }

  private async requireActivePartnerThread(
    tx: UserScopedDatabase,
    userId: string,
    threadId: string
  ): Promise<VerifiedPartnerThreadAccess> {
    const [row] = await tx
      .select({
        threadId: chatThreads.id,
        matchRequestId: partnerMatchRequests.id,
        requesterId: partnerMatchRequests.requesterId,
        recipientId: partnerMatchRequests.recipientId,
        status: partnerMatchRequests.status
      })
      .from(chatThreads)
      .innerJoin(partnerMatchRequests, eq(chatThreads.matchRequestId, partnerMatchRequests.id))
      .where(and(eq(chatThreads.id, threadId), eq(chatThreads.kind, 'partner_dm')))
      .limit(1);

    if (!row) {
      throw new ForbiddenException(
        'You do not have access to this 1-to-1 conversation. Partnerships must be active and unblocked.'
      );
    }

    const isParticipant = row.requesterId === userId || row.recipientId === userId;
    if (!isParticipant || row.status !== 'accepted') {
      throw new ForbiddenException(
        'You do not have access to this 1-to-1 conversation. Partnerships must be active and unblocked.'
      );
    }

    const partnerUserId = row.requesterId === userId ? row.recipientId : row.requesterId;
    const [directory, meRows] = await Promise.all([
      this.matchingService.loadDirectoryProfiles(tx, [partnerUserId]),
      tx
        .select({ fullName: profiles.fullName, firstName: profiles.firstName })
        .from(profiles)
        .where(eq(profiles.id, userId))
        .limit(1)
    ]);

    const partner = directory.get(partnerUserId);
    if (!partner) {
      throw new ForbiddenException('You do not have access to this 1-to-1 conversation.');
    }

    const me = meRows[0];
    const myFullName = me?.fullName?.trim() || 'You';
    const myFirstName = me?.firstName?.trim() || myFullName.split(/\s+/)[0] || 'You';
    const myParts = myFullName.split(/\s+/).filter(Boolean);
    const myInitials =
      myParts
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() ?? '')
        .join('') || 'YO';

    return {
      threadId: row.threadId,
      matchRequestId: row.matchRequestId,
      partnerUserId,
      partner,
      myFirstName,
      myDisplayName: myFullName,
      myInitials
    };
  }

  private async hydrateMessages(
    tx: UserScopedDatabase,
    access: VerifiedPartnerThreadAccess,
    currentUserId: string,
    rows: Array<typeof chatMessages.$inferSelect>
  ): Promise<PartnerDmMessageItem[]> {
    if (rows.length === 0) return [];

    const replyIds = Array.from(
      new Set(rows.map((r) => r.replyToMessageId).filter((id): id is string => Boolean(id)))
    );

    const replyMap = new Map<string, PartnerDmMessageReplyPreview>();
    if (replyIds.length > 0) {
      const replyRows = await tx
        .select({
          id: chatMessages.id,
          senderId: chatMessages.senderId,
          body: chatMessages.body,
          deletedAt: chatMessages.deletedAt
        })
        .from(chatMessages)
        .where(and(eq(chatMessages.threadId, access.threadId), inArray(chatMessages.id, replyIds)));

      for (const r of replyRows) {
        const isDeleted = r.deletedAt !== null;
        replyMap.set(r.id, {
          id: r.id,
          senderFirstName:
            r.senderId === currentUserId ? 'You' : access.partner.firstName,
          bodyPreview: summarizeReplyBody(r.body, isDeleted),
          isDeleted
        });
      }
    }

    return rows.map((row) => {
      const isMine = row.senderId === currentUserId;
      const isDeleted = row.deletedAt !== null;

      return {
        id: row.id,
        threadId: row.threadId,
        senderId: row.senderId,
        senderFirstName: isMine ? access.myFirstName : access.partner.firstName,
        senderDisplayName: isMine ? access.myDisplayName : access.partner.displayName,
        senderInitials: isMine ? access.myInitials : access.partner.initials,
        isMine,
        body: isDeleted ? null : (row.body ?? null),
        isDeleted,
        editedAt: row.editedAt ? toIso(row.editedAt) : null,
        deletedAt: row.deletedAt ? toIso(row.deletedAt) : null,
        replyToMessageId: row.replyToMessageId ?? null,
        replyTo: row.replyToMessageId ? (replyMap.get(row.replyToMessageId) ?? null) : null,
        clientMutationId: row.clientMutationId ?? null,
        canEdit: isMine && !isDeleted,
        canDelete: isMine && !isDeleted,
        createdAt: toIso(row.createdAt)
      };
    });
  }
}

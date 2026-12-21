import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException
} from '@nestjs/common';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { API_ERROR_CODES } from '../../common/api-errors';
import { DatabaseService, type UserScopedDatabase } from '../../database/database.service';
import {
  canonicalCourses,
  courseMaterials,
  courseOfferings,
  courseTopics,
  studentCourses,
  studentTopicBookmarks,
  studentTopicNotes
} from '../../database/schema';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  PodFilesStorageService,
  sanitizeHeaderFilename,
  type FetchedMediaObject
} from '../pods/pod-files-storage.service';
import type {
  CreateBookmarkInput,
  CreateTopicNoteInput,
  DeleteLibraryItemResponse,
  LibraryBookmarkItem,
  LibraryMaterialAccessResponse,
  LibraryMaterialItem,
  LibraryNoteItem,
  LibraryOverviewResponse,
  ListNotesQuery,
  UpdateTopicNoteInput
} from './library.types';

export function isVerifiedMaterialOwner(
  uploadedBy: string | null | undefined,
  userId: string | null | undefined
): boolean {
  if (typeof uploadedBy !== 'string' || typeof userId !== 'string') {
    return false;
  }
  const normalizedUploader = uploadedBy.trim().toLowerCase();
  const normalizedUser = userId.trim().toLowerCase();
  return normalizedUploader.length > 0 && normalizedUploader === normalizedUser;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function buildSafeMaterialFilename(title: string, mimeType: string): string {
  const base = title.replace(/[^\w\s.-]+/g, '').trim() || 'course-material';
  const ext = mimeType.toLowerCase().includes('pdf') && !base.toLowerCase().endsWith('.pdf') ? '.pdf' : '';
  return sanitizeHeaderFilename(`${base.slice(0, 120)}${ext}`);
}

export interface StreamedLibraryMaterialResult {
  media: FetchedMediaObject;
  filename: string;
  offlineTtlDays: number;
  accessMode: 'view' | 'offline' | 'download';
}

interface AuthorizedMaterialRecord {
  id: string;
  title: string;
  r2ObjectKey: string;
  mimeType: string;
  fileSizeBytes: number;
  offlineTtlDays: number;
  uploadedBy: string | null;
  isOwner: boolean;
}
function toCourseSlug(code: string): string {
  return code
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

@Injectable()
export class LibraryService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly mediaStorage: PodFilesStorageService
  ) {}

  async getOverview(user: AuthenticatedUser): Promise<LibraryOverviewResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const enrolledRows = await tx
        .select({
          courseOfferingId: courseOfferings.id,
          canonicalCourseId: courseOfferings.canonicalCourseId,
          courseCode: courseOfferings.courseCode,
          courseTitle: courseOfferings.title,
          canonicalCode: canonicalCourses.code
        })
        .from(studentCourses)
        .innerJoin(courseOfferings, eq(studentCourses.courseOfferingId, courseOfferings.id))
        .innerJoin(canonicalCourses, eq(courseOfferings.canonicalCourseId, canonicalCourses.id))
        .where(eq(studentCourses.userId, user.id));

      const enrolledByCanonical = new Map(
        enrolledRows.map((row) => [
          row.canonicalCourseId,
          {
            courseOfferingId: row.courseOfferingId,
            courseCode: row.courseCode,
            courseTitle: row.courseTitle,
            courseSlug: toCourseSlug(row.courseCode || row.canonicalCode)
          }
        ])
      );

      const bookmarkRows = await tx
        .select({
          topicId: studentTopicBookmarks.topicId,
          createdAt: studentTopicBookmarks.createdAt,
          topicTitle: courseTopics.title,
          topicSortOrder: courseTopics.sortOrder,
          canonicalCourseId: canonicalCourses.id,
          canonicalCode: canonicalCourses.code,
          canonicalTitle: canonicalCourses.title
        })
        .from(studentTopicBookmarks)
        .innerJoin(courseTopics, eq(studentTopicBookmarks.topicId, courseTopics.id))
        .innerJoin(canonicalCourses, eq(courseTopics.canonicalCourseId, canonicalCourses.id))
        .where(eq(studentTopicBookmarks.userId, user.id))
        .orderBy(desc(studentTopicBookmarks.createdAt));

      const bookmarks: LibraryBookmarkItem[] = bookmarkRows.map((row) => {
        const enrolled = enrolledByCanonical.get(row.canonicalCourseId);
        return {
          topicId: row.topicId,
          topicTitle: row.topicTitle,
          topicSortOrder: row.topicSortOrder,
          canonicalCourseId: row.canonicalCourseId,
          courseCode: enrolled?.courseCode ?? row.canonicalCode,
          courseTitle: enrolled?.courseTitle ?? row.canonicalTitle,
          courseSlug: enrolled?.courseSlug ?? toCourseSlug(row.canonicalCode),
          createdAt: toIsoString(row.createdAt)
        };
      });

      const noteRows = await tx
        .select({
          id: studentTopicNotes.id,
          topicId: studentTopicNotes.topicId,
          title: studentTopicNotes.title,
          content: studentTopicNotes.content,
          createdAt: studentTopicNotes.createdAt,
          updatedAt: studentTopicNotes.updatedAt,
          topicTitle: courseTopics.title,
          topicSortOrder: courseTopics.sortOrder,
          canonicalCourseId: canonicalCourses.id,
          canonicalCode: canonicalCourses.code,
          canonicalTitle: canonicalCourses.title
        })
        .from(studentTopicNotes)
        .innerJoin(courseTopics, eq(studentTopicNotes.topicId, courseTopics.id))
        .innerJoin(canonicalCourses, eq(courseTopics.canonicalCourseId, canonicalCourses.id))
        .where(eq(studentTopicNotes.userId, user.id))
        .orderBy(desc(studentTopicNotes.updatedAt));

      const notes: LibraryNoteItem[] = noteRows.map((row) => {
        const enrolled = enrolledByCanonical.get(row.canonicalCourseId);
        return {
          id: row.id,
          topicId: row.topicId,
          topicTitle: row.topicTitle,
          topicSortOrder: row.topicSortOrder,
          canonicalCourseId: row.canonicalCourseId,
          courseCode: enrolled?.courseCode ?? row.canonicalCode,
          courseTitle: enrolled?.courseTitle ?? row.canonicalTitle,
          courseSlug: enrolled?.courseSlug ?? toCourseSlug(row.canonicalCode),
          title: row.title,
          content: row.content,
          createdAt: toIsoString(row.createdAt),
          updatedAt: toIsoString(row.updatedAt)
        };
      });

      const enrolledCanonicalIds = Array.from(enrolledByCanonical.keys());
      let materials: LibraryMaterialItem[] = [];

      const offlineStorageConfigured = this.mediaStorage.isConfigured();

      if (enrolledCanonicalIds.length > 0) {
        const materialRows = await tx
          .select({
            id: courseMaterials.id,
            canonicalCourseId: courseMaterials.canonicalCourseId,
            courseOfferingId: courseMaterials.courseOfferingId,
            title: courseMaterials.title,
            kind: courseMaterials.kind,
            academicSession: courseMaterials.academicSession,
            r2ObjectKey: courseMaterials.r2ObjectKey,
            mimeType: courseMaterials.mimeType,
            fileSizeBytes: courseMaterials.fileSizeBytes,
            uploadedBy: courseMaterials.uploadedBy,
            offlineTtlDays: courseMaterials.offlineTtlDays,
            createdAt: courseMaterials.createdAt
          })
          .from(courseMaterials)
          .where(
            and(
              eq(courseMaterials.isPublished, true),
              inArray(courseMaterials.canonicalCourseId, enrolledCanonicalIds)
            )
          )
          .orderBy(desc(courseMaterials.createdAt));

        const enrolledOfferingIds = new Set(enrolledRows.map((r) => r.courseOfferingId));
        materials = materialRows
          .filter(
            (row) => row.courseOfferingId === null || enrolledOfferingIds.has(row.courseOfferingId)
          )
          .map((row) => {
            const enrolled = enrolledByCanonical.get(row.canonicalCourseId);
            const hasValidObjectKey =
              Boolean(row.r2ObjectKey?.trim()) &&
              !row.r2ObjectKey.includes('..') &&
              !row.r2ObjectKey.startsWith('/');
            const isPdf = row.mimeType.toLowerCase().includes('application/pdf');
            // Strictly require a non-null uploader matching the verified JWT user UUID.
            const isOwner = isVerifiedMaterialOwner(row.uploadedBy, user.id);
            const streamablePdf = offlineStorageConfigured && hasValidObjectKey && isPdf;
            const canDownloadOriginal = isOwner && streamablePdf;
            return {
              id: row.id,
              canonicalCourseId: row.canonicalCourseId,
              courseOfferingId: row.courseOfferingId,
              courseCode: enrolled?.courseCode ?? '',
              courseTitle: enrolled?.courseTitle ?? '',
              courseSlug: enrolled?.courseSlug ?? '',
              title: row.title,
              kind: row.kind,
              academicSession: row.academicSession,
              mimeType: row.mimeType,
              fileSizeBytes: Number(row.fileSizeBytes),
              offlineTtlDays: row.offlineTtlDays,
              isOwner,
              canView: streamablePdf,
              canSaveOffline: streamablePdf,
              canDownloadOriginal,
              downloadAvailable: canDownloadOriginal,
              createdAt: toIsoString(row.createdAt)
            };
          });
      }

      return {
        summary: {
          bookmarkedTopicCount: bookmarks.length,
          personalNoteCount: notes.length,
          availableMaterialCount: materials.length,
          enrolledCourseCount: enrolledRows.length
        },
        offlineStorageConfigured,
        bookmarks,
        notes,
        materials
      };
    });
  }

  /**
   * Authorizes a published course material for the authenticated student:
   * - Verifies storage readiness (`503` if unconfigured).
   * - Verifies material exists and `is_published = true` (`404`).
   * - Verifies student enrollment in the matching canonical course & offering (`403`).
   * - Enforces uploader ownership (`uploaded_by !== null && uploaded_by === user.id`)
   *   when `requireOwner` is true (`403` for non-owners or null `uploaded_by`).
   */
  private async authorizeCourseMaterial(
    user: AuthenticatedUser,
    materialId: string,
    options: { requireOwner: boolean; requirePdf?: boolean }
  ): Promise<AuthorizedMaterialRecord> {
    if (!this.mediaStorage.isConfigured()) {
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.SERVICE_UNAVAILABLE,
        message: 'Course material storage is not configured on this server yet.'
      });
    }

    return this.databaseService.withUserContext(user, async (tx) => {
      const [material] = await tx
        .select({
          id: courseMaterials.id,
          canonicalCourseId: courseMaterials.canonicalCourseId,
          courseOfferingId: courseMaterials.courseOfferingId,
          title: courseMaterials.title,
          r2ObjectKey: courseMaterials.r2ObjectKey,
          mimeType: courseMaterials.mimeType,
          fileSizeBytes: courseMaterials.fileSizeBytes,
          offlineTtlDays: courseMaterials.offlineTtlDays,
          uploadedBy: courseMaterials.uploadedBy,
          isPublished: courseMaterials.isPublished
        })
        .from(courseMaterials)
        .where(eq(courseMaterials.id, materialId))
        .limit(1);

      if (!material || !material.isPublished) {
        throw new NotFoundException('Course material not found.');
      }

      const enrolledRows = await tx
        .select({
          courseOfferingId: courseOfferings.id,
          canonicalCourseId: courseOfferings.canonicalCourseId
        })
        .from(studentCourses)
        .innerJoin(courseOfferings, eq(studentCourses.courseOfferingId, courseOfferings.id))
        .where(
          and(
            eq(studentCourses.userId, user.id),
            eq(courseOfferings.canonicalCourseId, material.canonicalCourseId)
          )
        );

      const isEnrolled =
        enrolledRows.length > 0 &&
        (material.courseOfferingId === null ||
          enrolledRows.some((r) => r.courseOfferingId === material.courseOfferingId));

      if (!isEnrolled) {
        throw new ForbiddenException(
          'You must be enrolled in this course to access its materials.'
        );
      }

      // Null `uploaded_by` NEVER grants download permission to anyone.
      const isOwner = isVerifiedMaterialOwner(material.uploadedBy, user.id);
      if (options.requireOwner && !isOwner) {
        throw new ForbiddenException(
          'Only the original uploader can download the original PDF for this material.'
        );
      }

      if (options.requirePdf && !material.mimeType.toLowerCase().includes('application/pdf')) {
        throw new BadRequestException('Only verified PDF course materials are supported for this action.');
      }

      const key = material.r2ObjectKey?.trim() ?? '';
      if (!key || key.includes('..') || key.startsWith('/')) {
        throw new NotFoundException('File storage reference for this material is unavailable.');
      }

      return {
        id: material.id,
        title: material.title,
        r2ObjectKey: key,
        mimeType: material.mimeType,
        fileSizeBytes: Number(material.fileSizeBytes),
        offlineTtlDays: material.offlineTtlDays,
        uploadedBy: material.uploadedBy,
        isOwner
      };
    });
  }

  /**
   * Protected inline viewing stream for owners and enrolled non-owners.
   * Authorizes every request (including HTTP Range requests) and streams bytes
   * through the API without ever exposing a signed R2 URL or object key.
   */
  async streamMaterialForView(
    user: AuthenticatedUser,
    materialId: string,
    rangeHeader?: string
  ): Promise<StreamedLibraryMaterialResult> {
    const material = await this.authorizeCourseMaterial(user, materialId, {
      requireOwner: false
    });
    const media = await this.mediaStorage.fetchObjectBytes({
      objectKey: material.r2ObjectKey,
      rangeHeader,
      fallbackContentType: material.mimeType
    });
    return {
      media,
      filename: buildSafeMaterialFilename(material.title, material.mimeType),
      offlineTtlDays: material.offlineTtlDays,
      accessMode: 'view'
    };
  }

  /**
   * Controlled offline-reading stream for owners and enrolled non-owners.
   * Streams PDF bytes strictly for user-scoped in-app IndexedDB reading
   * (`Content-Disposition: inline`, no reusable signed R2 URL).
   */
  async streamMaterialForOffline(
    user: AuthenticatedUser,
    materialId: string
  ): Promise<StreamedLibraryMaterialResult> {
    const material = await this.authorizeCourseMaterial(user, materialId, {
      requireOwner: false,
      requirePdf: true
    });
    const media = await this.mediaStorage.fetchObjectBytes({
      objectKey: material.r2ObjectKey,
      fallbackContentType: material.mimeType
    });
    return {
      media,
      filename: buildSafeMaterialFilename(material.title, material.mimeType),
      offlineTtlDays: material.offlineTtlDays,
      accessMode: 'offline'
    };
  }

  /**
   * Original PDF download stream strictly restricted to the verified uploader
   * (`uploaded_by === user.id`, non-null). Rejects non-owners and null-owner
   * records with HTTP 403 Forbidden.
   */
  async streamMaterialForOwnerDownload(
    user: AuthenticatedUser,
    materialId: string
  ): Promise<StreamedLibraryMaterialResult> {
    const material = await this.authorizeCourseMaterial(user, materialId, {
      requireOwner: true
    });
    const media = await this.mediaStorage.fetchObjectBytes({
      objectKey: material.r2ObjectKey,
      fallbackContentType: material.mimeType
    });
    return {
      media,
      filename: buildSafeMaterialFilename(material.title, material.mimeType),
      offlineTtlDays: material.offlineTtlDays,
      accessMode: 'download'
    };
  }

  /**
   * Legacy signed-URL endpoint hardened to strictly enforce uploader-only ownership
   * so non-owners can never obtain a reusable signed R2 URL via `/access`.
   */
  async getMaterialAccessUrl(
    user: AuthenticatedUser,
    materialId: string,
    download = true
  ): Promise<LibraryMaterialAccessResponse> {
    const material = await this.authorizeCourseMaterial(user, materialId, {
      requireOwner: true
    });
    const safeFilename = buildSafeMaterialFilename(material.title, material.mimeType);
    const signed = this.mediaStorage.createSignedDownloadUrl({
      objectKey: material.r2ObjectKey,
      filename: safeFilename,
      download
    });

    return {
      materialId: material.id,
      url: signed.url,
      expiresAt: signed.expiresAt,
      filename: safeFilename,
      mimeType: material.mimeType,
      fileSizeBytes: material.fileSizeBytes
    };
  }

  async addBookmark(
    user: AuthenticatedUser,
    input: CreateBookmarkInput
  ): Promise<LibraryBookmarkItem> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const topicMeta = await this.loadTopicCourseMeta(tx, user.id, input.topicId);
      if (!topicMeta) {
        throw new NotFoundException('Course topic not found.');
      }

      await tx
        .insert(studentTopicBookmarks)
        .values({
          userId: user.id,
          topicId: input.topicId
        })
        .onConflictDoNothing({
          target: [studentTopicBookmarks.userId, studentTopicBookmarks.topicId]
        });

      const [bookmark] = await tx
        .select({
          topicId: studentTopicBookmarks.topicId,
          createdAt: studentTopicBookmarks.createdAt
        })
        .from(studentTopicBookmarks)
        .where(
          and(
            eq(studentTopicBookmarks.userId, user.id),
            eq(studentTopicBookmarks.topicId, input.topicId)
          )
        )
        .limit(1);

      return {
        topicId: input.topicId,
        topicTitle: topicMeta.topicTitle,
        topicSortOrder: topicMeta.topicSortOrder,
        canonicalCourseId: topicMeta.canonicalCourseId,
        courseCode: topicMeta.courseCode,
        courseTitle: topicMeta.courseTitle,
        courseSlug: topicMeta.courseSlug,
        createdAt: toIsoString(bookmark?.createdAt ?? new Date())
      };
    });
  }

  async removeBookmark(
    user: AuthenticatedUser,
    topicId: string
  ): Promise<DeleteLibraryItemResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      await tx
        .delete(studentTopicBookmarks)
        .where(
          and(
            eq(studentTopicBookmarks.userId, user.id),
            eq(studentTopicBookmarks.topicId, topicId)
          )
        );
      return { id: topicId, removed: true };
    });
  }

  async listNotes(
    user: AuthenticatedUser,
    query: ListNotesQuery
  ): Promise<{ items: LibraryNoteItem[] }> {
    const overview = await this.getOverview(user);
    const filtered = overview.notes.filter((note) => {
      if (query.topicId && note.topicId !== query.topicId) return false;
      if (query.courseSlug && note.courseSlug.toLowerCase() !== query.courseSlug.toLowerCase()) {
        return false;
      }
      return true;
    });
    return { items: filtered };
  }

  async createNote(
    user: AuthenticatedUser,
    input: CreateTopicNoteInput
  ): Promise<LibraryNoteItem> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const topicMeta = await this.loadTopicCourseMeta(tx, user.id, input.topicId);
      if (!topicMeta) {
        throw new NotFoundException('Course topic not found.');
      }

      const [created] = await tx
        .insert(studentTopicNotes)
        .values({
          userId: user.id,
          topicId: input.topicId,
          title: input.title,
          content: input.content
        })
        .returning({
          id: studentTopicNotes.id,
          topicId: studentTopicNotes.topicId,
          title: studentTopicNotes.title,
          content: studentTopicNotes.content,
          createdAt: studentTopicNotes.createdAt,
          updatedAt: studentTopicNotes.updatedAt
        });

      if (!created) {
        throw new NotFoundException('Unable to save personal topic note.');
      }

      return {
        id: created.id,
        topicId: created.topicId,
        topicTitle: topicMeta.topicTitle,
        topicSortOrder: topicMeta.topicSortOrder,
        canonicalCourseId: topicMeta.canonicalCourseId,
        courseCode: topicMeta.courseCode,
        courseTitle: topicMeta.courseTitle,
        courseSlug: topicMeta.courseSlug,
        title: created.title,
        content: created.content,
        createdAt: toIsoString(created.createdAt),
        updatedAt: toIsoString(created.updatedAt)
      };
    });
  }

  async updateNote(
    user: AuthenticatedUser,
    noteId: string,
    input: UpdateTopicNoteInput
  ): Promise<LibraryNoteItem> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const updates: Partial<typeof studentTopicNotes.$inferInsert> = {
        updatedAt: new Date()
      };
      if (input.title !== undefined) updates.title = input.title;
      if (input.content !== undefined) updates.content = input.content;

      const [updated] = await tx
        .update(studentTopicNotes)
        .set(updates)
        .where(and(eq(studentTopicNotes.id, noteId), eq(studentTopicNotes.userId, user.id)))
        .returning({
          id: studentTopicNotes.id,
          topicId: studentTopicNotes.topicId,
          title: studentTopicNotes.title,
          content: studentTopicNotes.content,
          createdAt: studentTopicNotes.createdAt,
          updatedAt: studentTopicNotes.updatedAt
        });

      if (!updated) {
        throw new NotFoundException('Personal topic note not found.');
      }

      const topicMeta = await this.loadTopicCourseMeta(tx, user.id, updated.topicId);
      return {
        id: updated.id,
        topicId: updated.topicId,
        topicTitle: topicMeta?.topicTitle ?? '',
        topicSortOrder: topicMeta?.topicSortOrder ?? 0,
        canonicalCourseId: topicMeta?.canonicalCourseId ?? '',
        courseCode: topicMeta?.courseCode ?? '',
        courseTitle: topicMeta?.courseTitle ?? '',
        courseSlug: topicMeta?.courseSlug ?? '',
        title: updated.title,
        content: updated.content,
        createdAt: toIsoString(updated.createdAt),
        updatedAt: toIsoString(updated.updatedAt)
      };
    });
  }

  async deleteNote(
    user: AuthenticatedUser,
    noteId: string
  ): Promise<DeleteLibraryItemResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const deleted = await tx
        .delete(studentTopicNotes)
        .where(and(eq(studentTopicNotes.id, noteId), eq(studentTopicNotes.userId, user.id)))
        .returning({ id: studentTopicNotes.id });

      if (deleted.length === 0) {
        throw new NotFoundException('Personal topic note not found.');
      }

      return { id: noteId, removed: true };
    });
  }

  private async loadTopicCourseMeta(
    tx: UserScopedDatabase,
    userId: string,
    topicId: string
  ): Promise<{
    topicTitle: string;
    topicSortOrder: number;
    canonicalCourseId: string;
    courseCode: string;
    courseTitle: string;
    courseSlug: string;
  } | null> {
    const [topicRow] = await tx
      .select({
        topicTitle: courseTopics.title,
        topicSortOrder: courseTopics.sortOrder,
        canonicalCourseId: canonicalCourses.id,
        canonicalCode: canonicalCourses.code,
        canonicalTitle: canonicalCourses.title
      })
      .from(courseTopics)
      .innerJoin(canonicalCourses, eq(courseTopics.canonicalCourseId, canonicalCourses.id))
      .where(eq(courseTopics.id, topicId))
      .limit(1);

    if (!topicRow) return null;

    const [enrolled] = await tx
      .select({
        courseCode: courseOfferings.courseCode,
        courseTitle: courseOfferings.title
      })
      .from(studentCourses)
      .innerJoin(courseOfferings, eq(studentCourses.courseOfferingId, courseOfferings.id))
      .where(
        and(
          eq(studentCourses.userId, userId),
          eq(courseOfferings.canonicalCourseId, topicRow.canonicalCourseId)
        )
      )
      .limit(1);

    const code = enrolled?.courseCode ?? topicRow.canonicalCode;
    return {
      topicTitle: topicRow.topicTitle,
      topicSortOrder: topicRow.topicSortOrder,
      canonicalCourseId: topicRow.canonicalCourseId,
      courseCode: code,
      courseTitle: enrolled?.courseTitle ?? topicRow.canonicalTitle,
      courseSlug: toCourseSlug(code)
    };
  }
}

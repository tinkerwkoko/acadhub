import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException
} from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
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
  CourseBankFilterCourse,
  CourseBankResponse,
  CreateBookmarkInput,
  CreateTopicNoteInput,
  DeleteLibraryItemResponse,
  LibraryBookmarkItem,
  LibraryMaterialAccessResponse,
  LibraryMaterialItem,
  LibraryNoteItem,
  LibraryOverviewResponse,
  ListCourseBankQuery,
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
          semester: courseOfferings.semester,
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
            semester: row.semester ?? null,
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
          canonicalCourseId: studentTopicNotes.canonicalCourseId,
          title: studentTopicNotes.title,
          content: studentTopicNotes.content,
          createdAt: studentTopicNotes.createdAt,
          updatedAt: studentTopicNotes.updatedAt,
          topicTitle: courseTopics.title,
          topicSortOrder: courseTopics.sortOrder,
          canonicalCode: canonicalCourses.code,
          canonicalTitle: canonicalCourses.title
        })
        .from(studentTopicNotes)
        .innerJoin(canonicalCourses, eq(studentTopicNotes.canonicalCourseId, canonicalCourses.id))
        .leftJoin(courseTopics, eq(studentTopicNotes.topicId, courseTopics.id))
        .where(eq(studentTopicNotes.userId, user.id))
        .orderBy(desc(studentTopicNotes.updatedAt));

      const notes: LibraryNoteItem[] = noteRows.map((row) => {
        const enrolled = enrolledByCanonical.get(row.canonicalCourseId);
        return {
          id: row.id,
          topicId: row.topicId ?? null,
          topicTitle: row.topicTitle ?? null,
          topicSortOrder: row.topicSortOrder ?? null,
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
            topicId: courseMaterials.topicId,
            topicTitle: courseTopics.title,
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
          .leftJoin(courseTopics, eq(courseMaterials.topicId, courseTopics.id))
          .where(
            and(
              eq(courseMaterials.isPublished, true),
              inArray(courseMaterials.canonicalCourseId, enrolledCanonicalIds)
            )
          )
          .orderBy(desc(courseMaterials.createdAt));

        const enrolledOfferingIds = new Set(enrolledRows.map((r) => r.courseOfferingId));
        const visibleMaterials = materialRows.filter(
          (row) => row.courseOfferingId === null || enrolledOfferingIds.has(row.courseOfferingId)
        );
        const uploaderMap = await this.loadUploaderDisplayMap(
          tx,
          visibleMaterials.map((r) => r.id)
        );

        materials = visibleMaterials.map((row) => {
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
            topicId: row.topicId ?? null,
            topicTitle: row.topicTitle ?? null,
            courseCode: enrolled?.courseCode ?? '',
            courseTitle: enrolled?.courseTitle ?? '',
            courseSlug: enrolled?.courseSlug ?? '',
            semester: enrolled?.semester ?? null,
            title: row.title,
            kind: row.kind,
            academicSession: row.academicSession,
            uploaderDisplayName:
              uploaderMap.get(row.id) ??
              (row.uploadedBy ? 'Verified contributor' : 'AcadHub Curated'),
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

  async listCourseBank(
    user: AuthenticatedUser,
    query: ListCourseBankQuery
  ): Promise<CourseBankResponse> {
    const overview = await this.getOverview(user);
    const searchNeedle = query.search?.trim().toLowerCase() ?? '';

    const courseFilterMap = new Map<string, CourseBankFilterCourse>();
    const sessionSet = new Set<string>();
    for (const mat of overview.materials) {
      if (mat.canonicalCourseId && !courseFilterMap.has(mat.canonicalCourseId)) {
        courseFilterMap.set(mat.canonicalCourseId, {
          canonicalCourseId: mat.canonicalCourseId,
          courseCode: mat.courseCode,
          courseTitle: mat.courseTitle,
          courseSlug: mat.courseSlug
        });
      }
      if (mat.academicSession) {
        sessionSet.add(mat.academicSession);
      }
    }

    const filtered = overview.materials.filter((mat) => {
      if (query.courseSlug && mat.courseSlug.toLowerCase() !== query.courseSlug.toLowerCase()) {
        return false;
      }
      if (query.canonicalCourseId && mat.canonicalCourseId !== query.canonicalCourseId) {
        return false;
      }
      if (query.topicId && mat.topicId !== query.topicId) {
        return false;
      }
      if (query.kind && mat.kind !== query.kind) {
        return false;
      }
      if (query.semester && mat.semester !== query.semester) {
        return false;
      }
      if (query.academicSession && mat.academicSession !== query.academicSession) {
        return false;
      }
      if (searchNeedle) {
        const haystack = [
          mat.title,
          mat.courseCode,
          mat.courseTitle,
          mat.topicTitle ?? '',
          mat.academicSession ?? '',
          mat.uploaderDisplayName ?? ''
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(searchNeedle)) {
          return false;
        }
      }
      return true;
    });

    const limit = query.limit ?? 24;
    const offset = query.offset ?? 0;

    return {
      total: filtered.length,
      limit,
      offset,
      offlineStorageConfigured: overview.offlineStorageConfigured,
      items: filtered.slice(offset, offset + limit),
      filters: {
        courses: Array.from(courseFilterMap.values()).sort((a, b) =>
          a.courseCode.localeCompare(b.courseCode)
        ),
        sessions: Array.from(sessionSet).sort((a, b) => b.localeCompare(a))
      }
    };
  }

  async listNotes(
    user: AuthenticatedUser,
    query: ListNotesQuery
  ): Promise<{ items: LibraryNoteItem[] }> {
    const overview = await this.getOverview(user);
    const searchNeedle = query.search?.trim().toLowerCase() ?? '';
    const filtered = overview.notes.filter((note) => {
      if (query.topicId && note.topicId !== query.topicId) return false;
      if (query.canonicalCourseId && note.canonicalCourseId !== query.canonicalCourseId) {
        return false;
      }
      if (query.unassignedOnly && note.topicId !== null) return false;
      if (query.courseSlug && note.courseSlug.toLowerCase() !== query.courseSlug.toLowerCase()) {
        return false;
      }
      if (searchNeedle) {
        const haystack = [
          note.title,
          note.content,
          note.courseCode,
          note.courseTitle,
          note.topicTitle ?? ''
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(searchNeedle)) return false;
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
      let resolvedCanonicalCourseId: string;
      let resolvedTopicId: string | null = null;
      let topicTitle: string | null = null;
      let topicSortOrder: number | null = null;
      let courseCode = '';
      let courseTitle = '';
      let courseSlug = '';

      if (input.topicId) {
        const topicMeta = await this.loadTopicCourseMeta(tx, user.id, input.topicId);
        if (!topicMeta) {
          throw new NotFoundException('Course topic not found.');
        }
        if (input.canonicalCourseId && input.canonicalCourseId !== topicMeta.canonicalCourseId) {
          throw new BadRequestException('Selected topic does not belong to the specified course.');
        }
        resolvedCanonicalCourseId = topicMeta.canonicalCourseId;
        resolvedTopicId = input.topicId;
        topicTitle = topicMeta.topicTitle;
        topicSortOrder = topicMeta.topicSortOrder;
        courseCode = topicMeta.courseCode;
        courseTitle = topicMeta.courseTitle;
        courseSlug = topicMeta.courseSlug;
      } else if (input.canonicalCourseId) {
        const courseMeta = await this.loadCourseMeta(tx, user.id, input.canonicalCourseId);
        if (!courseMeta) {
          throw new NotFoundException('Course not found.');
        }
        resolvedCanonicalCourseId = courseMeta.canonicalCourseId;
        courseCode = courseMeta.courseCode;
        courseTitle = courseMeta.courseTitle;
        courseSlug = courseMeta.courseSlug;
      } else {
        throw new BadRequestException('Provide either a topicId or a canonicalCourseId.');
      }

      const [created] = await tx
        .insert(studentTopicNotes)
        .values({
          userId: user.id,
          canonicalCourseId: resolvedCanonicalCourseId,
          topicId: resolvedTopicId,
          title: input.title,
          content: input.content
        })
        .returning({
          id: studentTopicNotes.id,
          canonicalCourseId: studentTopicNotes.canonicalCourseId,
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
        topicId: created.topicId ?? null,
        topicTitle,
        topicSortOrder,
        canonicalCourseId: created.canonicalCourseId,
        courseCode,
        courseTitle,
        courseSlug,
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
      const [existing] = await tx
        .select({
          id: studentTopicNotes.id,
          canonicalCourseId: studentTopicNotes.canonicalCourseId,
          topicId: studentTopicNotes.topicId
        })
        .from(studentTopicNotes)
        .where(and(eq(studentTopicNotes.id, noteId), eq(studentTopicNotes.userId, user.id)))
        .limit(1);

      if (!existing) {
        throw new NotFoundException('Personal topic note not found.');
      }

      const updates: Partial<typeof studentTopicNotes.$inferInsert> = {
        updatedAt: new Date()
      };
      if (input.title !== undefined) updates.title = input.title;
      if (input.content !== undefined) updates.content = input.content;
      if (input.topicId !== undefined) {
        if (input.topicId === null) {
          updates.topicId = null;
        } else {
          const targetTopic = await this.loadTopicCourseMeta(tx, user.id, input.topicId);
          if (!targetTopic) {
            throw new NotFoundException('Course topic not found.');
          }
          if (targetTopic.canonicalCourseId !== existing.canonicalCourseId) {
            throw new BadRequestException(
              'Topic must belong to the same course as the note.'
            );
          }
          updates.topicId = input.topicId;
        }
      }

      const [updated] = await tx
        .update(studentTopicNotes)
        .set(updates)
        .where(and(eq(studentTopicNotes.id, noteId), eq(studentTopicNotes.userId, user.id)))
        .returning({
          id: studentTopicNotes.id,
          canonicalCourseId: studentTopicNotes.canonicalCourseId,
          topicId: studentTopicNotes.topicId,
          title: studentTopicNotes.title,
          content: studentTopicNotes.content,
          createdAt: studentTopicNotes.createdAt,
          updatedAt: studentTopicNotes.updatedAt
        });

      if (!updated) {
        throw new NotFoundException('Personal topic note not found.');
      }

      const topicMeta = updated.topicId
        ? await this.loadTopicCourseMeta(tx, user.id, updated.topicId)
        : null;
      const courseMeta = topicMeta
        ? null
        : await this.loadCourseMeta(tx, user.id, updated.canonicalCourseId);

      return {
        id: updated.id,
        topicId: updated.topicId ?? null,
        topicTitle: topicMeta?.topicTitle ?? null,
        topicSortOrder: topicMeta?.topicSortOrder ?? null,
        canonicalCourseId: updated.canonicalCourseId,
        courseCode: topicMeta?.courseCode ?? courseMeta?.courseCode ?? '',
        courseTitle: topicMeta?.courseTitle ?? courseMeta?.courseTitle ?? '',
        courseSlug: topicMeta?.courseSlug ?? courseMeta?.courseSlug ?? '',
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

  private async loadUploaderDisplayMap(
    tx: UserScopedDatabase,
    materialIds: string[]
  ): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    const unique = Array.from(
      new Set(materialIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))
    );
    if (unique.length === 0) return map;

    try {
      const literal = `{${unique.join(',')}}`;
      const res = await tx.execute(
        sql`select * from public.get_course_material_uploaders(${literal}::uuid[])`
      );
      for (const row of res.rows as Array<{
        material_id?: string;
        uploader_display_name?: string;
      }>) {
        if (row.material_id && row.uploader_display_name) {
          map.set(String(row.material_id), String(row.uploader_display_name));
        }
      }
    } catch {
      // Fall back gracefully if helper is unavailable in isolated unit mocks
    }
    return map;
  }

  private async loadCourseMeta(
    tx: UserScopedDatabase,
    userId: string,
    canonicalCourseId: string
  ): Promise<{
    canonicalCourseId: string;
    courseCode: string;
    courseTitle: string;
    courseSlug: string;
  } | null> {
    const [courseRow] = await tx
      .select({
        canonicalCourseId: canonicalCourses.id,
        canonicalCode: canonicalCourses.code,
        canonicalTitle: canonicalCourses.title
      })
      .from(canonicalCourses)
      .where(eq(canonicalCourses.id, canonicalCourseId))
      .limit(1);

    if (!courseRow) return null;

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
          eq(courseOfferings.canonicalCourseId, courseRow.canonicalCourseId)
        )
      )
      .limit(1);

    const code = enrolled?.courseCode ?? courseRow.canonicalCode;
    return {
      canonicalCourseId: courseRow.canonicalCourseId,
      courseCode: code,
      courseTitle: enrolled?.courseTitle ?? courseRow.canonicalTitle,
      courseSlug: toCourseSlug(code)
    };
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

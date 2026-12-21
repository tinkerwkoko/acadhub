import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { DatabaseService, type UserScopedDatabase } from '../../database/database.service';
import {
  chatMessageAttachments,
  chatMessages,
  chatThreads,
  courseMaterials,
  courseOfferings,
  coursePodMembers,
  coursePods,
  courseTopics,
  podSharedFiles,
  podSharedLinks,
  podSharedMaterials,
  podSharedNotes
} from '../../database/schema';
import type { AuthenticatedUser } from '../auth/auth.types';
import { isVerifiedMaterialOwner } from '../library/library.service';
import {
  ALLOWED_POD_FILE_EXTENSIONS,
  inspectAndValidatePodFileBuffer,
  inspectAndValidatePodMessageMediaBuffer,
  MAX_POD_FILE_SIZE_BYTES,
  MAX_POD_MESSAGE_IMAGE_BYTES,
  MAX_POD_MESSAGE_IMAGES_PER_MESSAGE,
  MAX_POD_MESSAGE_VOICE_BYTES,
  MAX_POD_VOICE_DURATION_SEC,
  PodFilesStorageService,
  sanitizeHeaderFilename,
  type FetchedMediaObject
} from './pod-files-storage.service';
import type {
  CreatePodLinkInput,
  CreatePodNoteInput,
  DeleteWorkspaceResourceResponse,
  EditPodMessageInput,
  ListPodFilesResponse,
  ListPodMaterialsResponse,
  ListPodMessagesQuery,
  ListPodMessagesResponse,
  PodAuthorSummary,
  PodAvailableCourseMaterial,
  PodFileAccessResponse,
  PodMessageAttachmentItem,
  PodMessageItem,
  PodMessageReplySummary,
  PodSharedFileItem,
  PodSharedLinkItem,
  PodSharedMaterialItem,
  PodSharedNoteItem,
  SendPodMessageInput,
  SharePodMaterialInput,
  UpdatePodLinkInput,
  UpdatePodNoteInput,
  UploadedPodMessageMediaResponse
} from './pod-workspace.types';

export interface StreamedPodFileResult {
  media: FetchedMediaObject;
  filename: string;
  accessMode: 'view' | 'offline' | 'download';
}

interface AuthorProfileRow {
  user_id: string;
  full_name: string;
  first_name: string | null;
  study_tier: 'New' | 'Bronze' | 'Silver' | 'Gold';
}

interface VerifiedPodAccess {
  podId: string;
  courseOfferingId: string;
  canonicalCourseId: string;
  status: 'active' | 'inactive';
  createdBy: string;
  isCreator: boolean;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function extractRows<T>(result: unknown): T[] {
  if (result && typeof result === 'object' && 'rows' in result) {
    const rows = (result as { rows?: unknown }).rows;
    if (Array.isArray(rows)) return rows as T[];
  }
  return Array.isArray(result) ? (result as T[]) : [];
}

function fallbackAuthor(userId: string): PodAuthorSummary {
  return {
    id: userId,
    fullName: 'Pod Member',
    firstName: 'Member',
    studyTier: 'New'
  };
}

@Injectable()
export class PodWorkspaceService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly podFilesStorage: PodFilesStorageService
  ) {}

  // ---------------------------------------------------------------------------
  // Pod-Restricted File Uploads & Sharing (Private R2, Current Members Only)
  // ---------------------------------------------------------------------------

  async listFiles(user: AuthenticatedUser, podId: string): Promise<ListPodFilesResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requirePodMember(tx, user.id, podId);

      const rows = await tx
        .select({
          id: podSharedFiles.id,
          podId: podSharedFiles.podId,
          uploadedBy: podSharedFiles.uploadedBy,
          title: podSharedFiles.title,
          originalFilename: podSharedFiles.originalFilename,
          mimeType: podSharedFiles.mimeType,
          fileSizeBytes: podSharedFiles.fileSizeBytes,
          description: podSharedFiles.description,
          createdAt: podSharedFiles.createdAt
        })
        .from(podSharedFiles)
        .where(eq(podSharedFiles.podId, podId))
        .orderBy(desc(podSharedFiles.createdAt));

      const authorMap = await this.loadAuthorProfiles(
        tx,
        podId,
        rows.map((r) => r.uploadedBy)
      );

      const uploadConfigured = this.podFilesStorage.isConfigured();
      return {
        items: rows.map((row) => {
          const isOwner = isVerifiedMaterialOwner(row.uploadedBy, user.id);
          return {
            id: row.id,
            podId: row.podId,
            title: row.title,
            originalFilename: row.originalFilename,
            mimeType: row.mimeType,
            fileSizeBytes: row.fileSizeBytes,
            description: row.description,
            uploadedBy: authorMap.get(row.uploadedBy) ?? fallbackAuthor(row.uploadedBy),
            isOwner,
            canView: uploadConfigured,
            canSaveOffline: uploadConfigured && row.mimeType === 'application/pdf',
            canDownloadOriginal: isOwner && uploadConfigured,
            canDelete: isOwner || access.isCreator,
            createdAt: toIsoString(row.createdAt)
          };
        }),
        uploadConfigured,
        maxFileSizeBytes: MAX_POD_FILE_SIZE_BYTES,
        allowedExtensions: ALLOWED_POD_FILE_EXTENSIONS
      };
    });
  }

  async uploadFile(
    user: AuthenticatedUser,
    podId: string,
    input: {
      buffer: Buffer;
      rawFilename: string | undefined;
      rawTitle?: string | undefined;
      rawDescription?: string | undefined;
    }
  ): Promise<PodSharedFileItem> {
    const validated = inspectAndValidatePodFileBuffer(input.buffer, input.rawFilename);
    const title = (input.rawTitle?.trim() || validated.sanitizedFilename.replace(/\.[^.]+$/, '') || validated.sanitizedFilename).slice(0, 140);
    const description = input.rawDescription?.trim() ? input.rawDescription.trim().slice(0, 400) : null;

    if (!title) {
      throw new BadRequestException('A file title is required.');
    }

    // Verify active membership BEFORE touching private R2 storage
    await this.databaseService.withUserContext(user, async (tx) => {
      await this.requireActivePodMember(tx, user.id, podId);
    });

    const objectKey = this.podFilesStorage.buildPodObjectKey(podId, validated.extension);
    await this.podFilesStorage.uploadObject({
      objectKey,
      buffer: input.buffer,
      mimeType: validated.mimeType
    });

    try {
      return await this.databaseService.withUserContext(user, async (tx) => {
        await this.requireActivePodMember(tx, user.id, podId);

        const [created] = await tx
          .insert(podSharedFiles)
          .values({
            podId,
            uploadedBy: user.id,
            title,
            originalFilename: validated.sanitizedFilename,
            storageObjectKey: objectKey,
            mimeType: validated.mimeType,
            fileSizeBytes: validated.sizeBytes,
            sha256Hex: validated.sha256Hex,
            description
          })
          .returning({
            id: podSharedFiles.id,
            podId: podSharedFiles.podId,
            uploadedBy: podSharedFiles.uploadedBy,
            title: podSharedFiles.title,
            originalFilename: podSharedFiles.originalFilename,
            mimeType: podSharedFiles.mimeType,
            fileSizeBytes: podSharedFiles.fileSizeBytes,
            description: podSharedFiles.description,
            createdAt: podSharedFiles.createdAt
          });

        if (!created) {
          throw new NotFoundException('Unable to save pod file metadata.');
        }

        const authorMap = await this.loadAuthorProfiles(tx, podId, [user.id]);
        const uploadConfigured = this.podFilesStorage.isConfigured();
        return {
          id: created.id,
          podId: created.podId,
          title: created.title,
          originalFilename: created.originalFilename,
          mimeType: created.mimeType,
          fileSizeBytes: created.fileSizeBytes,
          description: created.description,
          uploadedBy: authorMap.get(user.id) ?? fallbackAuthor(user.id),
          isOwner: true,
          canView: uploadConfigured,
          canSaveOffline: uploadConfigured && created.mimeType === 'application/pdf',
          canDownloadOriginal: uploadConfigured,
          canDelete: true,
          createdAt: toIsoString(created.createdAt)
        };
      });
    } catch (err) {
      // Compensating cleanup: never leave orphaned R2 objects if metadata insert fails
      await this.podFilesStorage.deleteObject(objectKey);
      throw err;
    }
  }

  private async authorizePodFile(
    user: AuthenticatedUser,
    podId: string,
    fileId: string,
    options: { requireOwner: boolean; requirePdf?: boolean }
  ): Promise<{
    id: string;
    originalFilename: string;
    storageObjectKey: string;
    mimeType: string;
    fileSizeBytes: number;
    uploadedBy: string;
  }> {
    return this.databaseService.withUserContext(user, async (tx) => {
      await this.requirePodMember(tx, user.id, podId);

      const [fileRow] = await tx
        .select({
          id: podSharedFiles.id,
          originalFilename: podSharedFiles.originalFilename,
          storageObjectKey: podSharedFiles.storageObjectKey,
          mimeType: podSharedFiles.mimeType,
          fileSizeBytes: podSharedFiles.fileSizeBytes,
          uploadedBy: podSharedFiles.uploadedBy
        })
        .from(podSharedFiles)
        .where(and(eq(podSharedFiles.id, fileId), eq(podSharedFiles.podId, podId)))
        .limit(1);

      if (!fileRow) {
        throw new NotFoundException('Shared file not found in this pod.');
      }

      if (options.requireOwner && !isVerifiedMaterialOwner(fileRow.uploadedBy, user.id)) {
        throw new ForbiddenException(
          'Only the member who uploaded this file can download the original copy.'
        );
      }

      if (options.requirePdf && fileRow.mimeType !== 'application/pdf') {
        throw new BadRequestException('Only verified PDF files can be saved for offline reading.');
      }

      return fileRow;
    });
  }

  async streamFileForView(
    user: AuthenticatedUser,
    podId: string,
    fileId: string,
    rangeHeader?: string
  ): Promise<StreamedPodFileResult> {
    const fileRow = await this.authorizePodFile(user, podId, fileId, { requireOwner: false });
    const media = await this.podFilesStorage.fetchObjectBytes({
      objectKey: fileRow.storageObjectKey,
      rangeHeader,
      fallbackContentType: fileRow.mimeType
    });
    return {
      media,
      filename: sanitizeHeaderFilename(fileRow.originalFilename),
      accessMode: 'view'
    };
  }

  async streamFileForOffline(
    user: AuthenticatedUser,
    podId: string,
    fileId: string
  ): Promise<StreamedPodFileResult> {
    const fileRow = await this.authorizePodFile(user, podId, fileId, {
      requireOwner: false,
      requirePdf: true
    });
    const media = await this.podFilesStorage.fetchObjectBytes({
      objectKey: fileRow.storageObjectKey,
      fallbackContentType: fileRow.mimeType
    });
    return {
      media,
      filename: sanitizeHeaderFilename(fileRow.originalFilename),
      accessMode: 'offline'
    };
  }

  async streamFileForOwnerDownload(
    user: AuthenticatedUser,
    podId: string,
    fileId: string
  ): Promise<StreamedPodFileResult> {
    const fileRow = await this.authorizePodFile(user, podId, fileId, { requireOwner: true });
    const media = await this.podFilesStorage.fetchObjectBytes({
      objectKey: fileRow.storageObjectKey,
      fallbackContentType: fileRow.mimeType
    });
    return {
      media,
      filename: sanitizeHeaderFilename(fileRow.originalFilename),
      accessMode: 'download'
    };
  }

  /**
   * Legacy signed-URL endpoint hardened to strictly enforce uploader-only ownership
   * so non-uploaders cannot bypass ownership checks or obtain reusable R2 URLs.
   */
  async getFileAccessUrl(
    user: AuthenticatedUser,
    podId: string,
    fileId: string,
    download = true
  ): Promise<PodFileAccessResponse> {
    const fileRow = await this.authorizePodFile(user, podId, fileId, { requireOwner: true });

    const signed = this.podFilesStorage.createSignedDownloadUrl({
      objectKey: fileRow.storageObjectKey,
      filename: fileRow.originalFilename,
      download
    });

    return {
      fileId: fileRow.id,
      url: signed.url,
      expiresAt: signed.expiresAt,
      filename: fileRow.originalFilename,
      mimeType: fileRow.mimeType,
      fileSizeBytes: fileRow.fileSizeBytes
    };
  }

  async deleteFile(
    user: AuthenticatedUser,
    podId: string,
    fileId: string
  ): Promise<DeleteWorkspaceResourceResponse> {
    const objectKey = await this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requirePodMember(tx, user.id, podId);

      const [existing] = await tx
        .select({
          id: podSharedFiles.id,
          uploadedBy: podSharedFiles.uploadedBy,
          storageObjectKey: podSharedFiles.storageObjectKey
        })
        .from(podSharedFiles)
        .where(and(eq(podSharedFiles.id, fileId), eq(podSharedFiles.podId, podId)))
        .limit(1);

      if (!existing) {
        throw new NotFoundException('Shared file not found in this pod.');
      }

      if (existing.uploadedBy !== user.id && !access.isCreator) {
        throw new ForbiddenException(
          'Only the member who uploaded this file or the pod leader can remove it.'
        );
      }

      await tx
        .delete(podSharedFiles)
        .where(and(eq(podSharedFiles.id, fileId), eq(podSharedFiles.podId, podId)));

      return existing.storageObjectKey;
    });

    await this.podFilesStorage.deleteObject(objectKey);
    return { id: fileId, removed: true };
  }

  // ---------------------------------------------------------------------------
  // Shared Materials (strictly references authorized published course_materials)
  // ---------------------------------------------------------------------------

  async listMaterials(
    user: AuthenticatedUser,
    podId: string
  ): Promise<ListPodMaterialsResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requirePodMember(tx, user.id, podId);

      const sharedRows = await tx
        .select({
          id: podSharedMaterials.id,
          podId: podSharedMaterials.podId,
          materialId: podSharedMaterials.materialId,
          topicId: podSharedMaterials.topicId,
          sharedBy: podSharedMaterials.sharedBy,
          note: podSharedMaterials.note,
          createdAt: podSharedMaterials.createdAt,
          title: courseMaterials.title,
          kind: courseMaterials.kind,
          academicSession: courseMaterials.academicSession,
          r2ObjectKey: courseMaterials.r2ObjectKey,
          uploadedBy: courseMaterials.uploadedBy,
          mimeType: courseMaterials.mimeType,
          fileSizeBytes: courseMaterials.fileSizeBytes,
          offlineTtlDays: courseMaterials.offlineTtlDays,
          topicTitle: courseTopics.title
        })
        .from(podSharedMaterials)
        .innerJoin(courseMaterials, eq(podSharedMaterials.materialId, courseMaterials.id))
        .leftJoin(courseTopics, eq(podSharedMaterials.topicId, courseTopics.id))
        .where(
          and(eq(podSharedMaterials.podId, podId), eq(courseMaterials.isPublished, true))
        )
        .orderBy(desc(podSharedMaterials.createdAt));

      const authorMap = await this.loadAuthorProfiles(
        tx,
        podId,
        sharedRows.map((row) => row.sharedBy)
      );

      const storageConfigured = this.podFilesStorage.isConfigured();
      const items: PodSharedMaterialItem[] = sharedRows.map((row) => {
        const hasValidKey =
          Boolean(row.r2ObjectKey?.trim()) &&
          !row.r2ObjectKey.includes('..') &&
          !row.r2ObjectKey.startsWith('/');
        const isPdf = row.mimeType.toLowerCase().includes('application/pdf');
        const isOwner = isVerifiedMaterialOwner(row.uploadedBy, user.id);
        const streamablePdf = storageConfigured && hasValidKey && isPdf;
        const canDownloadOriginal = isOwner && streamablePdf;
        return {
          id: row.id,
          podId: row.podId,
          materialId: row.materialId,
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
          topicId: row.topicId,
          topicTitle: row.topicTitle ?? null,
          note: row.note,
          sharedBy: authorMap.get(row.sharedBy) ?? fallbackAuthor(row.sharedBy),
          canRemove: row.sharedBy === user.id || access.isCreator,
          createdAt: toIsoString(row.createdAt)
        };
      });

      const sharedMaterialIds = new Set(items.map((item) => item.materialId));
      const courseMaterialRows = await tx
        .select({
          id: courseMaterials.id,
          title: courseMaterials.title,
          kind: courseMaterials.kind,
          academicSession: courseMaterials.academicSession,
          fileSizeBytes: courseMaterials.fileSizeBytes,
          courseOfferingId: courseMaterials.courseOfferingId
        })
        .from(courseMaterials)
        .where(
          and(
            eq(courseMaterials.canonicalCourseId, access.canonicalCourseId),
            eq(courseMaterials.isPublished, true)
          )
        )
        .orderBy(desc(courseMaterials.createdAt));

      const availableCourseMaterials: PodAvailableCourseMaterial[] = courseMaterialRows
        .filter(
          (row) => row.courseOfferingId === null || row.courseOfferingId === access.courseOfferingId
        )
        .map((row) => ({
          id: row.id,
          title: row.title,
          kind: row.kind,
          academicSession: row.academicSession,
          fileSizeBytes: Number(row.fileSizeBytes),
          downloadAvailable: false,
          alreadyShared: sharedMaterialIds.has(row.id)
        }));

      return { items, availableCourseMaterials };
    });
  }

  async shareMaterial(
    user: AuthenticatedUser,
    podId: string,
    input: SharePodMaterialInput
  ): Promise<PodSharedMaterialItem> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requireActivePodMember(tx, user.id, podId);

      const [material] = await tx
        .select({
          id: courseMaterials.id,
          canonicalCourseId: courseMaterials.canonicalCourseId,
          courseOfferingId: courseMaterials.courseOfferingId,
          title: courseMaterials.title,
          kind: courseMaterials.kind,
          academicSession: courseMaterials.academicSession,
          r2ObjectKey: courseMaterials.r2ObjectKey,
          uploadedBy: courseMaterials.uploadedBy,
          mimeType: courseMaterials.mimeType,
          fileSizeBytes: courseMaterials.fileSizeBytes,
          offlineTtlDays: courseMaterials.offlineTtlDays,
          isPublished: courseMaterials.isPublished
        })
        .from(courseMaterials)
        .where(and(eq(courseMaterials.id, input.materialId), eq(courseMaterials.isPublished, true)))
        .limit(1);

      if (!material) {
        throw new NotFoundException('Authorized course material not found.');
      }

      if (
        material.canonicalCourseId !== access.canonicalCourseId ||
        (material.courseOfferingId !== null &&
          material.courseOfferingId !== access.courseOfferingId)
      ) {
        throw new BadRequestException(
          'Only published materials belonging to this pod course can be shared here.'
        );
      }

      let topicTitle: string | null = null;
      if (input.topicId) {
        const [topic] = await tx
          .select({ id: courseTopics.id, title: courseTopics.title })
          .from(courseTopics)
          .where(
            and(
              eq(courseTopics.id, input.topicId),
              eq(courseTopics.canonicalCourseId, access.canonicalCourseId)
            )
          )
          .limit(1);
        if (!topic) {
          throw new BadRequestException('Selected topic does not belong to this course.');
        }
        topicTitle = topic.title;
      }

      const [existing] = await tx
        .select({ id: podSharedMaterials.id })
        .from(podSharedMaterials)
        .where(
          and(
            eq(podSharedMaterials.podId, podId),
            eq(podSharedMaterials.materialId, input.materialId)
          )
        )
        .limit(1);

      if (existing) {
        throw new ConflictException('This material is already shared in this pod.');
      }

      const [created] = await tx
        .insert(podSharedMaterials)
        .values({
          podId,
          materialId: input.materialId,
          topicId: input.topicId ?? null,
          sharedBy: user.id,
          note: input.note?.trim() || null
        })
        .returning({
          id: podSharedMaterials.id,
          createdAt: podSharedMaterials.createdAt
        });

      if (!created) {
        throw new NotFoundException('Unable to share course material.');
      }

      const authorMap = await this.loadAuthorProfiles(tx, podId, [user.id]);
      const storageConfigured = this.podFilesStorage.isConfigured();
      const hasValidKey =
        Boolean(material.r2ObjectKey?.trim()) &&
        !material.r2ObjectKey.includes('..') &&
        !material.r2ObjectKey.startsWith('/');
      const isPdf = material.mimeType.toLowerCase().includes('application/pdf');
      const isOwner = isVerifiedMaterialOwner(material.uploadedBy, user.id);
      const streamablePdf = storageConfigured && hasValidKey && isPdf;
      const canDownloadOriginal = isOwner && streamablePdf;
      return {
        id: created.id,
        podId,
        materialId: material.id,
        title: material.title,
        kind: material.kind,
        academicSession: material.academicSession,
        mimeType: material.mimeType,
        fileSizeBytes: Number(material.fileSizeBytes),
        offlineTtlDays: material.offlineTtlDays,
        isOwner,
        canView: streamablePdf,
        canSaveOffline: streamablePdf,
        canDownloadOriginal,
        downloadAvailable: canDownloadOriginal,
        topicId: input.topicId ?? null,
        topicTitle,
        note: input.note?.trim() || null,
        sharedBy: authorMap.get(user.id) ?? fallbackAuthor(user.id),
        canRemove: true,
        createdAt: toIsoString(created.createdAt)
      };
    });
  }

  async removeSharedMaterial(
    user: AuthenticatedUser,
    podId: string,
    sharedMaterialId: string
  ): Promise<DeleteWorkspaceResourceResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requirePodMember(tx, user.id, podId);

      const [existing] = await tx
        .select({ id: podSharedMaterials.id, sharedBy: podSharedMaterials.sharedBy })
        .from(podSharedMaterials)
        .where(
          and(eq(podSharedMaterials.id, sharedMaterialId), eq(podSharedMaterials.podId, podId))
        )
        .limit(1);

      if (!existing) {
        throw new NotFoundException('Shared material not found in this pod.');
      }

      if (existing.sharedBy !== user.id && !access.isCreator) {
        throw new ForbiddenException(
          'Only the member who shared this material or the pod leader can remove it.'
        );
      }

      await tx
        .delete(podSharedMaterials)
        .where(
          and(eq(podSharedMaterials.id, sharedMaterialId), eq(podSharedMaterials.podId, podId))
        );

      return { id: sharedMaterialId, removed: true };
    });
  }

  // ---------------------------------------------------------------------------
  // Shared Links
  // ---------------------------------------------------------------------------

  async listLinks(
    user: AuthenticatedUser,
    podId: string
  ): Promise<{ items: PodSharedLinkItem[] }> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requirePodMember(tx, user.id, podId);

      const rows = await tx
        .select({
          id: podSharedLinks.id,
          podId: podSharedLinks.podId,
          sharedBy: podSharedLinks.sharedBy,
          title: podSharedLinks.title,
          url: podSharedLinks.url,
          description: podSharedLinks.description,
          createdAt: podSharedLinks.createdAt,
          updatedAt: podSharedLinks.updatedAt
        })
        .from(podSharedLinks)
        .where(eq(podSharedLinks.podId, podId))
        .orderBy(desc(podSharedLinks.createdAt));

      const authorMap = await this.loadAuthorProfiles(
        tx,
        podId,
        rows.map((r) => r.sharedBy)
      );

      return {
        items: rows.map((row) => {
          const canManage = row.sharedBy === user.id || access.isCreator;
          return {
            id: row.id,
            podId: row.podId,
            title: row.title,
            url: row.url,
            description: row.description,
            sharedBy: authorMap.get(row.sharedBy) ?? fallbackAuthor(row.sharedBy),
            canEdit: access.status === 'active' && canManage,
            canDelete: canManage,
            createdAt: toIsoString(row.createdAt),
            updatedAt: toIsoString(row.updatedAt)
          };
        })
      };
    });
  }

  async createLink(
    user: AuthenticatedUser,
    podId: string,
    input: CreatePodLinkInput
  ): Promise<PodSharedLinkItem> {
    return this.databaseService.withUserContext(user, async (tx) => {
      await this.requireActivePodMember(tx, user.id, podId);

      const [created] = await tx
        .insert(podSharedLinks)
        .values({
          podId,
          sharedBy: user.id,
          title: input.title,
          url: input.url,
          description: input.description?.trim() || null
        })
        .returning({
          id: podSharedLinks.id,
          podId: podSharedLinks.podId,
          sharedBy: podSharedLinks.sharedBy,
          title: podSharedLinks.title,
          url: podSharedLinks.url,
          description: podSharedLinks.description,
          createdAt: podSharedLinks.createdAt,
          updatedAt: podSharedLinks.updatedAt
        });

      if (!created) {
        throw new NotFoundException('Unable to save shared link.');
      }

      const authorMap = await this.loadAuthorProfiles(tx, podId, [user.id]);
      return {
        id: created.id,
        podId: created.podId,
        title: created.title,
        url: created.url,
        description: created.description,
        sharedBy: authorMap.get(user.id) ?? fallbackAuthor(user.id),
        canEdit: true,
        canDelete: true,
        createdAt: toIsoString(created.createdAt),
        updatedAt: toIsoString(created.updatedAt)
      };
    });
  }

  async updateLink(
    user: AuthenticatedUser,
    podId: string,
    linkId: string,
    input: UpdatePodLinkInput
  ): Promise<PodSharedLinkItem> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requireActivePodMember(tx, user.id, podId);

      const [existing] = await tx
        .select({ id: podSharedLinks.id, sharedBy: podSharedLinks.sharedBy })
        .from(podSharedLinks)
        .where(and(eq(podSharedLinks.id, linkId), eq(podSharedLinks.podId, podId)))
        .limit(1);

      if (!existing) {
        throw new NotFoundException('Shared link not found in this pod.');
      }
      if (existing.sharedBy !== user.id && !access.isCreator) {
        throw new ForbiddenException(
          'Only the member who shared this link or the pod leader can edit it.'
        );
      }

      const updates: Partial<typeof podSharedLinks.$inferInsert> = { updatedAt: new Date() };
      if (input.title !== undefined) updates.title = input.title;
      if (input.url !== undefined) updates.url = input.url;
      if (input.description !== undefined) {
        updates.description = input.description?.trim() || null;
      }

      const [updated] = await tx
        .update(podSharedLinks)
        .set(updates)
        .where(and(eq(podSharedLinks.id, linkId), eq(podSharedLinks.podId, podId)))
        .returning({
          id: podSharedLinks.id,
          podId: podSharedLinks.podId,
          sharedBy: podSharedLinks.sharedBy,
          title: podSharedLinks.title,
          url: podSharedLinks.url,
          description: podSharedLinks.description,
          createdAt: podSharedLinks.createdAt,
          updatedAt: podSharedLinks.updatedAt
        });

      if (!updated) {
        throw new NotFoundException('Shared link not found in this pod.');
      }

      const authorMap = await this.loadAuthorProfiles(tx, podId, [updated.sharedBy]);
      return {
        id: updated.id,
        podId: updated.podId,
        title: updated.title,
        url: updated.url,
        description: updated.description,
        sharedBy: authorMap.get(updated.sharedBy) ?? fallbackAuthor(updated.sharedBy),
        canEdit: true,
        canDelete: true,
        createdAt: toIsoString(updated.createdAt),
        updatedAt: toIsoString(updated.updatedAt)
      };
    });
  }

  async deleteLink(
    user: AuthenticatedUser,
    podId: string,
    linkId: string
  ): Promise<DeleteWorkspaceResourceResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requirePodMember(tx, user.id, podId);

      const [existing] = await tx
        .select({ id: podSharedLinks.id, sharedBy: podSharedLinks.sharedBy })
        .from(podSharedLinks)
        .where(and(eq(podSharedLinks.id, linkId), eq(podSharedLinks.podId, podId)))
        .limit(1);

      if (!existing) {
        throw new NotFoundException('Shared link not found in this pod.');
      }
      if (existing.sharedBy !== user.id && !access.isCreator) {
        throw new ForbiddenException(
          'Only the member who shared this link or the pod leader can remove it.'
        );
      }

      await tx
        .delete(podSharedLinks)
        .where(and(eq(podSharedLinks.id, linkId), eq(podSharedLinks.podId, podId)));

      return { id: linkId, removed: true };
    });
  }

  // ---------------------------------------------------------------------------
  // Shared Notes (strictly separate from private student_topic_notes)
  // ---------------------------------------------------------------------------

  async listNotes(
    user: AuthenticatedUser,
    podId: string
  ): Promise<{ items: PodSharedNoteItem[] }> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requirePodMember(tx, user.id, podId);

      const rows = await tx
        .select({
          id: podSharedNotes.id,
          podId: podSharedNotes.podId,
          authorId: podSharedNotes.authorId,
          title: podSharedNotes.title,
          content: podSharedNotes.content,
          createdAt: podSharedNotes.createdAt,
          updatedAt: podSharedNotes.updatedAt
        })
        .from(podSharedNotes)
        .where(eq(podSharedNotes.podId, podId))
        .orderBy(desc(podSharedNotes.updatedAt));

      const authorMap = await this.loadAuthorProfiles(
        tx,
        podId,
        rows.map((r) => r.authorId)
      );

      return {
        items: rows.map((row) => {
          const canManage = row.authorId === user.id || access.isCreator;
          return {
            id: row.id,
            podId: row.podId,
            title: row.title,
            content: row.content,
            author: authorMap.get(row.authorId) ?? fallbackAuthor(row.authorId),
            canEdit: access.status === 'active' && canManage,
            canDelete: canManage,
            createdAt: toIsoString(row.createdAt),
            updatedAt: toIsoString(row.updatedAt)
          };
        })
      };
    });
  }

  async createNote(
    user: AuthenticatedUser,
    podId: string,
    input: CreatePodNoteInput
  ): Promise<PodSharedNoteItem> {
    return this.databaseService.withUserContext(user, async (tx) => {
      await this.requireActivePodMember(tx, user.id, podId);

      const [created] = await tx
        .insert(podSharedNotes)
        .values({
          podId,
          authorId: user.id,
          title: input.title,
          content: input.content
        })
        .returning({
          id: podSharedNotes.id,
          podId: podSharedNotes.podId,
          authorId: podSharedNotes.authorId,
          title: podSharedNotes.title,
          content: podSharedNotes.content,
          createdAt: podSharedNotes.createdAt,
          updatedAt: podSharedNotes.updatedAt
        });

      if (!created) {
        throw new NotFoundException('Unable to save shared note.');
      }

      const authorMap = await this.loadAuthorProfiles(tx, podId, [user.id]);
      return {
        id: created.id,
        podId: created.podId,
        title: created.title,
        content: created.content,
        author: authorMap.get(user.id) ?? fallbackAuthor(user.id),
        canEdit: true,
        canDelete: true,
        createdAt: toIsoString(created.createdAt),
        updatedAt: toIsoString(created.updatedAt)
      };
    });
  }

  async updateNote(
    user: AuthenticatedUser,
    podId: string,
    noteId: string,
    input: UpdatePodNoteInput
  ): Promise<PodSharedNoteItem> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requireActivePodMember(tx, user.id, podId);

      const [existing] = await tx
        .select({ id: podSharedNotes.id, authorId: podSharedNotes.authorId })
        .from(podSharedNotes)
        .where(and(eq(podSharedNotes.id, noteId), eq(podSharedNotes.podId, podId)))
        .limit(1);

      if (!existing) {
        throw new NotFoundException('Shared note not found in this pod.');
      }
      if (existing.authorId !== user.id && !access.isCreator) {
        throw new ForbiddenException(
          'Only the note author or pod leader can edit this shared note.'
        );
      }

      const updates: Partial<typeof podSharedNotes.$inferInsert> = { updatedAt: new Date() };
      if (input.title !== undefined) updates.title = input.title;
      if (input.content !== undefined) updates.content = input.content;

      const [updated] = await tx
        .update(podSharedNotes)
        .set(updates)
        .where(and(eq(podSharedNotes.id, noteId), eq(podSharedNotes.podId, podId)))
        .returning({
          id: podSharedNotes.id,
          podId: podSharedNotes.podId,
          authorId: podSharedNotes.authorId,
          title: podSharedNotes.title,
          content: podSharedNotes.content,
          createdAt: podSharedNotes.createdAt,
          updatedAt: podSharedNotes.updatedAt
        });

      if (!updated) {
        throw new NotFoundException('Shared note not found in this pod.');
      }

      const authorMap = await this.loadAuthorProfiles(tx, podId, [updated.authorId]);
      return {
        id: updated.id,
        podId: updated.podId,
        title: updated.title,
        content: updated.content,
        author: authorMap.get(updated.authorId) ?? fallbackAuthor(updated.authorId),
        canEdit: true,
        canDelete: true,
        createdAt: toIsoString(updated.createdAt),
        updatedAt: toIsoString(updated.updatedAt)
      };
    });
  }

  async deleteNote(
    user: AuthenticatedUser,
    podId: string,
    noteId: string
  ): Promise<DeleteWorkspaceResourceResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requirePodMember(tx, user.id, podId);

      const [existing] = await tx
        .select({ id: podSharedNotes.id, authorId: podSharedNotes.authorId })
        .from(podSharedNotes)
        .where(and(eq(podSharedNotes.id, noteId), eq(podSharedNotes.podId, podId)))
        .limit(1);

      if (!existing) {
        throw new NotFoundException('Shared note not found in this pod.');
      }
      if (existing.authorId !== user.id && !access.isCreator) {
        throw new ForbiddenException(
          'Only the note author or pod leader can delete this shared note.'
        );
      }

      await tx
        .delete(podSharedNotes)
        .where(and(eq(podSharedNotes.id, noteId), eq(podSharedNotes.podId, podId)));

      return { id: noteId, removed: true };
    });
  }

  // ---------------------------------------------------------------------------
  // Persistent Paginated Pod Messaging (reuses public.chat_threads & chat_messages)
  // ---------------------------------------------------------------------------

  async uploadMessageMedia(
    user: AuthenticatedUser,
    podId: string,
    input: {
      buffer: Buffer;
      rawFilename: string | undefined;
      mediaKind: 'image' | 'voice_note';
      durationSec?: number | null;
      width?: number | null;
      height?: number | null;
    }
  ): Promise<UploadedPodMessageMediaResponse> {
    const validated = inspectAndValidatePodMessageMediaBuffer(
      input.buffer,
      input.rawFilename,
      input.mediaKind
    );

    let normalizedDuration: number | null = null;
    if (input.mediaKind === 'voice_note') {
      const rawDur = input.durationSec ?? 1;
      if (!Number.isInteger(rawDur) || rawDur < 1 || rawDur > MAX_POD_VOICE_DURATION_SEC) {
        throw new BadRequestException(
          `Voice note duration must be between 1 and ${MAX_POD_VOICE_DURATION_SEC} seconds.`
        );
      }
      normalizedDuration = rawDur;
    }

    const normalizeDim = (val: number | null | undefined): number | null => {
      if (val === null || val === undefined) return null;
      if (!Number.isInteger(val) || val < 1 || val > 10000) return null;
      return val;
    };
    const width = input.mediaKind === 'image' ? normalizeDim(input.width) : null;
    const height = input.mediaKind === 'image' ? normalizeDim(input.height) : null;

    // Verify active pod membership & resolve thread BEFORE touching private R2
    const threadId = await this.databaseService.withUserContext(user, async (tx) => {
      await this.requireActivePodMember(tx, user.id, podId);
      return this.resolvePodThreadId(tx, podId);
    });

    const objectKey = this.podFilesStorage.buildPodMessageMediaObjectKey(podId, validated.extension);
    await this.podFilesStorage.uploadObject({
      objectKey,
      buffer: input.buffer,
      mimeType: validated.mimeType
    });

    try {
      return await this.databaseService.withUserContext(user, async (tx) => {
        await this.requireActivePodMember(tx, user.id, podId);

        const [created] = await tx
          .insert(chatMessageAttachments)
          .values({
            podId,
            threadId,
            messageId: null,
            uploaderId: user.id,
            kind: validated.kind,
            storageObjectKey: objectKey,
            originalFilename: validated.sanitizedFilename,
            mimeType: validated.mimeType,
            fileSizeBytes: validated.sizeBytes,
            sha256Hex: validated.sha256Hex,
            durationSec: normalizedDuration,
            width,
            height,
            sortOrder: 0
          })
          .returning({
            id: chatMessageAttachments.id,
            podId: chatMessageAttachments.podId,
            kind: chatMessageAttachments.kind,
            mimeType: chatMessageAttachments.mimeType,
            originalFilename: chatMessageAttachments.originalFilename,
            fileSizeBytes: chatMessageAttachments.fileSizeBytes,
            durationSec: chatMessageAttachments.durationSec,
            width: chatMessageAttachments.width,
            height: chatMessageAttachments.height,
            sortOrder: chatMessageAttachments.sortOrder,
            createdAt: chatMessageAttachments.createdAt
          });

        if (!created) {
          throw new NotFoundException('Unable to save message attachment metadata.');
        }

        return {
          id: created.id,
          podId: created.podId,
          kind: created.kind,
          mimeType: created.mimeType,
          originalFilename: created.originalFilename,
          fileSizeBytes: created.fileSizeBytes,
          durationSec: created.durationSec,
          width: created.width,
          height: created.height,
          sortOrder: created.sortOrder,
          createdAt: toIsoString(created.createdAt)
        };
      });
    } catch (err) {
      await this.podFilesStorage.deleteObject(objectKey);
      throw err;
    }
  }

  async discardMessageMedia(
    user: AuthenticatedUser,
    podId: string,
    attachmentId: string
  ): Promise<DeleteWorkspaceResourceResponse> {
    const objectKey = await this.databaseService.withUserContext(user, async (tx) => {
      await this.requirePodMember(tx, user.id, podId);

      const [row] = await tx
        .select({
          id: chatMessageAttachments.id,
          uploaderId: chatMessageAttachments.uploaderId,
          messageId: chatMessageAttachments.messageId,
          storageObjectKey: chatMessageAttachments.storageObjectKey
        })
        .from(chatMessageAttachments)
        .where(
          and(
            eq(chatMessageAttachments.id, attachmentId),
            eq(chatMessageAttachments.podId, podId)
          )
        )
        .limit(1);

      if (!row) {
        throw new NotFoundException('Attachment not found in this pod.');
      }
      if (!isVerifiedMaterialOwner(row.uploaderId, user.id)) {
        throw new ForbiddenException('Only the uploader can discard this attachment.');
      }
      if (row.messageId !== null) {
        throw new BadRequestException('Cannot discard an attachment that has already been sent.');
      }

      await tx
        .delete(chatMessageAttachments)
        .where(
          and(
            eq(chatMessageAttachments.id, attachmentId),
            eq(chatMessageAttachments.podId, podId),
            isNull(chatMessageAttachments.messageId)
          )
        );

      return row.storageObjectKey;
    });

    await this.podFilesStorage.deleteObject(objectKey);
    return { id: attachmentId, removed: true };
  }

  async streamMessageMedia(
    user: AuthenticatedUser,
    podId: string,
    attachmentId: string,
    rangeHeader?: string
  ): Promise<{ media: FetchedMediaObject; filename: string }> {
    const attachment = await this.databaseService.withUserContext(user, async (tx) => {
      await this.requirePodMember(tx, user.id, podId);

      const [row] = await tx
        .select({
          id: chatMessageAttachments.id,
          messageId: chatMessageAttachments.messageId,
          uploaderId: chatMessageAttachments.uploaderId,
          storageObjectKey: chatMessageAttachments.storageObjectKey,
          originalFilename: chatMessageAttachments.originalFilename,
          mimeType: chatMessageAttachments.mimeType
        })
        .from(chatMessageAttachments)
        .where(
          and(
            eq(chatMessageAttachments.id, attachmentId),
            eq(chatMessageAttachments.podId, podId)
          )
        )
        .limit(1);

      if (!row) {
        throw new NotFoundException('Message attachment not found in this pod.');
      }

      if (row.messageId === null) {
        if (!isVerifiedMaterialOwner(row.uploaderId, user.id)) {
          throw new ForbiddenException('Only the uploader can preview an unsent attachment.');
        }
      } else {
        const [parentMsg] = await tx
          .select({ deletedAt: chatMessages.deletedAt })
          .from(chatMessages)
          .where(eq(chatMessages.id, row.messageId))
          .limit(1);
        if (!parentMsg || parentMsg.deletedAt !== null) {
          throw new NotFoundException('This message attachment is no longer available.');
        }
      }

      return row;
    });

    const media = await this.podFilesStorage.fetchObjectBytes({
      objectKey: attachment.storageObjectKey,
      rangeHeader,
      fallbackContentType: attachment.mimeType
    });

    return {
      media,
      filename: sanitizeHeaderFilename(attachment.originalFilename)
    };
  }

  async listMessages(
    user: AuthenticatedUser,
    podId: string,
    query: ListPodMessagesQuery
  ): Promise<ListPodMessagesResponse> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requirePodMember(tx, user.id, podId);
      const threadId = await this.resolvePodThreadId(tx, podId);

      type RawMessageRow = {
        id: string;
        threadId: string;
        senderId: string;
        kind: 'text' | 'voice_note' | 'image';
        body: string | null;
        voiceDurationSec: number | null;
        replyToMessageId: string | null;
        editedAt: Date | null;
        deletedAt: Date | null;
        createdAt: Date;
      };

      const selectColumns = {
        id: chatMessages.id,
        threadId: chatMessages.threadId,
        senderId: chatMessages.senderId,
        kind: chatMessages.kind,
        body: chatMessages.body,
        voiceDurationSec: chatMessages.voiceDurationSec,
        replyToMessageId: chatMessages.replyToMessageId,
        editedAt: chatMessages.editedAt,
        deletedAt: chatMessages.deletedAt,
        createdAt: chatMessages.createdAt
      };

      let chronological: RawMessageRow[] = [];
      let hasMoreOlder = false;
      let hasMoreNewer = false;

      if (query.aroundMessageId) {
        const [target] = await tx
          .select(selectColumns)
          .from(chatMessages)
          .where(
            and(
              eq(chatMessages.threadId, threadId),
              eq(chatMessages.id, query.aroundMessageId)
            )
          )
          .limit(1);

        if (!target) {
          throw new NotFoundException('Original message is no longer available.');
        }

        const halfWindow = Math.max(5, Math.floor(query.limit / 2));
        const olderRowsDesc = await tx
          .select(selectColumns)
          .from(chatMessages)
          .where(
            and(
              eq(chatMessages.threadId, threadId),
              or(
                lt(chatMessages.createdAt, target.createdAt),
                and(eq(chatMessages.createdAt, target.createdAt), lt(chatMessages.id, target.id))
              )!
            )
          )
          .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
          .limit(halfWindow + 1);

        hasMoreOlder = olderRowsDesc.length > halfWindow;
        const olderSlice = hasMoreOlder ? olderRowsDesc.slice(0, halfWindow) : olderRowsDesc;

        const newerRowsAsc = await tx
          .select(selectColumns)
          .from(chatMessages)
          .where(
            and(
              eq(chatMessages.threadId, threadId),
              or(
                gt(chatMessages.createdAt, target.createdAt),
                and(eq(chatMessages.createdAt, target.createdAt), gt(chatMessages.id, target.id))
              )!
            )
          )
          .orderBy(asc(chatMessages.createdAt), asc(chatMessages.id))
          .limit(halfWindow + 1);

        hasMoreNewer = newerRowsAsc.length > halfWindow;
        const newerSlice = hasMoreNewer ? newerRowsAsc.slice(0, halfWindow) : newerRowsAsc;

        chronological = [...[...olderSlice].reverse(), target, ...newerSlice];
      } else {
        const conditions = [eq(chatMessages.threadId, threadId)];
        if (query.afterCreatedAt) {
          conditions.push(gt(chatMessages.createdAt, new Date(query.afterCreatedAt)));
        } else if (query.beforeCreatedAt) {
          const beforeDate = new Date(query.beforeCreatedAt);
          if (query.beforeId) {
            conditions.push(
              or(
                lt(chatMessages.createdAt, beforeDate),
                and(eq(chatMessages.createdAt, beforeDate), lt(chatMessages.id, query.beforeId))
              )!
            );
          } else {
            conditions.push(lt(chatMessages.createdAt, beforeDate));
          }
        }

        const fetchLimit = query.limit + 1;
        const rawRows = await tx
          .select(selectColumns)
          .from(chatMessages)
          .where(and(...conditions))
          .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
          .limit(fetchLimit);

        hasMoreOlder = !query.afterCreatedAt && rawRows.length > query.limit;
        const pageDesc = hasMoreOlder ? rawRows.slice(0, query.limit) : rawRows;
        chronological = [...pageDesc].reverse();
      }

      const items = await this.hydrateMessageItems(
        tx,
        podId,
        threadId,
        user.id,
        access.status,
        chronological
      );

      const oldest = items[0] ?? null;
      return {
        threadId,
        items,
        hasMoreOlder,
        hasMoreNewer,
        nextBeforeCursor:
          hasMoreOlder && oldest ? { createdAt: oldest.createdAt, id: oldest.id } : null,
        mediaUploadConfigured: this.podFilesStorage.isConfigured(),
        maxImageSizeBytes: MAX_POD_MESSAGE_IMAGE_BYTES,
        maxVoiceSizeBytes: MAX_POD_MESSAGE_VOICE_BYTES,
        maxImagesPerMessage: MAX_POD_MESSAGE_IMAGES_PER_MESSAGE,
        maxVoiceDurationSec: MAX_POD_VOICE_DURATION_SEC
      };
    });
  }

  async sendMessage(
    user: AuthenticatedUser,
    podId: string,
    input: SendPodMessageInput
  ): Promise<PodMessageItem> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requireActivePodMember(tx, user.id, podId);
      const threadId = await this.resolvePodThreadId(tx, podId);

      const clientMutationId = input.clientMutationId?.trim() || null;
      const bodyText = (input.body ?? '').trim();
      const uniqueAttachmentIds = Array.from(new Set(input.attachmentIds ?? []));

      if (!bodyText && uniqueAttachmentIds.length === 0) {
        throw new BadRequestException(
          'Enter a message or attach an image or voice note before sending.'
        );
      }

      // Concurrency-safe deduplication pre-check for retried submissions
      if (clientMutationId) {
        const [existingByMutation] = await tx
          .select({
            id: chatMessages.id,
            threadId: chatMessages.threadId,
            senderId: chatMessages.senderId,
            kind: chatMessages.kind,
            body: chatMessages.body,
            voiceDurationSec: chatMessages.voiceDurationSec,
            replyToMessageId: chatMessages.replyToMessageId,
            editedAt: chatMessages.editedAt,
            deletedAt: chatMessages.deletedAt,
            createdAt: chatMessages.createdAt
          })
          .from(chatMessages)
          .where(
            and(
              eq(chatMessages.threadId, threadId),
              eq(chatMessages.senderId, user.id),
              eq(chatMessages.clientMutationId, clientMutationId)
            )
          )
          .limit(1);

        if (existingByMutation) {
          const [hydrated] = await this.hydrateMessageItems(tx, podId, threadId, user.id, access.status, [
            existingByMutation
          ]);
          if (hydrated) return hydrated;
        }
      }

      // Verify quoted reply belongs to THIS pod thread (blocks cross-pod quoting)
      if (input.replyToMessageId) {
        const [found] = await tx
          .select({ id: chatMessages.id })
          .from(chatMessages)
          .where(
            and(
              eq(chatMessages.id, input.replyToMessageId),
              eq(chatMessages.threadId, threadId)
            )
          )
          .limit(1);
        if (!found) {
          throw new BadRequestException('Replied message was not found in this pod conversation.');
        }
      }

      // Verify all attachmentIds belong to THIS pod, THIS thread, THIS uploader, and are unstaged
      let stagedAttachments: Array<{
        id: string;
        kind: 'image' | 'voice_note';
        storageObjectKey: string;
        durationSec: number | null;
      }> = [];

      if (uniqueAttachmentIds.length > 0) {
        const foundAttachments = await tx
          .select({
            id: chatMessageAttachments.id,
            kind: chatMessageAttachments.kind,
            storageObjectKey: chatMessageAttachments.storageObjectKey,
            durationSec: chatMessageAttachments.durationSec
          })
          .from(chatMessageAttachments)
          .where(
            and(
              inArray(chatMessageAttachments.id, uniqueAttachmentIds),
              eq(chatMessageAttachments.podId, podId),
              eq(chatMessageAttachments.threadId, threadId),
              eq(chatMessageAttachments.uploaderId, user.id),
              isNull(chatMessageAttachments.messageId)
            )
          );

        if (foundAttachments.length !== uniqueAttachmentIds.length) {
          throw new BadRequestException(
            'One or more attachments are invalid, already sent, or do not belong to this pod.'
          );
        }

        const byId = new Map(foundAttachments.map((a) => [a.id, a]));
        stagedAttachments = uniqueAttachmentIds
          .map((id) => byId.get(id))
          .filter((a): a is NonNullable<typeof a> => Boolean(a));

        const voiceAttachments = stagedAttachments.filter((a) => a.kind === 'voice_note');
        const imageAttachments = stagedAttachments.filter((a) => a.kind === 'image');

        if (voiceAttachments.length > 1) {
          throw new BadRequestException('Attach only one voice note per message.');
        }
        if (voiceAttachments.length > 0 && imageAttachments.length > 0) {
          throw new BadRequestException('Send voice notes and image attachments separately.');
        }
        if (imageAttachments.length > MAX_POD_MESSAGE_IMAGES_PER_MESSAGE) {
          throw new BadRequestException(
            `You can attach up to ${MAX_POD_MESSAGE_IMAGES_PER_MESSAGE} images per message.`
          );
        }
      }

      const voiceAttachment = stagedAttachments.find((a) => a.kind === 'voice_note') ?? null;
      const messageKind: 'text' | 'voice_note' | 'image' = voiceAttachment
        ? 'voice_note'
        : stagedAttachments.length > 0
          ? 'image'
          : 'text';

      let createdRow:
        | {
            id: string;
            threadId: string;
            senderId: string;
            kind: 'text' | 'voice_note' | 'image';
            body: string | null;
            voiceDurationSec: number | null;
            replyToMessageId: string | null;
            editedAt: Date | null;
            deletedAt: Date | null;
            createdAt: Date;
          }
        | undefined;

      try {
        const [inserted] = await tx
          .insert(chatMessages)
          .values({
            threadId,
            senderId: user.id,
            kind: messageKind,
            body: bodyText || null,
            voiceNoteR2Key: voiceAttachment?.storageObjectKey ?? null,
            voiceDurationSec: voiceAttachment?.durationSec ?? null,
            replyToMessageId: input.replyToMessageId ?? null,
            clientMutationId
          })
          .returning({
            id: chatMessages.id,
            threadId: chatMessages.threadId,
            senderId: chatMessages.senderId,
            kind: chatMessages.kind,
            body: chatMessages.body,
            voiceDurationSec: chatMessages.voiceDurationSec,
            replyToMessageId: chatMessages.replyToMessageId,
            editedAt: chatMessages.editedAt,
            deletedAt: chatMessages.deletedAt,
            createdAt: chatMessages.createdAt
          });
        createdRow = inserted;
      } catch (err) {
        const pgCode =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (pgCode === '23505' && clientMutationId) {
          const [existing] = await tx
            .select({
              id: chatMessages.id,
              threadId: chatMessages.threadId,
              senderId: chatMessages.senderId,
              kind: chatMessages.kind,
              body: chatMessages.body,
              voiceDurationSec: chatMessages.voiceDurationSec,
              replyToMessageId: chatMessages.replyToMessageId,
              editedAt: chatMessages.editedAt,
              deletedAt: chatMessages.deletedAt,
              createdAt: chatMessages.createdAt
            })
            .from(chatMessages)
            .where(
              and(
                eq(chatMessages.threadId, threadId),
                eq(chatMessages.senderId, user.id),
                eq(chatMessages.clientMutationId, clientMutationId)
              )
            )
            .limit(1);
          if (existing) {
            const [hydrated] = await this.hydrateMessageItems(tx, podId, threadId, user.id, access.status, [
              existing
            ]);
            if (hydrated) return hydrated;
          }
        }
        throw err;
      }

      if (!createdRow) {
        throw new NotFoundException('Unable to send message.');
      }

      for (let idx = 0; idx < stagedAttachments.length; idx += 1) {
        const att = stagedAttachments[idx]!;
        await tx
          .update(chatMessageAttachments)
          .set({
            messageId: createdRow.id,
            sortOrder: idx
          })
          .where(
            and(
              eq(chatMessageAttachments.id, att.id),
              eq(chatMessageAttachments.podId, podId),
              eq(chatMessageAttachments.uploaderId, user.id),
              isNull(chatMessageAttachments.messageId)
            )
          );
      }

      const [hydrated] = await this.hydrateMessageItems(tx, podId, threadId, user.id, access.status, [
        createdRow
      ]);
      if (!hydrated) {
        throw new NotFoundException('Unable to load created message.');
      }
      return hydrated;
    });
  }

  async editMessage(
    user: AuthenticatedUser,
    podId: string,
    messageId: string,
    input: EditPodMessageInput
  ): Promise<PodMessageItem> {
    return this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requireActivePodMember(tx, user.id, podId);
      const threadId = await this.resolvePodThreadId(tx, podId);

      const [existing] = await tx
        .select({
          id: chatMessages.id,
          senderId: chatMessages.senderId,
          kind: chatMessages.kind,
          deletedAt: chatMessages.deletedAt
        })
        .from(chatMessages)
        .where(and(eq(chatMessages.id, messageId), eq(chatMessages.threadId, threadId)))
        .limit(1);

      if (!existing) {
        throw new NotFoundException('Message not found in this pod conversation.');
      }
      if (!isVerifiedMaterialOwner(existing.senderId, user.id)) {
        throw new ForbiddenException('You can only edit your own messages.');
      }
      if (existing.deletedAt !== null) {
        throw new BadRequestException('Deleted messages cannot be edited.');
      }
      if (existing.kind === 'voice_note') {
        throw new BadRequestException('Voice notes cannot be edited.');
      }

      const [updated] = await tx
        .update(chatMessages)
        .set({
          body: input.body.trim(),
          editedAt: new Date()
        })
        .where(and(eq(chatMessages.id, messageId), eq(chatMessages.threadId, threadId)))
        .returning({
          id: chatMessages.id,
          threadId: chatMessages.threadId,
          senderId: chatMessages.senderId,
          kind: chatMessages.kind,
          body: chatMessages.body,
          voiceDurationSec: chatMessages.voiceDurationSec,
          replyToMessageId: chatMessages.replyToMessageId,
          editedAt: chatMessages.editedAt,
          deletedAt: chatMessages.deletedAt,
          createdAt: chatMessages.createdAt
        });

      if (!updated) {
        throw new NotFoundException('Unable to update message.');
      }

      const [hydrated] = await this.hydrateMessageItems(tx, podId, threadId, user.id, access.status, [
        updated
      ]);
      if (!hydrated) {
        throw new NotFoundException('Unable to load updated message.');
      }
      return hydrated;
    });
  }

  async deleteMessage(
    user: AuthenticatedUser,
    podId: string,
    messageId: string
  ): Promise<PodMessageItem> {
    const result = await this.databaseService.withUserContext(user, async (tx) => {
      const access = await this.requirePodMember(tx, user.id, podId);
      const threadId = await this.resolvePodThreadId(tx, podId);

      const [existing] = await tx
        .select({
          id: chatMessages.id,
          threadId: chatMessages.threadId,
          senderId: chatMessages.senderId,
          kind: chatMessages.kind,
          body: chatMessages.body,
          voiceNoteR2Key: chatMessages.voiceNoteR2Key,
          voiceDurationSec: chatMessages.voiceDurationSec,
          replyToMessageId: chatMessages.replyToMessageId,
          editedAt: chatMessages.editedAt,
          deletedAt: chatMessages.deletedAt,
          createdAt: chatMessages.createdAt
        })
        .from(chatMessages)
        .where(and(eq(chatMessages.id, messageId), eq(chatMessages.threadId, threadId)))
        .limit(1);

      if (!existing) {
        throw new NotFoundException('Message not found in this pod conversation.');
      }
      if (!isVerifiedMaterialOwner(existing.senderId, user.id)) {
        throw new ForbiddenException('You can only delete your own messages.');
      }

      if (existing.deletedAt !== null) {
        const [hydrated] = await this.hydrateMessageItems(tx, podId, threadId, user.id, access.status, [
          existing
        ]);
        return { message: hydrated!, keysToDelete: [] as string[] };
      }

      const attachedRows = await tx
        .select({ storageObjectKey: chatMessageAttachments.storageObjectKey })
        .from(chatMessageAttachments)
        .where(
          and(
            eq(chatMessageAttachments.messageId, messageId),
            eq(chatMessageAttachments.podId, podId)
          )
        );

      const keysToDelete = Array.from(
        new Set([
          ...attachedRows.map((a) => a.storageObjectKey),
          ...(existing.voiceNoteR2Key ? [existing.voiceNoteR2Key] : [])
        ])
      );

      if (attachedRows.length > 0) {
        await tx
          .delete(chatMessageAttachments)
          .where(
            and(
              eq(chatMessageAttachments.messageId, messageId),
              eq(chatMessageAttachments.podId, podId)
            )
          );
      }

      const [deleted] = await tx
        .update(chatMessages)
        .set({
          body: null,
          voiceNoteR2Key: null,
          voiceDurationSec: null,
          deletedAt: new Date()
        })
        .where(and(eq(chatMessages.id, messageId), eq(chatMessages.threadId, threadId)))
        .returning({
          id: chatMessages.id,
          threadId: chatMessages.threadId,
          senderId: chatMessages.senderId,
          kind: chatMessages.kind,
          body: chatMessages.body,
          voiceDurationSec: chatMessages.voiceDurationSec,
          replyToMessageId: chatMessages.replyToMessageId,
          editedAt: chatMessages.editedAt,
          deletedAt: chatMessages.deletedAt,
          createdAt: chatMessages.createdAt
        });

      if (!deleted) {
        throw new NotFoundException('Unable to delete message.');
      }

      const [hydrated] = await this.hydrateMessageItems(tx, podId, threadId, user.id, access.status, [
        deleted
      ]);
      return { message: hydrated!, keysToDelete };
    });

    for (const key of result.keysToDelete) {
      await this.podFilesStorage.deleteObject(key);
    }

    return result.message;
  }

  private async hydrateMessageItems(
    tx: UserScopedDatabase,
    podId: string,
    threadId: string,
    userId: string,
    podStatus: 'active' | 'inactive',
    rows: Array<{
      id: string;
      threadId: string;
      senderId: string;
      kind: 'text' | 'voice_note' | 'image';
      body: string | null;
      voiceDurationSec: number | null;
      replyToMessageId: string | null;
      editedAt: Date | null;
      deletedAt: Date | null;
      createdAt: Date;
    }>
  ): Promise<PodMessageItem[]> {
    if (rows.length === 0) return [];

    const messageIds = rows.map((r) => r.id);
    const attachmentRows = await tx
      .select({
        id: chatMessageAttachments.id,
        messageId: chatMessageAttachments.messageId,
        kind: chatMessageAttachments.kind,
        mimeType: chatMessageAttachments.mimeType,
        originalFilename: chatMessageAttachments.originalFilename,
        fileSizeBytes: chatMessageAttachments.fileSizeBytes,
        durationSec: chatMessageAttachments.durationSec,
        width: chatMessageAttachments.width,
        height: chatMessageAttachments.height,
        sortOrder: chatMessageAttachments.sortOrder
      })
      .from(chatMessageAttachments)
      .where(
        and(
          eq(chatMessageAttachments.podId, podId),
          inArray(chatMessageAttachments.messageId, messageIds)
        )
      )
      .orderBy(asc(chatMessageAttachments.sortOrder), asc(chatMessageAttachments.createdAt));

    const attachmentsByMessageId = new Map<string, PodMessageAttachmentItem[]>();
    for (const att of attachmentRows) {
      if (!att.messageId) continue;
      const list = attachmentsByMessageId.get(att.messageId) ?? [];
      list.push({
        id: att.id,
        kind: att.kind,
        mimeType: att.mimeType,
        originalFilename: att.originalFilename,
        fileSizeBytes: att.fileSizeBytes,
        durationSec: att.durationSec,
        width: att.width,
        height: att.height,
        sortOrder: att.sortOrder
      });
      attachmentsByMessageId.set(att.messageId, list);
    }

    const replyIds = Array.from(
      new Set(
        rows.map((m) => m.replyToMessageId).filter((id): id is string => Boolean(id))
      )
    );

    const replyRowMap = new Map<
      string,
      {
        id: string;
        senderId: string;
        kind: 'text' | 'voice_note' | 'image';
        body: string | null;
        voiceDurationSec: number | null;
        deletedAt: Date | null;
      }
    >();
    const replyAttachmentCounts = new Map<string, number>();

    if (replyIds.length > 0) {
      const replyRows = await tx
        .select({
          id: chatMessages.id,
          senderId: chatMessages.senderId,
          kind: chatMessages.kind,
          body: chatMessages.body,
          voiceDurationSec: chatMessages.voiceDurationSec,
          deletedAt: chatMessages.deletedAt
        })
        .from(chatMessages)
        .where(and(eq(chatMessages.threadId, threadId), inArray(chatMessages.id, replyIds)));

      for (const r of replyRows) {
        replyRowMap.set(r.id, r);
      }

      const replyAtts = await tx
        .select({ messageId: chatMessageAttachments.messageId })
        .from(chatMessageAttachments)
        .where(
          and(
            eq(chatMessageAttachments.podId, podId),
            inArray(chatMessageAttachments.messageId, replyIds)
          )
        );
      for (const ra of replyAtts) {
        if (!ra.messageId) continue;
        replyAttachmentCounts.set(ra.messageId, (replyAttachmentCounts.get(ra.messageId) ?? 0) + 1);
      }
    }

    const senderIds = [
      ...rows.map((m) => m.senderId),
      ...Array.from(replyRowMap.values()).map((r) => r.senderId)
    ];
    const authorMap = await this.loadAuthorProfiles(tx, podId, senderIds);

    const formatDuration = (sec: number | null): string => {
      if (!sec || sec <= 0) return '0:01';
      const mins = Math.floor(sec / 60);
      const rem = sec % 60;
      return `${mins}:${String(rem).padStart(2, '0')}`;
    };

    return rows.map((row) => {
      const isDeleted = row.deletedAt !== null;
      const isMine = isVerifiedMaterialOwner(row.senderId, userId);
      const replyRow = row.replyToMessageId ? replyRowMap.get(row.replyToMessageId) : undefined;
      const replySender = replyRow
        ? (authorMap.get(replyRow.senderId) ?? fallbackAuthor(replyRow.senderId))
        : null;

      let replyTo: PodMessageReplySummary | null = null;
      if (row.replyToMessageId) {
        if (!replyRow) {
          replyTo = {
            id: row.replyToMessageId,
            senderName: 'Unavailable',
            bodyPreview: 'Original message is no longer available.',
            unavailable: true
          };
        } else if (replyRow.deletedAt !== null) {
          replyTo = {
            id: replyRow.id,
            senderName: replySender?.firstName ?? 'Member',
            kind: replyRow.kind,
            bodyPreview: 'Original message was deleted.',
            deleted: true,
            unavailable: false
          };
        } else {
          const attCount = replyAttachmentCounts.get(replyRow.id) ?? 0;
          let preview = (replyRow.body ?? '').trim().slice(0, 120);
          if (replyRow.kind === 'voice_note') {
            preview = preview
              ? `Voice note (${formatDuration(replyRow.voiceDurationSec)}) · ${preview}`
              : `Voice note (${formatDuration(replyRow.voiceDurationSec)})`;
          } else if (replyRow.kind === 'image' && !preview) {
            preview = attCount > 1 ? `${attCount} photo attachments` : 'Photo attachment';
          }
          replyTo = {
            id: replyRow.id,
            senderName: replySender?.firstName ?? 'Member',
            kind: replyRow.kind,
            attachmentCount: attCount,
            bodyPreview: preview || 'Message',
            deleted: false,
            unavailable: false
          };
        }
      }

      return {
        id: row.id,
        podId,
        threadId: row.threadId,
        kind: row.kind,
        body: isDeleted ? '' : (row.body ?? ''),
        attachments: isDeleted ? [] : (attachmentsByMessageId.get(row.id) ?? []),
        sender: authorMap.get(row.senderId) ?? fallbackAuthor(row.senderId),
        isMine,
        canEdit: isMine && !isDeleted && podStatus === 'active' && row.kind !== 'voice_note',
        canDelete: isMine && !isDeleted,
        editedAt: row.editedAt ? toIsoString(row.editedAt) : null,
        deletedAt: row.deletedAt ? toIsoString(row.deletedAt) : null,
        isDeleted,
        replyTo,
        createdAt: toIsoString(row.createdAt)
      };
    });
  }

  // ---------------------------------------------------------------------------
  // Private Authorization & Directory Helpers
  // ---------------------------------------------------------------------------

  private async requirePodMember(
    tx: UserScopedDatabase,
    userId: string,
    podId: string
  ): Promise<VerifiedPodAccess> {
    const [podRow] = await tx
      .select({
        id: coursePods.id,
        courseOfferingId: coursePods.courseOfferingId,
        canonicalCourseId: courseOfferings.canonicalCourseId,
        status: coursePods.status,
        createdBy: coursePods.createdBy
      })
      .from(coursePods)
      .innerJoin(courseOfferings, eq(coursePods.courseOfferingId, courseOfferings.id))
      .where(eq(coursePods.id, podId))
      .limit(1);

    if (!podRow) {
      throw new NotFoundException('Course Pod not found.');
    }

    const [membership] = await tx
      .select({ userId: coursePodMembers.userId })
      .from(coursePodMembers)
      .where(and(eq(coursePodMembers.podId, podId), eq(coursePodMembers.userId, userId)))
      .limit(1);

    if (!membership) {
      throw new ForbiddenException(
        'Only current members of this Course Pod can access its workspace and messages.'
      );
    }

    return {
      podId: podRow.id,
      courseOfferingId: podRow.courseOfferingId,
      canonicalCourseId: podRow.canonicalCourseId,
      status: podRow.status,
      createdBy: podRow.createdBy,
      isCreator: podRow.createdBy === userId
    };
  }

  private async requireActivePodMember(
    tx: UserScopedDatabase,
    userId: string,
    podId: string
  ): Promise<VerifiedPodAccess> {
    const access = await this.requirePodMember(tx, userId, podId);
    if (access.status !== 'active') {
      throw new BadRequestException(
        'This Course Pod is archived. Reopen it before posting new resources or messages.'
      );
    }
    return access;
  }

  private async resolvePodThreadId(tx: UserScopedDatabase, podId: string): Promise<string> {
    const [existing] = await tx
      .select({ id: chatThreads.id })
      .from(chatThreads)
      .where(and(eq(chatThreads.kind, 'pod'), eq(chatThreads.podId, podId)))
      .limit(1);

    if (existing) {
      return existing.id;
    }

    // Fallback for pods created before migration 0010 if the creator opens chat first
    const [created] = await tx
      .insert(chatThreads)
      .values({ kind: 'pod', podId })
      .onConflictDoNothing({ target: chatThreads.podId })
      .returning({ id: chatThreads.id });

    if (created) {
      return created.id;
    }

    const [retried] = await tx
      .select({ id: chatThreads.id })
      .from(chatThreads)
      .where(and(eq(chatThreads.kind, 'pod'), eq(chatThreads.podId, podId)))
      .limit(1);

    if (!retried) {
      throw new NotFoundException('Pod conversation thread is unavailable.');
    }
    return retried.id;
  }

  private async loadAuthorProfiles(
    tx: UserScopedDatabase,
    podId: string,
    userIds: string[]
  ): Promise<Map<string, PodAuthorSummary>> {
    const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
    const map = new Map<string, PodAuthorSummary>();
    if (uniqueIds.length === 0) return map;

    const idLiterals = sql.join(
      uniqueIds.map((id) => sql`${id}::uuid`),
      sql`, `
    );
    const raw = await tx.execute(
      sql`select user_id, full_name, first_name, study_tier from public.get_pod_author_profiles(${podId}::uuid, array[${idLiterals}]::uuid[])`
    );

    for (const row of extractRows<AuthorProfileRow>(raw)) {
      const fullName = row.full_name?.trim() || 'Pod Member';
      const firstName = row.first_name?.trim() || fullName.split(/\s+/)[0] || 'Member';
      map.set(row.user_id, {
        id: row.user_id,
        fullName,
        firstName,
        studyTier: row.study_tier ?? 'New'
      });
    }
    return map;
  }
}

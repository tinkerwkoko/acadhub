import { ACADHUB_CONFIG } from '@acadhub/shared';
import { offlineDb, type OfflineMaterialRecord } from './offlineDb';

export type OfflineMaterialErrorCode =
  | 'UNAUTHORIZED'
  | 'STORAGE_UNAVAILABLE'
  | 'INSUFFICIENT_STORAGE'
  | 'SIGNED_URL_EXPIRED'
  | 'ACCESS_REVOKED'
  | 'INVALID_CONTENT_TYPE'
  | 'DOWNLOAD_FAILED';

export class OfflineMaterialError extends Error {
  readonly code: OfflineMaterialErrorCode;

  constructor(code: OfflineMaterialErrorCode, message: string) {
    super(message);
    this.name = 'OfflineMaterialError';
    this.code = code;
  }
}

export interface EligibleCourseMaterial {
  id: string;
  courseCode: string;
  courseSlug: string;
  title: string;
  kind: 'past_question' | 'topic_note' | 'handout';
  sizeBytes?: number;
  versionTag?: string | null;
}

export interface SignedDownloadResult {
  url: string;
  expiresAt: string;
}

export interface OfflineMaterialStore {
  isAvailable: () => boolean;
  put: (record: OfflineMaterialRecord) => Promise<void>;
  getByOwnerAndMaterial: (
    ownerUserId: string,
    materialId: string
  ) => Promise<OfflineMaterialRecord | undefined>;
  listByOwner: (ownerUserId: string) => Promise<OfflineMaterialRecord[]>;
  deleteByOwnerAndMaterial: (ownerUserId: string, materialId: string) => Promise<void>;
  clearByOwner: (ownerUserId: string) => Promise<void>;
}

const MIN_STORAGE_HEADROOM_BYTES = 2 * 1024 * 1024; // 2 MB safety margin

export function buildOfflineRecordKey(ownerUserId: string, materialId: string): string {
  return `${ownerUserId}:${materialId}`;
}

export function isOfflineRecordExpired(
  record: Pick<OfflineMaterialRecord, 'expiresAtIso'>,
  now: Date = new Date()
): boolean {
  const expiresMs = Date.parse(record.expiresAtIso);
  if (!Number.isFinite(expiresMs)) return true;
  return expiresMs <= now.getTime();
}

export function getOfflineDaysRemaining(
  record: Pick<OfflineMaterialRecord, 'expiresAtIso'>,
  now: Date = new Date()
): number {
  const diffMs = Date.parse(record.expiresAtIso) - now.getTime();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 0;
  return Math.ceil(diffMs / (24 * 60 * 60 * 1000));
}

export function createIndexedDbOfflineStore(): OfflineMaterialStore {
  return {
    isAvailable: () => typeof indexedDB !== 'undefined',
    async put(record) {
      await offlineDb.offlineMaterials.put(record);
    },
    async getByOwnerAndMaterial(ownerUserId, materialId) {
      return offlineDb.offlineMaterials.get(buildOfflineRecordKey(ownerUserId, materialId));
    },
    async listByOwner(ownerUserId) {
      return offlineDb.offlineMaterials.where('ownerUserId').equals(ownerUserId).toArray();
    },
    async deleteByOwnerAndMaterial(ownerUserId, materialId) {
      await offlineDb.offlineMaterials.delete(buildOfflineRecordKey(ownerUserId, materialId));
    },
    async clearByOwner(ownerUserId) {
      await offlineDb.offlineMaterials.where('ownerUserId').equals(ownerUserId).delete();
    }
  };
}

async function defaultEstimateStorage(): Promise<{ quota?: number; usage?: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return null;
  }
  try {
    return await navigator.storage.estimate();
  } catch {
    return null;
  }
}

/**
 * Downloads an authorized course material via a short-lived signed URL and stores its
 * PDF binary in user-scoped IndexedDB with a 60-day TTL.
 *
 * Security guarantees:
 * - Requires an authenticated `userId` and scopes the stored record strictly to `ownerUserId`.
 * - Never stores authentication tokens or signed URLs in IndexedDB.
 * - Rejects expired signed URLs, 401/403 revoked access, non-PDF responses, and insufficient quota.
 */
export async function saveCourseMaterialOffline(params: {
  userId: string;
  watermarkLabel: string;
  material: EligibleCourseMaterial;
  /**
   * Preferred authenticated API stream (e.g. GET /api/v1/library/materials/:id/offline
   * or /api/v1/pods/:podId/files/:fileId/offline) that streams PDF bytes without exposing
   * any reusable signed R2 URL to the browser.
   */
  fetchOfflineResponse?: (materialId: string) => Promise<Response>;
  /**
   * Legacy signed-URL callback retained only for backward-compatible unit tests.
   */
  requestSignedUrl?: (materialId: string) => Promise<SignedDownloadResult>;
  fetchImpl?: typeof fetch;
  store?: OfflineMaterialStore;
  estimateStorage?: () => Promise<{ quota?: number; usage?: number } | null>;
  onProgress?: (percent: number) => void;
  now?: Date;
}): Promise<OfflineMaterialRecord> {
  const userId = params.userId.trim();
  if (!userId) {
    throw new OfflineMaterialError(
      'UNAUTHORIZED',
      'Sign in to save authorized course materials for offline reading.'
    );
  }

  const store = params.store ?? createIndexedDbOfflineStore();
  if (!store.isAvailable()) {
    throw new OfflineMaterialError(
      'STORAGE_UNAVAILABLE',
      'Offline storage (IndexedDB) is unavailable in this browser or private window.'
    );
  }

  const now = params.now ?? new Date();
  const fetchFn = params.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const estimateFn = params.estimateStorage ?? defaultEstimateStorage;

  params.onProgress?.(5);
  let response: Response;

  if (params.fetchOfflineResponse) {
    try {
      response = await params.fetchOfflineResponse(params.material.id);
    } catch (err) {
      const status =
        typeof err === 'object' && err !== null && 'statusCode' in err
          ? Number((err as { statusCode?: unknown }).statusCode)
          : 0;
      const message = err instanceof Error && err.message ? err.message : '';
      if (status === 401 || status === 403) {
        throw new OfflineMaterialError(
          'ACCESS_REVOKED',
          message || 'You are not authorized to save this material for offline reading.'
        );
      }
      throw new OfflineMaterialError(
        'DOWNLOAD_FAILED',
        message || 'Unable to download material for offline reading. Please retry.'
      );
    }
  } else if (params.requestSignedUrl) {
    let signed: SignedDownloadResult;
    try {
      signed = await params.requestSignedUrl(params.material.id);
    } catch (err) {
      throw new OfflineMaterialError(
        'ACCESS_REVOKED',
        err instanceof Error && err.message
          ? err.message
          : 'Unable to authorize download for this material.'
      );
    }

    const signedExpMs = Date.parse(signed.expiresAt);
    if (!signed.url || !Number.isFinite(signedExpMs) || signedExpMs <= now.getTime()) {
      throw new OfflineMaterialError(
        'SIGNED_URL_EXPIRED',
        'Your secure download link has expired. Please retry.'
      );
    }

    try {
      response = await fetchFn(signed.url, { method: 'GET', cache: 'no-store' });
    } catch {
      throw new OfflineMaterialError(
        'DOWNLOAD_FAILED',
        'Download interrupted. Check your connection and try again.'
      );
    }
  } else {
    throw new OfflineMaterialError(
      'DOWNLOAD_FAILED',
      'No authorized offline download transport was provided.'
    );
  }

  if (response.status === 401 || response.status === 403) {
    throw new OfflineMaterialError(
      'ACCESS_REVOKED',
      'Your access link expired or you are no longer authorized to download this material.'
    );
  }

  if (!response.ok) {
    throw new OfflineMaterialError(
      'DOWNLOAD_FAILED',
      `Unable to download material (HTTP ${response.status}). Please retry.`
    );
  }

  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  if (!contentType.includes('application/pdf')) {
    throw new OfflineMaterialError(
      'INVALID_CONTENT_TYPE',
      'Only verified PDF course materials can be saved offline.'
    );
  }

  const expectedLength = Number(response.headers.get('content-length') ?? params.material.sizeBytes ?? 0);
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loadedBytes += value.byteLength;
        if (expectedLength > 0) {
          const pct = Math.min(95, Math.max(10, Math.round((loadedBytes / expectedLength) * 90) + 5));
          params.onProgress?.(pct);
        }
      }
    }
  } else {
    const buf = new Uint8Array(await response.arrayBuffer());
    chunks.push(buf);
    loadedBytes = buf.byteLength;
  }

  if (loadedBytes === 0) {
    throw new OfflineMaterialError('DOWNLOAD_FAILED', 'Downloaded file was empty. Please retry.');
  }

  const estimate = await estimateFn();
  if (
    estimate &&
    typeof estimate.quota === 'number' &&
    typeof estimate.usage === 'number' &&
    estimate.quota - estimate.usage < loadedBytes + MIN_STORAGE_HEADROOM_BYTES
  ) {
    throw new OfflineMaterialError(
      'INSUFFICIENT_STORAGE',
      'Not enough free storage on this device to save this PDF offline. Clear unused files and retry.'
    );
  }

  const blob = new Blob(chunks as BlobPart[], { type: 'application/pdf' });
  const expiresAtIso = new Date(
    now.getTime() + ACADHUB_CONFIG.offlineTtlDays * 24 * 60 * 60 * 1000
  ).toISOString();

  const record: OfflineMaterialRecord = {
    id: buildOfflineRecordKey(userId, params.material.id),
    ownerUserId: userId,
    materialId: params.material.id,
    courseCode: params.material.courseCode,
    courseSlug: params.material.courseSlug,
    title: params.material.title,
    kind: params.material.kind,
    contentType: 'application/pdf',
    sizeBytes: loadedBytes,
    sizeMb: Math.max(0.1, Number((loadedBytes / (1024 * 1024)).toFixed(1))),
    blob,
    savedAtIso: now.toISOString(),
    expiresAtIso,
    watermarkLabel: params.watermarkLabel,
    bookmarked: false,
    versionTag: params.material.versionTag ?? null
  };

  try {
    await store.put(record);
  } catch (err) {
    const isQuota = err instanceof Error && err.name === 'QuotaExceededError';
    throw new OfflineMaterialError(
      isQuota ? 'INSUFFICIENT_STORAGE' : 'STORAGE_UNAVAILABLE',
      isQuota
        ? 'Device storage is full. Remove older offline materials and try again.'
        : 'Unable to save this file to offline storage on this device.'
    );
  }

  params.onProgress?.(100);
  return record;
}

export async function listOfflineMaterialsForUser(params: {
  userId: string;
  store?: OfflineMaterialStore;
  now?: Date;
}): Promise<OfflineMaterialRecord[]> {
  const userId = params.userId.trim();
  if (!userId) return [];
  const store = params.store ?? createIndexedDbOfflineStore();
  if (!store.isAvailable()) return [];

  const now = params.now ?? new Date();
  const records = await store.listByOwner(userId);
  const valid: OfflineMaterialRecord[] = [];

  for (const record of records) {
    if (record.ownerUserId !== userId) continue;
    if (isOfflineRecordExpired(record, now) || !record.blob) {
      await store.deleteByOwnerAndMaterial(userId, record.materialId);
      continue;
    }
    valid.push(record);
  }

  return valid.sort((a, b) => b.savedAtIso.localeCompare(a.savedAtIso));
}

export async function readOfflineMaterialForUser(params: {
  userId: string;
  materialId: string;
  store?: OfflineMaterialStore;
  now?: Date;
}): Promise<OfflineMaterialRecord | null> {
  const userId = params.userId.trim();
  if (!userId) return null;
  const store = params.store ?? createIndexedDbOfflineStore();
  if (!store.isAvailable()) return null;

  const record = await store.getByOwnerAndMaterial(userId, params.materialId);
  if (!record || record.ownerUserId !== userId) {
    return null;
  }

  const now = params.now ?? new Date();
  if (isOfflineRecordExpired(record, now) || !record.blob) {
    await store.deleteByOwnerAndMaterial(userId, params.materialId);
    return null;
  }

  return record;
}

export async function removeOfflineMaterialForUser(params: {
  userId: string;
  materialId: string;
  store?: OfflineMaterialStore;
}): Promise<void> {
  const userId = params.userId.trim();
  if (!userId) return;
  const store = params.store ?? createIndexedDbOfflineStore();
  if (!store.isAvailable()) return;
  await store.deleteByOwnerAndMaterial(userId, params.materialId);
}

/**
 * Purges all offline copies for a user whose `materialId` begins with `prefix`
 * (e.g. `pod-file:<podId>:`), ensuring revoked or departed pod members do not
 * retain local cached copies of private pod PDFs.
 */
export async function removeOfflineMaterialsByPrefix(params: {
  userId: string;
  prefix: string;
  store?: OfflineMaterialStore;
}): Promise<number> {
  const userId = params.userId.trim();
  if (!userId || !params.prefix) return 0;
  const store = params.store ?? createIndexedDbOfflineStore();
  if (!store.isAvailable()) return 0;

  const records = await store.listByOwner(userId);
  let removed = 0;
  for (const record of records) {
    if (record.ownerUserId === userId && record.materialId.startsWith(params.prefix)) {
      await store.deleteByOwnerAndMaterial(userId, record.materialId);
      removed += 1;
    }
  }
  return removed;
}

/**
 * Revalidates a user's cached offline records against the backend's current
 * authorized course materials and active pod memberships while online.
 *
 * - Purges cached course materials when the student is no longer enrolled or the
 *   material was unpublished/deleted.
 * - Purges cached pod PDFs (`pod-file:<podId>:<fileId>`) when the user is no
 *   longer a member of `<podId>`.
 * - Preserves all legitimate offline copies belonging to currently authorized
 *   courses and pods. Never call this when offline or after a failed API refresh.
 */
export async function reconcileOfflineMaterialsForUser(params: {
  userId: string;
  authorizedCourseMaterialIds: Iterable<string>;
  authorizedPodIds?: Iterable<string>;
  store?: OfflineMaterialStore;
}): Promise<{ removedIds: string[] }> {
  const userId = params.userId.trim();
  if (!userId) return { removedIds: [] };
  const store = params.store ?? createIndexedDbOfflineStore();
  if (!store.isAvailable()) return { removedIds: [] };

  const allowedCourses = new Set(params.authorizedCourseMaterialIds);
  const allowedPods =
    params.authorizedPodIds !== undefined ? new Set(params.authorizedPodIds) : null;

  const records = await store.listByOwner(userId);
  const removedIds: string[] = [];

  for (const record of records) {
    if (record.ownerUserId !== userId) continue;

    if (record.materialId.startsWith('pod-file:')) {
      if (allowedPods !== null) {
        const parts = record.materialId.split(':');
        // Legacy format `pod-file:<fileId>` (2 parts) cannot prove pod membership -> purge cleanly
        // Current format `pod-file:<podId>:<fileId>` (3 parts) -> verify pod membership
        const podId = parts.length >= 3 ? parts[1] : null;
        if (!podId || !allowedPods.has(podId)) {
          await store.deleteByOwnerAndMaterial(userId, record.materialId);
          removedIds.push(record.materialId);
        }
      }
      continue;
    }

    if (!allowedCourses.has(record.materialId)) {
      await store.deleteByOwnerAndMaterial(userId, record.materialId);
      removedIds.push(record.materialId);
    }
  }

  return { removedIds };
}

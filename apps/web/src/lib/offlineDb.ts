import Dexie, { type Table } from 'dexie';

export interface OfflineMaterialRecord {
  /** Composite key: `${ownerUserId}:${materialId}` for strict per-user isolation on shared devices */
  id: string;
  ownerUserId: string;
  materialId: string;
  courseCode: string;
  courseSlug: string;
  title: string;
  kind: 'past_question' | 'topic_note' | 'handout';
  contentType: string;
  sizeBytes: number;
  sizeMb: number;
  blob?: Blob;
  savedAtIso: string;
  expiresAtIso: string;
  watermarkLabel: string;
  bookmarked: boolean;
  versionTag?: string | null;
}

export interface QueuedStudySession {
  id?: number;
  courseCode: string;
  mode: 'course_timer' | 'open_stopwatch';
  durationSeconds: number;
  recordedAtIso: string;
  synced: boolean;
}

class AcadHubOfflineDatabase extends Dexie {
  offlineMaterials!: Table<OfflineMaterialRecord, string>;
  queuedStudySessions!: Table<QueuedStudySession, number>;

  constructor() {
    super('acadhub_offline_v1');
    this.version(1).stores({
      offlineMaterials: 'id, courseCode, kind, expiresAtIso, bookmarked',
      queuedStudySessions: '++id, courseCode, synced, recordedAtIso'
    });
    this.version(2)
      .stores({
        offlineMaterials:
          'id, ownerUserId, [ownerUserId+materialId], courseCode, courseSlug, kind, expiresAtIso, bookmarked',
        queuedStudySessions: '++id, courseCode, synced, recordedAtIso'
      })
      .upgrade((tx) => {
        // Purge legacy v1 metadata-only records without ownerUserId or binary blob
        return tx.table('offlineMaterials').clear();
      });
  }
}

export const offlineDb = new AcadHubOfflineDatabase();

export async function clearExpiredOfflineFiles(): Promise<number> {
  const nowIso = new Date().toISOString();
  return offlineDb.offlineMaterials.where('expiresAtIso').belowOrEqual(nowIso).delete();
}

export async function clearOfflineMaterialsForUser(ownerUserId: string): Promise<number> {
  if (!ownerUserId.trim()) return 0;
  return offlineDb.offlineMaterials.where('ownerUserId').equals(ownerUserId).delete();
}

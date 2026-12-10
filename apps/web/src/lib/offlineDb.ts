import Dexie, { type Table } from 'dexie';

export interface OfflineMaterialRecord {
  id: string;
  courseCode: string;
  title: string;
  kind: 'past_question' | 'topic_note' | 'handout';
  sizeMb: number;
  savedAtIso: string;
  expiresAtIso: string;
  watermarkLabel: string;
  bookmarked: boolean;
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
  }
}

export const offlineDb = new AcadHubOfflineDatabase();

export async function clearExpiredOfflineFiles(): Promise<number> {
  const nowIso = new Date().toISOString();
  return offlineDb.offlineMaterials.where('expiresAtIso').below(nowIso).delete();
}

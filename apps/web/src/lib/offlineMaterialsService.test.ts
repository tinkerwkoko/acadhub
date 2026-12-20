import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { OfflineMaterialRecord } from './offlineDb';
import {
  buildOfflineRecordKey,
  getOfflineDaysRemaining,
  isOfflineRecordExpired,
  listOfflineMaterialsForUser,
  OfflineMaterialError,
  readOfflineMaterialForUser,
  removeOfflineMaterialForUser,
  saveCourseMaterialOffline,
  type EligibleCourseMaterial,
  type OfflineMaterialStore
} from './offlineMaterialsService';

function createMemoryOfflineStore(available = true): {
  store: OfflineMaterialStore;
  rows: Map<string, OfflineMaterialRecord>;
} {
  const rows = new Map<string, OfflineMaterialRecord>();
  const store: OfflineMaterialStore = {
    isAvailable: () => available,
    async put(record) {
      rows.set(record.id, record);
    },
    async getByOwnerAndMaterial(ownerUserId, materialId) {
      return rows.get(buildOfflineRecordKey(ownerUserId, materialId));
    },
    async listByOwner(ownerUserId) {
      return Array.from(rows.values()).filter((r) => r.ownerUserId === ownerUserId);
    },
    async deleteByOwnerAndMaterial(ownerUserId, materialId) {
      rows.delete(buildOfflineRecordKey(ownerUserId, materialId));
    },
    async clearByOwner(ownerUserId) {
      for (const [key, value] of rows.entries()) {
        if (value.ownerUserId === ownerUserId) {
          rows.delete(key);
        }
      }
    }
  };
  return { store, rows };
}

const SAMPLE_MATERIAL: EligibleCourseMaterial = {
  id: 'mat-csc301-2025-pq',
  courseCode: 'CSC 301',
  courseSlug: 'csc-301',
  title: 'CSC 301 Past Questions (2024/2025)',
  kind: 'past_question',
  sizeBytes: 32,
  versionTag: 'v1'
};

function createPdfResponse(bytes: Uint8Array, status = 200, contentType = 'application/pdf'): Response {
  return new Response(bytes as BodyInit, {
    status,
    headers: {
      'content-type': contentType,
      'content-length': String(bytes.byteLength)
    }
  });
}

describe('User-scoped Offline Materials service', () => {
  it('downloads an authorized PDF with progress, stores binary Blob in user-scoped storage without tokens/signed URLs, reads it offline, and removes it cleanly', async () => {
    const { store, rows } = createMemoryOfflineStore();
    const now = new Date('2026-12-20T12:00:00.000Z');
    const pdfBytes = new TextEncoder().encode('%PDF-1.7\n%AcadHub verified sample\n');
    const progressEvents: number[] = [];

    const saved = await saveCourseMaterialOffline({
      userId: 'user-a',
      watermarkLabel: 'Adaeze · LASU · 2026-12-20',
      material: SAMPLE_MATERIAL,
      requestSignedUrl: async () => ({
        url: 'https://r2-staging.invalid/signed/mat-csc301?sig=secret-signature',
        expiresAt: '2026-12-20T12:10:00.000Z'
      }),
      fetchImpl: async () => createPdfResponse(pdfBytes),
      store,
      estimateStorage: async () => ({ quota: 100 * 1024 * 1024, usage: 5 * 1024 * 1024 }),
      onProgress: (pct) => progressEvents.push(pct),
      now
    });

    expect(saved.ownerUserId).toBe('user-a');
    expect(saved.materialId).toBe(SAMPLE_MATERIAL.id);
    expect(saved.contentType).toBe('application/pdf');
    expect(saved.sizeBytes).toBe(pdfBytes.byteLength);
    expect(saved.blob).toBeInstanceOf(Blob);
    expect(progressEvents[0]).toBe(5);
    expect(progressEvents[progressEvents.length - 1]).toBe(100);
    expect(getOfflineDaysRemaining(saved, now)).toBe(60);

    // Must NEVER store signed URLs or auth tokens in IndexedDB record
    const serializedRecord = JSON.stringify({ ...saved, blob: undefined });
    expect(serializedRecord).not.toContain('secret-signature');
    expect(serializedRecord).not.toContain('r2-staging.invalid');
    expect(serializedRecord).not.toContain('Bearer');

    // Offline read succeeds for the owning user
    const readBack = await readOfflineMaterialForUser({
      userId: 'user-a',
      materialId: SAMPLE_MATERIAL.id,
      store,
      now
    });
    expect(readBack?.id).toBe(saved.id);
    expect(readBack?.blob?.size).toBe(pdfBytes.byteLength);

    // Shared-device isolation: a different user cannot see or read user-a's offline copy
    expect(await listOfflineMaterialsForUser({ userId: 'user-b', store, now })).toEqual([]);
    expect(
      await readOfflineMaterialForUser({
        userId: 'user-b',
        materialId: SAMPLE_MATERIAL.id,
        store,
        now
      })
    ).toBeNull();

    // Removing for user-b does not delete user-a's copy; removing for user-a deletes it
    await removeOfflineMaterialForUser({ userId: 'user-b', materialId: SAMPLE_MATERIAL.id, store });
    expect(rows.size).toBe(1);
    await removeOfflineMaterialForUser({ userId: 'user-a', materialId: SAMPLE_MATERIAL.id, store });
    expect(rows.size).toBe(0);
  });

  it('automatically purges offline copies after their 60-day TTL expires', async () => {
    const { store, rows } = createMemoryOfflineStore();
    const savedAt = new Date('2026-10-01T12:00:00.000Z');
    const after61Days = new Date('2026-12-01T12:00:01.000Z');
    const pdfBytes = new TextEncoder().encode('%PDF-1.7\n');

    const saved = await saveCourseMaterialOffline({
      userId: 'user-a',
      watermarkLabel: 'Student A',
      material: SAMPLE_MATERIAL,
      requestSignedUrl: async () => ({
        url: 'https://r2-staging.invalid/signed/file.pdf',
        expiresAt: '2026-10-01T12:15:00.000Z'
      }),
      fetchImpl: async () => createPdfResponse(pdfBytes),
      store,
      estimateStorage: async () => ({ quota: 50 * 1024 * 1024, usage: 1024 }),
      now: savedAt
    });

    expect(isOfflineRecordExpired(saved, savedAt)).toBe(false);
    expect(isOfflineRecordExpired(saved, after61Days)).toBe(true);

    const listed = await listOfflineMaterialsForUser({
      userId: 'user-a',
      store,
      now: after61Days
    });
    expect(listed).toEqual([]);
    expect(rows.size).toBe(0);
  });

  it('rejects unauthenticated users, unavailable storage, expired signed URLs, revoked access (401/403), non-PDFs, network failures, and insufficient quota', async () => {
    const { store } = createMemoryOfflineStore();
    const now = new Date('2026-12-20T12:00:00.000Z');

    async function expectOfflineError(
      promise: Promise<unknown>,
      expectedCode: OfflineMaterialError['code']
    ): Promise<void> {
      try {
        await promise;
        throw new Error(`Expected OfflineMaterialError(${expectedCode}) to be thrown`);
      } catch (err) {
        expect(err).toBeInstanceOf(OfflineMaterialError);
        expect((err as OfflineMaterialError).code).toBe(expectedCode);
      }
    }

    // 1. Unauthenticated
    await expectOfflineError(
      saveCourseMaterialOffline({
        userId: '   ',
        watermarkLabel: 'Anon',
        material: SAMPLE_MATERIAL,
        requestSignedUrl: async () => ({
          url: 'https://r2.invalid/file.pdf',
          expiresAt: '2026-12-20T12:10:00.000Z'
        }),
        store,
        now
      }),
      'UNAUTHORIZED'
    );

    // 2. IndexedDB unavailable
    const { store: unavailableStore } = createMemoryOfflineStore(false);
    await expectOfflineError(
      saveCourseMaterialOffline({
        userId: 'user-a',
        watermarkLabel: 'A',
        material: SAMPLE_MATERIAL,
        requestSignedUrl: async () => ({
          url: 'https://r2.invalid/file.pdf',
          expiresAt: '2026-12-20T12:10:00.000Z'
        }),
        store: unavailableStore,
        now
      }),
      'STORAGE_UNAVAILABLE'
    );

    // 3. Expired signed URL
    await expectOfflineError(
      saveCourseMaterialOffline({
        userId: 'user-a',
        watermarkLabel: 'A',
        material: SAMPLE_MATERIAL,
        requestSignedUrl: async () => ({
          url: 'https://r2.invalid/file.pdf',
          expiresAt: '2026-12-20T11:59:00.000Z'
        }),
        store,
        now
      }),
      'SIGNED_URL_EXPIRED'
    );

    // 4. Revoked access (HTTP 403)
    await expectOfflineError(
      saveCourseMaterialOffline({
        userId: 'user-a',
        watermarkLabel: 'A',
        material: SAMPLE_MATERIAL,
        requestSignedUrl: async () => ({
          url: 'https://r2.invalid/file.pdf',
          expiresAt: '2026-12-20T12:10:00.000Z'
        }),
        fetchImpl: async () => createPdfResponse(new Uint8Array(0), 403),
        store,
        now
      }),
      'ACCESS_REVOKED'
    );

    // 5. Invalid content-type (HTML error masquerading as 200)
    await expectOfflineError(
      saveCourseMaterialOffline({
        userId: 'user-a',
        watermarkLabel: 'A',
        material: SAMPLE_MATERIAL,
        requestSignedUrl: async () => ({
          url: 'https://r2.invalid/file.pdf',
          expiresAt: '2026-12-20T12:10:00.000Z'
        }),
        fetchImpl: async () =>
          createPdfResponse(new TextEncoder().encode('<html>not pdf</html>'), 200, 'text/html'),
        store,
        now
      }),
      'INVALID_CONTENT_TYPE'
    );

    // 6. Network interruption
    await expectOfflineError(
      saveCourseMaterialOffline({
        userId: 'user-a',
        watermarkLabel: 'A',
        material: SAMPLE_MATERIAL,
        requestSignedUrl: async () => ({
          url: 'https://r2.invalid/file.pdf',
          expiresAt: '2026-12-20T12:10:00.000Z'
        }),
        fetchImpl: async () => {
          throw new TypeError('Failed to fetch');
        },
        store,
        now
      }),
      'DOWNLOAD_FAILED'
    );

    // 7. Insufficient storage quota
    await expectOfflineError(
      saveCourseMaterialOffline({
        userId: 'user-a',
        watermarkLabel: 'A',
        material: SAMPLE_MATERIAL,
        requestSignedUrl: async () => ({
          url: 'https://r2.invalid/file.pdf',
          expiresAt: '2026-12-20T12:10:00.000Z'
        }),
        fetchImpl: async () => createPdfResponse(new TextEncoder().encode('%PDF-1.7\n')),
        store,
        estimateStorage: async () => ({ quota: 2 * 1024 * 1024, usage: 1.5 * 1024 * 1024 }),
        now
      }),
      'INSUFFICIENT_STORAGE'
    );
  });

  it('removes unreviewed student PDF file upload controls, clears offline copies on sign-out, and displays explicit Coming Soon contribution notices', () => {
    const readerSource = readFileSync(
      resolve(process.cwd(), 'src/components/WatermarkedPdfReader.tsx'),
      'utf8'
    );
    const courseDetailSource = readFileSync(
      resolve(process.cwd(), 'src/features/courses/CourseDetailPage.tsx'),
      'utf8'
    );
    const librarySource = readFileSync(
      resolve(process.cwd(), 'src/features/library/LibraryPage.tsx'),
      'utf8'
    );
    const sessionSource = readFileSync(
      resolve(process.cwd(), 'src/context/SessionContext.tsx'),
      'utf8'
    );

    // Zero unreviewed student file upload inputs on student reader, course detail, or library
    expect(readerSource).not.toContain('type="file"');
    expect(readerSource).not.toContain('Load Local PDF');
    expect(courseDetailSource).not.toContain('type="file"');
    expect(librarySource).not.toContain('type="file"');

    // Explicit Student Material Contributions — Coming Soon messaging
    expect(courseDetailSource).toContain('Coming Soon');
    expect(courseDetailSource).toContain('contributions-coming-soon');
    expect(librarySource).toContain('library-contributions-coming-soon');
    expect(librarySource).toContain('Contribute Past Questions');
    expect(librarySource).toContain('Coming Soon');

    // Sign-out clears user-scoped offline copies for shared-device privacy
    expect(sessionSource).toContain('clearOfflineMaterialsForUser');
  });
});

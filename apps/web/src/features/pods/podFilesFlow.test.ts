import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { OfflineMaterialRecord } from '../../lib/offlineDb';
import {
  buildOfflineRecordKey,
  removeOfflineMaterialsByPrefix,
  type OfflineMaterialStore
} from '../../lib/offlineMaterialsService';
import {
  buildPodOfflineMaterialId,
  buildPodOfflinePrefix,
  classifyPodFileViewerKind,
  fetchAuthenticatedPodFileContent,
  formatPodFileTypeLabel,
  PodFileAccessError,
  shouldEnablePodFileUploads,
  validateSelectedPodFile
} from './podFilesController';

function createMemoryStore(initial: OfflineMaterialRecord[] = []): OfflineMaterialStore {
  const map = new Map<string, OfflineMaterialRecord>();
  for (const r of initial) {
    map.set(buildOfflineRecordKey(r.ownerUserId, r.materialId), r);
  }
  return {
    isAvailable: () => true,
    async put(record) {
      map.set(buildOfflineRecordKey(record.ownerUserId, record.materialId), record);
    },
    async getByOwnerAndMaterial(ownerUserId, materialId) {
      return map.get(buildOfflineRecordKey(ownerUserId, materialId));
    },
    async listByOwner(ownerUserId) {
      return Array.from(map.values()).filter((r) => r.ownerUserId === ownerUserId);
    },
    async deleteByOwnerAndMaterial(ownerUserId, materialId) {
      map.delete(buildOfflineRecordKey(ownerUserId, materialId));
    },
    async clearByOwner(ownerUserId) {
      for (const [k, v] of map.entries()) {
        if (v.ownerUserId === ownerUserId) map.delete(k);
      }
    }
  };
}

describe('Course Pod File Sharing, Availability, Validation & In-App Viewer', () => {
  const MAX_10_MB = 10 * 1024 * 1024;

  it('determines upload availability strictly from pod membership and server storage readiness', () => {
    expect(shouldEnablePodFileUploads({ canPostToPod: true, uploadConfigured: true })).toBe(true);
    expect(shouldEnablePodFileUploads({ canPostToPod: true, uploadConfigured: false })).toBe(false);
    expect(shouldEnablePodFileUploads({ canPostToPod: false, uploadConfigured: true })).toBe(false);
    expect(shouldEnablePodFileUploads({ canPostToPod: false, uploadConfigured: false })).toBe(
      false
    );
  });

  it('validates supported file types (PDF, PNG, JPEG, WebP, TXT) and 10 MB size cap', () => {
    expect(validateSelectedPodFile({ name: 'CSC 305 Notes.pdf', size: 256_000 }, MAX_10_MB)).toEqual(
      {
        ok: true,
        extension: 'pdf',
        defaultTitle: 'CSC 305 Notes'
      }
    );
    expect(validateSelectedPodFile({ name: 'diagram.PNG', size: 42_000 }, MAX_10_MB).ok).toBe(true);
    expect(validateSelectedPodFile({ name: 'board.jpeg', size: 42_000 }, MAX_10_MB).ok).toBe(true);
    expect(validateSelectedPodFile({ name: 'slide.webp', size: 42_000 }, MAX_10_MB).ok).toBe(true);
    expect(validateSelectedPodFile({ name: 'summary.txt', size: 1_024 }, MAX_10_MB).ok).toBe(true);

    // Reject empty, oversized, and disallowed formats
    expect(validateSelectedPodFile({ name: 'empty.pdf', size: 0 }, MAX_10_MB).ok).toBe(false);
    expect(validateSelectedPodFile({ name: 'huge.pdf', size: MAX_10_MB + 1 }, MAX_10_MB).ok).toBe(
      false
    );
    expect(validateSelectedPodFile({ name: 'payload.exe', size: 2_048 }, MAX_10_MB).ok).toBe(false);
    expect(validateSelectedPodFile({ name: 'page.html', size: 2_048 }, MAX_10_MB).ok).toBe(false);
    expect(validateSelectedPodFile({ name: 'vector.svg', size: 2_048 }, MAX_10_MB).ok).toBe(false);
    expect(validateSelectedPodFile({ name: 'report.docx', size: 2_048 }, MAX_10_MB).ok).toBe(false);

    expect(classifyPodFileViewerKind('application/pdf')).toBe('pdf');
    expect(classifyPodFileViewerKind('image/png')).toBe('image');
    expect(classifyPodFileViewerKind('image/jpeg')).toBe('image');
    expect(classifyPodFileViewerKind('image/webp')).toBe('image');
    expect(classifyPodFileViewerKind('text/plain')).toBe('text');
    expect(formatPodFileTypeLabel('image/jpeg')).toBe('JPG');
  });

  it('loads PDF, image, and plain-text pod files via short-lived authenticated URLs and blocks revoked/expired access', async () => {
    const futureExp = new Date(Date.now() + 90_000).toISOString();

    // 1. PDF viewing
    const pdfFetch = vi.fn().mockResolvedValue(
      new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), {
        status: 200,
        headers: { 'content-type': 'application/pdf' }
      })
    );
    const pdfLoaded = await fetchAuthenticatedPodFileContent({
      requestAccessUrl: async () => ({
        fileId: 'f1',
        url: 'https://staging.acadhub.study/api/media/pods/p1/f1.pdf?exp=9999999999&token=abc',
        expiresAt: futureExp,
        filename: 'week4.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 5
      }),
      fetchImpl: pdfFetch
    });
    expect(pdfLoaded.kind).toBe('pdf');
    expect(pdfLoaded.textContent).toBeNull();
    expect(pdfFetch).toHaveBeenCalledWith(expect.stringContaining('/api/media/'), {
      method: 'GET',
      cache: 'no-store'
    });

    // 2. Plain text viewing decodes text safely
    const txtFetch = vi.fn().mockResolvedValue(
      new Response('Process scheduling notes: Round Robin', {
        status: 200,
        headers: { 'content-type': 'text/plain; charset=utf-8' }
      })
    );
    const txtLoaded = await fetchAuthenticatedPodFileContent({
      requestAccessUrl: async () => ({
        fileId: 'f2',
        url: 'https://staging.acadhub.study/api/media/pods/p1/f2.txt?exp=9999999999&token=abc',
        expiresAt: futureExp,
        filename: 'notes.txt',
        mimeType: 'text/plain',
        fileSizeBytes: 37
      }),
      fetchImpl: txtFetch
    });
    expect(txtLoaded.kind).toBe('text');
    expect(txtLoaded.textContent).toBe('Process scheduling notes: Round Robin');

    // 3. Revoked membership (403) classified as ACCESS_REVOKED
    await expect(
      fetchAuthenticatedPodFileContent({
        requestAccessUrl: async () => {
          throw Object.assign(new Error('Only current members can view this file.'), {
            statusCode: 403
          });
        }
      })
    ).rejects.toMatchObject({ name: 'PodFileAccessError', code: 'ACCESS_REVOKED' });

    // 4. Expired signed URL rejected before fetching
    const neverFetch = vi.fn();
    await expect(
      fetchAuthenticatedPodFileContent({
        requestAccessUrl: async () => ({
          fileId: 'f1',
          url: 'https://staging.acadhub.study/api/media/pods/p1/f1.pdf?exp=1&token=abc',
          expiresAt: '2020-01-01T00:00:00.000Z',
          filename: 'week4.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: 5
        }),
        fetchImpl: neverFetch
      })
    ).rejects.toBeInstanceOf(PodFileAccessError);
    expect(neverFetch).not.toHaveBeenCalled();

    // 5. Cross-pod / missing file (404) classified as NOT_FOUND
    await expect(
      fetchAuthenticatedPodFileContent({
        requestAccessUrl: async () => {
          throw Object.assign(new Error('Shared file not found in this pod.'), {
            statusCode: 404
          });
        }
      })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('purges cached offline pod PDFs for a departed/revoked member without touching other pods or users', async () => {
    const baseRecord = (ownerUserId: string, materialId: string): OfflineMaterialRecord => ({
      id: buildOfflineRecordKey(ownerUserId, materialId),
      ownerUserId,
      materialId,
      courseCode: 'CSC 305',
      courseSlug: 'csc-305',
      title: 'Pod Handout',
      kind: 'handout',
      contentType: 'application/pdf',
      sizeBytes: 1024,
      sizeMb: 0.1,
      savedAtIso: '2026-12-21T10:00:00.000Z',
      expiresAtIso: '2027-02-19T10:00:00.000Z',
      watermarkLabel: 'Student',
      bookmarked: false
    });

    const store = createMemoryStore([
      baseRecord('user-a', buildPodOfflineMaterialId('pod-1', 'file-1')),
      baseRecord('user-a', buildPodOfflineMaterialId('pod-1', 'file-2')),
      baseRecord('user-a', buildPodOfflineMaterialId('pod-2', 'file-9')),
      baseRecord('user-b', buildPodOfflineMaterialId('pod-1', 'file-1'))
    ]);

    const removed = await removeOfflineMaterialsByPrefix({
      userId: 'user-a',
      prefix: buildPodOfflinePrefix('pod-1'),
      store
    });

    expect(removed).toBe(2);
    expect(await store.listByOwner('user-a')).toHaveLength(1);
    expect((await store.listByOwner('user-a'))[0]?.materialId).toBe(
      buildPodOfflineMaterialId('pod-2', 'file-9')
    );
    expect(await store.listByOwner('user-b')).toHaveLength(1);
  });

  it('wires PodWorkspacePage and PodFileViewerModal for upload picker, in-app viewing, revocation cleanup, and separate Library workflow', () => {
    const podWorkspaceSource = readFileSync(
      resolve(process.cwd(), 'src/features/pods/PodWorkspacePage.tsx'),
      'utf8'
    );
    const viewerSource = readFileSync(
      resolve(process.cwd(), 'src/components/PodFileViewerModal.tsx'),
      'utf8'
    );
    const librarySource = readFileSync(
      resolve(process.cwd(), 'src/features/library/LibraryPage.tsx'),
      'utf8'
    );

    // Upload picker, validation, progress bar, and in-app viewer wired in PodWorkspacePage
    expect(podWorkspaceSource).toContain('shouldEnablePodFileUploads');
    expect(podWorkspaceSource).toContain('validateSelectedPodFile');
    expect(podWorkspaceSource).toContain('fileInputRef.current?.click()');
    expect(podWorkspaceSource).toContain('PodFileViewerModal');
    expect(podWorkspaceSource).toContain('removeOfflineMaterialsByPrefix');
    expect(podWorkspaceSource).toContain('No verified PDF materials have been published for');

    // In-app viewer renders PDF via WatermarkedPdfReader, images via revoked object URL, and safe <pre> text
    expect(viewerSource).toContain('WatermarkedPdfReader');
    expect(viewerSource).toContain('URL.createObjectURL');
    expect(viewerSource).toContain('URL.revokeObjectURL');
    expect(viewerSource).toContain('<pre');
    expect(viewerSource).toContain('apiClient.getPodFileAccessUrl(podId, file.id, false)');
    expect(viewerSource).not.toContain('dangerouslySetInnerHTML');

    // General Library stays separate and never exposes student uploads
    expect(librarySource).not.toContain('type="file"');
  });
});

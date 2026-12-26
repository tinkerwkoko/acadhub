import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { OfflineMaterialRecord } from '../../lib/offlineDb';
import {
  buildOfflineRecordKey,
  reconcileOfflineMaterialsForUser,
  removeOfflineMaterialsByPrefix,
  saveCourseMaterialOffline,
  type OfflineMaterialStore
} from '../../lib/offlineMaterialsService';
import {
  buildPodOfflineMaterialId,
  buildPodOfflinePrefix,
  canDownloadOriginalPodFile,
  classifyPodFileViewerKind,
  fetchAuthenticatedPodFileContent,
  formatPodFileTypeLabel,
  PodFileAccessError,
  resolvePodViewerEscapeAction,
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

    // In-app viewer renders PDF via WatermarkedPdfReader, images via revoked object URL, safe <pre> text,
    // streams via authenticated /view (no signed R2 URL), and gates Download strictly on uploader ownership
    expect(viewerSource).toContain('WatermarkedPdfReader');
    expect(viewerSource).toContain('URL.createObjectURL');
    expect(viewerSource).toContain('URL.revokeObjectURL');
    expect(viewerSource).toContain('<pre');
    expect(viewerSource).toContain('apiClient.fetchPodFileViewResponse(podId, file.id');
    expect(viewerSource).toContain('file.isOwner === true');
    expect(viewerSource).toContain('file.canDownloadOriginal === true');
    expect(viewerSource).toContain('canDownloadOriginalProp === true');
    expect(viewerSource).not.toContain('dangerouslySetInnerHTML');

    // PodWorkspacePage uses fail-closed ownership gate and tracks loaded user ID across account switches
    expect(podWorkspaceSource).toContain('canDownloadOriginalPodFile');
    expect(podWorkspaceSource).toContain('podFilesOwnerUserId');
    expect(podWorkspaceSource).toContain('{canDownloadPodFile(file) ? (');
    expect(podWorkspaceSource).toContain('canDownloadOriginal={canDownloadPodFile(viewingFile)}');
    expect(podWorkspaceSource).not.toContain('{file.canDownloadOriginal ?');

    // General Library stays separate and never exposes student uploads
    expect(librarySource).not.toContain('type="file"');
    expect(librarySource).toContain('LibraryMaterialViewerModal');
    expect(librarySource).toContain('canDownloadOriginalMaterial');
    expect(librarySource).toContain('reconcileOfflineMaterialsForUser');
  });

  it('enforces fail-closed original download checks for pod files across owners, non-owners, mismatched uploaders, and account switches', () => {
    const ownerId = '61d5433e-e6b5-4b71-bfad-f3a3b9ca9ea0';
    const nonOwnerId = 'de2eee4a-4d52-4f3b-9a92-bc44f7c2e3d9';

    expect(
      canDownloadOriginalPodFile({
        isAuthenticated: true,
        currentUserId: ownerId,
        loadedForUserId: ownerId,
        loading: false,
        file: { isOwner: true, canDownloadOriginal: true, uploadedBy: { id: ownerId } }
      })
    ).toBe(true);

    // Non-owner or mismatched uploader ID always fails closed even if stale flags are true
    expect(
      canDownloadOriginalPodFile({
        isAuthenticated: true,
        currentUserId: nonOwnerId,
        loadedForUserId: nonOwnerId,
        loading: false,
        file: { isOwner: false, canDownloadOriginal: false, uploadedBy: { id: ownerId } }
      })
    ).toBe(false);
    expect(
      canDownloadOriginalPodFile({
        isAuthenticated: true,
        currentUserId: nonOwnerId,
        loadedForUserId: nonOwnerId,
        loading: false,
        file: { isOwner: true, canDownloadOriginal: true, uploadedBy: { id: ownerId } }
      })
    ).toBe(false);
    expect(
      canDownloadOriginalPodFile({
        isAuthenticated: true,
        currentUserId: nonOwnerId,
        loadedForUserId: ownerId,
        loading: false,
        file: { isOwner: true, canDownloadOriginal: true, uploadedBy: { id: nonOwnerId } }
      })
    ).toBe(false);
    expect(
      canDownloadOriginalPodFile({
        isAuthenticated: true,
        currentUserId: ownerId,
        loadedForUserId: ownerId,
        loading: true,
        file: { isOwner: true, canDownloadOriginal: true, uploadedBy: { id: ownerId } }
      })
    ).toBe(false);
    expect(
      canDownloadOriginalPodFile({
        isAuthenticated: true,
        currentUserId: ownerId,
        loadedForUserId: ownerId,
        loading: false,
        file: { isOwner: undefined, canDownloadOriginal: true, uploadedBy: { id: ownerId } }
      })
    ).toBe(false);
  });

  it('allows enrolled non-owners to save PDFs offline via controlled stream and purges revoked/unenrolled cached copies on reconciliation', async () => {
    const store = createMemoryStore();

    // Enrolled non-owner saves published course material via authenticated /offline stream (no signed R2 URL)
    const saved = await saveCourseMaterialOffline({
      userId: 'non-owner-student',
      watermarkLabel: 'Student · LASU',
      material: {
        id: 'mat-csc301',
        courseCode: 'CSC 301',
        courseSlug: 'csc-301',
        title: 'CSC 301 Sample Study Guide',
        kind: 'handout',
        sizeBytes: 12
      },
      fetchOfflineResponse: async () =>
        new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]), {
          status: 200,
          headers: { 'content-type': 'application/pdf', 'content-disposition': 'inline' }
        }),
      store
    });
    expect(saved.ownerUserId).toBe('non-owner-student');
    expect(saved.materialId).toBe('mat-csc301');

    // Add a second material that the student later loses enrollment to, plus a pod PDF from a left pod
    await store.put({
      ...saved,
      id: buildOfflineRecordKey('non-owner-student', 'mat-revoked'),
      materialId: 'mat-revoked'
    });
    await store.put({
      ...saved,
      id: buildOfflineRecordKey('non-owner-student', buildPodOfflineMaterialId('pod-kept', 'f1')),
      materialId: buildPodOfflineMaterialId('pod-kept', 'f1')
    });
    await store.put({
      ...saved,
      id: buildOfflineRecordKey('non-owner-student', buildPodOfflineMaterialId('pod-left', 'f2')),
      materialId: buildPodOfflineMaterialId('pod-left', 'f2')
    });

    const { removedIds } = await reconcileOfflineMaterialsForUser({
      userId: 'non-owner-student',
      authorizedCourseMaterialIds: ['mat-csc301'],
      authorizedPodIds: ['pod-kept'],
      store
    });

    expect(removedIds.sort()).toEqual(
      ['mat-revoked', buildPodOfflineMaterialId('pod-left', 'f2')].sort()
    );
    const remaining = await store.listByOwner('non-owner-student');
    expect(remaining.map((r) => r.materialId).sort()).toEqual(
      ['mat-csc301', buildPodOfflineMaterialId('pod-kept', 'f1')].sort()
    );
  });

  it('supports full-screen document viewing, Escape-key precedence, zero-refetch toggling, and cleanup', () => {
    // Escape exits full screen first (preserving open document), then closes viewer
    expect(resolvePodViewerEscapeAction(true)).toBe('exit_fullscreen');
    expect(resolvePodViewerEscapeAction(false)).toBe('close_viewer');

    const viewerSource = readFileSync(
      resolve(process.cwd(), 'src/components/PodFileViewerModal.tsx'),
      'utf8'
    );
    const pdfReaderSource = readFileSync(
      resolve(process.cwd(), 'src/components/WatermarkedPdfReader.tsx'),
      'utf8'
    );

    // Full-screen toggle toolbar controls & responsive viewport classes
    expect(viewerSource).toContain('Maximize2');
    expect(viewerSource).toContain('Minimize2');
    expect(viewerSource).toContain('Full Screen');
    expect(viewerSource).toContain('Exit Full Screen');
    expect(viewerSource).toContain('aria-pressed={isFullScreen}');
    expect(viewerSource).toContain('resolvePodViewerEscapeAction(isFullScreen)');
    expect(viewerSource).toContain('100dvh');
    expect(viewerSource).toContain('overflow-x-hidden');
    expect(viewerSource).toContain('motion-reduce:transition-none');
    expect(viewerSource).toContain('fullScreen={isFullScreen}');

    // Closing viewer restores normal layout (resets isFullScreen to false)
    expect(viewerSource).toMatch(/if\s*\(!open\)\s*\{\s*setIsFullScreen\(false\);/);

    // Reliability: toggling full screen MUST NOT trigger document refetch or recreate/revoke object URLs
    const fetchEffectDeps = viewerSource.match(
      /fetchAuthenticatedPodFileContent[\s\S]*?\},\s*\[([^\]]+)\]\);/
    );
    expect(fetchEffectDeps?.[1]).toBeDefined();
    expect(fetchEffectDeps?.[1]).not.toContain('isFullScreen');

    const objectUrlEffectDeps = viewerSource.match(
      /URL\.createObjectURL\(content\.blob\)[\s\S]*?\},\s*\[([^\]]+)\]\);/
    );
    expect(objectUrlEffectDeps?.[1]).toBeDefined();
    expect(objectUrlEffectDeps?.[1]).not.toContain('isFullScreen');

    // WatermarkedPdfReader preserves pdfBlob object URL & render task without depending on fullScreen
    const pdfBlobEffectDeps = pdfReaderSource.match(
      /URL\.createObjectURL\(pdfBlob\)[\s\S]*?\},\s*\[([^\]]+)\]\);/
    );
    expect(pdfBlobEffectDeps?.[1]).toBeDefined();
    expect(pdfBlobEffectDeps?.[1]).not.toContain('fullScreen');

    const pdfRenderEffectDeps = pdfReaderSource.match(
      /pdfjsLib\.getDocument[\s\S]*?\},\s*\[([^\]]+)\]\);/
    );
    expect(pdfRenderEffectDeps?.[1]).toBeDefined();
    expect(pdfRenderEffectDeps?.[1]).not.toContain('fullScreen');
  });

  it('supports full-screen document viewing, Escape-key precedence, zero-refetch toggling, and cleanup', () => {
    // Escape exits full screen first (preserving open document), then closes viewer
    expect(resolvePodViewerEscapeAction(true)).toBe('exit_fullscreen');
    expect(resolvePodViewerEscapeAction(false)).toBe('close_viewer');

    const viewerSource = readFileSync(
      resolve(process.cwd(), 'src/components/PodFileViewerModal.tsx'),
      'utf8'
    );
    const pdfReaderSource = readFileSync(
      resolve(process.cwd(), 'src/components/WatermarkedPdfReader.tsx'),
      'utf8'
    );

    // Full-screen toggle toolbar controls & responsive viewport classes
    expect(viewerSource).toContain('Maximize2');
    expect(viewerSource).toContain('Minimize2');
    expect(viewerSource).toContain('Full Screen');
    expect(viewerSource).toContain('Exit Full Screen');
    expect(viewerSource).toContain('aria-pressed={isFullScreen}');
    expect(viewerSource).toContain('resolvePodViewerEscapeAction(isFullScreen)');
    expect(viewerSource).toContain('100dvh');
    expect(viewerSource).toContain('overflow-x-hidden');
    expect(viewerSource).toContain('motion-reduce:transition-none');
    expect(viewerSource).toContain('fullScreen={isFullScreen}');

    // Closing viewer restores normal layout (resets isFullScreen to false)
    expect(viewerSource).toMatch(/if\s*\(!open\)\s*\{\s*setIsFullScreen\(false\);/);

    // Reliability: toggling full screen MUST NOT trigger document refetch or recreate/revoke object URLs
    const fetchEffectDeps = viewerSource.match(
      /fetchAuthenticatedPodFileContent[\s\S]*?\},\s*\[([^\]]+)\]\);/
    );
    expect(fetchEffectDeps?.[1]).toBeDefined();
    expect(fetchEffectDeps?.[1]).not.toContain('isFullScreen');

    const objectUrlEffectDeps = viewerSource.match(
      /URL\.createObjectURL\(content\.blob\)[\s\S]*?\},\s*\[([^\]]+)\]\);/
    );
    expect(objectUrlEffectDeps?.[1]).toBeDefined();
    expect(objectUrlEffectDeps?.[1]).not.toContain('isFullScreen');

    // WatermarkedPdfReader preserves pdfBlob object URL & render task without depending on fullScreen
    const pdfBlobEffectDeps = pdfReaderSource.match(
      /URL\.createObjectURL\(pdfBlob\)[\s\S]*?\},\s*\[([^\]]+)\]\);/
    );
    expect(pdfBlobEffectDeps?.[1]).toBeDefined();
    expect(pdfBlobEffectDeps?.[1]).not.toContain('fullScreen');

    const pdfRenderEffectDeps = pdfReaderSource.match(
      /pdfjsLib\.getDocument[\s\S]*?\},\s*\[([^\]]+)\]\);/
    );
    expect(pdfRenderEffectDeps?.[1]).toBeDefined();
    expect(pdfRenderEffectDeps?.[1]).not.toContain('fullScreen');
  });
});

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ApiClientError,
  type LibraryBookmarkItem,
  type LibraryMaterialItem,
  type LibraryNoteItem
} from '../../lib/apiClient';
import type { OfflineMaterialRecord } from '../../lib/offlineDb';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import {
  buildLibraryShelfView,
  canDownloadOriginalMaterial,
  formatBytesReadable,
  validateTopicNoteForm
} from './libraryController';
import { validatePodLinkForm, validatePodNoteForm } from '../pods/PodWorkspacePage';

const SAMPLE_OFFLINE: OfflineMaterialRecord = {
  id: 'u1:mat-1',
  ownerUserId: 'u1',
  materialId: 'mat-1',
  courseCode: 'CSC 301',
  courseSlug: 'csc-301',
  title: 'CSC 301 Past Questions 2024/2025',
  kind: 'past_question',
  contentType: 'application/pdf',
  sizeBytes: 1_500_000,
  sizeMb: 1.4,
  savedAtIso: '2026-12-20T12:00:00.000Z',
  expiresAtIso: '2027-02-18T12:00:00.000Z',
  watermarkLabel: 'Ada · LASU',
  bookmarked: false
};

const SAMPLE_MATERIALS: LibraryMaterialItem[] = [
  {
    id: 'mat-1', // already saved offline -> deduplicated out of cloud list
    canonicalCourseId: 'c1',
    courseOfferingId: 'o1',
    courseCode: 'CSC 301',
    courseTitle: 'Data Structures & Algorithms',
    courseSlug: 'csc-301',
    title: 'CSC 301 Past Questions 2024/2025',
    kind: 'past_question',
    academicSession: '2024/2025',
    mimeType: 'application/pdf',
    fileSizeBytes: 1_500_000,
    offlineTtlDays: 60,
    downloadAvailable: false,
    createdAt: '2026-12-20T10:00:00.000Z'
  },
  {
    id: 'mat-2',
    canonicalCourseId: 'c1',
    courseOfferingId: 'o1',
    courseCode: 'CSC 301',
    courseTitle: 'Data Structures & Algorithms',
    courseSlug: 'csc-301',
    title: 'CSC 301 Past Questions 2023/2024',
    kind: 'past_question',
    academicSession: '2023/2024',
    mimeType: 'application/pdf',
    fileSizeBytes: 920_000,
    offlineTtlDays: 60,
    downloadAvailable: false,
    createdAt: '2026-12-19T10:00:00.000Z'
  }
];

const SAMPLE_NOTE: LibraryNoteItem = {
  id: 'note-1',
  topicId: 'topic-1',
  topicTitle: 'Asymptotic Complexity',
  topicSortOrder: 1,
  canonicalCourseId: 'c1',
  courseCode: 'CSC 301',
  courseTitle: 'Data Structures & Algorithms',
  courseSlug: 'csc-301',
  title: 'Master Theorem Summary',
  content: 'Compare f(n) with n^(log_b a).',
  createdAt: '2026-12-20T12:00:00.000Z',
  updatedAt: '2026-12-20T12:05:00.000Z'
};

const SAMPLE_BOOKMARK: LibraryBookmarkItem = {
  topicId: 'topic-1',
  topicTitle: 'Asymptotic Complexity',
  topicSortOrder: 1,
  canonicalCourseId: 'c1',
  courseCode: 'CSC 301',
  courseTitle: 'Data Structures & Algorithms',
  courseSlug: 'csc-301',
  createdAt: '2026-12-20T12:00:00.000Z'
};

describe('Library filtering, topic notes, and Course Pod workspace flows', () => {
  it('filters all 5 Library categories accurately and deduplicates already-offline materials', () => {
    const base = {
      offlineRecords: [SAMPLE_OFFLINE],
      materials: SAMPLE_MATERIALS,
      notes: [SAMPLE_NOTE],
      bookmarks: [SAMPLE_BOOKMARK]
    };

    const all = buildLibraryShelfView({ ...base, filter: 'all' });
    expect(all.offlineItems).toHaveLength(1);
    expect(all.pastPapers.map((m) => m.id)).toEqual(['mat-2']); // mat-1 deduplicated
    expect(all.notes).toHaveLength(1);
    expect(all.bookmarks).toHaveLength(1);
    expect(all.totalVisibleCount).toBe(4);

    const pastPapers = buildLibraryShelfView({ ...base, filter: 'past_question' });
    expect(pastPapers.offlineItems).toHaveLength(1);
    expect(pastPapers.pastPapers.map((m) => m.id)).toEqual(['mat-2']);
    expect(pastPapers.notes).toEqual([]);
    expect(pastPapers.bookmarks).toEqual([]);

    const notesOnly = buildLibraryShelfView({ ...base, filter: 'topic_note' });
    expect(notesOnly.notes).toHaveLength(1);
    expect(notesOnly.bookmarks).toEqual([]);
    expect(notesOnly.offlineItems).toEqual([]);

    const bookmarkedOnly = buildLibraryShelfView({ ...base, filter: 'bookmarked' });
    expect(bookmarkedOnly.bookmarks).toHaveLength(1);
    expect(bookmarkedOnly.notes).toEqual([]);

    const offlineOnly = buildLibraryShelfView({ ...base, filter: 'saved_offline' });
    expect(offlineOnly.offlineItems).toHaveLength(1);
    expect(offlineOnly.pastPapers).toEqual([]);
    expect(offlineOnly.notes).toEqual([]);
    expect(offlineOnly.bookmarks).toEqual([]);

    expect(formatBytesReadable(512 * 1024)).toBe('512 KB');
    expect(formatBytesReadable(2 * 1024 * 1024)).toBe('2.0 MB');
  });

  it('validates personal topic notes, pod shared notes, and pod shared links safely', () => {
    expect(validateTopicNoteForm({ title: '  ', content: 'abc' }).ok).toBe(false);
    expect(validateTopicNoteForm({ title: 'Title', content: '   ' }).ok).toBe(false);
    expect(validateTopicNoteForm({ title: '  Summary ', content: ' Key points ' })).toEqual({
      ok: true,
      title: 'Summary',
      content: 'Key points'
    });

    expect(validatePodNoteForm({ title: '', content: 'Notes' }).ok).toBe(false);
    expect(validatePodNoteForm({ title: 'Week 4', content: 'Worked examples' }).ok).toBe(true);

    // Reject javascript: and ftp: URLs
    expect(
      validatePodLinkForm({ title: 'Bad', url: 'javascript:alert(1)' }).ok
    ).toBe(false);
    expect(
      validatePodLinkForm({ title: 'FTP', url: 'ftp://example.com/file' }).ok
    ).toBe(false);
    expect(
      validatePodLinkForm({ title: 'Visualgo', url: 'https://visualgo.net/en/bst' })
    ).toEqual({
      ok: true,
      title: 'Visualgo',
      url: 'https://visualgo.net/en/bst',
      description: null
    });
  });

  it('keeps Discover Pods on the same view after joining, routes to /app/pods/:podId, and has zero device PDF uploads or developer commentary', () => {
    const podsPageSource = readFileSync(
      resolve(process.cwd(), 'src/features/pods/PodsPartnersPage.tsx'),
      'utf8'
    );
    const podWorkspaceSource = readFileSync(
      resolve(process.cwd(), 'src/features/pods/PodWorkspacePage.tsx'),
      'utf8'
    );
    const appSource = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const librarySource = readFileSync(
      resolve(process.cwd(), 'src/features/library/LibraryPage.tsx'),
      'utf8'
    );
    const courseDetailSource = readFileSync(
      resolve(process.cwd(), 'src/features/courses/CourseDetailPage.tsx'),
      'utf8'
    );

    // Discover Pods keeps user on Discover view after joining (never redirects to 'mine')
    const joinBlock = podsPageSource.slice(
      podsPageSource.indexOf('const handleJoinPod'),
      podsPageSource.indexOf('const handleLeavePod')
    );
    expect(joinBlock).not.toContain("setTab('mine')");
    expect(joinBlock).toContain('setDiscoverPods');
    expect(joinBlock).toContain('setMyPods');

    // Dedicated Pod route mounted and linked via Open Pod
    expect(appSource).toContain('path="pods/:podId" element={<PodWorkspacePage />}');
    expect(podsPageSource).toContain('to={`/app/pods/${pod.id}`}');
    expect(podsPageSource).toContain('Open Pod');

    // Full Pod workspace exposes all 6 tabs, quoted-message jump, skeletons, and paginated upward-scroll messaging
    const podConversationSource = readFileSync(
      resolve(process.cwd(), 'src/features/pods/PodConversationPanel.tsx'),
      'utf8'
    );
    for (const tabLabel of ['Overview', 'Materials', 'Links', 'Notes', 'Messages', 'Members']) {
      expect(podWorkspaceSource).toContain(`label: '${tabLabel}'`);
    }
    expect(podWorkspaceSource).toContain('PodConversationPanel');
    expect(podWorkspaceSource).toContain('PodWorkspaceSkeleton');
    expect(podConversationSource).toContain('Load earlier messages');
    expect(podConversationSource).toContain('handleLoadOlderMessages');
    expect(podConversationSource).toContain('handleJumpToQuotedMessage');
    expect(podConversationSource).toContain('aroundMessageId');
    expect(podConversationSource).toContain('highlightedMessageId');
    expect(podConversationSource).toContain('PodMessagesSkeleton');
    expect(podWorkspaceSource).toContain('ConfirmDialog');
    expect(podWorkspaceSource).toContain('saveCourseMaterialOffline');

    // LibraryPage supports controlled offline reading & owner-only original download without signed R2 URLs
    expect(librarySource).toContain('LibraryShelfSkeleton');
    expect(librarySource).toContain('saveCourseMaterialOffline');
    expect(librarySource).toContain('fetchLibraryMaterialOfflineResponse');
    expect(librarySource).toContain('downloadLibraryMaterialOriginal');
    expect(librarySource).not.toContain('getLibraryMaterialAccessUrl');
    expect(librarySource).toContain('isOnline');

    // General Library and CourseDetail MUST NOT expose device file uploads
    const readerSource = readFileSync(
      resolve(process.cwd(), 'src/components/WatermarkedPdfReader.tsx'),
      'utf8'
    );
    for (const src of [librarySource, courseDetailSource, readerSource]) {
      expect(src).not.toContain('type="file"');
      expect(src).not.toContain('Load Local PDF');
    }

    // PodWorkspace supports pod-restricted private file uploads, offline PDF save, and uploader-only download
    expect(podWorkspaceSource).toContain('uploadPodFile');
    expect(podWorkspaceSource).toContain('fetchPodFileOfflineResponse');
    expect(podWorkspaceSource).toContain('downloadPodFileOriginal');
    expect(podWorkspaceSource).not.toContain('getPodFileAccessUrl');
    expect(podWorkspaceSource).toContain('deletePodFile');
    expect(podWorkspaceSource).toContain('LeavePodConfirmDialog');
    expect(podsPageSource).toContain('LeavePodConfirmDialog');

    // Member count grammar uses natural pluralization ("1/5 members", never "1/5 member")
    expect(podsPageSource).not.toContain('memberCount === 1 ?');
    expect(podWorkspaceSource).not.toContain('memberCount === 1 ?');

    // Zero developer/internal commentary or Unicode icon substitutes in core pages
    for (const src of [librarySource, courseDetailSource, podWorkspaceSource, podsPageSource]) {
      expect(src).not.toMatch(/post-pilot|course-bank|upcoming library|AI-generated|backend not implemented|VITE_API_BASE_URL/i);
      expect(src).not.toContain('✓');
      expect(src).not.toContain('→');
      expect(src).not.toContain('←');
    }
  });

  it('wires responsive MobileDrawer, structured PublicLayout footer, calm error translation, and clean product copy', () => {
    const appLayoutSource = readFileSync(resolve(process.cwd(), 'src/layouts/AppLayout.tsx'), 'utf8');
    const publicLayoutSource = readFileSync(
      resolve(process.cwd(), 'src/layouts/PublicLayout.tsx'),
      'utf8'
    );
    const settingsSource = readFileSync(
      resolve(process.cwd(), 'src/features/settings/SettingsPage.tsx'),
      'utf8'
    );
    const pricingSource = readFileSync(
      resolve(process.cwd(), 'src/features/landing/PricingPage.tsx'),
      'utf8'
    );

    // Mobile side drawer replaces cramped horizontal mobile link bars
    expect(appLayoutSource).toContain('MobileDrawer');
    expect(appLayoutSource).toContain('ConfirmDialog');
    expect(appLayoutSource).toContain('overflow-x-clip');
    expect(publicLayoutSource).toContain('MobileDrawer');
    expect(publicLayoutSource).toContain('overflow-x-clip');

    // Structured responsive footer groups on public pages
    expect(publicLayoutSource).toContain('Product');
    expect(publicLayoutSource).toContain('Resources');
    expect(publicLayoutSource).toContain('Legal');

    // No internal pilot/developer terminology in Settings or Pricing
    expect(settingsSource).not.toMatch(/post-pilot/i);
    expect(pricingSource).not.toMatch(/post-pilot|in the pilot/i);

    // Calm student-friendly API error translation (never raw "Internal server error.")
    const server500 = formatApiErrorForUi(
      new ApiClientError({
        statusCode: 500,
        error: 'Internal Server Error',
        messages: ['Internal server error.']
      })
    );
    expect(server500.error.toLowerCase()).not.toContain('internal server error');
    expect(server500.error).toContain('Please try again');

    const payloadTooLarge = formatApiErrorForUi(
      new ApiClientError({
        statusCode: 413,
        error: 'Payload Too Large',
        messages: ['Payload too large']
      })
    );
    expect(payloadTooLarge.error.toLowerCase()).toContain('too large');

    const expired401 = formatApiErrorForUi(
      new ApiClientError({
        statusCode: 401,
        error: 'Unauthorized',
        messages: ['Unauthorized']
      })
    );
    expect(expired401.error).toContain('session');
  });

  it('enforces fail-closed Download Original gating for owners vs non-owners, missing/inconsistent flags, loading, and account switches', () => {
    const ownerUserId = '61d5433e-e6b5-4b71-bfad-f3a3b9ca9ea0';
    const nonOwnerUserId = 'de2eee4a-4d52-4f3b-9a92-bc44f7c2e3d9';

    // 1. Material owner with explicit isOwner === true && canDownloadOriginal === true -> allowed
    expect(
      canDownloadOriginalMaterial({
        isAuthenticated: true,
        currentUserId: ownerUserId,
        loadedForUserId: ownerUserId,
        loading: false,
        material: { isOwner: true, canDownloadOriginal: true }
      })
    ).toBe(true);

    // 2. Enrolled non-owner -> NEVER allowed
    expect(
      canDownloadOriginalMaterial({
        isAuthenticated: true,
        currentUserId: nonOwnerUserId,
        loadedForUserId: nonOwnerUserId,
        loading: false,
        material: { isOwner: false, canDownloadOriginal: false }
      })
    ).toBe(false);

    // 3. Inconsistent flags (isOwner: false but canDownloadOriginal: true, or vice versa) -> fail closed
    expect(
      canDownloadOriginalMaterial({
        isAuthenticated: true,
        currentUserId: nonOwnerUserId,
        loadedForUserId: nonOwnerUserId,
        loading: false,
        material: { isOwner: false, canDownloadOriginal: true }
      })
    ).toBe(false);
    expect(
      canDownloadOriginalMaterial({
        isAuthenticated: true,
        currentUserId: ownerUserId,
        loadedForUserId: ownerUserId,
        loading: false,
        material: { isOwner: true, canDownloadOriginal: false }
      })
    ).toBe(false);

    // 4. Null / missing / undefined ownership or capability metadata -> fail closed
    expect(
      canDownloadOriginalMaterial({
        isAuthenticated: true,
        currentUserId: nonOwnerUserId,
        loadedForUserId: nonOwnerUserId,
        loading: false,
        material: { isOwner: undefined, canDownloadOriginal: true }
      })
    ).toBe(false);
    expect(
      canDownloadOriginalMaterial({
        isAuthenticated: true,
        currentUserId: nonOwnerUserId,
        loadedForUserId: nonOwnerUserId,
        loading: false,
        material: { isOwner: null, canDownloadOriginal: true }
      })
    ).toBe(false);
    expect(
      canDownloadOriginalMaterial({
        isAuthenticated: true,
        currentUserId: nonOwnerUserId,
        loadedForUserId: nonOwnerUserId,
        loading: false,
        material: null
      })
    ).toBe(false);

    // 5. Loading, unauthenticated, or missing user ID -> fail closed
    expect(
      canDownloadOriginalMaterial({
        isAuthenticated: true,
        currentUserId: ownerUserId,
        loadedForUserId: ownerUserId,
        loading: true,
        material: { isOwner: true, canDownloadOriginal: true }
      })
    ).toBe(false);
    expect(
      canDownloadOriginalMaterial({
        isAuthenticated: false,
        currentUserId: ownerUserId,
        loadedForUserId: ownerUserId,
        loading: false,
        material: { isOwner: true, canDownloadOriginal: true }
      })
    ).toBe(false);
    expect(
      canDownloadOriginalMaterial({
        isAuthenticated: true,
        currentUserId: '',
        loadedForUserId: '',
        loading: false,
        material: { isOwner: true, canDownloadOriginal: true }
      })
    ).toBe(false);

    // 6. Account switch / stale state (materials loaded for Ko ko while signed in as Kosiso) -> fail closed
    expect(
      canDownloadOriginalMaterial({
        isAuthenticated: true,
        currentUserId: nonOwnerUserId,
        loadedForUserId: ownerUserId,
        loading: false,
        material: { isOwner: true, canDownloadOriginal: true }
      })
    ).toBe(false);
    expect(
      canDownloadOriginalMaterial({
        isAuthenticated: true,
        currentUserId: nonOwnerUserId,
        loadedForUserId: null,
        loading: false,
        material: { isOwner: true, canDownloadOriginal: true }
      })
    ).toBe(false);

    // 7. Verify all Course Material UI surfaces use fail-closed ownership gating (no CSS hiding, no downloadAvailable fallback)
    const librarySource = readFileSync(
      resolve(process.cwd(), 'src/features/library/LibraryPage.tsx'),
      'utf8'
    );
    const courseDetailSource = readFileSync(
      resolve(process.cwd(), 'src/features/courses/CourseDetailPage.tsx'),
      'utf8'
    );
    const materialViewerSource = readFileSync(
      resolve(process.cwd(), 'src/components/LibraryMaterialViewerModal.tsx'),
      'utf8'
    );
    const apiClientSource = readFileSync(resolve(process.cwd(), 'src/lib/apiClient.ts'), 'utf8');

    for (const src of [librarySource, courseDetailSource]) {
      expect(src).toContain('canDownloadOriginalMaterial');
      expect(src).toContain('materialsOwnerUserId');
      expect(src).toContain('{canDownloadMaterial(material) ? (');
      expect(src).toContain('canDownloadOriginal={canDownloadMaterial(viewingMaterial)}');
      expect(src).not.toContain('{material.canDownloadOriginal ?');
      expect(src).not.toContain('downloadAvailable');
    }

    expect(materialViewerSource).toContain('canDownloadOriginalProp === true');
    expect(materialViewerSource).toContain('material.isOwner === true');
    expect(materialViewerSource).toContain('material.canDownloadOriginal === true');
    expect(apiClientSource).toContain("options.auth ? { cache: 'no-store' }");
  });
});


import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type {
  LibraryBookmarkItem,
  LibraryMaterialItem,
  LibraryNoteItem
} from '../../lib/apiClient';
import type { OfflineMaterialRecord } from '../../lib/offlineDb';
import {
  buildLibraryShelfView,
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

    // Full Pod workspace exposes all 6 tabs and paginated upward-scroll messaging
    for (const tabLabel of ['Overview', 'Materials', 'Links', 'Notes', 'Messages', 'Members']) {
      expect(podWorkspaceSource).toContain(`label: '${tabLabel}'`);
    }
    expect(podWorkspaceSource).toContain('Load older messages');
    expect(podWorkspaceSource).toContain('handleMessagesScroll');

    // Zero student device PDF uploads across Library, CourseDetail, and PodWorkspace
    for (const src of [librarySource, courseDetailSource, podWorkspaceSource]) {
      expect(src).not.toContain('type="file"');
      expect(src).not.toContain('Load Local PDF');
      // Zero developer/internal commentary in student-facing UI
      expect(src).not.toMatch(/post-pilot|course-bank|upcoming library|AI-generated|backend not implemented/i);
      // Zero Unicode checkmark/arrow icon substitutes
      expect(src).not.toContain('✓');
      expect(src).not.toContain('→');
      expect(src).not.toContain('←');
    }
  });
});


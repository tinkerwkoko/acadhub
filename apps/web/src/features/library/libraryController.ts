import type {
  LibraryBookmarkItem,
  LibraryMaterialItem,
  LibraryNoteItem
} from '../../lib/apiClient';
import type { OfflineMaterialRecord } from '../../lib/offlineDb';

export type LibraryFilterKey =
  | 'all'
  | 'course_bank'
  | 'past_question'
  | 'topic_note'
  | 'bookmarked'
  | 'saved_offline'
  | 'practice_quizzes';

export interface LibraryShelfView {
  offlineItems: OfflineMaterialRecord[];
  pastPapers: LibraryMaterialItem[];
  otherMaterials: LibraryMaterialItem[];
  notes: LibraryNoteItem[];
  bookmarks: LibraryBookmarkItem[];
  totalVisibleCount: number;
}

export function buildLibraryShelfView(params: {
  filter: LibraryFilterKey;
  offlineRecords: OfflineMaterialRecord[];
  materials: LibraryMaterialItem[];
  notes: LibraryNoteItem[];
  bookmarks: LibraryBookmarkItem[];
}): LibraryShelfView {
  const { filter, offlineRecords, materials, notes, bookmarks } = params;

  const visibleOffline =
    filter === 'all' || filter === 'saved_offline' || filter === 'course_bank'
      ? offlineRecords
      : filter === 'past_question'
        ? offlineRecords.filter((item) => item.kind === 'past_question')
        : [];

  const offlineMaterialIds = new Set(offlineRecords.map((item) => item.materialId));
  const publishedPastPapers = materials.filter(
    (item) => item.kind === 'past_question' && !offlineMaterialIds.has(item.id)
  );
  const publishedOtherMaterials = materials.filter(
    (item) => item.kind !== 'past_question' && !offlineMaterialIds.has(item.id)
  );

  const visiblePastPapers =
    filter === 'all' || filter === 'course_bank' || filter === 'past_question'
      ? publishedPastPapers
      : [];
  const visibleOtherMaterials =
    filter === 'all' || filter === 'course_bank' ? publishedOtherMaterials : [];
  const visibleNotes = filter === 'all' || filter === 'topic_note' ? notes : [];
  const visibleBookmarks = filter === 'all' || filter === 'bookmarked' ? bookmarks : [];

  return {
    offlineItems: visibleOffline,
    pastPapers: visiblePastPapers,
    otherMaterials: visibleOtherMaterials,
    notes: visibleNotes,
    bookmarks: visibleBookmarks,
    totalVisibleCount:
      visibleOffline.length +
      visiblePastPapers.length +
      visibleOtherMaterials.length +
      visibleNotes.length +
      visibleBookmarks.length
  };
}

export function formatBytesReadable(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

export interface MaterialDownloadCapabilitySubject {
  isOwner?: boolean | null;
  canDownloadOriginal?: boolean | null;
}

export interface MaterialDownloadGateContext {
  isAuthenticated: boolean;
  currentUserId: string | null | undefined;
  loadedForUserId?: string | null;
  loading?: boolean;
  material: MaterialDownloadCapabilitySubject | null | undefined;
}

/**
 * Strictly fail-closed capability check for rendering or invoking the
 * original-file download action on a Course Material.
 *
 * Returns `true` ONLY when:
 * - The user is authenticated with a non-empty user ID.
 * - Material ownership metadata is not currently loading or stale.
 * - When `loadedForUserId` is tracked, it matches `currentUserId`.
 * - The backend explicitly confirms BOTH `isOwner === true` AND
 *   `canDownloadOriginal === true`.
 *
 * Any missing, null, undefined, loading, unauthenticated, stale-user, or
 * inconsistent (`isOwner: false, canDownloadOriginal: true`) state fails closed.
 */
export function canDownloadOriginalMaterial(ctx: MaterialDownloadGateContext): boolean {
  if (!ctx.isAuthenticated) return false;
  if (ctx.loading === true) return false;
  const userId =
    typeof ctx.currentUserId === 'string' ? ctx.currentUserId.trim().toLowerCase() : '';
  if (!userId) return false;
  if ('loadedForUserId' in ctx) {
    const loadedUserId =
      typeof ctx.loadedForUserId === 'string' ? ctx.loadedForUserId.trim().toLowerCase() : '';
    if (!loadedUserId || loadedUserId !== userId) {
      return false;
    }
  }
  if (!ctx.material) return false;
  return ctx.material.isOwner === true && ctx.material.canDownloadOriginal === true;
}

export function validateTopicNoteForm(input: {
  title: string;
  content: string;
}): { ok: true; title: string; content: string } | { ok: false; error: string } {
  const title = input.title.trim();
  const content = input.content.trim();
  if (!title) {
    return { ok: false, error: 'Enter a short title for your note.' };
  }
  if (title.length > 140) {
    return { ok: false, error: 'Note title must be 140 characters or fewer.' };
  }
  if (!content) {
    return { ok: false, error: 'Write your note before saving.' };
  }
  if (content.length > 20000) {
    return { ok: false, error: 'Note content must be 20,000 characters or fewer.' };
  }
  return { ok: true, title, content };
}


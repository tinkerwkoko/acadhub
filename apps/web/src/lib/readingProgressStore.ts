export interface MaterialReadingBookmark {
  page: number;
  label: string;
  createdAt: string;
}

export interface MaterialReadingState {
  materialId: string;
  lastPage: number;
  totalPages: number;
  percentComplete: number;
  bookmarks: MaterialReadingBookmark[];
  updatedAt: string;
}

const STORAGE_PREFIX = 'acadhub_reading_progress_v1:';

function getStorageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId.trim().toLowerCase()}`;
}

function getSafeStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    const g = globalThis as { localStorage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> };
    return g.localStorage ?? null;
  } catch {
    return null;
  }
}

function readAllForUser(userId: string): Record<string, MaterialReadingState> {
  const storage = getSafeStorage();
  if (!storage || !userId.trim()) return {};
  try {
    const raw = storage.getItem(getStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, MaterialReadingState>;
  } catch {
    return {};
  }
}

function writeAllForUser(userId: string, map: Record<string, MaterialReadingState>): void {
  const storage = getSafeStorage();
  if (!storage || !userId.trim()) return;
  try {
    storage.setItem(getStorageKey(userId), JSON.stringify(map));
  } catch {
    // Ignore storage quota or privacy-mode restrictions gracefully
  }
}

export function computeReadingPercent(page: number, totalPages: number): number {
  const safeTotal = Math.max(1, Math.floor(totalPages));
  const safePage = Math.max(1, Math.min(safeTotal, Math.floor(page)));
  return Math.min(100, Math.round((safePage / safeTotal) * 100));
}

export function loadMaterialReadingState(
  userId: string | null | undefined,
  materialId: string | null | undefined
): MaterialReadingState | null {
  if (!userId || !materialId) return null;
  const all = readAllForUser(userId);
  const entry = all[materialId];
  if (!entry || typeof entry.lastPage !== 'number') return null;
  return {
    materialId,
    lastPage: Math.max(1, Math.floor(entry.lastPage)),
    totalPages: Math.max(1, Math.floor(entry.totalPages || 1)),
    percentComplete: computeReadingPercent(entry.lastPage, entry.totalPages || 1),
    bookmarks: Array.isArray(entry.bookmarks) ? entry.bookmarks : [],
    updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : new Date().toISOString()
  };
}

export function listMaterialReadingStates(
  userId: string | null | undefined
): Record<string, MaterialReadingState> {
  if (!userId) return {};
  return readAllForUser(userId);
}

export function saveMaterialReadingProgress(params: {
  userId: string | null | undefined;
  materialId: string | null | undefined;
  page: number;
  totalPages: number;
}): MaterialReadingState | null {
  if (!params.userId || !params.materialId) return null;
  const all = readAllForUser(params.userId);
  const existing = all[params.materialId];
  const safeTotal = Math.max(1, Math.floor(params.totalPages));
  const safePage = Math.max(1, Math.min(safeTotal, Math.floor(params.page)));

  const next: MaterialReadingState = {
    materialId: params.materialId,
    lastPage: safePage,
    totalPages: safeTotal,
    percentComplete: computeReadingPercent(safePage, safeTotal),
    bookmarks: Array.isArray(existing?.bookmarks) ? existing.bookmarks : [],
    updatedAt: new Date().toISOString()
  };

  all[params.materialId] = next;
  writeAllForUser(params.userId, all);
  return next;
}

export function toggleMaterialPageBookmark(params: {
  userId: string | null | undefined;
  materialId: string | null | undefined;
  page: number;
  totalPages: number;
  label?: string;
}): MaterialReadingState | null {
  if (!params.userId || !params.materialId) return null;
  const all = readAllForUser(params.userId);
  const existing = all[params.materialId];
  const safeTotal = Math.max(1, Math.floor(params.totalPages));
  const safePage = Math.max(1, Math.min(safeTotal, Math.floor(params.page)));
  const currentBookmarks = Array.isArray(existing?.bookmarks) ? existing.bookmarks : [];

  const exists = currentBookmarks.some((b) => b.page === safePage);
  const nextBookmarks = exists
    ? currentBookmarks.filter((b) => b.page !== safePage)
    : [
        ...currentBookmarks,
        {
          page: safePage,
          label: params.label?.trim() || `Page ${safePage}`,
          createdAt: new Date().toISOString()
        }
      ].sort((a, b) => a.page - b.page);

  const next: MaterialReadingState = {
    materialId: params.materialId,
    lastPage: existing?.lastPage ?? safePage,
    totalPages: safeTotal,
    percentComplete: computeReadingPercent(existing?.lastPage ?? safePage, safeTotal),
    bookmarks: nextBookmarks,
    updatedAt: new Date().toISOString()
  };

  all[params.materialId] = next;
  writeAllForUser(params.userId, all);
  return next;
}

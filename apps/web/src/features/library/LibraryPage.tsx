import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowUpRight,
  Bookmark,
  BookOpen,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  HardDrive,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  StickyNote,
  Trash2,
  WifiOff,
  X
} from 'lucide-react';
import { LibraryMaterialViewerModal } from '../../components/LibraryMaterialViewerModal';
import { MarkdownNoteEditor, MarkdownNotePreview } from '../../components/MarkdownNoteEditor';
import { LibraryShelfSkeleton } from '../../components/Skeletons';
import { WatermarkedPdfReader } from '../../components/WatermarkedPdfReader';
import { PracticeQuizPanel } from '../quizzes/PracticeQuizPanel';
import { useSession } from '../../context/SessionContext';
import {
  apiClient,
  isApiConfigured,
  type AcademicSemester,
  type CourseTopicItem,
  type LibraryBookmarkItem,
  type LibraryMaterialItem,
  type LibraryNoteItem
} from '../../lib/apiClient';
import {
  listMaterialReadingStates,
  type MaterialReadingState
} from '../../lib/readingProgressStore';
import { trackAnalyticsEvent } from '../../lib/analyticsClient';
import {
  clearOfflineMaterialsForUser,
  type OfflineMaterialRecord
} from '../../lib/offlineDb';
import {
  OfflineMaterialError,
  getOfflineDaysRemaining,
  listOfflineMaterialsForUser,
  reconcileOfflineMaterialsForUser,
  removeOfflineMaterialForUser,
  saveCourseMaterialOffline
} from '../../lib/offlineMaterialsService';
import { triggerAuthenticatedBlobDownload } from '../pods/podFilesController';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import {
  buildLibraryShelfView,
  canDownloadOriginalMaterial,
  formatBytesReadable,
  formatShortDate,
  validateTopicNoteForm,
  type LibraryFilterKey
} from './libraryController';

const FILTER_TABS: ReadonlyArray<{ key: LibraryFilterKey; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'course_bank', label: 'Course Bank' },
  { key: 'past_question', label: 'Past Papers' },
  { key: 'topic_note', label: 'Topic Notes' },
  { key: 'bookmarked', label: 'Bookmarked' },
  { key: 'saved_offline', label: 'Saved Offline' },
  { key: 'practice_quizzes', label: 'Practice Quizzes' }
];

export function LibraryPage() {
  const {
    isAuthenticated,
    authLoading,
    profile,
    enrolledCoursesWithProgress,
    livePods,
    clearSavedFiles,
    showToast
  } = useSession();
  const [filter, setFilter] = useState<LibraryFilterKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [semesterFilter, setSemesterFilter] = useState<'all' | AcademicSemester>('all');
  const [courseFilterSlug, setCourseFilterSlug] = useState('all');
  const [topicFilterId, setTopicFilterId] = useState('all');
  const [readingStates, setReadingStates] = useState<Record<string, MaterialReadingState>>({});
  const [topicsByCourseSlug, setTopicsByCourseSlug] = useState<Record<string, CourseTopicItem[]>>(
    {}
  );
  const [newNoteOpen, setNewNoteOpen] = useState(false);
  const [newNoteCourseId, setNewNoteCourseId] = useState('');
  const [newNoteTopicId, setNewNoteTopicId] = useState('');
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteContent, setNewNoteContent] = useState('');
  const [newNoteError, setNewNoteError] = useState<string | null>(null);
  const [creatingNote, setCreatingNote] = useState(false);
  const [viewingMaterial, setViewingMaterial] = useState<LibraryMaterialItem | null>(null);
  const [downloadingOriginalId, setDownloadingOriginalId] = useState<string | null>(null);

  const [offlineRecords, setOfflineRecords] = useState<OfflineMaterialRecord[]>([]);
  const [offlineLoading, setOfflineLoading] = useState(true);
  const [storageError, setStorageError] = useState<string | null>(null);

  const [bookmarks, setBookmarks] = useState<LibraryBookmarkItem[]>([]);
  const [notes, setNotes] = useState<LibraryNoteItem[]>([]);
  const [materials, setMaterials] = useState<LibraryMaterialItem[]>([]);
  const [materialsOwnerUserId, setMaterialsOwnerUserId] = useState<string | null>(null);
  const [offlineStorageConfigured, setOfflineStorageConfigured] = useState(true);
  const [apiLoading, setApiLoading] = useState<boolean>(isApiConfigured);
  const [apiError, setApiError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [savingOfflineId, setSavingOfflineId] = useState<string | null>(null);
  const [savingOfflineProgress, setSavingOfflineProgress] = useState<number>(0);
  const [offlineSaveError, setOfflineSaveError] = useState<{
    materialId: string;
    message: string;
  } | null>(null);

  const [activeRecord, setActiveRecord] = useState<OfflineMaterialRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editTopicId, setEditTopicId] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadOfflineShelf = useCallback(async () => {
    if (!profile.id) {
      setOfflineRecords([]);
      setOfflineLoading(false);
      return;
    }
    if (typeof indexedDB === 'undefined') {
      setStorageError('Offline storage is unavailable in this browser window.');
      setOfflineRecords([]);
      setOfflineLoading(false);
      return;
    }
    setOfflineLoading(true);
    setStorageError(null);
    try {
      const items = await listOfflineMaterialsForUser({ userId: profile.id });
      setOfflineRecords(items);
    } catch {
      setStorageError('Unable to read your offline library from device storage.');
      setOfflineRecords([]);
    } finally {
      setOfflineLoading(false);
    }
  }, [profile.id]);

  useEffect(() => {
    void loadOfflineShelf();
  }, [loadOfflineShelf]);

  useEffect(() => {
    setReadingStates(listMaterialReadingStates(profile.id));
  }, [profile.id]);

  useEffect(() => {
    if (isAuthenticated) {
      trackAnalyticsEvent('course_bank_opened', {
        courseCount: enrolledCoursesWithProgress.length
      });
    }
  }, [isAuthenticated, enrolledCoursesWithProgress.length]);

  const handleReadingProgressChange = useCallback(() => {
    setReadingStates(listMaterialReadingStates(profile.id));
  }, [profile.id]);

  // Track online/offline connectivity and automatically synchronize when reconnected
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setReloadTick((v) => v + 1);
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (authLoading || !isAuthenticated || !profile.id) {
      setBookmarks([]);
      setNotes([]);
      setMaterials([]);
      setMaterialsOwnerUserId(null);
      setViewingMaterial(null);
      setApiError(null);
      if (!authLoading) {
        setApiLoading(false);
      }
      return;
    }
    if (!isApiConfigured) {
      setMaterials([]);
      setMaterialsOwnerUserId(null);
      setViewingMaterial(null);
      setApiLoading(false);
      return;
    }
    if (!isOnline) {
      if (materialsOwnerUserId !== profile.id) {
        setBookmarks([]);
        setNotes([]);
        setMaterials([]);
        setMaterialsOwnerUserId(null);
        setViewingMaterial(null);
      }
      setApiLoading(false);
      return;
    }

    const fetchUserId = profile.id;
    const controller = new AbortController();
    setApiLoading(true);
    setApiError(null);
    if (materialsOwnerUserId !== fetchUserId) {
      setBookmarks([]);
      setNotes([]);
      setMaterials([]);
      setMaterialsOwnerUserId(null);
      setViewingMaterial(null);
    }

    apiClient
      .fetchLibraryOverview(controller.signal)
      .then((overview) => {
        if (controller.signal.aborted) return;
        setBookmarks(overview.bookmarks);
        setNotes(overview.notes);
        setMaterials(overview.materials);
        setMaterialsOwnerUserId(fetchUserId);
        setOfflineStorageConfigured(overview.offlineStorageConfigured !== false);

        // Revalidate cached IndexedDB copies when online so revoked/unenrolled
        // materials are purged while keeping legitimate eligible offline copies.
        if (fetchUserId) {
          const authorizedCourseMaterialIds = overview.materials.map((m) => m.id);
          const authorizedPodIds = livePods.length > 0 ? livePods.map((p) => p.id) : undefined;
          void reconcileOfflineMaterialsForUser({
            userId: fetchUserId,
            authorizedCourseMaterialIds,
            authorizedPodIds
          }).then(({ removedIds }) => {
            if (removedIds.length > 0 && !controller.signal.aborted) {
              const removedSet = new Set(removedIds);
              setOfflineRecords((prev) => prev.filter((item) => !removedSet.has(item.materialId)));
              setActiveRecord((curr) => (curr && removedSet.has(curr.materialId) ? null : curr));
            }
          });
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setMaterials([]);
        setMaterialsOwnerUserId(null);
        setViewingMaterial(null);
        setApiError(formatApiErrorForUi(err).error);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setApiLoading(false);
        }
      });

    return () => controller.abort();
  }, [authLoading, isAuthenticated, isOnline, profile.id, reloadTick]);

  const handleSaveMaterialOffline = async (material: LibraryMaterialItem) => {
    if (!profile.id || savingOfflineId) return;
    setSavingOfflineId(material.id);
    setSavingOfflineProgress(5);
    setOfflineSaveError(null);

    const watermarkLabel = `${profile.firstName || 'Student'} · ${profile.institutionShortName || 'AcadHub'}`;
    try {
      const saved = await saveCourseMaterialOffline({
        userId: profile.id,
        watermarkLabel,
        material: {
          id: material.id,
          courseCode: material.courseCode,
          courseSlug: material.courseSlug,
          title: material.title,
          kind: material.kind === 'past_question' ? 'past_question' : 'handout',
          sizeBytes: material.fileSizeBytes
        },
        fetchOfflineResponse: (materialId) =>
          apiClient.fetchLibraryMaterialOfflineResponse(materialId),
        onProgress: (pct) => setSavingOfflineProgress(pct)
      });

      setOfflineRecords((prev) => [
        saved,
        ...prev.filter((item) => item.materialId !== saved.materialId)
      ]);
      showToast(`Saved "${material.title}" for offline reading`);
    } catch (err) {
      const message =
        err instanceof OfflineMaterialError
          ? err.message
          : formatApiErrorForUi(err).error;
      setOfflineSaveError({ materialId: material.id, message });
      showToast(message);
    } finally {
      setSavingOfflineId(null);
      setSavingOfflineProgress(0);
    }
  };

  const canDownloadMaterial = useCallback(
    (material: LibraryMaterialItem | null | undefined) =>
      canDownloadOriginalMaterial({
        isAuthenticated,
        currentUserId: profile.id,
        loadedForUserId: materialsOwnerUserId,
        loading: authLoading || apiLoading,
        material
      }),
    [isAuthenticated, profile.id, materialsOwnerUserId, authLoading, apiLoading]
  );

  const handleDownloadOriginalMaterial = async (material: LibraryMaterialItem) => {
    if (!canDownloadMaterial(material) || downloadingOriginalId) return;
    setDownloadingOriginalId(material.id);
    try {
      const { blob, filename } = await apiClient.downloadLibraryMaterialOriginal(
        material.id,
        `${material.title}.pdf`
      );
      triggerAuthenticatedBlobDownload(blob, filename);
    } catch (err) {
      showToast(formatApiErrorForUi(err).error);
    } finally {
      setDownloadingOriginalId(null);
    }
  };

  const availableCourseFilters = useMemo(() => {
    const map = new Map<string, { slug: string; code: string; title: string; canonicalCourseId: string }>();
    for (const c of enrolledCoursesWithProgress) {
      map.set(c.slug, {
        slug: c.slug,
        code: c.courseCode,
        title: c.title,
        canonicalCourseId: c.canonicalCourseId
      });
    }
    for (const m of materials) {
      if (m.courseSlug && !map.has(m.courseSlug)) {
        map.set(m.courseSlug, {
          slug: m.courseSlug,
          code: m.courseCode,
          title: m.courseTitle,
          canonicalCourseId: m.canonicalCourseId
        });
      }
    }
    for (const n of notes) {
      if (n.courseSlug && !map.has(n.courseSlug)) {
        map.set(n.courseSlug, {
          slug: n.courseSlug,
          code: n.courseCode,
          title: n.courseTitle,
          canonicalCourseId: n.canonicalCourseId
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [enrolledCoursesWithProgress, materials, notes]);

  const ensureCourseTopicsLoaded = useCallback(
    (courseSlug: string) => {
      if (!courseSlug || !isApiConfigured || topicsByCourseSlug[courseSlug]) return;
      void apiClient
        .fetchCourseDetail(courseSlug)
        .then((res) => {
          setTopicsByCourseSlug((prev) => ({ ...prev, [courseSlug]: res.topics }));
        })
        .catch(() => {
          // Non-blocking topic list fetch
        });
    },
    [topicsByCourseSlug]
  );

  useEffect(() => {
    if (courseFilterSlug !== 'all') {
      ensureCourseTopicsLoaded(courseFilterSlug);
    }
  }, [courseFilterSlug, ensureCourseTopicsLoaded]);

  useEffect(() => {
    if (!newNoteOpen || !newNoteCourseId) return;
    const match = availableCourseFilters.find((c) => c.canonicalCourseId === newNoteCourseId);
    if (match) {
      ensureCourseTopicsLoaded(match.slug);
    }
  }, [newNoteOpen, newNoteCourseId, availableCourseFilters, ensureCourseTopicsLoaded]);

  const availableTopicFilters = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    if (courseFilterSlug !== 'all' && topicsByCourseSlug[courseFilterSlug]) {
      for (const t of topicsByCourseSlug[courseFilterSlug] ?? []) {
        map.set(t.id, { id: t.id, label: `${String(t.sortOrder).padStart(2, '0')}. ${t.title}` });
      }
    }
    for (const m of materials) {
      if (
        m.topicId &&
        m.topicTitle &&
        (courseFilterSlug === 'all' || m.courseSlug === courseFilterSlug) &&
        !map.has(m.topicId)
      ) {
        map.set(m.topicId, { id: m.topicId, label: `${m.courseCode} · ${m.topicTitle}` });
      }
    }
    for (const n of notes) {
      if (
        n.topicId &&
        n.topicTitle &&
        (courseFilterSlug === 'all' || n.courseSlug === courseFilterSlug) &&
        !map.has(n.topicId)
      ) {
        map.set(n.topicId, { id: n.topicId, label: `${n.courseCode} · ${n.topicTitle}` });
      }
    }
    for (const b of bookmarks) {
      if (
        (courseFilterSlug === 'all' || b.courseSlug === courseFilterSlug) &&
        !map.has(b.topicId)
      ) {
        map.set(b.topicId, { id: b.topicId, label: `${b.courseCode} · ${b.topicTitle}` });
      }
    }
    return Array.from(map.values());
  }, [courseFilterSlug, topicsByCourseSlug, materials, notes, bookmarks]);

  const courseSemesterBySlug = useMemo(() => {
    const map = new Map<string, AcademicSemester>();
    for (const c of enrolledCoursesWithProgress) {
      map.set(c.slug.toLowerCase(), c.semester);
    }
    for (const m of materials) {
      if (m.courseSlug && m.semester && !map.has(m.courseSlug.toLowerCase())) {
        map.set(m.courseSlug.toLowerCase(), m.semester);
      }
    }
    return map;
  }, [enrolledCoursesWithProgress, materials]);

  const hasActiveSearchOrFilters =
    searchQuery.trim().length > 0 ||
    semesterFilter !== 'all' ||
    courseFilterSlug !== 'all' ||
    topicFilterId !== 'all';

  const filteredShelfInputs = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    const matchCourse = (slug?: string | null) =>
      courseFilterSlug === 'all' || (slug ?? '').toLowerCase() === courseFilterSlug.toLowerCase();
    const matchSemester = (explicitSemester?: AcademicSemester | null, slug?: string | null) => {
      if (semesterFilter === 'all') return true;
      const resolved =
        explicitSemester ?? (slug ? courseSemesterBySlug.get(slug.toLowerCase()) ?? null : null);
      return resolved === semesterFilter;
    };
    const matchTopic = (tId?: string | null) =>
      topicFilterId === 'all' ||
      (topicFilterId === 'unassigned' ? !tId : tId === topicFilterId);

    return {
      offlineRecords: offlineRecords.filter((item) => {
        if (!matchCourse(item.courseSlug)) return false;
        if (!matchSemester(null, item.courseSlug)) return false;
        if (topicFilterId !== 'all') return false;
        if (!needle) return true;
        return `${item.title} ${item.courseCode}`.toLowerCase().includes(needle);
      }),
      materials: materials.filter((item) => {
        if (!matchCourse(item.courseSlug)) return false;
        if (!matchSemester(item.semester, item.courseSlug)) return false;
        if (!matchTopic(item.topicId)) return false;
        if (!needle) return true;
        return `${item.title} ${item.courseCode} ${item.courseTitle} ${item.topicTitle ?? ''} ${item.academicSession ?? ''} ${item.uploaderDisplayName ?? ''}`
          .toLowerCase()
          .includes(needle);
      }),
      notes: notes.filter((item) => {
        if (!matchCourse(item.courseSlug)) return false;
        if (!matchSemester(null, item.courseSlug)) return false;
        if (!matchTopic(item.topicId)) return false;
        if (!needle) return true;
        return `${item.title} ${item.content} ${item.courseCode} ${item.courseTitle} ${item.topicTitle ?? ''}`
          .toLowerCase()
          .includes(needle);
      }),
      bookmarks: bookmarks.filter((item) => {
        if (!matchCourse(item.courseSlug)) return false;
        if (!matchSemester(null, item.courseSlug)) return false;
        if (!matchTopic(item.topicId)) return false;
        if (!needle) return true;
        return `${item.topicTitle} ${item.courseCode} ${item.courseTitle}`
          .toLowerCase()
          .includes(needle);
      })
    };
  }, [
    offlineRecords,
    materials,
    notes,
    bookmarks,
    searchQuery,
    semesterFilter,
    courseFilterSlug,
    topicFilterId,
    courseSemesterBySlug
  ]);

  const shelf = useMemo(
    () =>
      buildLibraryShelfView({
        filter,
        offlineRecords: filteredShelfInputs.offlineRecords,
        materials: filteredShelfInputs.materials,
        notes: filteredShelfInputs.notes,
        bookmarks: filteredShelfInputs.bookmarks
      }),
    [filter, filteredShelfInputs]
  );

  const newNoteCourseSlug = useMemo(
    () =>
      availableCourseFilters.find((c) => c.canonicalCourseId === newNoteCourseId)?.slug ?? '',
    [availableCourseFilters, newNoteCourseId]
  );

  const handleCreateLibraryNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingNote) return;
    const targetCourseId = newNoteCourseId || availableCourseFilters[0]?.canonicalCourseId || '';
    if (!targetCourseId) {
      setNewNoteError('Enrol in a course first before creating a personal note.');
      return;
    }
    const validated = validateTopicNoteForm({ title: newNoteTitle, content: newNoteContent });
    if (!validated.ok) {
      setNewNoteError(validated.error);
      return;
    }
    setCreatingNote(true);
    setNewNoteError(null);
    try {
      const created = await apiClient.createTopicNote({
        canonicalCourseId: targetCourseId,
        topicId: newNoteTopicId ? newNoteTopicId : null,
        title: validated.title,
        content: validated.content
      });
      setNotes((prev) => [created, ...prev]);
      setNewNoteTitle('');
      setNewNoteContent('');
      setNewNoteTopicId('');
      setNewNoteOpen(false);
      showToast('Saved private note to My Library');
    } catch (err) {
      setNewNoteError(formatApiErrorForUi(err).error);
    } finally {
      setCreatingNote(false);
    }
  };

  const totalMb = (
    offlineRecords.reduce((sum, f) => sum + f.sizeBytes, 0) /
    (1024 * 1024)
  ).toFixed(1);

  const handleRemoveOffline = async (record: OfflineMaterialRecord) => {
    if (!profile.id || busyId) return;
    setBusyId(record.materialId);
    try {
      await removeOfflineMaterialForUser({
        userId: profile.id,
        materialId: record.materialId
      });
      setOfflineRecords((prev) => prev.filter((item) => item.materialId !== record.materialId));
      setActiveRecord((curr) => (curr?.materialId === record.materialId ? null : curr));
      showToast(`Removed offline copy of ${record.title}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleClearAllOffline = async () => {
    if (!profile.id) return;
    try {
      await clearOfflineMaterialsForUser(profile.id);
    } catch {
      // Ignore restricted storage contexts
    }
    setOfflineRecords([]);
    setActiveRecord(null);
    clearSavedFiles();
  };

  const handleRemoveBookmark = async (bookmark: LibraryBookmarkItem) => {
    if (busyId) return;
    setBusyId(bookmark.topicId);
    try {
      await apiClient.removeTopicBookmark(bookmark.topicId);
      setBookmarks((prev) => prev.filter((item) => item.topicId !== bookmark.topicId));
      showToast(`Removed bookmark for ${bookmark.topicTitle}`);
    } catch (err) {
      showToast(formatApiErrorForUi(err).error);
    } finally {
      setBusyId(null);
    }
  };

  const handleStartEditNote = (note: LibraryNoteItem) => {
    setEditingNoteId(note.id);
    setEditTitle(note.title);
    setEditContent(note.content);
    setEditTopicId(note.topicId ?? '');
    setEditError(null);
    if (note.courseSlug) {
      ensureCourseTopicsLoaded(note.courseSlug);
    }
  };

  const handleSaveNoteEdit = async (e: React.FormEvent, noteId: string) => {
    e.preventDefault();
    if (savingEdit) return;
    const validated = validateTopicNoteForm({ title: editTitle, content: editContent });
    if (!validated.ok) {
      setEditError(validated.error);
      return;
    }

    setSavingEdit(true);
    setEditError(null);
    try {
      const updated = await apiClient.updateTopicNote(noteId, {
        title: validated.title,
        content: validated.content,
        topicId: editTopicId ? editTopicId : null
      });
      setNotes((prev) => prev.map((item) => (item.id === noteId ? updated : item)));
      setEditingNoteId(null);
      showToast('Updated your personal note');
    } catch (err) {
      setEditError(formatApiErrorForUi(err).error);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteNote = async (note: LibraryNoteItem) => {
    if (busyId) return;
    setBusyId(note.id);
    try {
      await apiClient.deleteTopicNote(note.id);
      setNotes((prev) => prev.filter((item) => item.id !== note.id));
      if (editingNoteId === note.id) {
        setEditingNoteId(null);
      }
      showToast(`Deleted note "${note.title}"`);
    } catch (err) {
      showToast(formatApiErrorForUi(err).error);
    } finally {
      setBusyId(null);
    }
  };

  const loadingAny = offlineLoading || apiLoading;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-serif text-3xl font-semibold text-ink tracking-tight">My Library</h1>
          <p className="text-sm text-slateWarm leading-relaxed max-w-2xl">
            Your private shelf for saved offline materials, bookmarked syllabus topics, and personal study notes.
          </p>
        </div>
        {offlineRecords.length > 0 ? (
          <button
            type="button"
            onClick={() => void handleClearAllOffline()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer transition-colors"
          >
            <Trash2 size={14} aria-hidden="true" />
            <span>{totalMb} MB on device · Clear offline files</span>
          </button>
        ) : null}
      </div>

      {/* 3 Real User Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="card-soft-wine p-6 space-y-1.5">
          <div className="flex items-center justify-between text-wineSoftInk">
            <p className="text-xs font-bold uppercase tracking-wider">Saved Offline</p>
            <HardDrive size={16} aria-hidden="true" />
          </div>
          <p className="font-serif text-3xl font-semibold text-wineSoftInk">
            {offlineLoading
              ? '...'
              : `${offlineRecords.length} ${offlineRecords.length === 1 ? 'file' : 'files'}`}
          </p>
          <p className="text-xs text-wineSoftInk/80 leading-relaxed">
            Stored privately on this device for up to 60 days.
          </p>
        </div>

        <div className="card-float p-6 space-y-1.5">
          <div className="flex items-center justify-between text-stoneWarm">
            <p className="text-xs font-bold uppercase tracking-wider">Personal Topic Notes</p>
            <StickyNote size={16} aria-hidden="true" />
          </div>
          <p className="font-serif text-3xl font-semibold text-ink">
            {apiLoading ? '...' : `${notes.length} ${notes.length === 1 ? 'note' : 'notes'}`}
          </p>
          <p className="text-xs text-slateWarm leading-relaxed">
            Private notes linked to your syllabus topics across devices.
          </p>
        </div>

        <div className="card-float p-6 space-y-1.5">
          <div className="flex items-center justify-between text-stoneWarm">
            <p className="text-xs font-bold uppercase tracking-wider">Bookmarked Topics</p>
            <Bookmark size={16} aria-hidden="true" />
          </div>
          <p className="font-serif text-3xl font-semibold text-ink">
            {apiLoading
              ? '...'
              : `${bookmarks.length} ${bookmarks.length === 1 ? 'topic' : 'topics'}`}
          </p>
          <p className="text-xs text-slateWarm leading-relaxed">
            Jump straight back to key syllabus topics anytime.
          </p>
        </div>
      </div>

      {/* Main Library Shelf */}
      <div className="card-float p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-ink">Saved Collection</h2>
          <div
            role="tablist"
            aria-label="Filter library items"
            className="flex flex-wrap items-center gap-1 bg-oat p-1 rounded-2xl sm:rounded-full text-xs"
          >
            {FILTER_TABS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 rounded-full font-semibold cursor-pointer transition-colors ${
                  filter === key ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Search, Course Filter & New Private Note Bar */}
        {filter !== 'practice_quizzes' ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search
                size={14}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stoneWarm pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Course Bank materials, notes, topics..."
                aria-label="Search library materials and notes"
                className="w-full pl-9 pr-3.5 py-2 rounded-full bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
              />
            </div>

            <select
              value={semesterFilter}
              onChange={(e) => setSemesterFilter(e.target.value as 'all' | AcademicSemester)}
              aria-label="Filter library by semester"
              className="w-full sm:w-auto max-w-full px-3.5 py-2 rounded-full bg-body border border-divider text-xs font-semibold text-ink focus:outline-none focus:border-wine"
            >
              <option value="all">All semesters</option>
              <option value="first">First Semester</option>
              <option value="second">Second Semester</option>
            </select>

            {availableCourseFilters.length > 0 ? (
              <select
                value={courseFilterSlug}
                onChange={(e) => {
                  setCourseFilterSlug(e.target.value);
                  setTopicFilterId('all');
                }}
                aria-label="Filter library by course"
                className="w-full sm:w-auto max-w-full px-3.5 py-2 rounded-full bg-body border border-divider text-xs font-semibold text-ink focus:outline-none focus:border-wine"
              >
                <option value="all">All courses</option>
                {availableCourseFilters.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.code} · {c.title}
                  </option>
                ))}
              </select>
            ) : null}

            <select
              value={topicFilterId}
              onChange={(e) => setTopicFilterId(e.target.value)}
              aria-label="Filter library by topic"
              className="w-full sm:w-auto max-w-full px-3.5 py-2 rounded-full bg-body border border-divider text-xs font-semibold text-ink focus:outline-none focus:border-wine"
            >
              <option value="all">All topics</option>
              <option value="unassigned">General course items (no topic)</option>
              {availableTopicFilters.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>

            <select
              value={semesterFilter}
              onChange={(e) => setSemesterFilter(e.target.value as 'all' | AcademicSemester)}
              aria-label="Filter library by semester"
              className="w-full sm:w-auto max-w-full px-3.5 py-2 rounded-full bg-body border border-divider text-xs font-semibold text-ink focus:outline-none focus:border-wine"
            >
              <option value="all">All semesters</option>
              <option value="first">First Semester</option>
              <option value="second">Second Semester</option>
            </select>

            {availableCourseFilters.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setNewNoteError(null);
                  if (!newNoteCourseId && availableCourseFilters[0]) {
                    setNewNoteCourseId(availableCourseFilters[0].canonicalCourseId);
                  }
                  setNewNoteOpen((prev) => !prev);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
              >
                {newNoteOpen ? <X size={13} /> : <Plus size={13} />}
                <span>{newNoteOpen ? 'Close Note' : 'New Private Note'}</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {newNoteOpen && filter !== 'practice_quizzes' ? (
          <form
            onSubmit={(e) => void handleCreateLibraryNote(e)}
            className="p-4 rounded-2xl bg-body border border-divider space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-ink">New Private Course Note</p>
              <span className="inline-flex items-center gap-1 text-[11px] text-stoneWarm">
                <Lock size={11} aria-hidden="true" />
                <span>Private to your account · never shared automatically</span>
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="lib-new-note-course" className="block text-[11px] font-semibold text-ink mb-1">
                  Course
                </label>
                <select
                  id="lib-new-note-course"
                  value={newNoteCourseId}
                  onChange={(e) => {
                    setNewNoteCourseId(e.target.value);
                    setNewNoteTopicId('');
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-divider text-xs text-ink"
                >
                  {availableCourseFilters.map((c) => (
                    <option key={c.canonicalCourseId} value={c.canonicalCourseId}>
                      {c.code} · {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="lib-new-note-topic" className="block text-[11px] font-semibold text-ink mb-1">
                  Topic (optional)
                </label>
                <select
                  id="lib-new-note-topic"
                  value={newNoteTopicId}
                  onChange={(e) => setNewNoteTopicId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-divider text-xs text-ink"
                >
                  <option value="">General course note (no topic)</option>
                  {(topicsByCourseSlug[newNoteCourseSlug] ?? []).map((t) => (
                    <option key={t.id} value={t.id}>
                      {String(t.sortOrder).padStart(2, '0')}. {t.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="lib-new-note-title" className="block text-[11px] font-semibold text-ink mb-1">
                  Title
                </label>
                <input
                  id="lib-new-note-title"
                  type="text"
                  value={newNoteTitle}
                  onChange={(e) => setNewNoteTitle(e.target.value)}
                  placeholder="e.g. Week 4 summary & checklist"
                  maxLength={140}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-divider text-xs text-ink"
                />
              </div>
            </div>
            <MarkdownNoteEditor
              id="lib-new-note-content"
              rows={4}
              value={newNoteContent}
              onChange={setNewNoteContent}
              disabled={creatingNote}
            />
            {newNoteError ? (
              <p role="alert" className="text-xs font-semibold text-wine">
                {newNoteError}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewNoteOpen(false)}
                className="px-4 py-1.5 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingNote}
                className="px-4 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {creatingNote ? 'Saving...' : 'Save Private Note'}
              </button>
            </div>
          </form>
        ) : null}

        {storageError ? (
          <div
            role="alert"
            className="p-4 rounded-xl bg-oatSoft border border-wine/25 text-xs text-ink flex items-center justify-between gap-3"
          >
            <span>{storageError}</span>
            <button
              type="button"
              onClick={() => void loadOfflineShelf()}
              className="inline-flex items-center gap-1 font-semibold text-wine underline cursor-pointer shrink-0"
            >
              <RefreshCw size={12} aria-hidden="true" />
              Retry
            </button>
          </div>
        ) : null}

        {apiError ? (
          <div
            role="alert"
            className="p-4 rounded-xl bg-oatSoft border border-wine/25 text-xs text-ink flex items-center justify-between gap-3"
          >
            <span>{apiError}</span>
            <button
              type="button"
              onClick={() => setReloadTick((v) => v + 1)}
              className="inline-flex items-center gap-1 font-semibold text-wine underline cursor-pointer shrink-0"
            >
              <RefreshCw size={12} aria-hidden="true" />
              Retry
            </button>
          </div>
        ) : null}

        {!isOnline ? (
          <div
            role="status"
            className="p-4 rounded-xl bg-oatSoft border border-divider text-xs text-ink flex items-center gap-2.5"
          >
            <WifiOff size={15} className="text-wine shrink-0" aria-hidden="true" />
            <span>
              You are currently offline. Your saved offline files below remain readable on this device and will synchronize automatically when you reconnect.
            </span>
          </div>
        ) : null}

        {filter === 'practice_quizzes' ? (
          <PracticeQuizPanel showToast={showToast} />
        ) : loadingAny ? (
          <LibraryShelfSkeleton />
        ) : shelf.totalVisibleCount > 0 ? (
          <div className="space-y-6">
            {/* Offline Files Section */}
            {shelf.offlineItems.length > 0 ? (
              <section className="space-y-2.5" aria-label="Saved offline materials">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stoneWarm flex items-center gap-1.5">
                  <HardDrive size={13} aria-hidden="true" />
                  <span>Saved Offline ({shelf.offlineItems.length})</span>
                </h3>
                {shelf.offlineItems.map((item) => {
                  const daysLeft = getOfflineDaysRemaining(item);
                  const isRemoving = busyId === item.materialId;
                  const readState = readingStates[item.materialId];
                  return (
                    <div
                      key={item.id}
                      className="p-4 rounded-xl bg-body flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-wine">
                            {item.courseCode}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[11px] font-semibold">
                            <CheckCircle2 size={11} aria-hidden="true" />
                            <span>Offline Ready</span>
                          </span>
                          {readState && readState.totalPages > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                              Continue · Page {readState.lastPage} of {readState.totalPages} ({readState.percentComplete}%)
                            </span>
                          ) : null}
                        </div>
                        <p className="text-sm font-bold text-ink truncate">{item.title}</p>
                        <p className="text-xs text-slateWarm">
                          {item.sizeMb} MB · Valid {daysLeft} {daysLeft === 1 ? 'day' : 'days'} · Private device copy
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setActiveRecord(item)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
                        >
                          <BookOpen size={13} aria-hidden="true" />
                          <span>{readState && readState.lastPage > 1 ? 'Continue Offline' : 'Read Offline'}</span>
                        </button>
                        <Link
                          to={`/app/courses/${item.courseSlug}?tab=materials`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold"
                        >
                          <span>Course</span>
                          <ArrowUpRight size={12} aria-hidden="true" />
                        </Link>
                        <button
                          type="button"
                          disabled={isRemoving}
                          onClick={() => void handleRemoveOffline(item)}
                          aria-label={`Remove offline copy of ${item.title}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-divider/70 hover:bg-wineSoft hover:text-wine text-slateWarm text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 size={12} aria-hidden="true" />
                          <span>{isRemoving ? 'Removing...' : 'Remove'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </section>
            ) : null}

            {/* Past Papers & Published Course Materials */}
            {shelf.pastPapers.length > 0 || shelf.otherMaterials.length > 0 ? (
              <section className="space-y-2.5" aria-label="Course materials">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stoneWarm flex items-center gap-1.5">
                  <FileText size={13} aria-hidden="true" />
                  <span>
                    Course Materials ({shelf.pastPapers.length + shelf.otherMaterials.length})
                  </span>
                </h3>
                {[...shelf.pastPapers, ...shelf.otherMaterials].map((material) => {
                  const isSavingThis = savingOfflineId === material.id;
                  const readState = readingStates[material.id];
                  const rowError =
                    offlineSaveError?.materialId === material.id ? offlineSaveError.message : null;
                  return (
                    <div key={material.id} className="p-4 rounded-xl bg-body space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-wine">
                              {material.courseCode}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-white border border-divider text-[11px] font-semibold text-slateWarm">
                              {material.kind === 'past_question'
                                ? 'Past Paper'
                                : material.kind === 'lecture_note'
                                  ? 'Lecture Note'
                                  : 'Handout'}
                            </span>
                            {material.semester ? (
                              <span className="px-2 py-0.5 rounded-full bg-oatSoft text-[11px] font-semibold text-ink">
                                {material.semester === 'second' ? '2nd Sem' : '1st Sem'}
                              </span>
                            ) : null}
                            {readState && readState.totalPages > 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                                Continue · Page {readState.lastPage} of {readState.totalPages} ({readState.percentComplete}%)
                              </span>
                            ) : null}
                            {material.academicSession ? (
                              <span className="text-[11px] text-stoneWarm">
                                {material.academicSession}
                              </span>
                            ) : null}
                            {material.topicTitle ? (
                              <span className="px-2 py-0.5 rounded-full bg-oat text-[11px] font-medium text-ink">
                                {material.topicTitle}
                              </span>
                            ) : null}
                          </div>
                          <p className="text-sm font-bold text-ink truncate">{material.title}</p>
                          <p className="text-xs text-slateWarm">
                            {formatBytesReadable(material.fileSizeBytes)} · {material.courseTitle}
                            {material.uploaderDisplayName
                              ? ` · Shared by ${material.uploaderDisplayName}`
                              : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {material.canView !== false && offlineStorageConfigured ? (
                            <button
                              type="button"
                              disabled={!isOnline}
                              onClick={() => setViewingMaterial(material)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <Eye size={12} aria-hidden="true" />
                              <span>{readState && readState.lastPage > 1 ? 'Continue Reading' : 'Read'}</span>
                            </button>
                          ) : null}
                          {material.canSaveOffline !== false && offlineStorageConfigured ? (
                            <button
                              type="button"
                              disabled={Boolean(savingOfflineId) || !isOnline}
                              onClick={() => void handleSaveMaterialOffline(material)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <HardDrive size={12} aria-hidden="true" />
                              <span>
                                {isSavingThis
                                  ? `Saving (${savingOfflineProgress}%)`
                                  : 'Save Offline'}
                              </span>
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-divider text-stoneWarm text-xs font-semibold">
                              <HardDrive size={12} aria-hidden="true" />
                              <span>
                                {!offlineStorageConfigured
                                  ? 'Offline reading not configured'
                                  : 'Offline reading unavailable'}
                              </span>
                            </span>
                          )}
                          {canDownloadMaterial(material) ? (
                            <button
                              type="button"
                              disabled={downloadingOriginalId === material.id || !isOnline}
                              onClick={() => void handleDownloadOriginalMaterial(material)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-divider hover:bg-wineSoft hover:text-wine text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <Download size={12} aria-hidden="true" />
                              <span>
                                {downloadingOriginalId === material.id
                                  ? 'Downloading...'
                                  : 'Download Original'}
                              </span>
                            </button>
                          ) : null}
                          <Link
                            to={`/app/courses/${material.courseSlug}?tab=materials`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-divider/70 hover:bg-oat text-slateWarm text-xs font-semibold"
                          >
                            <span>Course</span>
                            <ArrowUpRight size={12} aria-hidden="true" />
                          </Link>
                        </div>
                      </div>

                      {isSavingThis ? (
                        <div className="space-y-1" role="status" aria-live="polite">
                          <div className="h-1.5 rounded-full bg-oat overflow-hidden">
                            <div
                              className="h-full bg-wine rounded-full transition-all motion-reduce:transition-none"
                              style={{ width: `${savingOfflineProgress}%` }}
                            />
                          </div>
                        </div>
                      ) : null}

                      {rowError ? (
                        <div
                          role="alert"
                          className="p-2.5 rounded-lg bg-oatSoft border border-wine/25 text-xs text-ink flex items-center justify-between gap-2"
                        >
                          <span>{rowError}</span>
                          <button
                            type="button"
                            onClick={() => void handleSaveMaterialOffline(material)}
                            className="font-semibold text-wine underline cursor-pointer shrink-0"
                          >
                            Retry
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </section>
            ) : null}

            {/* Personal Topic Notes */}
            {shelf.notes.length > 0 ? (
              <section className="space-y-3" aria-label="Personal topic notes">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stoneWarm flex items-center gap-1.5">
                  <StickyNote size={13} aria-hidden="true" />
                  <span>Personal Topic Notes ({shelf.notes.length})</span>
                </h3>
                {shelf.notes.map((note) => {
                  const isEditing = editingNoteId === note.id;
                  const isDeleting = busyId === note.id;
                  return (
                    <div key={note.id} className="p-4 rounded-xl bg-body space-y-3">
                      {isEditing ? (
                        <form
                          onSubmit={(e) => void handleSaveNoteEdit(e, note.id)}
                          className="space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-wine">
                              {note.courseCode} · {note.topicTitle}
                            </span>
                            <button
                              type="button"
                              onClick={() => setEditingNoteId(null)}
                              aria-label="Cancel editing note"
                              className="p-1 rounded-full hover:bg-oat text-stoneWarm cursor-pointer"
                            >
                              <X size={14} aria-hidden="true" />
                            </button>
                          </div>
                          <div>
                            <label
                              htmlFor={`library-note-title-${note.id}`}
                              className="block text-xs font-semibold text-ink mb-1"
                            >
                              Note Title
                            </label>
                            <input
                              id={`library-note-title-${note.id}`}
                              name="title"
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              maxLength={140}
                              className="w-full px-3.5 py-2 rounded-xl bg-white border border-divider text-xs text-ink focus:outline-none focus:border-wine"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`library-note-topic-${note.id}`}
                              className="block text-xs font-semibold text-ink mb-1"
                            >
                              Assigned Topic
                            </label>
                            <select
                              id={`library-note-topic-${note.id}`}
                              value={editTopicId}
                              onChange={(e) => setEditTopicId(e.target.value)}
                              className="w-full px-3.5 py-2 rounded-xl bg-white border border-divider text-xs text-ink focus:outline-none focus:border-wine"
                            >
                              <option value="">General course note (no topic)</option>
                              {(topicsByCourseSlug[note.courseSlug] ?? []).map((t) => (
                                <option key={t.id} value={t.id}>
                                  {String(t.sortOrder).padStart(2, '0')}. {t.title}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label
                              htmlFor={`library-note-content-${note.id}`}
                              className="block text-xs font-semibold text-ink mb-1"
                            >
                              Note Content
                            </label>
                            <MarkdownNoteEditor
                              id={`library-note-content-${note.id}`}
                              rows={4}
                              value={editContent}
                              onChange={setEditContent}
                              disabled={savingEdit}
                            />
                          </div>
                          {editError ? (
                            <p role="alert" className="text-xs font-semibold text-wine">
                              {editError}
                            </p>
                          ) : null}
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingNoteId(null)}
                              className="px-3.5 py-1.5 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={savingEdit}
                              className="px-4 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              {savingEdit ? 'Saving...' : 'Save Changes'}
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-bold text-wine">
                                  {note.courseCode}
                                </span>
                                <span className="text-xs text-stoneWarm truncate">
                                  {note.topicTitle
                                    ? `Topic ${String(note.topicSortOrder ?? 0).padStart(2, '0')} · ${note.topicTitle}`
                                    : 'General course note'}
                                </span>
                              </div>
                              <p className="text-sm font-bold text-ink">{note.title}</p>
                              <MarkdownNotePreview content={note.content} />
                              <p className="text-[11px] text-stoneWarm">
                                Private note · Updated {formatShortDate(note.updatedAt)}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <Link
                                to={
                                  note.topicId
                                    ? `/app/courses/${note.courseSlug}?topic=${encodeURIComponent(note.topicId)}`
                                    : `/app/courses/${note.courseSlug}`
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold"
                              >
                                <span>{note.topicId ? 'Open Topic' : 'Open Course'}</span>
                                <ArrowUpRight size={12} aria-hidden="true" />
                              </Link>
                              <button
                                type="button"
                                onClick={() => handleStartEditNote(note)}
                                aria-label={`Edit note ${note.title}`}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-divider/70 hover:bg-oatSoft text-ink text-xs font-semibold cursor-pointer"
                              >
                                <Pencil size={12} aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => void handleDeleteNote(note)}
                                aria-label={`Delete note ${note.title}`}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-divider/70 hover:bg-wineSoft hover:text-wine text-slateWarm text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 size={12} aria-hidden="true" />
                                <span>{isDeleting ? 'Deleting...' : 'Delete'}</span>
                              </button>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </section>
            ) : null}

            {/* Bookmarked Topics */}
            {shelf.bookmarks.length > 0 ? (
              <section className="space-y-2.5" aria-label="Bookmarked topics">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stoneWarm flex items-center gap-1.5">
                  <Bookmark size={13} aria-hidden="true" />
                  <span>Bookmarked Topics ({shelf.bookmarks.length})</span>
                </h3>
                {shelf.bookmarks.map((bookmark) => {
                  const isRemoving = busyId === bookmark.topicId;
                  return (
                    <div
                      key={bookmark.topicId}
                      className="p-4 rounded-xl bg-body flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-wine">
                            {bookmark.courseCode}
                          </span>
                          <span className="text-xs text-stoneWarm">
                            Topic {String(bookmark.topicSortOrder).padStart(2, '0')} · {bookmark.courseTitle}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-ink truncate">{bookmark.topicTitle}</p>
                        <p className="text-[11px] text-stoneWarm">
                          Bookmarked {formatShortDate(bookmark.createdAt)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Link
                          to={`/app/courses/${bookmark.courseSlug}?topic=${encodeURIComponent(bookmark.topicId)}`}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
                        >
                          <span>Open Topic</span>
                          <ArrowUpRight size={12} aria-hidden="true" />
                        </Link>
                        <button
                          type="button"
                          disabled={isRemoving}
                          onClick={() => void handleRemoveBookmark(bookmark)}
                          aria-label={`Remove bookmark for ${bookmark.topicTitle}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-divider/70 hover:bg-wineSoft hover:text-wine text-slateWarm text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 size={12} aria-hidden="true" />
                          <span>{isRemoving ? 'Removing...' : 'Remove'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </section>
            ) : null}
          </div>
        ) : hasActiveSearchOrFilters ? (
          <div className="p-8 rounded-2xl bg-body text-center space-y-3" data-testid="library-empty-search">
            <p className="text-sm font-bold text-ink">No matching resources found</p>
            <p className="text-xs text-slateWarm max-w-md mx-auto leading-relaxed">
              Nothing in your Course Bank or personal notes matched
              {searchQuery.trim() ? ` "${searchQuery.trim()}"` : ' your selected filters'}. Try
              broadening your search or clearing the course and topic filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSemesterFilter('all');
                setCourseFilterSlug('all');
                setTopicFilterId('all');
              }}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
            >
              Clear search &amp; filters
            </button>
          </div>
        ) : (
          <div className="p-8 rounded-2xl bg-body text-center space-y-3">
            <p className="text-sm font-bold text-ink">
              {filter === 'course_bank'
                ? 'No published Course Bank materials available yet'
                : filter === 'past_question'
                  ? 'No past papers available in your library yet'
                  : filter === 'topic_note'
                    ? 'No personal topic notes yet'
                    : filter === 'bookmarked'
                      ? 'No bookmarked topics yet'
                      : filter === 'saved_offline'
                        ? 'No offline files saved on this device'
                        : 'Your library is empty'}
            </p>
            <p className="text-xs text-slateWarm max-w-md mx-auto leading-relaxed">
              {filter === 'past_question'
                ? 'Verified past papers for your courses will appear here once published.'
                : filter === 'topic_note'
                  ? 'Open any course, choose a syllabus topic, and add private study notes to review here anytime.'
                  : filter === 'bookmarked'
                    ? 'Open any course and tap the bookmark icon on a syllabus topic to keep it within quick reach.'
                    : filter === 'saved_offline'
                      ? 'When verified course PDFs are published for your courses, open a course and choose Save Offline to read without internet.'
                      : 'Open any course to bookmark syllabus topics, write private study notes, or save published course materials offline.'}
            </p>
            <Link
              to="/app/courses"
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
            >
              <BookOpen size={14} aria-hidden="true" />
              <span>Browse My Courses</span>
            </Link>
          </div>
        )}
      </div>

      {activeRecord?.blob ? (
        <WatermarkedPdfReader
          userId={profile.id}
          materialId={activeRecord.materialId}
          courseCode={activeRecord.courseCode}
          documentTitle={activeRecord.title}
          pdfBlob={activeRecord.blob}
          watermarkOwner={profile.fullName}
          watermarkEmail={profile.email || 'student@acadhub.study'}
          offlineDaysLeft={getOfflineDaysRemaining(activeRecord)}
          onProgressChange={handleReadingProgressChange}
        />
      ) : null}

      {/* Student Contributions — Coming Soon */}
      <div
        data-testid="library-contributions-coming-soon"
        className="card-float p-6 flex flex-wrap items-center justify-between gap-4"
      >
        <div className="space-y-1.5 max-w-xl">
          <div className="flex items-center gap-2">
            <Lock size={14} className="text-wine" aria-hidden="true" />
            <span className="px-2.5 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[11px] font-bold">
              Coming Soon
            </span>
          </div>
          <h2 className="font-serif text-lg font-semibold text-ink">
            Contribute Past Questions &amp; Study Materials
          </h2>
          <p className="text-xs text-slateWarm leading-relaxed">
            Student material submissions are not open yet. Every shared past paper and handout is reviewed before entering the course library.
          </p>
        </div>
        <span className="px-4 py-2 rounded-full bg-oat text-stoneWarm text-xs font-semibold shrink-0">
          Coming Soon
        </span>
      </div>

      <LibraryMaterialViewerModal
        open={Boolean(viewingMaterial)}
        userId={profile.id}
        material={viewingMaterial}
        watermarkOwner={profile.fullName}
        watermarkEmail={profile.email || 'student@acadhub.study'}
        isSavedOffline={Boolean(
          viewingMaterial && offlineRecords.some((r) => r.materialId === viewingMaterial.id)
        )}
        isSavingOffline={Boolean(viewingMaterial && savingOfflineId === viewingMaterial.id)}
        savingOfflineProgress={savingOfflineProgress}
        canDownloadOriginal={canDownloadMaterial(viewingMaterial)}
        downloadingOriginal={Boolean(
          viewingMaterial && downloadingOriginalId === viewingMaterial.id
        )}
        onSaveOffline={(mat) => void handleSaveMaterialOffline(mat)}
        onDownloadOriginal={
          canDownloadMaterial(viewingMaterial)
            ? (mat) => void handleDownloadOriginalMaterial(mat)
            : undefined
        }
        onProgressChange={handleReadingProgressChange}
        onClose={() => setViewingMaterial(null)}
      />
    </div>
  );
}

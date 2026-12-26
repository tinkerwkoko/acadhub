import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FileText,
  Flag,
  HardDrive,
  History,
  Lock,
  Pencil,
  Plus,
  Search,
  StickyNote,
  Trash2,
  Users,
  X
} from 'lucide-react';
import { LibraryMaterialViewerModal } from '../../components/LibraryMaterialViewerModal';
import { MarkdownNoteEditor, MarkdownNotePreview } from '../../components/MarkdownNoteEditor';
import { CourseDetailSkeleton } from '../../components/Skeletons';
import { WatermarkedPdfReader } from '../../components/WatermarkedPdfReader';
import { FLAG_SIGNAL_OPTIONS, VERIFICATION_LABELS } from './CourseSuggestionsPanel';
import {
  listMaterialReadingStates,
  type MaterialReadingState
} from '../../lib/readingProgressStore';
import { PracticeQuizPanel } from '../quizzes/PracticeQuizPanel';
import { useSession } from '../../context/SessionContext';
import {
  ApiClientError,
  apiClient,
  isApiConfigured,
  type CourseDetailResponse,
  type CourseFlagSignalType,
  type CourseHistoryEntry,
  type CourseTopicItem,
  type LibraryMaterialItem,
  type LibraryNoteItem
} from '../../lib/apiClient';
import type { OfflineMaterialRecord } from '../../lib/offlineDb';
import {
  OfflineMaterialError,
  getOfflineDaysRemaining,
  listOfflineMaterialsForUser,
  removeOfflineMaterialForUser,
  saveCourseMaterialOffline
} from '../../lib/offlineMaterialsService';
import { triggerAuthenticatedBlobDownload } from '../pods/podFilesController';
import {
  canDownloadOriginalMaterial,
  formatBytesReadable,
  formatShortDate,
  validateTopicNoteForm
} from '../library/libraryController';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import { applyTopicProgressToDetail } from './coursesController';

export function CourseDetailPage() {
  const { courseSlug } = useParams();
  const [searchParams] = useSearchParams();
  const focusedTopicId = searchParams.get('topic');
  const {
    isAuthenticated,
    authLoading,
    profile,
    refreshProfile,
    refreshEnrolledCourses,
    syncCourseTopicProgress,
    showToast
  } = useSession();

  const [course, setCourse] = useState<CourseDetailResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(isApiConfigured);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [enrolling, setEnrolling] = useState(false);
  const [busyTopicId, setBusyTopicId] = useState<string | null>(null);
  const [busyBookmarkTopicId, setBusyBookmarkTopicId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [bookmarkedTopicIds, setBookmarkedTopicIds] = useState<Set<string>>(() => new Set());
  const [topicNotes, setTopicNotes] = useState<LibraryNoteItem[]>([]);
  const [publishedMaterials, setPublishedMaterials] = useState<LibraryMaterialItem[]>([]);
  const [materialsOwnerUserId, setMaterialsOwnerUserId] = useState<string | null>(null);

  const [expandedNotesTopicId, setExpandedNotesTopicId] = useState<string | null>(focusedTopicId);
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteContent, setNewNoteContent] = useState('');
  const [noteFormError, setNoteFormError] = useState<string | null>(null);
  const [savingNote, setSavingNote] = useState(false);

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editNoteTitle, setEditNoteTitle] = useState('');
  const [editNoteContent, setEditNoteContent] = useState('');
  const [editNoteTopicId, setEditNoteTopicId] = useState<string>('');
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const [noteSearchQuery, setNoteSearchQuery] = useState('');
  const [materialsTopicFilter, setMaterialsTopicFilter] = useState('all');
  const [courseHistory, setCourseHistory] = useState<CourseHistoryEntry[]>([]);

  const [subTab, setSubTab] = useState<'topics' | 'materials' | 'quizzes'>(() => {
    const t = searchParams.get('tab');
    if (t === 'materials') return 'materials';
    if (t === 'quizzes') return 'quizzes';
    return 'topics';
  });
  const [generalNoteOpen, setGeneralNoteOpen] = useState(false);
  const [generalNoteTitle, setGeneralNoteTitle] = useState('');
  const [generalNoteContent, setGeneralNoteContent] = useState('');
  const [generalNoteError, setGeneralNoteError] = useState<string | null>(null);
  const [offlineCopies, setOfflineCopies] = useState<OfflineMaterialRecord[]>([]);
  const [activeOfflineCopy, setActiveOfflineCopy] = useState<OfflineMaterialRecord | null>(null);
  const [removingOfflineId, setRemovingOfflineId] = useState<string | null>(null);
  const [viewingMaterial, setViewingMaterial] = useState<LibraryMaterialItem | null>(null);
  const [savingOfflineId, setSavingOfflineId] = useState<string | null>(null);
  const [savingOfflineProgress, setSavingOfflineProgress] = useState(0);
  const [downloadingOriginalId, setDownloadingOriginalId] = useState<string | null>(null);
  const [readingStates, setReadingStates] = useState<Record<string, MaterialReadingState>>({});
  const [flagFormOpen, setFlagFormOpen] = useState(false);
  const [flagType, setFlagType] = useState<CourseFlagSignalType>('semester_change');
  const [flagNote, setFlagNote] = useState('');
  const [flagSubmitting, setFlagSubmitting] = useState(false);
  const [flagError, setFlagError] = useState<string | null>(null);

  useEffect(() => {
    setReadingStates(listMaterialReadingStates(profile.id));
  }, [profile.id]);

  const handleReadingProgressChange = useCallback(() => {
    setReadingStates(listMaterialReadingStates(profile.id));
  }, [profile.id]);

  const handleFlagCourseIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!course || flagSubmitting) return;
    const trimmedNote = flagNote.trim();
    if (trimmedNote.length < 5) {
      setFlagError('Please include a short description (at least 5 characters) of what looks wrong.');
      return;
    }
    setFlagSubmitting(true);
    setFlagError(null);
    try {
      await apiClient.flagCourseIssue(course.courseOfferingId, {
        signalType: flagType,
        note: trimmedNote
      });
      setFlagFormOpen(false);
      setFlagNote('');
      showToast(`Reported an issue with ${course.courseCode}. Official records remain protected.`);
    } catch (err) {
      setFlagError(formatApiErrorForUi(err).error);
    } finally {
      setFlagSubmitting(false);
    }
  };

  useEffect(() => {
    if (focusedTopicId) {
      setSubTab('topics');
      setExpandedNotesTopicId(focusedTopicId);
    }
  }, [focusedTopicId]);

  useEffect(() => {
    if (!profile.id || !courseSlug) {
      setOfflineCopies([]);
      setActiveOfflineCopy(null);
      return;
    }
    let cancelled = false;
    void listOfflineMaterialsForUser({ userId: profile.id }).then((records) => {
      if (cancelled) return;
      const matching = records.filter((r) => r.courseSlug === courseSlug);
      setOfflineCopies(matching);
      setActiveOfflineCopy((curr) =>
        curr && matching.some((m) => m.materialId === curr.materialId) ? curr : null
      );
    });
    return () => {
      cancelled = true;
    };
  }, [profile.id, courseSlug]);

  const handleRemoveOfflineCopy = async (record: OfflineMaterialRecord) => {
    if (!profile.id || removingOfflineId) return;
    setRemovingOfflineId(record.materialId);
    try {
      await removeOfflineMaterialForUser({
        userId: profile.id,
        materialId: record.materialId
      });
      setOfflineCopies((prev) => prev.filter((item) => item.materialId !== record.materialId));
      setActiveOfflineCopy((curr) => (curr?.materialId === record.materialId ? null : curr));
      showToast(`Removed offline copy of ${record.title}`);
    } finally {
      setRemovingOfflineId(null);
    }
  };

  const handleSaveMaterialOffline = async (material: LibraryMaterialItem) => {
    if (!profile.id || savingOfflineId) return;
    setSavingOfflineId(material.id);
    setSavingOfflineProgress(5);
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
      setOfflineCopies((prev) => [
        saved,
        ...prev.filter((item) => item.materialId !== saved.materialId)
      ]);
      showToast(`Saved "${material.title}" for offline reading`);
    } catch (err) {
      const msg =
        err instanceof OfflineMaterialError ? err.message : formatApiErrorForUi(err).error;
      showToast(msg);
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
        loading: authLoading || loading,
        material
      }),
    [isAuthenticated, profile.id, materialsOwnerUserId, authLoading, loading]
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

  useEffect(() => {
    if (authLoading || !isAuthenticated || !profile.id) {
      setPublishedMaterials([]);
      setMaterialsOwnerUserId(null);
      setViewingMaterial(null);
      setBookmarkedTopicIds(new Set());
      setTopicNotes([]);
      return;
    }
    if (!courseSlug) {
      setPublishedMaterials([]);
      setMaterialsOwnerUserId(null);
      setViewingMaterial(null);
      setNotFound(true);
      setLoading(false);
      return;
    }
    if (!isApiConfigured) {
      setPublishedMaterials([]);
      setMaterialsOwnerUserId(null);
      setViewingMaterial(null);
      setLoading(false);
      setLoadError('Course service is currently unavailable.');
      return;
    }

    const fetchUserId = profile.id;
    const controller = new AbortController();
    setLoading(true);
    setNotFound(false);
    setLoadError(null);
    setActionError(null);
    setPublishedMaterials([]);
    setMaterialsOwnerUserId(null);
    setViewingMaterial(null);

    Promise.all([
      apiClient.fetchCourseDetail(courseSlug, controller.signal),
      apiClient.fetchLibraryOverview(controller.signal).catch(() => null),
      apiClient.fetchCourseHistory(courseSlug, controller.signal).catch(() => null)
    ])
      .then(([detail, libraryOverview, historyRes]) => {
        if (controller.signal.aborted) return;
        setCourse(detail);
        setCourseHistory(historyRes?.items ?? []);
        if (detail.isEnrolled) {
          syncCourseTopicProgress(detail.slug, detail.progress);
        }
        if (libraryOverview) {
          setBookmarkedTopicIds(new Set(libraryOverview.bookmarks.map((b) => b.topicId)));
          setTopicNotes(
            libraryOverview.notes.filter(
              (n) => n.canonicalCourseId === detail.canonicalCourseId
            )
          );
          setPublishedMaterials(
            libraryOverview.materials.filter(
              (m) => m.canonicalCourseId === detail.canonicalCourseId
            )
          );
          setMaterialsOwnerUserId(fetchUserId);
        } else {
          setBookmarkedTopicIds(new Set());
          setTopicNotes([]);
          setPublishedMaterials([]);
          setMaterialsOwnerUserId(null);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setPublishedMaterials([]);
        setMaterialsOwnerUserId(null);
        setViewingMaterial(null);
        if (err instanceof ApiClientError && err.statusCode === 404) {
          setCourse(null);
          setNotFound(true);
          return;
        }
        setCourse(null);
        setLoadError(formatApiErrorForUi(err).error);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [authLoading, isAuthenticated, profile.id, courseSlug, reloadTick, syncCourseTopicProgress]);

  const filteredCourseNotes = useMemo(() => {
    const needle = noteSearchQuery.trim().toLowerCase();
    if (!needle) return topicNotes;
    return topicNotes.filter((note) =>
      `${note.title} ${note.content} ${note.topicTitle ?? 'general'}`.toLowerCase().includes(needle)
    );
  }, [topicNotes, noteSearchQuery]);

  const notesByTopicId = useMemo(() => {
    const map = new Map<string, LibraryNoteItem[]>();
    for (const note of filteredCourseNotes) {
      if (!note.topicId) continue;
      const list = map.get(note.topicId) ?? [];
      list.push(note);
      map.set(note.topicId, list);
    }
    return map;
  }, [filteredCourseNotes]);

  const generalCourseNotes = useMemo(
    () => filteredCourseNotes.filter((note) => note.topicId === null),
    [filteredCourseNotes]
  );

  const filteredPublishedMaterials = useMemo(() => {
    if (materialsTopicFilter === 'all') return publishedMaterials;
    if (materialsTopicFilter === 'unassigned') {
      return publishedMaterials.filter((m) => !m.topicId);
    }
    return publishedMaterials.filter((m) => m.topicId === materialsTopicFilter);
  }, [publishedMaterials, materialsTopicFilter]);

  const handleEnrollHere = useCallback(async () => {
    if (!course || enrolling) return;
    setEnrolling(true);
    setActionError(null);
    try {
      await apiClient.enrollInCourse(course.courseOfferingId);
      setCourse((prev) => (prev ? { ...prev, isEnrolled: true } : prev));
      void Promise.all([refreshEnrolledCourses(), refreshProfile()]);
      showToast(`Enrolled in ${course.courseCode}`);
    } catch (err) {
      const msg = formatApiErrorForUi(err).error;
      setActionError(msg);
      showToast(msg);
    } finally {
      setEnrolling(false);
    }
  }, [course, enrolling, refreshEnrolledCourses, refreshProfile, showToast]);

  const handleToggleTopic = useCallback(
    async (topic: CourseTopicItem) => {
      if (!course || busyTopicId) return;
      if (!course.isEnrolled) {
        showToast('Enrol in this course first to track syllabus topic progress.');
        return;
      }

      setBusyTopicId(topic.id);
      setActionError(null);
      try {
        const res = await apiClient.updateTopicProgress(course.slug, topic.id, !topic.completed);
        setCourse((prev) => (prev ? applyTopicProgressToDetail(prev, res) : prev));
        syncCourseTopicProgress(course.slug, res.progress);
      } catch (err) {
        const msg = formatApiErrorForUi(err).error;
        setActionError(msg);
        showToast(msg);
      } finally {
        setBusyTopicId(null);
      }
    },
    [course, busyTopicId, syncCourseTopicProgress, showToast]
  );

  const handleToggleBookmark = useCallback(
    async (topic: CourseTopicItem) => {
      if (busyBookmarkTopicId) return;
      const alreadyBookmarked = bookmarkedTopicIds.has(topic.id);
      setBusyBookmarkTopicId(topic.id);
      setActionError(null);
      try {
        if (alreadyBookmarked) {
          await apiClient.removeTopicBookmark(topic.id);
          setBookmarkedTopicIds((prev) => {
            const next = new Set(prev);
            next.delete(topic.id);
            return next;
          });
          showToast(`Removed bookmark for ${topic.title}`);
        } else {
          await apiClient.addTopicBookmark(topic.id);
          setBookmarkedTopicIds((prev) => {
            const next = new Set(prev);
            next.add(topic.id);
            return next;
          });
          showToast(`Bookmarked "${topic.title}" in My Library`);
        }
      } catch (err) {
        const msg = formatApiErrorForUi(err).error;
        setActionError(msg);
        showToast(msg);
      } finally {
        setBusyBookmarkTopicId(null);
      }
    },
    [busyBookmarkTopicId, bookmarkedTopicIds, showToast]
  );

  const handleToggleNotesPanel = (topicId: string) => {
    setNoteFormError(null);
    setEditingNoteId(null);
    setNewNoteTitle('');
    setNewNoteContent('');
    setExpandedNotesTopicId((curr) => (curr === topicId ? null : topicId));
  };

  const handleCreateNote = async (e: React.FormEvent, topic: CourseTopicItem) => {
    e.preventDefault();
    if (savingNote) return;
    const validated = validateTopicNoteForm({ title: newNoteTitle, content: newNoteContent });
    if (!validated.ok) {
      setNoteFormError(validated.error);
      return;
    }

    setSavingNote(true);
    setNoteFormError(null);
    try {
      const created = await apiClient.createTopicNote({
        topicId: topic.id,
        canonicalCourseId: course?.canonicalCourseId,
        title: validated.title,
        content: validated.content
      });
      setTopicNotes((prev) => [created, ...prev]);
      setNewNoteTitle('');
      setNewNoteContent('');
      showToast('Saved personal note to My Library');
    } catch (err) {
      setNoteFormError(formatApiErrorForUi(err).error);
    } finally {
      setSavingNote(false);
    }
  };

  const handleCreateGeneralCourseNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingNote || !course) return;
    const validated = validateTopicNoteForm({
      title: generalNoteTitle,
      content: generalNoteContent
    });
    if (!validated.ok) {
      setGeneralNoteError(validated.error);
      return;
    }

    setSavingNote(true);
    setGeneralNoteError(null);
    try {
      const created = await apiClient.createTopicNote({
        canonicalCourseId: course.canonicalCourseId,
        topicId: null,
        title: validated.title,
        content: validated.content
      });
      setTopicNotes((prev) => [created, ...prev]);
      setGeneralNoteTitle('');
      setGeneralNoteContent('');
      setGeneralNoteOpen(false);
      showToast('Saved private course note to My Library');
    } catch (err) {
      setGeneralNoteError(formatApiErrorForUi(err).error);
    } finally {
      setSavingNote(false);
    }
  };

  const handleStartEditNote = (note: LibraryNoteItem) => {
    setEditingNoteId(note.id);
    setEditNoteTitle(note.title);
    setEditNoteContent(note.content);
    setEditNoteTopicId(note.topicId ?? '');
    setNoteFormError(null);
  };

  const handleSaveEditNote = async (e: React.FormEvent, noteId: string) => {
    e.preventDefault();
    if (savingNote) return;
    const validated = validateTopicNoteForm({ title: editNoteTitle, content: editNoteContent });
    if (!validated.ok) {
      setNoteFormError(validated.error);
      return;
    }

    setSavingNote(true);
    setNoteFormError(null);
    try {
      const updated = await apiClient.updateTopicNote(noteId, {
        title: validated.title,
        content: validated.content,
        topicId: editNoteTopicId ? editNoteTopicId : null
      });
      setTopicNotes((prev) => prev.map((item) => (item.id === noteId ? updated : item)));
      setEditingNoteId(null);
      showToast('Updated personal note');
    } catch (err) {
      setNoteFormError(formatApiErrorForUi(err).error);
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async (note: LibraryNoteItem) => {
    if (deletingNoteId) return;
    setDeletingNoteId(note.id);
    try {
      await apiClient.deleteTopicNote(note.id);
      setTopicNotes((prev) => prev.filter((item) => item.id !== note.id));
      if (editingNoteId === note.id) setEditingNoteId(null);
      showToast(`Deleted note "${note.title}"`);
    } catch (err) {
      showToast(formatApiErrorForUi(err).error);
    } finally {
      setDeletingNoteId(null);
    }
  };

  if (loading) {
    return <CourseDetailSkeleton />;
  }

  if (notFound) {
    return (
      <div className="space-y-6">
        <Link
          to="/app/courses"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-wine hover:underline"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Back to Courses</span>
        </Link>
        <div className="card-float p-10 text-center space-y-3">
          <h1 className="font-serif text-2xl font-semibold text-ink">Course not found</h1>
          <p className="text-sm text-slateWarm max-w-md mx-auto">
            We could not find a course matching &ldquo;{courseSlug}&rdquo; in the AcadHub catalogue.
          </p>
          <Link
            to="/app/courses"
            className="inline-flex px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
          >
            Browse My Courses
          </Link>
        </div>
      </div>
    );
  }

  if (loadError || !course) {
    return (
      <div className="space-y-6">
        <Link
          to="/app/courses"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-wine hover:underline"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Back to Courses</span>
        </Link>
        <div role="alert" className="card-float p-8 text-center space-y-3">
          <h1 className="font-serif text-xl font-semibold text-ink">Unable to load course</h1>
          <p className="text-xs text-slateWarm">{loadError ?? 'Please try again.'}</p>
          <button
            type="button"
            onClick={() => setReloadTick((v) => v + 1)}
            className="px-5 py-2 rounded-full bg-wine text-white text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5">
          <Link
            to="/app/courses"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-wine hover:underline"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back to Courses</span>
          </Link>
          <div className="pt-1 flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-wineSoft text-wineSoftInk font-mono text-xs font-bold">
              {course.courseCode}
            </span>
            <span className="px-3 py-1 rounded-full bg-oat text-slateWarm text-xs font-semibold">
              {course.academicLevel} · {course.semester === 'second' ? 'Second' : 'First'} Semester · {course.units} Units
            </span>
            {course.isEnrolled ? (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-100/80 border border-emerald-300 text-emerald-900 text-xs font-semibold">
                <CheckCircle2 size={13} aria-hidden="true" />
                <span>Confirmed</span>
              </span>
            ) : (
              <span className="px-3 py-1 rounded-full bg-white border border-stoneWarm/25 text-slateWarm text-xs font-semibold">
                Likely
              </span>
            )}
            {(() => {
              const prov = VERIFICATION_LABELS[course.verificationStatus ?? 'curated'];
              return (
                <span
                  title={prov.description}
                  className={`px-3 py-1 rounded-full text-xs font-semibold ${prov.className}`}
                >
                  {prov.label}
                </span>
              );
            })()}
          </div>
          <h1 className="pt-1 font-serif text-3xl sm:text-4xl font-semibold text-ink tracking-tight">
            {course.title}
          </h1>
          {course.description ? (
            <p className="text-sm text-slateWarm max-w-2xl leading-relaxed">{course.description}</p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!course.isEnrolled ? (
            <button
              type="button"
              disabled={enrolling}
              onClick={() => void handleEnrollHere()}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Plus size={14} aria-hidden="true" />
              <span>{enrolling ? 'Enrolling...' : 'Enrol in Course'}</span>
            </button>
          ) : null}
          <Link
            to="/app/library"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-oat hover:bg-divider text-xs font-semibold text-ink"
          >
            <BookOpen size={14} aria-hidden="true" />
            <span>My Library</span>
          </Link>
          <Link
            to="/app/pods-partners"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-white card-float text-xs font-semibold text-ink hover:bg-oatSoft"
          >
            <Users size={14} aria-hidden="true" />
            <span>Course Pods</span>
          </Link>
          <button
            type="button"
            onClick={() => {
              setFlagError(null);
              setFlagFormOpen((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-white border border-divider/80 hover:bg-oatSoft text-xs font-semibold text-slateWarm hover:text-ink cursor-pointer"
          >
            <Flag size={13} aria-hidden="true" />
            <span>Report incorrect course info</span>
          </button>
        </div>
      </div>

      {flagFormOpen ? (
        <form
          onSubmit={(e) => void handleFlagCourseIssue(e)}
          className="card-float p-5 border border-wine/25 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-ink">
                Report incorrect course info · {course.courseCode}
              </h2>
              <p className="text-xs text-slateWarm mt-0.5">
                Flag wrong semester, level, title, or duplicate details. Student reports never edit official catalogue records directly.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setFlagFormOpen(false)}
              aria-label="Close course flag form"
              className="p-1 rounded-full hover:bg-oat text-slateWarm cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
          {flagError ? (
            <p role="alert" className="text-xs font-semibold text-wine">
              {flagError}
            </p>
          ) : null}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="course-flag-type" className="block text-[11px] font-semibold text-ink mb-1">
                Issue type
              </label>
              <select
                id="course-flag-type"
                value={flagType}
                onChange={(e) => setFlagType(e.target.value as CourseFlagSignalType)}
                className="w-full px-3 py-2 rounded-xl bg-body border border-divider text-xs text-ink"
              >
                {FLAG_SIGNAL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="course-flag-note" className="block text-[11px] font-semibold text-ink mb-1">
                Short explanation (min 5 chars)
              </label>
              <input
                id="course-flag-note"
                type="text"
                required
                minLength={5}
                maxLength={400}
                value={flagNote}
                onChange={(e) => setFlagNote(e.target.value)}
                placeholder="e.g. Offered in Second Semester this session"
                className="w-full px-3 py-2 rounded-xl bg-body border border-divider text-xs text-ink"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFlagFormOpen(false)}
              className="px-4 py-1.5 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={flagSubmitting}
              className="px-4 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {flagSubmitting ? 'Submitting...' : 'Submit report'}
            </button>
          </div>
        </form>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-oatSoft border border-wine/25 text-xs text-ink leading-relaxed"
        >
          {actionError}
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Course sections"
        className="flex flex-wrap items-center gap-2 border-b border-divider pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'topics'}
          onClick={() => setSubTab('topics')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
            subTab === 'topics' ? 'bg-wine text-white' : 'bg-oat text-slateWarm hover:text-ink'
          }`}
        >
          <BookOpen size={14} aria-hidden="true" />
          <span>Syllabus Topics &amp; Notes</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'materials'}
          onClick={() => setSubTab('materials')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
            subTab === 'materials' ? 'bg-wine text-white' : 'bg-oat text-slateWarm hover:text-ink'
          }`}
        >
          <FileText size={14} aria-hidden="true" />
          <span>Materials &amp; Offline Reading</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'quizzes'}
          onClick={() => setSubTab('quizzes')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
            subTab === 'quizzes' ? 'bg-wine text-white' : 'bg-oat text-slateWarm hover:text-ink'
          }`}
        >
          <ClipboardCheck size={14} aria-hidden="true" />
          <span>Practice Quizzes</span>
        </button>
      </div>

      {subTab === 'topics' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8 space-y-6">
            <div className="card-float p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-ink">Syllabus Topic Checklist</h2>
                  <p className="text-xs text-slateWarm mt-0.5 leading-relaxed">
                    {course.isEnrolled
                      ? 'Track completed topics, bookmark key areas, and save private topic notes to My Library.'
                      : 'Enrol in this course above to track completion. You can still bookmark topics and take private notes.'}
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-wineSoft text-wineSoftInk text-xs font-bold font-mono">
                  {course.progress.completedTopics}/{course.progress.totalTopics} · {course.progress.progressPercent}%
                </span>
              </div>

              <div className="h-2 rounded-full bg-oat overflow-hidden">
                <div
                  className="h-full bg-wine rounded-full transition-all"
                  style={{ width: `${course.progress.progressPercent}%` }}
                />
              </div>

              {topicNotes.length > 0 ? (
                <div className="relative">
                  <Search
                    size={13}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-stoneWarm pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={noteSearchQuery}
                    onChange={(e) => setNoteSearchQuery(e.target.value)}
                    placeholder={`Search your saved notes in ${course.courseCode}...`}
                    aria-label={`Search notes in ${course.courseCode}`}
                    className="w-full pl-8 pr-3 py-2 rounded-full bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
                  />
                </div>
              ) : null}

              {course.topics.length > 0 ? (
                <div className="space-y-3 text-xs">
                  {course.topics.map((topic) => {
                    const isBusy = busyTopicId === topic.id;
                    const isBookmarked = bookmarkedTopicIds.has(topic.id);
                    const isBookmarkBusy = busyBookmarkTopicId === topic.id;
                    const notesForTopic = notesByTopicId.get(topic.id) ?? [];
                    const isNotesOpen = expandedNotesTopicId === topic.id;
                    const isFocused = focusedTopicId === topic.id;

                    return (
                      <div
                        key={topic.id}
                        className={`rounded-xl border transition-colors ${
                          isFocused
                            ? 'border-wine/50 bg-wineSoft/35'
                            : topic.completed
                              ? 'border-transparent bg-wineSoft/50'
                              : 'border-transparent bg-body'
                        }`}
                      >
                        <div className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                          <label
                            className={`flex items-center gap-3 font-medium text-ink min-w-0 flex-1 ${
                              course.isEnrolled ? 'cursor-pointer' : 'opacity-75 cursor-not-allowed'
                            }`}
                          >
                            <input
                              type="checkbox"
                              id={`topic-check-${topic.id}`}
                              name={`topic-check-${topic.id}`}
                              checked={topic.completed}
                              disabled={!course.isEnrolled || isBusy}
                              onChange={() => void handleToggleTopic(topic)}
                              className="accent-wine h-4 w-4 shrink-0"
                            />
                            <span className="leading-snug">
                              <span className="font-mono text-[11px] text-stoneWarm mr-2">
                                {String(topic.sortOrder).padStart(2, '0')}
                              </span>
                              {topic.title}
                            </span>
                          </label>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <span className="text-[11px] font-semibold text-wine mr-1">
                              {isBusy ? 'Saving...' : topic.completed ? 'Completed' : 'Remaining'}
                            </span>

                            <button
                              type="button"
                              disabled={isBookmarkBusy}
                              onClick={() => void handleToggleBookmark(topic)}
                              aria-pressed={isBookmarked}
                              aria-label={
                                isBookmarked
                                  ? `Remove bookmark for ${topic.title}`
                                  : `Bookmark ${topic.title}`
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer transition-colors disabled:opacity-50 ${
                                isBookmarked
                                  ? 'bg-wine text-white'
                                  : 'bg-white border border-divider/70 text-ink hover:bg-oatSoft'
                              }`}
                            >
                              {isBookmarked ? (
                                <BookmarkCheck size={12} aria-hidden="true" />
                              ) : (
                                <Bookmark size={12} aria-hidden="true" />
                              )}
                              <span>{isBookmarked ? 'Bookmarked' : 'Bookmark'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleNotesPanel(topic.id)}
                              aria-expanded={isNotesOpen}
                              aria-label={`Personal notes for ${topic.title}`}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                                isNotesOpen
                                  ? 'bg-ink text-body'
                                  : 'bg-white border border-divider/70 text-ink hover:bg-oatSoft'
                              }`}
                            >
                              <StickyNote size={12} aria-hidden="true" />
                              <span>
                                Notes{notesForTopic.length > 0 ? ` (${notesForTopic.length})` : ''}
                              </span>
                            </button>
                          </div>
                        </div>

                        {isNotesOpen ? (
                          <div className="px-4 pb-4 pt-3 border-t border-divider/60 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-bold text-ink">
                                Personal Notes · {topic.title}
                              </p>
                              <span className="inline-flex items-center gap-1 text-[11px] text-stoneWarm">
                                <Lock size={11} aria-hidden="true" />
                                <span>Private to your account · synced to My Library</span>
                              </span>
                            </div>

                            {notesForTopic.length > 0 ? (
                              <div className="space-y-2.5">
                                {notesForTopic.map((note) => {
                                  const isEditing = editingNoteId === note.id;
                                  const isDeleting = deletingNoteId === note.id;
                                  return (
                                    <div key={note.id} className="p-3.5 rounded-xl bg-white border border-divider/70 space-y-2">
                                      {isEditing ? (
                                        <form
                                          onSubmit={(e) => void handleSaveEditNote(e, note.id)}
                                          className="space-y-2.5"
                                        >
                                          <div className="flex items-center justify-between">
                                            <span className="text-[11px] font-semibold text-wine">
                                              Editing personal note
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() => setEditingNoteId(null)}
                                              aria-label="Cancel note edit"
                                              className="p-1 rounded-full hover:bg-oat text-stoneWarm cursor-pointer"
                                            >
                                              <X size={13} aria-hidden="true" />
                                            </button>
                                          </div>
                                          <input
                                            id={`edit-topic-note-title-${note.id}`}
                                            name="editNoteTitle"
                                            type="text"
                                            value={editNoteTitle}
                                            onChange={(e) => setEditNoteTitle(e.target.value)}
                                            placeholder="Note title"
                                            maxLength={140}
                                            className="w-full px-3 py-2 rounded-lg bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
                                          />
                                          <div>
                                            <label
                                              htmlFor={`edit-topic-note-topic-${note.id}`}
                                              className="block text-[11px] font-semibold text-slateWarm mb-1"
                                            >
                                              Linked topic
                                            </label>
                                            <select
                                              id={`edit-topic-note-topic-${note.id}`}
                                              value={editNoteTopicId}
                                              onChange={(e) => setEditNoteTopicId(e.target.value)}
                                              className="w-full px-3 py-2 rounded-lg bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
                                            >
                                              <option value="">General course note (no topic)</option>
                                              {course.topics.map((t) => (
                                                <option key={t.id} value={t.id}>
                                                  {String(t.sortOrder).padStart(2, '0')}. {t.title}
                                                </option>
                                              ))}
                                            </select>
                                          </div>
                                          <MarkdownNoteEditor
                                            id={`edit-topic-note-content-${note.id}`}
                                            rows={4}
                                            value={editNoteContent}
                                            onChange={setEditNoteContent}
                                            placeholder="Write your revision summary..."
                                            disabled={savingNote}
                                          />
                                          <div className="flex justify-end gap-2">
                                            <button
                                              type="button"
                                              onClick={() => setEditingNoteId(null)}
                                              className="px-3 py-1 rounded-full bg-oat text-ink text-[11px] font-semibold cursor-pointer"
                                            >
                                              Cancel
                                            </button>
                                            <button
                                              type="submit"
                                              disabled={savingNote}
                                              className="px-3.5 py-1 rounded-full bg-wine text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                            >
                                              {savingNote ? 'Saving...' : 'Save'}
                                            </button>
                                          </div>
                                        </form>
                                      ) : (
                                        <>
                                          <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                              <p className="text-xs font-bold text-ink">{note.title}</p>
                                              <p className="text-[11px] text-stoneWarm">
                                                Updated {formatShortDate(note.updatedAt)}
                                              </p>
                                            </div>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                              <button
                                                type="button"
                                                onClick={() => handleStartEditNote(note)}
                                                aria-label={`Edit note ${note.title}`}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-oat hover:bg-divider text-ink text-[11px] font-semibold cursor-pointer"
                                              >
                                                <Pencil size={11} aria-hidden="true" />
                                                <span>Edit</span>
                                              </button>
                                              <button
                                                type="button"
                                                disabled={isDeleting}
                                                onClick={() => void handleDeleteNote(note)}
                                                aria-label={`Delete note ${note.title}`}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-oat hover:bg-wineSoft hover:text-wine text-slateWarm text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                              >
                                                <Trash2 size={11} aria-hidden="true" />
                                                <span>{isDeleting ? 'Deleting...' : 'Delete'}</span>
                                              </button>
                                            </div>
                                          </div>
                                          <MarkdownNotePreview content={note.content} />
                                        </>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : null}

                            <form
                              onSubmit={(e) => void handleCreateNote(e, topic)}
                              className="p-3.5 rounded-xl bg-white border border-divider/70 space-y-2.5"
                            >
                              <p className="text-xs font-semibold text-ink">Add a personal note</p>
                              <div>
                                <label
                                  htmlFor={`new-topic-note-title-${topic.id}`}
                                  className="block text-[11px] font-semibold text-slateWarm mb-1"
                                >
                                  Title
                                </label>
                                <input
                                  id={`new-topic-note-title-${topic.id}`}
                                  name="noteTitle"
                                  type="text"
                                  value={newNoteTitle}
                                  onChange={(e) => setNewNoteTitle(e.target.value)}
                                  placeholder="e.g. Key formulas & worked example"
                                  maxLength={140}
                                  className="w-full px-3 py-2 rounded-lg bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
                                />
                              </div>
                              <div>
                                <label
                                  htmlFor={`new-topic-note-content-${topic.id}`}
                                  className="block text-[11px] font-semibold text-slateWarm mb-1"
                                >
                                  Notes
                                </label>
                                <MarkdownNoteEditor
                                  id={`new-topic-note-content-${topic.id}`}
                                  rows={4}
                                  value={newNoteContent}
                                  onChange={setNewNoteContent}
                                  placeholder="Write definitions, exam tips, or checklists to revise later..."
                                  disabled={savingNote}
                                />
                              </div>
                              {noteFormError ? (
                                <p role="alert" className="text-xs font-semibold text-wine">
                                  {noteFormError}
                                </p>
                              ) : null}
                              <div className="flex justify-end">
                                <button
                                  type="submit"
                                  disabled={savingNote}
                                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  <Plus size={13} aria-hidden="true" />
                                  <span>{savingNote ? 'Saving...' : 'Save Note'}</span>
                                </button>
                              </div>
                            </form>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-6 rounded-2xl bg-body text-center space-y-1.5">
                  <p className="text-sm font-bold text-ink">No syllabus topics published yet</p>
                  <p className="text-xs text-slateWarm leading-relaxed">
                    Topics for {course.courseCode} are not available yet. You can still write general private course notes below.
                  </p>
                </div>
              )}
            </div>

            {/* General Course Notes (no topic required; preserved even if syllabus topics change) */}
            <div className="card-float p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-ink">General Course Notes</h2>
                  <p className="text-xs text-slateWarm mt-0.5">
                    Private notes for {course.courseCode} that are not tied to a single topic.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGeneralNoteError(null);
                    setGeneralNoteOpen((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
                >
                  {generalNoteOpen ? <X size={13} /> : <Plus size={13} />}
                  <span>{generalNoteOpen ? 'Close' : 'Add Course Note'}</span>
                </button>
              </div>

              {generalNoteOpen ? (
                <form
                  onSubmit={(e) => void handleCreateGeneralCourseNote(e)}
                  className="p-4 rounded-xl bg-body border border-divider/70 space-y-3"
                >
                  <div>
                    <label
                      htmlFor="general-course-note-title"
                      className="block text-[11px] font-semibold text-slateWarm mb-1"
                    >
                      Title
                    </label>
                    <input
                      id="general-course-note-title"
                      type="text"
                      value={generalNoteTitle}
                      onChange={(e) => setGeneralNoteTitle(e.target.value)}
                      placeholder="e.g. Exam format & lecturer hints"
                      maxLength={140}
                      className="w-full px-3 py-2 rounded-lg bg-white border border-divider text-xs text-ink focus:outline-none focus:border-wine"
                    />
                  </div>
                  <MarkdownNoteEditor
                    id="general-course-note-content"
                    rows={4}
                    value={generalNoteContent}
                    onChange={setGeneralNoteContent}
                    disabled={savingNote}
                  />
                  {generalNoteError ? (
                    <p role="alert" className="text-xs font-semibold text-wine">
                      {generalNoteError}
                    </p>
                  ) : null}
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingNote}
                      className="px-4 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {savingNote ? 'Saving...' : 'Save Course Note'}
                    </button>
                  </div>
                </form>
              ) : null}

              {generalCourseNotes.length > 0 ? (
                <div className="space-y-2.5">
                  {generalCourseNotes.map((note) => {
                    const isEditing = editingNoteId === note.id;
                    const isDeleting = deletingNoteId === note.id;
                    return (
                      <div key={note.id} className="p-4 rounded-xl bg-body space-y-2">
                        {isEditing ? (
                          <form
                            onSubmit={(e) => void handleSaveEditNote(e, note.id)}
                            className="space-y-2.5"
                          >
                            <input
                              type="text"
                              value={editNoteTitle}
                              onChange={(e) => setEditNoteTitle(e.target.value)}
                              maxLength={140}
                              className="w-full px-3 py-2 rounded-lg bg-white border border-divider text-xs text-ink"
                            />
                            <div>
                              <label
                                htmlFor={`edit-general-note-topic-${note.id}`}
                                className="block text-[11px] font-semibold text-slateWarm mb-1"
                              >
                                Assign to syllabus topic
                              </label>
                              <select
                                id={`edit-general-note-topic-${note.id}`}
                                value={editNoteTopicId}
                                onChange={(e) => setEditNoteTopicId(e.target.value)}
                                className="w-full px-3 py-2 rounded-lg bg-white border border-divider text-xs text-ink"
                              >
                                <option value="">General course note (no topic)</option>
                                {course.topics.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {String(t.sortOrder).padStart(2, '0')}. {t.title}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <MarkdownNoteEditor
                              rows={4}
                              value={editNoteContent}
                              onChange={setEditNoteContent}
                              disabled={savingNote}
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingNoteId(null)}
                                className="px-3 py-1 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={savingNote}
                                className="px-3.5 py-1 rounded-full bg-wine text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                {savingNote ? 'Saving...' : 'Save'}
                              </button>
                            </div>
                          </form>
                        ) : (
                          <>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-xs font-bold text-ink">{note.title}</p>
                                <p className="text-[11px] text-stoneWarm">
                                  General course note · Updated {formatShortDate(note.updatedAt)}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditNote(note)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-divider text-ink text-[11px] font-semibold cursor-pointer"
                                >
                                  <Pencil size={11} />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => void handleDeleteNote(note)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-divider text-slateWarm hover:text-wine text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 size={11} />
                                  {isDeleting ? 'Deleting...' : 'Delete'}
                                </button>
                              </div>
                            </div>
                            <MarkdownNotePreview content={note.content} />
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : !generalNoteOpen ? (
                <p className="text-xs text-stoneWarm">
                  No general course notes saved yet. Add a note anytime — it stays private to your account.
                </p>
              ) : null}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-6">
            <div className="card-float p-6 space-y-3">
              <h2 className="text-sm font-bold text-ink">Course Summary</h2>
              <dl className="space-y-2.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-slateWarm">Course Code</dt>
                  <dd className="font-mono font-bold text-ink">{course.courseCode}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slateWarm">Level &amp; Semester</dt>
                  <dd className="font-semibold text-ink">
                    {course.academicLevel} · {course.semester === 'second' ? 'Second' : 'First'} Semester
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slateWarm">Credit Units</dt>
                  <dd className="font-semibold text-ink">{course.units}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slateWarm">Completed Topics</dt>
                  <dd className="font-semibold text-wine">
                    {course.progress.completedTopics} of {course.progress.totalTopics}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slateWarm">Catalogue Status</dt>
                  <dd>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        VERIFICATION_LABELS[course.verificationStatus ?? 'curated'].className
                      }`}
                    >
                      {VERIFICATION_LABELS[course.verificationStatus ?? 'curated'].label}
                    </span>
                  </dd>
                </div>
                {course.academicSession ? (
                  <div className="flex justify-between gap-2">
                    <dt className="text-slateWarm">Session</dt>
                    <dd className="font-semibold text-ink">{course.academicSession}</dd>
                  </div>
                ) : null}
                <div className="flex justify-between gap-2">
                  <dt className="text-slateWarm">Saved Personal Notes</dt>
                  <dd className="font-semibold text-ink">{topicNotes.length}</dd>
                </div>
              </dl>
            </div>

            {/* Academic Session History & Provenance */}
            <div className="card-float p-6 space-y-3" data-testid="course-session-history">
              <div className="flex items-center gap-2">
                <History size={14} className="text-wine" aria-hidden="true" />
                <h2 className="text-sm font-bold text-ink">Academic Session History</h2>
              </div>
              {courseHistory.length > 0 ? (
                <ul className="space-y-2.5 text-xs">
                  {courseHistory.map((entry) => {
                    const badge = VERIFICATION_LABELS[entry.verificationStatus];
                    return (
                      <li
                        key={entry.id}
                        className="p-3 rounded-xl bg-body border border-divider/60 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-mono font-bold text-ink">
                            {entry.academicSession}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <p className="font-semibold text-ink break-words">
                          {entry.courseCode} · {entry.title}
                        </p>
                        <p className="text-[11px] text-stoneWarm">
                          {entry.academicLevel} ·{' '}
                          {entry.semester === 'second' ? 'Second' : 'First'} Sem · {entry.units}{' '}
                          {entry.units === 1 ? 'unit' : 'units'}
                          {entry.sourceName ? ` · ${entry.sourceName}` : ''}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-xs text-slateWarm leading-relaxed">
                  Current session record ({course.academicSession ?? '2025/2026'}) is active. Prior
                  session snapshots remain preserved whenever curriculum updates occur.
                </p>
              )}
            </div>

            <div className="card-float p-6 space-y-2.5">
              <h2 className="text-sm font-bold text-ink">Quick Access in My Library</h2>
              <p className="text-xs text-slateWarm leading-relaxed">
                Every topic you bookmark and every personal note you write here stays private to your account and appears automatically in My Library.
              </p>
              <Link
                to="/app/library"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-wine hover:underline pt-1"
              >
                <BookOpen size={13} aria-hidden="true" />
                <span>Open My Library</span>
              </Link>
            </div>
          </div>
        </div>
      ) : subTab === 'materials' ? (
        <div className="space-y-6">
          {/* Course Materials & Offline Reading */}
          <div className="card-float p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-ink">
                  Course Materials &amp; Offline Reading
                </h2>
                <p className="text-xs text-slateWarm mt-0.5 leading-relaxed">
                  Open verified past papers and handouts or save eligible copies privately on this device for up to 60 days.
                </p>
              </div>
              <Link
                to="/app/library"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold"
              >
                <HardDrive size={13} aria-hidden="true" />
                <span>My Offline Library</span>
              </Link>
            </div>

            {course.isEnrolled && publishedMaterials.length > 0 && course.topics.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="course-materials-topic-filter"
                  className="text-xs font-semibold text-ink"
                >
                  Filter by topic:
                </label>
                <select
                  id="course-materials-topic-filter"
                  value={materialsTopicFilter}
                  onChange={(e) => setMaterialsTopicFilter(e.target.value)}
                  className="w-full sm:w-auto max-w-full px-3 py-1.5 rounded-full bg-body border border-divider text-xs text-ink"
                >
                  <option value="all">All topics ({publishedMaterials.length})</option>
                  <option value="unassigned">General course materials</option>
                  {course.topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {String(t.sortOrder).padStart(2, '0')}. {t.title}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {!course.isEnrolled ? (
              <div className="p-4 rounded-2xl bg-body flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-slateWarm">
                  Enrol in <strong className="text-ink">{course.courseCode}</strong> to access verified course materials and save offline copies.
                </span>
                <button
                  type="button"
                  disabled={enrolling}
                  onClick={() => void handleEnrollHere()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-wine text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Plus size={13} aria-hidden="true" />
                  <span>{enrolling ? 'Enrolling...' : 'Enrol in Course'}</span>
                </button>
              </div>
            ) : offlineCopies.length > 0 || publishedMaterials.length > 0 ? (
              <div className="space-y-3">
                {offlineCopies.map((copy) => {
                  const daysLeft = getOfflineDaysRemaining(copy);
                  const isRemoving = removingOfflineId === copy.materialId;
                  const readState = readingStates[copy.materialId];
                  return (
                    <div
                      key={copy.id}
                      className="p-4 rounded-2xl bg-body flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-wineSoft text-wineSoftInk font-semibold">
                            <CheckCircle2 size={11} aria-hidden="true" />
                            <span>Offline Ready</span>
                          </span>
                          {readState && readState.totalPages > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                              Continue · Page {readState.lastPage} of {readState.totalPages} ({readState.percentComplete}%)
                            </span>
                          ) : null}
                          <span className="text-stoneWarm">
                            {copy.sizeMb} MB · {daysLeft} {daysLeft === 1 ? 'day' : 'days'} remaining
                          </span>
                        </div>
                        <p className="text-sm font-bold text-ink truncate">{copy.title}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setActiveOfflineCopy(copy)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white font-semibold cursor-pointer"
                        >
                          <BookOpen size={13} aria-hidden="true" />
                          <span>{readState && readState.lastPage > 1 ? 'Continue Offline' : 'Read Offline'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isRemoving}
                          onClick={() => void handleRemoveOfflineCopy(copy)}
                          aria-label={`Remove offline copy of ${copy.title}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-divider/70 hover:bg-wineSoft hover:text-wine text-slateWarm font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 size={12} aria-hidden="true" />
                          <span>{isRemoving ? 'Removing...' : 'Remove'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}

                {filteredPublishedMaterials
                  .filter((m) => !offlineCopies.some((c) => c.materialId === m.id))
                  .map((material) => {
                    const isSaving = savingOfflineId === material.id;
                    const readState = readingStates[material.id];
                    return (
                      <div
                        key={material.id}
                        className="p-4 rounded-2xl bg-body flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded-full bg-white border border-divider text-slateWarm font-semibold">
                              {material.kind === 'past_question'
                                ? 'Past Paper'
                                : material.kind === 'lecture_note'
                                  ? 'Lecture Note'
                                  : 'Handout'}
                            </span>
                            {readState && readState.totalPages > 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                                Continue · Page {readState.lastPage} of {readState.totalPages} ({readState.percentComplete}%)
                              </span>
                            ) : null}
                            {material.academicSession ? (
                              <span className="text-stoneWarm">{material.academicSession}</span>
                            ) : null}
                            {material.topicTitle ? (
                              <span className="px-2 py-0.5 rounded-full bg-oat text-ink font-medium">
                                {material.topicTitle}
                              </span>
                            ) : null}
                            <span className="text-stoneWarm">
                              {formatBytesReadable(material.fileSizeBytes)}
                            </span>
                          </div>
                          <p className="text-sm font-bold text-ink break-words">{material.title}</p>
                          {material.uploaderDisplayName ? (
                            <p className="text-[11px] text-stoneWarm">
                              Shared by {material.uploaderDisplayName}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {material.canView ? (
                            <button
                              type="button"
                              onClick={() => setViewingMaterial(material)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
                            >
                              <Eye size={13} aria-hidden="true" />
                              <span>{readState && readState.lastPage > 1 ? 'Continue Reading' : 'Read'}</span>
                            </button>
                          ) : null}
                          {material.canSaveOffline ? (
                            <button
                              type="button"
                              disabled={Boolean(savingOfflineId)}
                              onClick={() => void handleSaveMaterialOffline(material)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <HardDrive size={13} aria-hidden="true" />
                              <span>
                                {isSaving
                                  ? `Saving (${savingOfflineProgress}%)`
                                  : 'Save Offline'}
                              </span>
                            </button>
                          ) : null}
                          {canDownloadMaterial(material) ? (
                            <button
                              type="button"
                              disabled={downloadingOriginalId === material.id}
                              onClick={() => void handleDownloadOriginalMaterial(material)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white border border-divider hover:bg-wineSoft hover:text-wine text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <Download size={13} aria-hidden="true" />
                              <span>
                                {downloadingOriginalId === material.id
                                  ? 'Downloading...'
                                  : 'Download Original'}
                              </span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
              </div>
            ) : (
              <div className="p-5 rounded-2xl bg-body flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 max-w-xl">
                  <p className="text-sm font-bold text-ink">
                    No published PDF materials for {course.courseCode} yet
                  </p>
                  <p className="text-xs text-slateWarm leading-relaxed">
                    Verified past papers and handouts for this course have not been published yet. Once available, you will be able to open them here and save private copies for offline reading.
                  </p>
                </div>
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-oat text-stoneWarm text-xs font-semibold cursor-not-allowed shrink-0"
                >
                  <Download size={13} aria-hidden="true" />
                  <span>Save Offline (Unavailable)</span>
                </button>
              </div>
            )}
          </div>

          {activeOfflineCopy?.blob ? (
            <WatermarkedPdfReader
              userId={profile.id}
              materialId={activeOfflineCopy.materialId}
              courseCode={course.courseCode}
              documentTitle={activeOfflineCopy.title}
              pdfBlob={activeOfflineCopy.blob}
              watermarkOwner={profile.fullName}
              watermarkEmail={profile.email || 'student@acadhub.study'}
              offlineDaysLeft={getOfflineDaysRemaining(activeOfflineCopy)}
              onProgressChange={handleReadingProgressChange}
            />
          ) : null}

          <LibraryMaterialViewerModal
            open={Boolean(viewingMaterial)}
            userId={profile.id}
            material={viewingMaterial}
            watermarkOwner={profile.fullName}
            watermarkEmail={profile.email || 'student@acadhub.study'}
            isSavedOffline={Boolean(
              viewingMaterial && offlineCopies.some((c) => c.materialId === viewingMaterial.id)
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

          {/* Student Contributions — Coming Soon */}
          <div
            data-testid="student-contributions-coming-soon"
            className="card-float p-6 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="space-y-1.5 max-w-xl">
              <div className="flex items-center gap-2">
                <Lock size={14} className="text-wine" aria-hidden="true" />
                <span className="px-2.5 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[11px] font-bold">
                  Coming Soon
                </span>
              </div>
              <h3 className="font-serif text-lg font-semibold text-ink">
                Student Material Contributions
              </h3>
              <p className="text-xs text-slateWarm leading-relaxed">
                Submitting past questions and lecture handouts is not open yet. All shared course materials are reviewed before appearing in the course library.
              </p>
            </div>
            <span className="px-4 py-2 rounded-full bg-oat text-stoneWarm text-xs font-semibold shrink-0">
              Contributions Unavailable
            </span>
          </div>
        </div>
      ) : subTab === 'quizzes' ? (
        <PracticeQuizPanel
          courseSlug={course.slug}
          canonicalCourseId={course.canonicalCourseId}
          topics={course.topics}
          showToast={showToast}
        />
      ) : null}
    </div>
  );
}

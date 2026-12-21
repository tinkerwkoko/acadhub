import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Pencil, Search, Trash2, X } from 'lucide-react';
import { useSession } from '../context/SessionContext';
import { ExamTimetableSkeleton } from './Skeletons';
import {
  apiClient,
  isApiConfigured,
  type AcademicCourseOffering,
  type ExamEntryApiResponse
} from '../lib/apiClient';
import { formatApiErrorForUi } from '../features/onboarding/onboardingController';
import {
  buildExamCourseOptions,
  formatExamCountdownBadge,
  getTodayWatIso,
  sortExamEntries,
  validateCreateExamForm,
  validateUpdateExamForm,
  type ExamCourseOption
} from '../features/courses/coursesController';

interface ExamTimetableModalProps {
  open: boolean;
  onClose: () => void;
  onChanged?: (items: ExamEntryApiResponse[]) => void;
  initialEditExamId?: string | null;
}

export function ExamTimetableModal({
  open,
  onClose,
  onChanged,
  initialEditExamId = null
}: ExamTimetableModalProps) {
  const { profile, enrolledCoursesWithProgress, showToast } = useSession();

  const [items, setItems] = useState<ExamEntryApiResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Programme catalogue offerings for searchable course dropdown (does NOT auto-enroll)
  const [catalogueOfferings, setCatalogueOfferings] = useState<AcademicCourseOffering[]>([]);
  const [catalogueLoading, setCatalogueLoading] = useState(false);

  // Searchable course dropdown & custom fallback state
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [courseSearch, setCourseSearch] = useState('');
  const [selectedCourseKey, setSelectedCourseKey] = useState<string | null>(null);
  const [customCourseMode, setCustomCourseMode] = useState(false);

  // Add form state (uses current WAT date, never hardcoded historical date)
  const [courseCode, setCourseCode] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [examDate, setExamDate] = useState(() => getTodayWatIso());
  const [examTime, setExamTime] = useState('09:00 AM');
  const [submitting, setSubmitting] = useState(false);

  // Per-entry inline edit & delete confirmation state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCode, setEditCode] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const startEditing = useCallback((ex: ExamEntryApiResponse) => {
    setActionError(null);
    setConfirmDeleteId(null);
    setEditingId(ex.id);
    setEditCode(ex.courseCode);
    setEditTitle(ex.courseTitle);
    setEditDate(ex.examDate);
    setEditTime(ex.examTime);
  }, []);

  const loadExams = useCallback(
    async (signal?: AbortSignal) => {
      if (!isApiConfigured) {
        setLoadError('Unable to reach the AcadHub server right now. Please try again shortly.');
        return;
      }
      setLoading(true);
      setLoadError(null);
      try {
        const res = await apiClient.fetchExams(signal);
        if (signal?.aborted) return;
        const sorted = sortExamEntries(res.items);
        setItems(sorted);
        onChanged?.(sorted);
        if (initialEditExamId) {
          const target = sorted.find((ex) => ex.id === initialEditExamId);
          if (target) {
            startEditing(target);
          }
        }
      } catch (err) {
        if (signal?.aborted) return;
        setLoadError(formatApiErrorForUi(err).error);
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [onChanged, initialEditExamId, startEditing]
  );

  useEffect(() => {
    if (!open) return;
    setActionError(null);
    setEditingId(null);
    setConfirmDeleteId(null);
    setDropdownOpen(false);
    setCourseSearch('');
    setSelectedCourseKey(null);
    setCustomCourseMode(false);
    setCourseCode('');
    setCourseTitle('');
    setExamDate(getTodayWatIso());
    setExamTime('09:00 AM');
    const controller = new AbortController();
    void loadExams(controller.signal);
    return () => controller.abort();
  }, [open, loadExams]);

  // Fetch eligible programme catalogue offerings when modal opens
  useEffect(() => {
    if (!open || !isApiConfigured || !profile.programmeId) {
      setCatalogueOfferings([]);
      setCatalogueLoading(false);
      return;
    }
    const controller = new AbortController();
    setCatalogueLoading(true);
    apiClient
      .fetchCourseOfferings({
        programmeId: profile.programmeId,
        signal: controller.signal
      })
      .then((offerings) => {
        if (!controller.signal.aborted) {
          setCatalogueOfferings(offerings);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCatalogueOfferings([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setCatalogueLoading(false);
        }
      });
    return () => controller.abort();
  }, [open, profile.programmeId]);

  const enrolledChoices = useMemo(
    () =>
      enrolledCoursesWithProgress.length > 0
        ? enrolledCoursesWithProgress
        : profile.enrolledCourses,
    [enrolledCoursesWithProgress, profile.enrolledCourses]
  );

  const groupedOptions = useMemo(
    () =>
      buildExamCourseOptions({
        enrolledCourses: enrolledChoices,
        catalogueOfferings,
        searchQuery: courseSearch
      }),
    [enrolledChoices, catalogueOfferings, courseSearch]
  );

  const hasCatalogueChoices =
    enrolledChoices.length > 0 || catalogueOfferings.length > 0;

  if (!open) return null;

  const handleSelectOption = (option: ExamCourseOption) => {
    setSelectedCourseKey(option.key);
    setCustomCourseMode(false);
    setCourseCode(option.courseCode);
    setCourseTitle(option.title);
    setDropdownOpen(false);
    setActionError(null);
  };

  const handleEnterCustomCourse = () => {
    setCustomCourseMode(true);
    setSelectedCourseKey(null);
    setDropdownOpen(false);
    setActionError(null);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setActionError(null);

    if (!courseCode.trim()) {
      setActionError('Select a course from the dropdown or enter a custom course.');
      return;
    }

    const checked = validateCreateExamForm({
      courseCode,
      courseTitle: courseTitle.trim() || `${courseCode.trim().toUpperCase()} Examination`,
      examDate,
      examTime
    });
    if (!checked.ok) {
      setActionError(checked.error);
      return;
    }

    setSubmitting(true);
    try {
      const created = await apiClient.createExam(checked.payload);
      const next = sortExamEntries([...items, created]);
      setItems(next);
      onChanged?.(next);
      setCourseCode('');
      setCourseTitle('');
      setSelectedCourseKey(null);
      setCourseSearch('');
      setCustomCourseMode(false);
      setExamTime('09:00 AM');
      showToast(`Added ${created.courseCode} exam (${created.examDate})`);
    } catch (err) {
      setActionError(formatApiErrorForUi(err).error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async (original: ExamEntryApiResponse) => {
    if (busyId) return;
    setActionError(null);

    const checked = validateUpdateExamForm(original, {
      courseCode: editCode,
      courseTitle: editTitle,
      examDate: editDate,
      examTime: editTime
    });
    if (!checked.ok) {
      setActionError(checked.error);
      return;
    }

    setBusyId(original.id);
    try {
      const updated = await apiClient.updateExam(original.id, checked.payload);
      const next = sortExamEntries(items.map((item) => (item.id === updated.id ? updated : item)));
      setItems(next);
      onChanged?.(next);
      setEditingId(null);
      showToast(`Updated ${updated.courseCode} exam`);
    } catch (err) {
      setActionError(formatApiErrorForUi(err).error);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async (ex: ExamEntryApiResponse) => {
    if (busyId) return;
    setActionError(null);
    setBusyId(ex.id);
    try {
      await apiClient.deleteExam(ex.id);
      const next = items.filter((item) => item.id !== ex.id);
      setItems(next);
      onChanged?.(next);
      if (editingId === ex.id) {
        setEditingId(null);
      }
      setConfirmDeleteId(null);
      showToast(`Removed ${ex.courseCode} exam`);
    } catch (err) {
      setActionError(formatApiErrorForUi(err).error);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exam-timetable-modal-title"
      className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4"
    >
      <div className="card-float max-w-2xl w-full p-6 sm:p-8 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 id="exam-timetable-modal-title" className="font-serif text-xl font-semibold text-ink">
              Your Exam Timetable
            </h3>
            <p className="text-xs text-slateWarm mt-0.5">
              Add, edit, or delete individual exam dates. Dates are saved to your account and synced across devices.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close exam timetable modal"
            className="text-stoneWarm hover:text-ink p-1 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {loadError ? (
          <div role="alert" className="p-3.5 rounded-xl bg-wineSoft/80 border border-wine/30 text-xs text-ink flex items-center justify-between gap-3">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void loadExams()}
              className="font-semibold text-wine underline cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        ) : null}

        {actionError ? (
          <div role="alert" className="p-3 rounded-xl bg-wineSoft/80 border border-wine/30 text-xs text-ink">
            {actionError}
          </div>
        ) : null}

        {loading && items.length === 0 ? (
          <ExamTimetableSkeleton variant="rows" />
        ) : items.length > 0 ? (
          <div className="space-y-2.5 max-h-64 overflow-y-auto">
            {items.map((ex, idx) => {
              const isEditing = editingId === ex.id;
              const isConfirmingDelete = confirmDeleteId === ex.id;
              const isBusy = busyId === ex.id;

              if (isEditing) {
                return (
                  <div key={ex.id} className="p-4 rounded-xl bg-body border border-wine/30 space-y-3 text-xs">
                    <p className="font-bold text-ink">Edit {ex.courseCode} Exam</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        aria-label="Edit course code"
                        value={editCode}
                        onChange={(e) => setEditCode(e.target.value)}
                        placeholder="Course code"
                        className="px-3 py-2 rounded-xl bg-white border border-divider text-xs focus:outline-none focus:border-wine"
                      />
                      <input
                        type="text"
                        aria-label="Edit course title"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        placeholder="Course title"
                        className="px-3 py-2 rounded-xl bg-white border border-divider text-xs focus:outline-none focus:border-wine"
                      />
                      <input
                        type="date"
                        aria-label="Edit exam date"
                        value={editDate}
                        onChange={(e) => setEditDate(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-white border border-divider text-xs focus:outline-none focus:border-wine"
                      />
                      <input
                        type="text"
                        aria-label="Edit exam time"
                        value={editTime}
                        onChange={(e) => setEditTime(e.target.value)}
                        placeholder="09:00 AM"
                        className="px-3 py-2 rounded-xl bg-white border border-divider text-xs focus:outline-none focus:border-wine"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1.5 rounded-full bg-oat text-ink font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSaveEdit(ex)}
                        className="px-4 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isBusy ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={ex.id}
                  className="p-3.5 rounded-xl bg-body space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {!ex.isPast ? (
                          <span className="px-2 py-0.5 rounded-full bg-wineSoft text-wineSoftInk font-bold">
                            Priority {idx + 1}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-oat text-slateWarm font-semibold">
                            Past
                          </span>
                        )}
                        <strong className="text-ink font-mono">{ex.courseCode}</strong>
                        <span className="text-slateWarm truncate">{ex.courseTitle}</span>
                      </div>
                      <p className="text-slateWarm mt-1">
                        {ex.examDate} · {ex.examTime}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-bold text-wine">
                        {formatExamCountdownBadge(ex)}
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => startEditing(ex)}
                        aria-label={`Edit ${ex.courseCode} exam`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-divider/70 hover:bg-oat text-ink font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Pencil size={12} />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setEditingId(null);
                          setConfirmDeleteId(isConfirmingDelete ? null : ex.id);
                        }}
                        aria-label={`Delete ${ex.courseCode} exam`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-divider/70 hover:bg-wineSoft hover:text-wine text-slateWarm font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 size={12} />
                        Delete
                      </button>
                    </div>
                  </div>

                  {isConfirmingDelete ? (
                    <div
                      role="alert"
                      className="p-2.5 rounded-xl bg-wineSoft/70 border border-wine/30 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="text-ink font-medium">
                        Delete <strong>{ex.courseCode}</strong> ({ex.examDate})?
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-3 py-1 rounded-full bg-white text-ink font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleConfirmDelete(ex)}
                          className="px-3 py-1 rounded-full bg-oxblood hover:bg-wine text-white font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? 'Deleting...' : 'Confirm Delete'}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-5 rounded-xl bg-body text-center space-y-1">
            <p className="text-xs font-bold text-ink">No exams scheduled yet</p>
            <p className="text-xs text-slateWarm">
              Pick a course and enter your exam date below whenever your timetable is published.
            </p>
          </div>
        )}

        <form onSubmit={(e) => void handleAdd(e)} className="pt-4 border-t border-divider/60 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-ink">Add Exam Date</p>
            {hasCatalogueChoices ? (
              <button
                type="button"
                onClick={() => {
                  if (customCourseMode) {
                    setCustomCourseMode(false);
                  } else {
                    handleEnterCustomCourse();
                  }
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-wine hover:underline cursor-pointer"
              >
                {customCourseMode ? (
                  <>
                    <ArrowLeft size={12} aria-hidden="true" />
                    <span>Choose from course dropdown</span>
                  </>
                ) : (
                  'Course not in list? Enter manually'
                )}
              </button>
            ) : null}
          </div>

          {/* Searchable Course Dropdown (Enrolled prominently first, then Programme Catalogue) */}
          {!customCourseMode && hasCatalogueChoices ? (
            <div className="relative">
              <label
                htmlFor="exam-course-picker"
                className="block text-[11px] font-semibold text-slateWarm mb-1"
              >
                Course (selecting a catalogue course will not enrol you)
              </label>
              <button
                id="exam-course-picker"
                type="button"
                aria-haspopup="listbox"
                aria-expanded={dropdownOpen}
                onClick={() => setDropdownOpen((v) => !v)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-left text-xs flex items-center justify-between gap-2 cursor-pointer hover:border-wine/60"
              >
                <span className={courseCode ? 'text-ink font-semibold truncate' : 'text-stoneWarm'}>
                  {courseCode
                    ? `${courseCode} — ${courseTitle}`
                    : 'Search and select a course...'}
                </span>
                <ChevronDown
                  size={15}
                  className={`text-stoneWarm shrink-0 transition-transform ${
                    dropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {dropdownOpen ? (
                <div className="mt-1.5 rounded-xl bg-white border border-divider shadow-lg p-2 space-y-2 z-20 relative">
                  <div className="relative">
                    <Search
                      size={13}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-stoneWarm"
                    />
                    <input
                      type="text"
                      aria-label="Search courses by code or title"
                      value={courseSearch}
                      onChange={(e) => setCourseSearch(e.target.value)}
                      placeholder="Filter by code, title, or level (e.g. CSC 301)..."
                      className="w-full pl-8 pr-3 py-2 rounded-lg bg-body border border-divider text-xs focus:outline-none focus:border-wine"
                    />
                  </div>

                  <div role="listbox" aria-label="Available courses" className="max-h-52 overflow-y-auto space-y-2">
                    {groupedOptions.enrolled.length > 0 ? (
                      <div>
                        <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-wine">
                          Your Enrolled Courses
                        </p>
                        <div className="space-y-0.5">
                          {groupedOptions.enrolled.map((opt) => {
                            const selected = selectedCourseKey === opt.key;
                            return (
                              <button
                                key={opt.key}
                                type="button"
                                role="option"
                                aria-selected={selected}
                                onClick={() => handleSelectOption(opt)}
                                className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 cursor-pointer ${
                                  selected
                                    ? 'bg-wineSoft text-wineSoftInk font-semibold'
                                    : 'hover:bg-body text-ink'
                                }`}
                              >
                                <span className="truncate">
                                  <strong className="font-mono text-wine">{opt.courseCode}</strong>{' '}
                                  — {opt.title}
                                </span>
                                <span className="flex items-center gap-1.5 shrink-0">
                                  <span className="px-1.5 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[10px] font-semibold">
                                    Enrolled
                                  </span>
                                  {selected ? <Check size={13} className="text-wine" /> : null}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}

                    {groupedOptions.catalogue.length > 0 ? (
                      <div>
                        <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-stoneWarm">
                          Other Programme Courses
                        </p>
                        <div className="space-y-0.5">
                          {groupedOptions.catalogue.map((opt) => {
                            const selected = selectedCourseKey === opt.key;
                            return (
                              <button
                                key={opt.key}
                                type="button"
                                role="option"
                                aria-selected={selected}
                                onClick={() => handleSelectOption(opt)}
                                className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 cursor-pointer ${
                                  selected
                                    ? 'bg-wineSoft text-wineSoftInk font-semibold'
                                    : 'hover:bg-body text-ink'
                                }`}
                              >
                                <span className="truncate">
                                  <strong className="font-mono text-ink">{opt.courseCode}</strong>{' '}
                                  — {opt.title}
                                </span>
                                <span className="flex items-center gap-1.5 shrink-0">
                                  <span className="px-1.5 py-0.5 rounded-full bg-oat text-slateWarm text-[10px] font-semibold">
                                    {opt.academicLevel} · Catalogue
                                  </span>
                                  {selected ? <Check size={13} className="text-wine" /> : null}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : catalogueLoading ? (
                      <p className="px-2.5 py-2 text-xs text-slateWarm">
                        Loading programme catalogue...
                      </p>
                    ) : null}

                    {groupedOptions.enrolled.length === 0 &&
                    groupedOptions.catalogue.length === 0 &&
                    !catalogueLoading ? (
                      <div className="p-3 text-center space-y-1.5">
                        <p className="text-xs text-slateWarm">
                          No catalogue course matches &ldquo;{courseSearch}&rdquo;.
                        </p>
                        <button
                          type="button"
                          onClick={handleEnterCustomCourse}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-wine hover:underline cursor-pointer"
                        >
                          <span>Enter custom course manually</span>
                          <ArrowRight size={12} aria-hidden="true" />
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Manual custom course fallback (or shown automatically when catalogue unavailable) */}
          {customCourseMode || !hasCatalogueChoices ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="exam-course-code" className="block text-[11px] font-semibold text-slateWarm mb-1">
                  Course Code (Custom)
                </label>
                <input
                  id="exam-course-code"
                  type="text"
                  required
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value)}
                  placeholder="e.g. GNS 301"
                  className="w-full px-3 py-2 rounded-xl bg-body border border-divider text-xs focus:outline-none focus:border-wine"
                />
              </div>
              <div>
                <label htmlFor="exam-course-title" className="block text-[11px] font-semibold text-slateWarm mb-1">
                  Course Title (Custom)
                </label>
                <input
                  id="exam-course-title"
                  type="text"
                  required
                  value={courseTitle}
                  onChange={(e) => setCourseTitle(e.target.value)}
                  placeholder="e.g. Logic & Philosophy"
                  className="w-full px-3 py-2 rounded-xl bg-body border border-divider text-xs focus:outline-none focus:border-wine"
                />
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="exam-date" className="block text-[11px] font-semibold text-slateWarm mb-1">
                Exam Date
              </label>
              <input
                id="exam-date"
                type="date"
                required
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-body border border-divider text-xs focus:outline-none focus:border-wine"
              />
            </div>
            <div>
              <label htmlFor="exam-time" className="block text-[11px] font-semibold text-slateWarm mb-1">
                Exam Time
              </label>
              <input
                id="exam-time"
                type="text"
                required
                value={examTime}
                onChange={(e) => setExamTime(e.target.value)}
                placeholder="09:00 AM"
                className="w-full px-3 py-2 rounded-xl bg-body border border-divider text-xs focus:outline-none focus:border-wine"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Adding...' : '+ Add Exam'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

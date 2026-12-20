import { useCallback, useEffect, useState } from 'react';
import { Pencil, Trash2, X } from 'lucide-react';
import { useSession } from '../context/SessionContext';
import { apiClient, isApiConfigured, type ExamEntryApiResponse } from '../lib/apiClient';
import { formatApiErrorForUi } from '../features/onboarding/onboardingController';
import {
  formatExamCountdownLabel,
  getTodayWatIso,
  sortExamEntries,
  validateCreateExamForm,
  validateUpdateExamForm
} from '../features/courses/coursesController';

interface ExamTimetableModalProps {
  open: boolean;
  onClose: () => void;
  onChanged?: (items: ExamEntryApiResponse[]) => void;
}

export function ExamTimetableModal({ open, onClose, onChanged }: ExamTimetableModalProps) {
  const { profile, showToast } = useSession();

  const [items, setItems] = useState<ExamEntryApiResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add form state (uses current WAT date, never hardcoded historical date)
  const [courseCode, setCourseCode] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [examDate, setExamDate] = useState(() => getTodayWatIso());
  const [examTime, setExamTime] = useState('09:00 AM');
  const [submitting, setSubmitting] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCode, setEditCode] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');

  const loadExams = useCallback(
    async (signal?: AbortSignal) => {
      if (!isApiConfigured) {
        setLoadError('API base URL (VITE_API_BASE_URL) is not configured.');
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
      } catch (err) {
        if (signal?.aborted) return;
        setLoadError(formatApiErrorForUi(err).error);
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [onChanged]
  );

  useEffect(() => {
    if (!open) return;
    setActionError(null);
    setEditingId(null);
    setExamDate(getTodayWatIso());
    const controller = new AbortController();
    void loadExams(controller.signal);
    return () => controller.abort();
  }, [open, loadExams]);

  if (!open) return null;

  const enrolledChoices = profile.enrolledCourses;

  const handleSelectEnrolledCourse = (selectedCode: string) => {
    setCourseCode(selectedCode);
    const match = enrolledChoices.find((c) => c.courseCode === selectedCode);
    if (match) {
      setCourseTitle(match.title);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setActionError(null);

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
      setExamTime('09:00 AM');
      showToast(`Added ${created.courseCode} exam (${created.examDate})`);
    } catch (err) {
      setActionError(formatApiErrorForUi(err).error);
    } finally {
      setSubmitting(false);
    }
  };

  const startEditing = (ex: ExamEntryApiResponse) => {
    setActionError(null);
    setEditingId(ex.id);
    setEditCode(ex.courseCode);
    setEditTitle(ex.courseTitle);
    setEditDate(ex.examDate);
    setEditTime(ex.examTime);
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

  const handleDelete = async (ex: ExamEntryApiResponse) => {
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
              Add, update, or remove your exam dates whenever released. Dates are saved to your account and synced across devices.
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

        {loading ? (
          <div className="py-6 text-center text-xs text-slateWarm">Loading your exam timetable...</div>
        ) : items.length > 0 ? (
          <div className="space-y-2.5 max-h-64 overflow-y-auto">
            {items.map((ex, idx) => {
              const isEditing = editingId === ex.id;
              const isBusy = busyId === ex.id;

              if (isEditing) {
                return (
                  <div key={ex.id} className="p-4 rounded-xl bg-body border border-wine/30 space-y-3 text-xs">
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
                  className="p-3.5 rounded-xl bg-body flex flex-wrap items-center justify-between gap-3 text-xs"
                >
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
                      {formatExamCountdownLabel(ex)}
                    </span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => startEditing(ex)}
                      aria-label={`Edit ${ex.courseCode} exam`}
                      className="p-1.5 rounded-full hover:bg-oat text-slateWarm hover:text-ink cursor-pointer disabled:opacity-50"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDelete(ex)}
                      aria-label={`Delete ${ex.courseCode} exam`}
                      className="p-1.5 rounded-full hover:bg-wineSoft text-slateWarm hover:text-wine cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-5 rounded-xl bg-body text-center space-y-1">
            <p className="text-xs font-bold text-ink">No exams scheduled yet</p>
            <p className="text-xs text-slateWarm">
              Add your first exam date below whenever your timetable is published.
            </p>
          </div>
        )}

        <form onSubmit={(e) => void handleAdd(e)} className="pt-4 border-t border-divider/60 space-y-3">
          <p className="text-xs font-bold text-ink">Add Exam Date</p>

          {enrolledChoices.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {enrolledChoices.map((course) => (
                <button
                  key={course.courseOfferingId}
                  type="button"
                  onClick={() => handleSelectEnrolledCourse(course.courseCode)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                    courseCode.toUpperCase() === course.courseCode.toUpperCase()
                      ? 'bg-wine text-white'
                      : 'bg-oat text-slateWarm hover:text-ink'
                  }`}
                >
                  {course.courseCode}
                </button>
              ))}
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="exam-course-code" className="block text-[11px] font-semibold text-slateWarm mb-1">
                Course Code
              </label>
              <input
                id="exam-course-code"
                type="text"
                required
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                placeholder="e.g. CSC 301"
                className="w-full px-3 py-2 rounded-xl bg-body border border-divider text-xs focus:outline-none focus:border-wine"
              />
            </div>
            <div>
              <label htmlFor="exam-course-title" className="block text-[11px] font-semibold text-slateWarm mb-1">
                Course Title
              </label>
              <input
                id="exam-course-title"
                type="text"
                required
                value={courseTitle}
                onChange={(e) => setCourseTitle(e.target.value)}
                placeholder="e.g. Data Structures & Algorithms"
                className="w-full px-3 py-2 rounded-xl bg-body border border-divider text-xs focus:outline-none focus:border-wine"
              />
            </div>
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

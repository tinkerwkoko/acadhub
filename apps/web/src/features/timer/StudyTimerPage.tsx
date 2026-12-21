import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  CheckCircle2,
  Clock,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Timer as TimerIcon,
  Trash2,
  X
} from 'lucide-react';
import { ACADHUB_CONFIG } from '@acadhub/shared';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useSession } from '../../context/SessionContext';
import {
  apiClient,
  isApiConfigured,
  type StudyTimerApiResponse,
  type StudyTimerStatusApi
} from '../../lib/apiClient';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import {
  MAX_STUDY_TIMER_MINUTES,
  MIN_STUDY_TIMER_MINUTES,
  computeLiveTimerDisplay,
  createStudyIdempotencyKey,
  formatDurationReadable,
  formatFlipParts,
  validateCreateTimerForm
} from './studyController';

type TimerMode = 'course' | 'stopwatch';

const STOPWATCH_SESSION_STORAGE_KEY = 'acadhub_open_stopwatch_v1';

interface PersistedStopwatchState {
  running: boolean;
  accumulatedSeconds: number;
  startedAtMs: number | null;
  courseOfferingId: string;
}

function readStopwatchState(): PersistedStopwatchState {
  try {
    const raw = sessionStorage.getItem(STOPWATCH_SESSION_STORAGE_KEY);
    if (!raw) {
      return { running: false, accumulatedSeconds: 0, startedAtMs: null, courseOfferingId: '' };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedStopwatchState>;
    return {
      running: Boolean(parsed.running && typeof parsed.startedAtMs === 'number'),
      accumulatedSeconds:
        typeof parsed.accumulatedSeconds === 'number' && parsed.accumulatedSeconds >= 0
          ? Math.floor(parsed.accumulatedSeconds)
          : 0,
      startedAtMs: typeof parsed.startedAtMs === 'number' ? parsed.startedAtMs : null,
      courseOfferingId: typeof parsed.courseOfferingId === 'string' ? parsed.courseOfferingId : ''
    };
  } catch {
    return { running: false, accumulatedSeconds: 0, startedAtMs: null, courseOfferingId: '' };
  }
}

function writeStopwatchState(state: PersistedStopwatchState): void {
  try {
    if (!state.running && state.accumulatedSeconds === 0 && !state.startedAtMs) {
      sessionStorage.removeItem(STOPWATCH_SESSION_STORAGE_KEY);
    } else {
      sessionStorage.setItem(STOPWATCH_SESSION_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore restricted storage contexts
  }
}

function getStatusBadge(status: StudyTimerStatusApi): { label: string; className: string } {
  switch (status) {
    case 'running':
      return { label: 'Running', className: 'bg-wine text-white' };
    case 'paused':
      return { label: 'Paused', className: 'bg-wineSoft text-wineSoftInk' };
    case 'completed':
      return { label: 'Completed', className: 'bg-oat text-ink' };
    default:
      return { label: 'Ready', className: 'bg-body text-slateWarm' };
  }
}

export function StudyTimerPage() {
  const {
    enrolledCoursesWithProgress,
    coursesLoading,
    liveStudyTimers,
    studyTimersServerOffsetMs,
    studyTimersLoaded,
    studyTimersLoading,
    studyTimersError,
    refreshStudyTimers,
    syncLiveStudyTimers,
    refreshStudyAnalytics,
    syncVerifiedStudyTier,
    showToast
  } = useSession();

  const [searchParams, setSearchParams] = useSearchParams();
  const initialMode: TimerMode = searchParams.get('mode') === 'stopwatch' ? 'stopwatch' : 'course';

  const [mode, setMode] = useState<TimerMode>(initialMode);
  const [selectedTimerId, setSelectedTimerId] = useState<string>('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Stable per-attempt idempotency keys prevent double-click/retry stat inflation
  const pendingCompleteKeyRef = useRef<{ timerId: string; key: string } | null>(null);
  const pendingStopwatchKeyRef = useRef<string | null>(null);

  // Create form state (uses enrolled courses dropdown; preserves input on failure)
  const [showAddForm, setShowAddForm] = useState(false);
  const [createCourseId, setCreateCourseId] = useState('');
  const [createName, setCreateName] = useState('');
  const [createMinutes, setCreateMinutes] = useState(45);
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit timer inline modal/panel state
  const [editingTimer, setEditingTimer] = useState<StudyTimerApiResponse | null>(null);
  const [editName, setEditName] = useState('');
  const [editMinutes, setEditMinutes] = useState(45);
  const [editError, setEditError] = useState<string | null>(null);

  // Delete confirmation dialog state
  const [deleteTarget, setDeleteTarget] = useState<StudyTimerApiResponse | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Open Stopwatch persistent session state (backed by POST /api/v1/study/sessions)
  const [stopwatch, setStopwatch] = useState<PersistedStopwatchState>(() => readStopwatchState());

  // Keep local createCourseId synced to first enrolled course when available
  useEffect(() => {
    if (!createCourseId && enrolledCoursesWithProgress.length > 0) {
      setCreateCourseId(enrolledCoursesWithProgress[0]!.courseOfferingId);
    }
  }, [createCourseId, enrolledCoursesWithProgress]);

  // Refresh timers from backend when visiting page
  useEffect(() => {
    if (isApiConfigured && !studyTimersLoaded && !studyTimersLoading) {
      void refreshStudyTimers();
    }
  }, [studyTimersLoaded, studyTimersLoading, refreshStudyTimers]);

  // Auto-select running timer first, then paused, then first available timer
  const activeTimer = useMemo(() => {
    if (liveStudyTimers.length === 0) return null;
    if (selectedTimerId) {
      const explicit = liveStudyTimers.find((t) => t.id === selectedTimerId);
      if (explicit) return explicit;
    }
    return (
      liveStudyTimers.find((t) => t.status === 'running') ??
      liveStudyTimers.find((t) => t.status === 'paused') ??
      liveStudyTimers[0] ??
      null
    );
  }, [liveStudyTimers, selectedTimerId]);

  const anyCourseTimerRunning = useMemo(
    () => liveStudyTimers.some((t) => t.status === 'running'),
    [liveStudyTimers]
  );

  // Tick every second strictly to recompute display from persisted server timestamps
  useEffect(() => {
    if (!anyCourseTimerRunning && !stopwatch.running) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [anyCourseTimerRunning, stopwatch.running]);

  // Re-sync clock immediately when tab becomes visible after background sleep
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  useEffect(() => {
    writeStopwatchState(stopwatch);
  }, [stopwatch]);

  const stopwatchElapsedSeconds = useMemo(() => {
    let total = stopwatch.accumulatedSeconds;
    if (stopwatch.running && stopwatch.startedAtMs) {
      total += Math.max(0, Math.floor((nowMs - stopwatch.startedAtMs) / 1000));
    }
    return Math.min(12 * 3600, total);
  }, [stopwatch, nowMs]);

  const activeTimerDisplay = useMemo(() => {
    if (!activeTimer) return null;
    return computeLiveTimerDisplay(activeTimer, nowMs, studyTimersServerOffsetMs);
  }, [activeTimer, nowMs, studyTimersServerOffsetMs]);

  const displaySeconds =
    mode === 'stopwatch'
      ? stopwatchElapsedSeconds
      : activeTimerDisplay
        ? activeTimerDisplay.remainingSeconds
        : 0;

  const { hh, mm, ss } = formatFlipParts(displaySeconds);

  const upsertTimerInList = useCallback(
    (updated: StudyTimerApiResponse) => {
      const exists = liveStudyTimers.some((t) => t.id === updated.id);
      const next = exists
        ? liveStudyTimers.map((t) => (t.id === updated.id ? updated : t))
        : [...liveStudyTimers, updated];
      syncLiveStudyTimers(next);
    },
    [liveStudyTimers, syncLiveStudyTimers]
  );

  const switchMode = (nextMode: TimerMode) => {
    setActionError(null);
    setMode(nextMode);
    if (nextMode === 'stopwatch') {
      setSearchParams({ mode: 'stopwatch' }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  // --- Course Timer Mutations ---

  const handleCreateTimer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (actionBusy) return;
    setCreateError(null);
    setActionError(null);

    const validated = validateCreateTimerForm({
      courseOfferingId: createCourseId,
      name: createName,
      allocatedMinutes: createMinutes,
      currentTimerCount: liveStudyTimers.length,
      maxTimers: ACADHUB_CONFIG.maxAllocatedCourseTimers
    });
    if (!validated.ok) {
      setCreateError(validated.error);
      return;
    }

    setActionBusy('create');
    try {
      const created = await apiClient.createStudyTimer(validated.payload);
      upsertTimerInList(created);
      setSelectedTimerId(created.id);
      setCreateName('');
      setCreateMinutes(45);
      setShowAddForm(false);
      showToast(`Created ${created.courseCode} study timer (${created.allocatedMinutes} min)`);
    } catch (err) {
      setCreateError(formatApiErrorForUi(err).error);
    } finally {
      setActionBusy(null);
    }
  };

  const handleStartOrResume = async (timer: StudyTimerApiResponse) => {
    if (actionBusy) return;
    setActionError(null);
    const isResume = timer.status === 'paused';
    setActionBusy(isResume ? `resume:${timer.id}` : `start:${timer.id}`);
    try {
      const updated = isResume
        ? await apiClient.resumeStudyTimer(timer.id)
        : await apiClient.startStudyTimer(timer.id);
      upsertTimerInList(updated);
      setSelectedTimerId(updated.id);
      setNowMs(Date.now());
      pendingCompleteKeyRef.current = null;
      showToast(isResume ? `Resumed ${updated.courseCode} timer` : `Started ${updated.courseCode} timer`);
    } catch (err) {
      setActionError(formatApiErrorForUi(err).error);
    } finally {
      setActionBusy(null);
    }
  };

  const handlePauseTimer = async (timer: StudyTimerApiResponse) => {
    if (actionBusy) return;
    setActionError(null);
    setActionBusy(`pause:${timer.id}`);
    try {
      const updated = await apiClient.pauseStudyTimer(timer.id);
      upsertTimerInList(updated);
      showToast(`Paused ${updated.courseCode} timer`);
    } catch (err) {
      setActionError(formatApiErrorForUi(err).error);
    } finally {
      setActionBusy(null);
    }
  };

  const handleResetTimer = async (timer: StudyTimerApiResponse) => {
    if (actionBusy) return;
    setActionError(null);
    setActionBusy(`reset:${timer.id}`);
    try {
      const updated = await apiClient.resetStudyTimer(timer.id);
      upsertTimerInList(updated);
      pendingCompleteKeyRef.current = null;
      showToast(`Reset ${updated.courseCode} timer without logging a session`);
    } catch (err) {
      setActionError(formatApiErrorForUi(err).error);
    } finally {
      setActionBusy(null);
    }
  };

  const handleCompleteTimer = async (timer: StudyTimerApiResponse) => {
    if (actionBusy) return;
    setActionError(null);
    setActionBusy(`complete:${timer.id}`);

    // Reuse same idempotency key on retry for this timer completion
    if (
      !pendingCompleteKeyRef.current ||
      pendingCompleteKeyRef.current.timerId !== timer.id
    ) {
      pendingCompleteKeyRef.current = {
        timerId: timer.id,
        key: createStudyIdempotencyKey('timer')
      };
    }
    const idempotencyKey = pendingCompleteKeyRef.current.key;

    try {
      const res = await apiClient.completeStudyTimer(timer.id, idempotencyKey);
      pendingCompleteKeyRef.current = null;
      upsertTimerInList(res.timer);
      syncVerifiedStudyTier(res.tier.currentTier);
      void refreshStudyAnalytics();
      showToast(
        `Logged ${formatDurationReadable(res.session.durationSeconds)} for ${res.session.courseCode}`
      );
    } catch (err) {
      setActionError(formatApiErrorForUi(err).error);
    } finally {
      setActionBusy(null);
    }
  };

  const handleOpenEdit = (timer: StudyTimerApiResponse) => {
    setEditError(null);
    setEditingTimer(timer);
    setEditName(timer.name ?? '');
    setEditMinutes(timer.allocatedMinutes);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTimer || actionBusy) return;
    const mins = Number(editMinutes);
    if (!Number.isInteger(mins) || mins < MIN_STUDY_TIMER_MINUTES || mins > MAX_STUDY_TIMER_MINUTES) {
      setEditError(`Duration must be between ${MIN_STUDY_TIMER_MINUTES} and ${MAX_STUDY_TIMER_MINUTES} minutes.`);
      return;
    }

    setActionBusy(`edit:${editingTimer.id}`);
    setEditError(null);
    try {
      const updated = await apiClient.updateStudyTimer(editingTimer.id, {
        name: editName.trim() ? editName.trim() : null,
        allocatedMinutes: mins
      });
      upsertTimerInList(updated);
      setEditingTimer(null);
      showToast(`Updated ${updated.courseCode} timer`);
    } catch (err) {
      setEditError(formatApiErrorForUi(err).error);
    } finally {
      setActionBusy(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || actionBusy) return;
    setActionBusy(`delete:${deleteTarget.id}`);
    setDeleteError(null);
    try {
      await apiClient.deleteStudyTimer(deleteTarget.id);
      const remaining = liveStudyTimers.filter((t) => t.id !== deleteTarget.id);
      syncLiveStudyTimers(remaining);
      if (selectedTimerId === deleteTarget.id) {
        setSelectedTimerId(remaining[0]?.id ?? '');
      }
      setDeleteTarget(null);
      showToast(`Deleted ${deleteTarget.courseCode} timer`);
    } catch (err) {
      setDeleteError(formatApiErrorForUi(err).error);
    } finally {
      setActionBusy(null);
    }
  };

  // --- Open Stopwatch Controls ---

  const handleToggleStopwatch = () => {
    setActionError(null);
    const now = Date.now();
    if (stopwatch.running) {
      const delta = stopwatch.startedAtMs
        ? Math.max(0, Math.floor((now - stopwatch.startedAtMs) / 1000))
        : 0;
      setStopwatch((prev) => ({
        ...prev,
        running: false,
        accumulatedSeconds: Math.min(12 * 3600, prev.accumulatedSeconds + delta),
        startedAtMs: null
      }));
    } else {
      pendingStopwatchKeyRef.current = null;
      setStopwatch((prev) => ({
        ...prev,
        running: true,
        startedAtMs: now
      }));
      setNowMs(now);
    }
  };

  const handleResetStopwatch = () => {
    setActionError(null);
    pendingStopwatchKeyRef.current = null;
    setStopwatch((prev) => ({
      running: false,
      accumulatedSeconds: 0,
      startedAtMs: null,
      courseOfferingId: prev.courseOfferingId
    }));
  };

  const handleFinishStopwatch = async () => {
    if (actionBusy) return;
    setActionError(null);
    const totalSecs = stopwatchElapsedSeconds;
    if (totalSecs < 1) {
      showToast('Start the stopwatch first to record study time.');
      return;
    }

    const endMs = Date.now();
    const startMs = endMs - totalSecs * 1000;
    if (!pendingStopwatchKeyRef.current) {
      pendingStopwatchKeyRef.current = createStudyIdempotencyKey('stopwatch');
    }

    setActionBusy('stopwatch:finish');
    try {
      const res = await apiClient.createStudySession({
        mode: 'open_stopwatch',
        courseOfferingId: stopwatch.courseOfferingId || null,
        startedAt: new Date(startMs).toISOString(),
        endedAt: new Date(endMs).toISOString(),
        idempotencyKey: pendingStopwatchKeyRef.current
      });
      pendingStopwatchKeyRef.current = null;
      setStopwatch((prev) => ({
        running: false,
        accumulatedSeconds: 0,
        startedAtMs: null,
        courseOfferingId: prev.courseOfferingId
      }));
      syncVerifiedStudyTier(res.tier.currentTier);
      void refreshStudyAnalytics();
      showToast(
        `Logged ${formatDurationReadable(res.session.durationSeconds)} (${res.session.courseCode === 'OPEN' ? 'Open Stopwatch' : res.session.courseCode})`
      );
    } catch (err) {
      setActionError(formatApiErrorForUi(err).error);
    } finally {
      setActionBusy(null);
    }
  };

  const atTimerLimit = liveStudyTimers.length >= ACADHUB_CONFIG.maxAllocatedCourseTimers;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink tracking-tight">
            Study Timer
          </h1>
          <p className="text-sm text-slateWarm mt-1">
            Run up to {ACADHUB_CONFIG.maxAllocatedCourseTimers} persistent course timers synced across devices, or log an open study session anytime.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Study timer mode"
          className="inline-flex items-center gap-1 p-1 rounded-full bg-oat text-xs font-semibold"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'course'}
            onClick={() => switchMode('course')}
            className={`px-4 py-2 rounded-full cursor-pointer transition-colors ${
              mode === 'course' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
            }`}
          >
            Course Timers ({liveStudyTimers.length}/{ACADHUB_CONFIG.maxAllocatedCourseTimers})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'stopwatch'}
            onClick={() => switchMode('stopwatch')}
            className={`px-4 py-2 rounded-full cursor-pointer transition-colors ${
              mode === 'stopwatch' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
            }`}
          >
            Open Stopwatch
          </button>
        </div>
      </div>

      {studyTimersError ? (
        <div
          role="alert"
          className="p-4 rounded-xl bg-oatSoft border border-wine/25 text-xs text-ink flex items-center justify-between gap-3"
        >
          <span>{studyTimersError}</span>
          <button
            type="button"
            onClick={() => void refreshStudyTimers()}
            className="inline-flex items-center gap-1.5 font-semibold text-wine underline cursor-pointer shrink-0"
          >
            <RefreshCw size={12} aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="p-4 rounded-xl bg-oatSoft border border-wine/25 text-xs text-ink flex items-center justify-between gap-3"
        >
          <span>{actionError}</span>
          <button
            type="button"
            aria-label="Dismiss error message"
            onClick={() => setActionError(null)}
            className="text-stoneWarm hover:text-ink cursor-pointer shrink-0"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Flip-style Split-Tile Clock */}
      <section className="card-float p-6 sm:p-10 text-center space-y-6 bg-white">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-wineSoft text-wineSoftInk text-xs font-semibold">
            <TimerIcon size={14} aria-hidden="true" />
            {mode === 'stopwatch'
              ? 'Open Stopwatch · Persists until you log or reset'
              : activeTimer
                ? `${activeTimer.courseCode} · ${activeTimer.name ?? activeTimer.courseTitle} (${activeTimer.allocatedMinutes} min)`
                : 'Create or select a course timer below'}
          </div>
          {mode === 'course' && activeTimer ? (
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${getStatusBadge(activeTimer.status).className}`}
            >
              {getStatusBadge(activeTimer.status).label}
            </span>
          ) : null}
        </div>

        <div className="flex items-center justify-center gap-2.5 sm:gap-5" aria-live="off">
          {[
            { value: hh, label: 'Hours' },
            { value: mm, label: 'Minutes' },
            { value: ss, label: 'Seconds' }
          ].map((part, idx) => (
            <div key={part.label} className="flex items-center gap-2.5 sm:gap-5">
              <div className="flex flex-col items-center gap-2">
                <div className="flip-tile w-20 h-20 sm:w-32 sm:h-32 rounded-2xl flex items-center justify-center font-mono text-3xl sm:text-6xl font-bold text-white tracking-tight">
                  {part.value}
                </div>
                <span className="text-[11px] uppercase tracking-wider font-semibold text-stoneWarm">
                  {part.label}
                </span>
              </div>
              {idx < 2 ? (
                <span className="font-mono text-2xl sm:text-5xl font-bold text-wine -mt-6">:</span>
              ) : null}
            </div>
          ))}
        </div>

        {mode === 'course' && activeTimer && activeTimerDisplay ? (
          <p className="text-xs text-slateWarm">
            Elapsed: <strong className="text-ink font-mono">{formatDurationReadable(activeTimerDisplay.elapsedSeconds)}</strong>{' '}
            of {activeTimer.allocatedMinutes} min goal
            {activeTimerDisplay.remainingSeconds === 0 && activeTimer.status === 'running'
              ? ' · Goal reached — finish & log whenever you are ready.'
              : ''}
          </p>
        ) : null}

        {mode === 'stopwatch' ? (
          <div className="max-w-xs mx-auto text-left">
            <label
              htmlFor="stopwatch-course-select"
              className="block text-[11px] font-semibold text-slateWarm mb-1"
            >
              Tag session to a course (optional)
            </label>
            <select
              id="stopwatch-course-select"
              name="stopwatchCourse"
              value={stopwatch.courseOfferingId}
              disabled={actionBusy !== null}
              onChange={(e) =>
                setStopwatch((prev) => ({ ...prev, courseOfferingId: e.target.value }))
              }
              className="w-full px-3.5 py-2 rounded-xl bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
            >
              <option value="">General Study (Open Stopwatch)</option>
              {enrolledCoursesWithProgress.map((course) => (
                <option key={course.courseOfferingId} value={course.courseOfferingId}>
                  {course.courseCode} — {course.title}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {/* Clock Controls */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          {mode === 'course' ? (
            activeTimer ? (
              <>
                {activeTimer.status === 'running' ? (
                  <button
                    type="button"
                    disabled={actionBusy !== null}
                    onClick={() => void handlePauseTimer(activeTimer)}
                    className="px-7 py-3 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
                  >
                    <Pause size={16} aria-hidden="true" />
                    <span>{actionBusy === `pause:${activeTimer.id}` ? 'Pausing...' : 'Pause'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={actionBusy !== null}
                    onClick={() => void handleStartOrResume(activeTimer)}
                    className="px-7 py-3 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
                  >
                    <Play size={16} aria-hidden="true" />
                    <span>
                      {actionBusy?.startsWith('start:') || actionBusy?.startsWith('resume:')
                        ? 'Starting...'
                        : activeTimer.status === 'paused'
                          ? 'Resume'
                          : activeTimer.status === 'completed'
                            ? 'Start New Session'
                            : 'Start Focus'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={
                    actionBusy !== null ||
                    (activeTimer.status !== 'running' && activeTimer.status !== 'paused')
                  }
                  onClick={() => void handleCompleteTimer(activeTimer)}
                  className="px-6 py-3 rounded-full bg-wineSoft hover:bg-wineSoft/80 text-wineSoftInk text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  <span>
                    {actionBusy === `complete:${activeTimer.id}`
                      ? 'Logging session...'
                      : 'Finish & Log Session'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={actionBusy !== null || activeTimer.status === 'idle'}
                  onClick={() => void handleResetTimer(activeTimer)}
                  className="px-5 py-3 rounded-full bg-oat hover:bg-divider text-ink text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  <span>{actionBusy === `reset:${activeTimer.id}` ? 'Resetting...' : 'Reset'}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowAddForm(true)}
                className="px-6 py-3 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus size={16} aria-hidden="true" />
                <span>Create Your First Course Timer</span>
              </button>
            )
          ) : (
            <>
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={handleToggleStopwatch}
                className="px-7 py-3 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
              >
                {stopwatch.running ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                <span>
                  {stopwatch.running
                    ? 'Pause'
                    : stopwatchElapsedSeconds > 0
                      ? 'Resume'
                      : 'Start Stopwatch'}
                </span>
              </button>

              <button
                type="button"
                disabled={actionBusy !== null || stopwatchElapsedSeconds < 1}
                onClick={() => void handleFinishStopwatch()}
                className="px-6 py-3 rounded-full bg-wineSoft hover:bg-wineSoft/80 text-wineSoftInk text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>
                  {actionBusy === 'stopwatch:finish' ? 'Logging session...' : 'Finish & Log Session'}
                </span>
              </button>

              <button
                type="button"
                disabled={actionBusy !== null || (stopwatchElapsedSeconds === 0 && !stopwatch.running)}
                onClick={handleResetStopwatch}
                className="px-5 py-3 rounded-full bg-oat hover:bg-divider text-ink text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>Reset</span>
              </button>
            </>
          )}
        </div>
      </section>

      {/* Allocated Course Timers Grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-ink">
              Allocated Course Timers ({liveStudyTimers.length}/{ACADHUB_CONFIG.maxAllocatedCourseTimers})
            </h2>
            <p className="text-xs text-slateWarm mt-0.5">
              Select a timer card to control it above. Completed sessions update your Study Analytics and Study Tier automatically.
            </p>
          </div>
          {!atTimerLimit ? (
            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setShowAddForm((v) => !v);
              }}
              className="px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} aria-hidden="true" />
              <span>{showAddForm ? 'Close Form' : 'Add Course Timer'}</span>
            </button>
          ) : (
            <span className="px-3.5 py-1.5 rounded-full bg-oat text-xs font-semibold text-slateWarm">
              Maximum 5 of 5 timers allocated
            </span>
          )}
        </div>

        {showAddForm ? (
          enrolledCoursesWithProgress.length === 0 && !coursesLoading ? (
            <div className="card-float p-6 text-center space-y-2.5">
              <p className="text-sm font-bold text-ink">Enroll in a course first</p>
              <p className="text-xs text-slateWarm max-w-md mx-auto">
                Course timers are linked to your enrolled courses so your study hours roll up accurately by course.
              </p>
              <Link
                to="/app/courses"
                className="inline-flex px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
              >
                Manage Courses
              </Link>
            </div>
          ) : (
            <form onSubmit={(e) => void handleCreateTimer(e)} className="card-float p-5 space-y-4">
              {createError ? (
                <div role="alert" className="p-3 rounded-xl bg-oatSoft border border-wine/25 text-xs text-ink">
                  {createError}
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <div className="sm:col-span-2">
                  <label htmlFor="timer-course-select" className="block text-xs font-semibold text-ink mb-1">
                    Enrolled Course
                  </label>
                  <select
                    id="timer-course-select"
                    name="courseOfferingId"
                    required
                    value={createCourseId}
                    onChange={(e) => setCreateCourseId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
                  >
                    {enrolledCoursesWithProgress.map((course) => (
                      <option key={course.courseOfferingId} value={course.courseOfferingId}>
                        {course.courseCode} — {course.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="timer-label-input" className="block text-xs font-semibold text-ink mb-1">
                    Label (optional)
                  </label>
                  <input
                    id="timer-label-input"
                    name="timerName"
                    type="text"
                    maxLength={80}
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    placeholder="e.g. Past Questions"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
                  />
                </div>

                <div>
                  <label htmlFor="timer-minutes-input" className="block text-xs font-semibold text-ink mb-1">
                    Duration ({MIN_STUDY_TIMER_MINUTES}–{MAX_STUDY_TIMER_MINUTES} min)
                  </label>
                  <input
                    id="timer-minutes-input"
                    name="allocatedMinutes"
                    type="number"
                    min={MIN_STUDY_TIMER_MINUTES}
                    max={MAX_STUDY_TIMER_MINUTES}
                    required
                    value={createMinutes}
                    onChange={(e) => setCreateMinutes(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={actionBusy === 'create'}
                  onClick={() => setShowAddForm(false)}
                  className="px-4 py-2 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionBusy !== null || atTimerLimit}
                  className="px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {actionBusy === 'create' ? 'Saving...' : 'Save Timer'}
                </button>
              </div>
            </form>
          )
        ) : null}

        {studyTimersLoading && !studyTimersLoaded ? (
          <div role="status" aria-live="polite" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            <span className="sr-only">Loading your study timers...</span>
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="h-40 rounded-2xl bg-white border border-divider/60 animate-pulse motion-reduce:animate-none" />
            ))}
          </div>
        ) : liveStudyTimers.length === 0 ? (
          <div className="card-float p-8 text-center space-y-3">
            <div className="w-10 h-10 mx-auto rounded-full bg-wineSoft text-wine flex items-center justify-center">
              <Clock size={18} aria-hidden="true" />
            </div>
            <p className="font-serif text-xl font-semibold text-ink">No course timers created yet</p>
            <p className="text-xs text-slateWarm max-w-md mx-auto">
              Create up to {ACADHUB_CONFIG.maxAllocatedCourseTimers} course timers linked to your enrolled courses, or use Open Stopwatch above to start tracking immediately.
            </p>
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
            >
              <Plus size={14} aria-hidden="true" />
              <span>Add Your First Course Timer</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {liveStudyTimers.map((timer) => {
              const live = computeLiveTimerDisplay(timer, nowMs, studyTimersServerOffsetMs);
              const badge = getStatusBadge(timer.status);
              const isSelected = mode === 'course' && activeTimer?.id === timer.id;
              return (
                <div
                  key={timer.id}
                  className={`p-5 rounded-2xl transition-all flex flex-col justify-between gap-4 ${
                    isSelected
                      ? 'bg-wineSoft/70 ring-1 ring-wine/40 shadow-[0_12px_28px_-14px_rgba(142,45,62,0.28)]'
                      : 'card-float'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setMode('course');
                      setSelectedTimerId(timer.id);
                      setSearchParams({}, { replace: true });
                    }}
                    className="text-left w-full cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold uppercase tracking-wider text-wine">
                        {timer.courseCode}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                    <h3 className="font-serif text-lg font-semibold text-ink mt-1.5 leading-snug">
                      {timer.name ?? timer.courseTitle}
                    </h3>
                    {timer.name ? (
                      <p className="text-[11px] text-stoneWarm mt-0.5 truncate">{timer.courseTitle}</p>
                    ) : null}
                    <p className="text-xs text-slateWarm mt-2">
                      {formatDurationReadable(live.elapsedSeconds)} elapsed · {timer.allocatedMinutes} min goal ({live.progressPercent}%)
                    </p>
                    <div className="w-full h-2 rounded-full bg-oat mt-3 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-wine transition-all"
                        style={{ width: `${live.progressPercent}%` }}
                      />
                    </div>
                  </button>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-divider/60">
                    <span className="font-mono text-xs font-semibold text-ink">
                      {formatFlipParts(live.remainingSeconds).hh}:{formatFlipParts(live.remainingSeconds).mm}:
                      {formatFlipParts(live.remainingSeconds).ss} left
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={timer.status === 'running' || actionBusy !== null}
                        onClick={() => handleOpenEdit(timer)}
                        aria-label={`Edit ${timer.courseCode} timer`}
                        title={
                          timer.status === 'running'
                            ? 'Pause timer before editing'
                            : 'Edit timer'
                        }
                        className="p-2 rounded-full bg-body hover:bg-oat text-slateWarm hover:text-ink cursor-pointer disabled:opacity-40"
                      >
                        <Pencil size={13} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy !== null}
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(timer);
                        }}
                        aria-label={`Delete ${timer.courseCode} timer`}
                        title="Delete timer"
                        className="p-2 rounded-full bg-body hover:bg-wineSoft text-slateWarm hover:text-wine cursor-pointer disabled:opacity-40"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Edit Timer Modal */}
      {editingTimer ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-timer-dialog-title"
          className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4"
        >
          <div className="card-float max-w-md w-full p-6 space-y-4 bg-white">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-xs font-bold text-wine">{editingTimer.courseCode}</p>
                <h3 id="edit-timer-dialog-title" className="font-serif text-xl font-semibold text-ink">
                  Edit Study Timer
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close edit timer dialog"
                onClick={() => setEditingTimer(null)}
                className="text-stoneWarm hover:text-ink cursor-pointer"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            {editError ? (
              <div role="alert" className="p-3 rounded-xl bg-oatSoft border border-wine/25 text-xs text-ink">
                {editError}
              </div>
            ) : null}

            <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-4">
              <div>
                <label htmlFor="edit-timer-name" className="block text-xs font-semibold text-ink mb-1">
                  Label (optional)
                </label>
                <input
                  id="edit-timer-name"
                  name="editTimerName"
                  type="text"
                  maxLength={80}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder={editingTimer.courseTitle}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
                />
              </div>

              <div>
                <label htmlFor="edit-timer-minutes" className="block text-xs font-semibold text-ink mb-1">
                  Duration ({MIN_STUDY_TIMER_MINUTES}–{MAX_STUDY_TIMER_MINUTES} minutes)
                </label>
                <input
                  id="edit-timer-minutes"
                  name="editTimerMinutes"
                  type="number"
                  min={MIN_STUDY_TIMER_MINUTES}
                  max={MAX_STUDY_TIMER_MINUTES}
                  required
                  value={editMinutes}
                  onChange={(e) => setEditMinutes(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={actionBusy !== null}
                  onClick={() => setEditingTimer(null)}
                  className="px-4 py-2 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionBusy !== null}
                  className="px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {actionBusy === `edit:${editingTimer.id}` ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Delete Timer Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete ${deleteTarget.courseCode} timer?` : 'Delete timer?'}
        description="Deleting this timer frees one of your 5 timer slots. Any completed study sessions already recorded will remain in your Study Analytics history."
        confirmLabel="Delete Timer"
        cancelLabel="Keep Timer"
        submitting={Boolean(deleteTarget && actionBusy === `delete:${deleteTarget.id}`)}
        error={deleteError}
        onCancel={() => {
          setDeleteError(null);
          setDeleteTarget(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}

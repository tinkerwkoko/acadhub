import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  Ban,
  CalendarClock,
  CheckCircle2,
  Clock,
  Layers,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Timer as TimerIcon,
  Trash2,
  X
} from 'lucide-react';
import { ACADHUB_CONFIG } from '@acadhub/shared';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { StudyTimerSkeleton } from '../../components/Skeletons';
import { useSession } from '../../context/SessionContext';
import {
  apiClient,
  isApiConfigured,
  type StudyTimerApiResponse,
  type StudyTimerModeApi,
  type StudyTimerStatusApi
} from '../../lib/apiClient';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import {
  CLOCK_HOURS_12,
  CLOCK_MINUTES_STEP,
  CLOCK_PERIODS,
  calculateScheduledBlockDuration,
  computeLiveTimerDisplay,
  createStudyIdempotencyKey,
  format12HourClock,
  formatDurationReadable,
  formatFlipParts,
  formatMinutesReadable,
  parse12HourClock,
  validateScheduledStudyBlockForm,
  type ClockPeriod
} from './studyController';

type WorkspaceViewMode = 'scheduled' | 'stopwatch';

const STOPWATCH_SESSION_STORAGE_KEY = 'acadhub_open_stopwatch_v1';

interface PersistedStopwatchState {
  running: boolean;
  accumulatedSeconds: number;
  startedAtMs: number | null;
  courseOfferingId: string;
}

interface TimeSelectorValue {
  hour: number;
  minute: string;
  period: ClockPeriod;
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
      return { label: 'In Progress', className: 'bg-wine text-white' };
    case 'paused':
      return { label: 'Paused · Resumable', className: 'bg-wineSoft text-wineSoftInk' };
    case 'completed':
      return { label: 'Completed', className: 'bg-oat text-ink' };
    case 'abandoned':
      return { label: 'Cancelled', className: 'bg-body text-stoneWarm border border-divider/60' };
    default:
      return { label: 'Scheduled', className: 'bg-body text-slateWarm' };
  }
}

function selectorToString(val: TimeSelectorValue): string {
  return format12HourClock(val.hour, Number.parseInt(val.minute, 10) || 0, val.period);
}

function stringToSelector(raw: string | null | undefined, fallback: TimeSelectorValue): TimeSelectorValue {
  if (!raw) return fallback;
  const parsed = parse12HourClock(raw);
  if (!parsed) return fallback;
  const minStr = String(parsed.minute).padStart(2, '0');
  return {
    hour: parsed.hour12,
    minute: CLOCK_MINUTES_STEP.includes(minStr as (typeof CLOCK_MINUTES_STEP)[number]) ? minStr : '00',
    period: parsed.period
  };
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
  const initialView: WorkspaceViewMode =
    searchParams.get('mode') === 'stopwatch' ? 'stopwatch' : 'scheduled';

  const [viewMode, setViewMode] = useState<WorkspaceViewMode>(initialView);
  const [selectedTimerId, setSelectedTimerId] = useState<string>('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Lightweight inline action state — NEVER triggers a full-page skeleton on pause/resume
  const [syncingTimerId, setSyncingTimerId] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Stable per-attempt idempotency keys prevent duplicate study duration on double-clicks/retries
  const pendingSegmentKeyRef = useRef<{ timerId: string; key: string } | null>(null);
  const pendingStopwatchKeyRef = useRef<string | null>(null);

  // Create Scheduled Study Block form state (default: 10:00 AM -> 12:00 PM = 2 hrs, Countdown)
  const [showAddForm, setShowAddForm] = useState(false);
  const [createCourseId, setCreateCourseId] = useState('');
  const [createName, setCreateName] = useState('');
  const [createStart, setCreateStart] = useState<TimeSelectorValue>({
    hour: 10,
    minute: '00',
    period: 'AM'
  });
  const [createEnd, setCreateEnd] = useState<TimeSelectorValue>({
    hour: 12,
    minute: '00',
    period: 'PM'
  });
  const [createTimerMode, setCreateTimerMode] = useState<StudyTimerModeApi>('countdown');
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit study block modal state
  const [editingTimer, setEditingTimer] = useState<StudyTimerApiResponse | null>(null);
  const [editName, setEditName] = useState('');
  const [editStart, setEditStart] = useState<TimeSelectorValue>({
    hour: 10,
    minute: '00',
    period: 'AM'
  });
  const [editEnd, setEditEnd] = useState<TimeSelectorValue>({
    hour: 12,
    minute: '00',
    period: 'PM'
  });
  const [editTimerMode, setEditTimerMode] = useState<StudyTimerModeApi>('countdown');
  const [editError, setEditError] = useState<string | null>(null);

  // Confirmation dialogs
  const [deleteTarget, setDeleteTarget] = useState<StudyTimerApiResponse | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [abandonTarget, setAbandonTarget] = useState<StudyTimerApiResponse | null>(null);

  // Optional unscheduled Open Stopwatch state
  const [stopwatch, setStopwatch] = useState<PersistedStopwatchState>(() => readStopwatchState());

  useEffect(() => {
    if (!createCourseId && enrolledCoursesWithProgress.length > 0) {
      setCreateCourseId(enrolledCoursesWithProgress[0]!.courseOfferingId);
    }
  }, [createCourseId, enrolledCoursesWithProgress]);

  useEffect(() => {
    if (isApiConfigured && !studyTimersLoaded && !studyTimersLoading) {
      void refreshStudyTimers();
    }
  }, [studyTimersLoaded, studyTimersLoading, refreshStudyTimers]);

  const activeTimer = useMemo(() => {
    if (liveStudyTimers.length === 0) return null;
    if (selectedTimerId) {
      const explicit = liveStudyTimers.find((t) => t.id === selectedTimerId);
      if (explicit) return explicit;
    }
    return (
      liveStudyTimers.find((t) => t.status === 'running') ??
      liveStudyTimers.find((t) => t.status === 'paused') ??
      liveStudyTimers.find((t) => t.status === 'idle') ??
      liveStudyTimers[0] ??
      null
    );
  }, [liveStudyTimers, selectedTimerId]);

  const anyCourseTimerRunning = useMemo(
    () => liveStudyTimers.some((t) => t.status === 'running'),
    [liveStudyTimers]
  );

  useEffect(() => {
    if (!anyCourseTimerRunning && !stopwatch.running) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [anyCourseTimerRunning, stopwatch.running]);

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

  const createDurationPreview = useMemo(
    () =>
      calculateScheduledBlockDuration(
        selectorToString(createStart),
        selectorToString(createEnd)
      ),
    [createStart, createEnd]
  );

  const editDurationPreview = useMemo(
    () =>
      calculateScheduledBlockDuration(selectorToString(editStart), selectorToString(editEnd)),
    [editStart, editEnd]
  );

  // Countdown is the default for scheduled study blocks; stopwatch mode counts up
  const displaySeconds = useMemo(() => {
    if (viewMode === 'stopwatch') {
      return stopwatchElapsedSeconds;
    }
    if (!activeTimer || !activeTimerDisplay) {
      return createDurationPreview.ok ? createDurationPreview.allocatedMinutes * 60 : 7200;
    }
    return activeTimer.timerMode === 'stopwatch'
      ? activeTimerDisplay.elapsedSeconds
      : activeTimerDisplay.remainingSeconds;
  }, [viewMode, stopwatchElapsedSeconds, activeTimer, activeTimerDisplay, createDurationPreview]);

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

  const switchViewMode = (nextMode: WorkspaceViewMode) => {
    setActionError(null);
    setViewMode(nextMode);
    if (nextMode === 'stopwatch') {
      setSearchParams({ mode: 'stopwatch' }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  // --- Scheduled Study Block Mutations ---

  const handleCreateBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (actionBusy) return;
    setCreateError(null);
    setActionError(null);

    const validated = validateScheduledStudyBlockForm({
      courseOfferingId: createCourseId,
      name: createName,
      scheduledStartTime: selectorToString(createStart),
      scheduledEndTime: selectorToString(createEnd),
      timerMode: createTimerMode,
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
      setShowAddForm(false);
      showToast(
        `Scheduled ${created.courseCode} (${created.scheduledStartTime} – ${created.scheduledEndTime} · ${formatMinutesReadable(created.allocatedMinutes)})`
      );
    } catch (err) {
      setCreateError(formatApiErrorForUi(err).error);
    } finally {
      setActionBusy(null);
    }
  };

  /**
   * Lightweight, immediate optimistic Start / Resume — updates clock instantly
   * without full-page loading states and reconciles cleanly with server state.
   */
  const handleStartOrResume = async (timer: StudyTimerApiResponse) => {
    if (syncingTimerId || actionBusy) return;
    setActionError(null);
    const isResume = timer.status === 'paused';
    const snapshot = liveStudyTimers;
    const optimisticNow = new Date(Date.now() + studyTimersServerOffsetMs).toISOString();

    // Optimistic transition for zero-latency play feel
    const optimisticTimer: StudyTimerApiResponse = {
      ...timer,
      status: 'running',
      startedAt: optimisticNow,
      pausedAt: null,
      loggedSeconds: isResume ? timer.loggedSeconds : 0,
      accumulatedSeconds: isResume ? timer.accumulatedSeconds : 0,
      completedAt: isResume ? timer.completedAt : null,
      abandonedAt: null
    };
    upsertTimerInList(optimisticTimer);
    setSelectedTimerId(timer.id);
    setNowMs(Date.now());
    setSyncingTimerId(timer.id);

    try {
      const updated = isResume
        ? await apiClient.resumeStudyTimer(timer.id)
        : await apiClient.startStudyTimer(timer.id);
      upsertTimerInList(updated);
      setNowMs(Date.now());
      pendingSegmentKeyRef.current = null;
    } catch (err) {
      syncLiveStudyTimers(snapshot);
      setActionError(formatApiErrorForUi(err).error);
    } finally {
      setSyncingTimerId(null);
    }
  };

  /**
   * Lightweight, immediate optimistic Pause — freezes countdown immediately
   * preserving exact remaining time and syncs accumulated seconds to backend.
   */
  const handlePauseTimer = async (timer: StudyTimerApiResponse) => {
    if (syncingTimerId || actionBusy) return;
    setActionError(null);
    const snapshot = liveStudyTimers;
    const live = computeLiveTimerDisplay(timer, Date.now(), studyTimersServerOffsetMs);

    const optimisticPaused: StudyTimerApiResponse = {
      ...timer,
      status: 'paused',
      accumulatedSeconds: live.unloggedElapsedSeconds,
      unloggedElapsedSeconds: live.unloggedElapsedSeconds,
      elapsedSeconds: live.elapsedSeconds,
      remainingSeconds: live.remainingSeconds,
      startedAt: null,
      pausedAt: new Date().toISOString()
    };
    upsertTimerInList(optimisticPaused);
    setSyncingTimerId(timer.id);

    try {
      const updated = await apiClient.pauseStudyTimer(timer.id);
      upsertTimerInList(updated);
    } catch (err) {
      syncLiveStudyTimers(snapshot);
      setActionError(formatApiErrorForUi(err).error);
    } finally {
      setSyncingTimerId(null);
    }
  };

  /**
   * Logs the current completed study segment while KEEPING the parent study block
   * paused and resumable with its remaining allocated time intact.
   */
  const handleLogSegment = async (timer: StudyTimerApiResponse) => {
    if (actionBusy || syncingTimerId) return;
    setActionError(null);
    setActionBusy(`segment:${timer.id}`);

    if (
      !pendingSegmentKeyRef.current ||
      pendingSegmentKeyRef.current.timerId !== timer.id
    ) {
      pendingSegmentKeyRef.current = {
        timerId: timer.id,
        key: createStudyIdempotencyKey('segment')
      };
    }
    const idempotencyKey = pendingSegmentKeyRef.current.key;

    try {
      const res = await apiClient.logStudyTimerSegment(timer.id, idempotencyKey);
      pendingSegmentKeyRef.current = null;
      upsertTimerInList(res.timer);
      syncVerifiedStudyTier(res.tier.currentTier);
      void refreshStudyAnalytics();

      if (res.blockCompleted) {
        showToast(
          `Logged ${formatDurationReadable(res.session.durationSeconds)} — full ${res.timer.courseCode} study block completed!`
        );
      } else {
        showToast(
          `Logged ${formatDurationReadable(res.session.durationSeconds)} for ${res.session.courseCode} · ${formatDurationReadable(res.timer.remainingSeconds)} remaining`
        );
      }
    } catch (err) {
      setActionError(formatApiErrorForUi(err).error);
    } finally {
      setActionBusy(null);
    }
  };

  /** Explicitly closes/completes the parent study block (recording any unlogged active time first). */
  const handleFinishBlock = async (timer: StudyTimerApiResponse) => {
    if (actionBusy || syncingTimerId) return;
    setActionError(null);
    setActionBusy(`complete:${timer.id}`);

    if (
      !pendingSegmentKeyRef.current ||
      pendingSegmentKeyRef.current.timerId !== timer.id
    ) {
      pendingSegmentKeyRef.current = {
        timerId: timer.id,
        key: createStudyIdempotencyKey('timer')
      };
    }

    try {
      const res = await apiClient.completeStudyTimer(timer.id, pendingSegmentKeyRef.current.key);
      pendingSegmentKeyRef.current = null;
      upsertTimerInList(res.timer);
      syncVerifiedStudyTier(res.tier.currentTier);
      void refreshStudyAnalytics();
      showToast(
        res.session
          ? `Completed ${res.timer.courseCode} study block (+${formatDurationReadable(res.session.durationSeconds)} logged)`
          : `Marked ${res.timer.courseCode} study block completed (${formatDurationReadable(res.timer.loggedSeconds)} total logged)`
      );
    } catch (err) {
      setActionError(formatApiErrorForUi(err).error);
    } finally {
      setActionBusy(null);
    }
  };

  const handleConfirmAbandon = async () => {
    if (!abandonTarget || actionBusy) return;
    setActionBusy(`abandon:${abandonTarget.id}`);
    setActionError(null);
    try {
      const updated = await apiClient.abandonStudyTimer(abandonTarget.id);
      upsertTimerInList(updated);
      pendingSegmentKeyRef.current = null;
      setAbandonTarget(null);
      showToast(
        `Cancelled ${updated.courseCode} study block. Unlogged time was discarded; previously logged segments remain saved.`
      );
    } catch (err) {
      setActionError(formatApiErrorForUi(err).error);
    } finally {
      setActionBusy(null);
    }
  };

  const handleResetTimer = async (timer: StudyTimerApiResponse) => {
    if (actionBusy || syncingTimerId) return;
    setActionError(null);
    setActionBusy(`reset:${timer.id}`);
    try {
      const updated = await apiClient.resetStudyTimer(timer.id);
      upsertTimerInList(updated);
      pendingSegmentKeyRef.current = null;
      showToast(`Reset ${updated.courseCode} study block back to ${formatMinutesReadable(updated.allocatedMinutes)}`);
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
    setEditStart(stringToSelector(timer.scheduledStartTime, { hour: 10, minute: '00', period: 'AM' }));
    setEditEnd(stringToSelector(timer.scheduledEndTime, { hour: 12, minute: '00', period: 'PM' }));
    setEditTimerMode(timer.timerMode ?? 'countdown');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTimer || actionBusy) return;
    const calc = calculateScheduledBlockDuration(
      selectorToString(editStart),
      selectorToString(editEnd)
    );
    if (!calc.ok) {
      setEditError(calc.error);
      return;
    }

    setActionBusy(`edit:${editingTimer.id}`);
    setEditError(null);
    try {
      const updated = await apiClient.updateStudyTimer(editingTimer.id, {
        name: editName.trim() ? editName.trim() : null,
        scheduledStartTime: calc.normalizedStart,
        scheduledEndTime: calc.normalizedEnd,
        timerMode: editTimerMode,
        allocatedMinutes: calc.allocatedMinutes
      });
      upsertTimerInList(updated);
      setEditingTimer(null);
      showToast(
        `Updated ${updated.courseCode} block (${calc.normalizedStart} – ${calc.normalizedEnd})`
      );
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
      showToast(`Deleted ${deleteTarget.courseCode} study block`);
    } catch (err) {
      setDeleteError(formatApiErrorForUi(err).error);
    } finally {
      setActionBusy(null);
    }
  };

  // --- Optional Open Stopwatch Controls ---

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
  const activeHasUnlogged = Boolean(
    activeTimerDisplay && activeTimerDisplay.unloggedElapsedSeconds >= 1
  );
  const activeHasLogged = Boolean(activeTimerDisplay && activeTimerDisplay.loggedSeconds >= 1);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink tracking-tight">
            Study Timer
          </h1>
          <p className="text-sm text-slateWarm mt-1">
            Schedule focused study blocks with start and end times (12-hour AM/PM), pause anytime, log segments, and continue right where you left off.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Study timer workspace mode"
          className="inline-flex items-center gap-1 p-1 rounded-full bg-oat text-xs font-semibold"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'scheduled'}
            onClick={() => switchViewMode('scheduled')}
            className={`px-4 py-2 rounded-full cursor-pointer transition-colors ${
              viewMode === 'scheduled' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
            }`}
          >
            Study Blocks ({liveStudyTimers.length}/{ACADHUB_CONFIG.maxAllocatedCourseTimers})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'stopwatch'}
            onClick={() => switchViewMode('stopwatch')}
            className={`px-4 py-2 rounded-full cursor-pointer transition-colors ${
              viewMode === 'stopwatch' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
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
            {viewMode === 'stopwatch' ? (
              <>
                <TimerIcon size={14} aria-hidden="true" />
                <span>Open Stopwatch · Optional count-up mode</span>
              </>
            ) : activeTimer ? (
              <>
                <CalendarClock size={14} aria-hidden="true" />
                <span>
                  {activeTimer.courseCode} · {activeTimer.name ?? activeTimer.courseTitle}
                  {activeTimer.scheduledStartTime && activeTimer.scheduledEndTime
                    ? ` · ${activeTimer.scheduledStartTime} – ${activeTimer.scheduledEndTime}`
                    : ''}
                  {' · '}
                  {formatMinutesReadable(activeTimer.allocatedMinutes)} (
                  {activeTimer.timerMode === 'stopwatch' ? 'Count Up' : 'Countdown'})
                </span>
              </>
            ) : (
              <>
                <CalendarClock size={14} aria-hidden="true" />
                <span>Schedule a study block below to begin your countdown</span>
              </>
            )}
          </div>
          {viewMode === 'scheduled' && activeTimer ? (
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

        {/* Study Block Progress & Continuity Summary */}
        {viewMode === 'scheduled' && activeTimer && activeTimerDisplay ? (
          <div className="max-w-xl mx-auto space-y-2.5">
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slateWarm">
              <span>
                Allocated:{' '}
                <strong className="text-ink font-mono">
                  {formatMinutesReadable(activeTimer.allocatedMinutes)}
                </strong>
              </span>
              <span>
                Logged:{' '}
                <strong className="text-wine font-mono">
                  {formatDurationReadable(activeTimerDisplay.loggedSeconds)}
                </strong>
              </span>
              {activeTimerDisplay.unloggedElapsedSeconds > 0 ? (
                <span>
                  Current segment:{' '}
                  <strong className="text-ink font-mono">
                    {formatDurationReadable(activeTimerDisplay.unloggedElapsedSeconds)}
                  </strong>
                </span>
              ) : null}
              <span>
                Remaining:{' '}
                <strong className="text-ink font-mono">
                  {formatDurationReadable(activeTimerDisplay.remainingSeconds)}
                </strong>
              </span>
              {activeTimer.completedSegmentsCount > 0 ? (
                <span className="inline-flex items-center gap-1 text-wine font-semibold">
                  <Layers size={12} aria-hidden="true" />
                  <span>
                    {activeTimer.completedSegmentsCount}{' '}
                    {activeTimer.completedSegmentsCount === 1 ? 'segment' : 'segments'} logged
                  </span>
                </span>
              ) : null}
            </div>
            <div className="w-full h-2 rounded-full bg-oat overflow-hidden">
              <div
                className="h-full rounded-full bg-wine transition-all duration-300 motion-reduce:transition-none"
                style={{ width: `${activeTimerDisplay.progressPercent}%` }}
              />
            </div>
          </div>
        ) : null}

        {viewMode === 'stopwatch' ? (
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
          {viewMode === 'scheduled' ? (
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
                    <span>Pause</span>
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
                      {activeTimer.status === 'paused'
                        ? activeHasLogged && !activeHasUnlogged
                          ? 'Continue Studying'
                          : 'Resume Study Block'
                        : activeTimer.status === 'completed' || activeTimer.status === 'abandoned'
                          ? 'Start Fresh Block'
                          : 'Start Study Block'}
                    </span>
                  </button>
                )}

                {/* Log current segment WITHOUT closing the parent study block */}
                <button
                  type="button"
                  disabled={
                    actionBusy !== null ||
                    syncingTimerId !== null ||
                    !activeHasUnlogged ||
                    (activeTimer.status !== 'running' && activeTimer.status !== 'paused')
                  }
                  onClick={() => void handleLogSegment(activeTimer)}
                  className="px-5 py-3 rounded-full bg-wineSoft hover:bg-wineSoft/80 text-wineSoftInk text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Save size={15} aria-hidden="true" />
                  <span>
                    {actionBusy === `segment:${activeTimer.id}`
                      ? 'Logging segment...'
                      : 'Log Study Segment'}
                  </span>
                </button>

                {/* Explicitly complete the study block */}
                {activeTimer.status === 'running' || activeTimer.status === 'paused' ? (
                  <button
                    type="button"
                    disabled={
                      actionBusy !== null ||
                      syncingTimerId !== null ||
                      (!activeHasUnlogged && !activeHasLogged)
                    }
                    onClick={() => void handleFinishBlock(activeTimer)}
                    className="px-5 py-3 rounded-full bg-oat hover:bg-divider text-ink text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 size={15} aria-hidden="true" />
                    <span>
                      {actionBusy === `complete:${activeTimer.id}`
                        ? 'Completing...'
                        : 'Complete Block'}
                    </span>
                  </button>
                ) : null}

                {/* Cancel/Abandon or Reset */}
                {activeTimer.status === 'running' || activeTimer.status === 'paused' ? (
                  <button
                    type="button"
                    disabled={actionBusy !== null || syncingTimerId !== null}
                    onClick={() => setAbandonTarget(activeTimer)}
                    className="px-4 py-3 rounded-full bg-body border border-divider hover:bg-oatSoft text-slateWarm text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Ban size={14} aria-hidden="true" />
                    <span>Cancel Block</span>
                  </button>
                ) : activeTimer.status !== 'idle' ? (
                  <button
                    type="button"
                    disabled={actionBusy !== null}
                    onClick={() => void handleResetTimer(activeTimer)}
                    className="px-4 py-3 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>Reset to Full Duration</span>
                  </button>
                ) : null}
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowAddForm(true)}
                className="px-6 py-3 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus size={16} aria-hidden="true" />
                <span>Schedule Your First Study Block</span>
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
                {stopwatch.running ? (
                  <Pause size={16} aria-hidden="true" />
                ) : (
                  <Play size={16} aria-hidden="true" />
                )}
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
                  {actionBusy === 'stopwatch:finish' ? 'Logging session...' : 'Log Session'}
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

      {/* Scheduled Study Blocks Grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-ink">
              Scheduled Study Blocks ({liveStudyTimers.length}/{ACADHUB_CONFIG.maxAllocatedCourseTimers})
            </h2>
            <p className="text-xs text-slateWarm mt-0.5">
              Allocate a course and time period (12-hour AM/PM). Log segments as you study and continue the same block until your target is done.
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
              <span>{showAddForm ? 'Close Form' : 'Schedule Study Block'}</span>
            </button>
          ) : (
            <span className="px-3.5 py-1.5 rounded-full bg-oat text-xs font-semibold text-slateWarm">
              Maximum 5 of 5 study blocks allocated
            </span>
          )}
        </div>

        {showAddForm ? (
          enrolledCoursesWithProgress.length === 0 && !coursesLoading ? (
            <div className="card-float p-6 text-center space-y-2.5">
              <p className="text-sm font-bold text-ink">Enroll in a course first</p>
              <p className="text-xs text-slateWarm max-w-md mx-auto">
                Scheduled study blocks link directly to your enrolled courses so your study hours roll up accurately in Analytics.
              </p>
              <Link
                to="/app/courses"
                className="inline-flex px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
              >
                Manage Courses
              </Link>
            </div>
          ) : (
            <form onSubmit={(e) => void handleCreateBlock(e)} className="card-float p-5 sm:p-6 space-y-4">
              {createError ? (
                <div role="alert" className="p-3 rounded-xl bg-oatSoft border border-wine/25 text-xs text-ink">
                  {createError}
                </div>
              ) : null}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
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
                    Focus Topic / Label (optional)
                  </label>
                  <input
                    id="timer-label-input"
                    name="timerName"
                    type="text"
                    maxLength={80}
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    placeholder="e.g. Recursion & Past Questions"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
                  />
                </div>
              </div>

              {/* 12-Hour AM/PM Start & End Time Pickers + Mode */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                <fieldset className="border-0 p-0 m-0 min-w-0">
                  <legend className="block text-xs font-semibold text-ink mb-1">
                    Start Time (12-hour)
                  </legend>
                  <div className="grid grid-cols-3 gap-1.5">
                    <select
                      aria-label="Start hour"
                      value={createStart.hour}
                      onChange={(e) =>
                        setCreateStart((p) => ({ ...p, hour: Number(e.target.value) }))
                      }
                      className="px-2.5 py-2 rounded-xl bg-body border border-divider text-xs font-semibold"
                    >
                      {CLOCK_HOURS_12.map((h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, '0')}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Start minute"
                      value={createStart.minute}
                      onChange={(e) =>
                        setCreateStart((p) => ({ ...p, minute: e.target.value }))
                      }
                      className="px-2.5 py-2 rounded-xl bg-body border border-divider text-xs font-semibold"
                    >
                      {CLOCK_MINUTES_STEP.map((m) => (
                        <option key={m} value={m}>
                          :{m}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Start AM or PM"
                      value={createStart.period}
                      onChange={(e) =>
                        setCreateStart((p) => ({ ...p, period: e.target.value as ClockPeriod }))
                      }
                      className="px-2.5 py-2 rounded-xl bg-body border border-divider text-xs font-semibold"
                    >
                      {CLOCK_PERIODS.map((period) => (
                        <option key={period} value={period}>
                          {period}
                        </option>
                      ))}
                    </select>
                  </div>
                </fieldset>

                <fieldset className="border-0 p-0 m-0 min-w-0">
                  <legend className="block text-xs font-semibold text-ink mb-1">
                    End Time (12-hour)
                  </legend>
                  <div className="grid grid-cols-3 gap-1.5">
                    <select
                      aria-label="End hour"
                      value={createEnd.hour}
                      onChange={(e) =>
                        setCreateEnd((p) => ({ ...p, hour: Number(e.target.value) }))
                      }
                      className="px-2.5 py-2 rounded-xl bg-body border border-divider text-xs font-semibold"
                    >
                      {CLOCK_HOURS_12.map((h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, '0')}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="End minute"
                      value={createEnd.minute}
                      onChange={(e) =>
                        setCreateEnd((p) => ({ ...p, minute: e.target.value }))
                      }
                      className="px-2.5 py-2 rounded-xl bg-body border border-divider text-xs font-semibold"
                    >
                      {CLOCK_MINUTES_STEP.map((m) => (
                        <option key={m} value={m}>
                          :{m}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="End AM or PM"
                      value={createEnd.period}
                      onChange={(e) =>
                        setCreateEnd((p) => ({ ...p, period: e.target.value as ClockPeriod }))
                      }
                      className="px-2.5 py-2 rounded-xl bg-body border border-divider text-xs font-semibold"
                    >
                      {CLOCK_PERIODS.map((period) => (
                        <option key={period} value={period}>
                          {period}
                        </option>
                      ))}
                    </select>
                  </div>
                </fieldset>

                <div>
                  <label htmlFor="timer-mode-select" className="block text-xs font-semibold text-ink mb-1">
                    Timer Mode
                  </label>
                  <select
                    id="timer-mode-select"
                    name="timerMode"
                    value={createTimerMode}
                    onChange={(e) => setCreateTimerMode(e.target.value as StudyTimerModeApi)}
                    className="w-full px-3 py-2 rounded-xl bg-body border border-divider text-xs font-semibold focus:outline-none focus:border-wine"
                  >
                    <option value="countdown">Countdown (Default)</option>
                    <option value="stopwatch">Stopwatch (Count Up)</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-divider/60">
                <div className="text-xs">
                  {createDurationPreview.ok ? (
                    <span className="text-slateWarm">
                      Allocated study block:{' '}
                      <strong className="text-wine font-mono">
                        {formatMinutesReadable(createDurationPreview.allocatedMinutes)}
                      </strong>{' '}
                      ({createDurationPreview.normalizedStart} – {createDurationPreview.normalizedEnd})
                    </span>
                  ) : (
                    <span role="alert" className="text-wine font-semibold">
                      {createDurationPreview.error}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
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
                    disabled={actionBusy !== null || atTimerLimit || !createDurationPreview.ok}
                    className="px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {actionBusy === 'create' ? 'Saving...' : 'Create Study Block'}
                  </button>
                </div>
              </div>
            </form>
          )
        ) : null}

        {studyTimersLoading && !studyTimersLoaded ? (
          <StudyTimerSkeleton />
        ) : liveStudyTimers.length === 0 ? (
          <div className="card-float p-8 text-center space-y-3">
            <div className="w-10 h-10 mx-auto rounded-full bg-wineSoft text-wine flex items-center justify-center">
              <Clock size={18} aria-hidden="true" />
            </div>
            <p className="font-serif text-xl font-semibold text-ink">No study blocks scheduled yet</p>
            <p className="text-xs text-slateWarm max-w-md mx-auto">
              Allocate a course study period (such as 10:00 AM – 12:00 PM) with countdown tracking, pause/resume continuity, and multi-segment logging.
            </p>
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
            >
              <Plus size={14} aria-hidden="true" />
              <span>Schedule Your First Study Block</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {liveStudyTimers.map((timer) => {
              const live = computeLiveTimerDisplay(timer, nowMs, studyTimersServerOffsetMs);
              const badge = getStatusBadge(timer.status);
              const isSelected = viewMode === 'scheduled' && activeTimer?.id === timer.id;
              const shownParts = formatFlipParts(
                timer.timerMode === 'stopwatch' ? live.elapsedSeconds : live.remainingSeconds
              );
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
                      setViewMode('scheduled');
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
                    {timer.scheduledStartTime && timer.scheduledEndTime ? (
                      <p className="text-[11px] font-medium text-wine mt-0.5">
                        {timer.scheduledStartTime} – {timer.scheduledEndTime} ·{' '}
                        {formatMinutesReadable(timer.allocatedMinutes)}
                      </p>
                    ) : (
                      <p className="text-[11px] text-stoneWarm mt-0.5">
                        {formatMinutesReadable(timer.allocatedMinutes)} allocated
                      </p>
                    )}
                    <p className="text-xs text-slateWarm mt-2">
                      {formatDurationReadable(live.loggedSeconds)} logged
                      {live.unloggedElapsedSeconds > 0
                        ? ` · +${formatDurationReadable(live.unloggedElapsedSeconds)} active`
                        : ''}
                      {timer.completedSegmentsCount > 0
                        ? ` · ${timer.completedSegmentsCount} ${timer.completedSegmentsCount === 1 ? 'segment' : 'segments'}`
                        : ''}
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
                      {shownParts.hh}:{shownParts.mm}:{shownParts.ss}{' '}
                      {timer.timerMode === 'stopwatch' ? 'elapsed' : 'left'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={timer.status === 'running' || actionBusy !== null}
                        onClick={() => handleOpenEdit(timer)}
                        aria-label={`Edit ${timer.courseCode} study block`}
                        title={
                          timer.status === 'running'
                            ? 'Pause study block before editing'
                            : 'Edit study block'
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
                        aria-label={`Delete ${timer.courseCode} study block`}
                        title="Delete study block"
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

      {/* Edit Scheduled Study Block Modal */}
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
                  Edit Scheduled Study Block
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close edit study block dialog"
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <fieldset className="border-0 p-0 m-0">
                  <legend className="block text-xs font-semibold text-ink mb-1">Start Time</legend>
                  <div className="grid grid-cols-3 gap-1">
                    <select
                      aria-label="Edit start hour"
                      value={editStart.hour}
                      onChange={(e) => setEditStart((p) => ({ ...p, hour: Number(e.target.value) }))}
                      className="px-2 py-2 rounded-lg bg-body border border-divider text-xs"
                    >
                      {CLOCK_HOURS_12.map((h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, '0')}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Edit start minute"
                      value={editStart.minute}
                      onChange={(e) => setEditStart((p) => ({ ...p, minute: e.target.value }))}
                      className="px-2 py-2 rounded-lg bg-body border border-divider text-xs"
                    >
                      {CLOCK_MINUTES_STEP.map((m) => (
                        <option key={m} value={m}>
                          :{m}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Edit start AM/PM"
                      value={editStart.period}
                      onChange={(e) =>
                        setEditStart((p) => ({ ...p, period: e.target.value as ClockPeriod }))
                      }
                      className="px-2 py-2 rounded-lg bg-body border border-divider text-xs"
                    >
                      {CLOCK_PERIODS.map((period) => (
                        <option key={period} value={period}>
                          {period}
                        </option>
                      ))}
                    </select>
                  </div>
                </fieldset>

                <fieldset className="border-0 p-0 m-0">
                  <legend className="block text-xs font-semibold text-ink mb-1">End Time</legend>
                  <div className="grid grid-cols-3 gap-1">
                    <select
                      aria-label="Edit end hour"
                      value={editEnd.hour}
                      onChange={(e) => setEditEnd((p) => ({ ...p, hour: Number(e.target.value) }))}
                      className="px-2 py-2 rounded-lg bg-body border border-divider text-xs"
                    >
                      {CLOCK_HOURS_12.map((h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, '0')}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Edit end minute"
                      value={editEnd.minute}
                      onChange={(e) => setEditEnd((p) => ({ ...p, minute: e.target.value }))}
                      className="px-2 py-2 rounded-lg bg-body border border-divider text-xs"
                    >
                      {CLOCK_MINUTES_STEP.map((m) => (
                        <option key={m} value={m}>
                          :{m}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Edit end AM/PM"
                      value={editEnd.period}
                      onChange={(e) =>
                        setEditEnd((p) => ({ ...p, period: e.target.value as ClockPeriod }))
                      }
                      className="px-2 py-2 rounded-lg bg-body border border-divider text-xs"
                    >
                      {CLOCK_PERIODS.map((period) => (
                        <option key={period} value={period}>
                          {period}
                        </option>
                      ))}
                    </select>
                  </div>
                </fieldset>
              </div>

              <div>
                <label htmlFor="edit-timer-mode" className="block text-xs font-semibold text-ink mb-1">
                  Timer Mode
                </label>
                <select
                  id="edit-timer-mode"
                  name="editTimerMode"
                  value={editTimerMode}
                  onChange={(e) => setEditTimerMode(e.target.value as StudyTimerModeApi)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-xs font-semibold"
                >
                  <option value="countdown">Countdown (Default)</option>
                  <option value="stopwatch">Stopwatch (Count Up)</option>
                </select>
              </div>

              <p className="text-xs text-slateWarm">
                {editDurationPreview.ok ? (
                  <>
                    New allocated duration:{' '}
                    <strong className="text-wine font-mono">
                      {formatMinutesReadable(editDurationPreview.allocatedMinutes)}
                    </strong>
                  </>
                ) : (
                  <span className="text-wine font-semibold">{editDurationPreview.error}</span>
                )}
              </p>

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
                  disabled={actionBusy !== null || !editDurationPreview.ok}
                  className="px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {actionBusy === `edit:${editingTimer.id}` ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Abandon / Cancel Study Block Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(abandonTarget)}
        title={abandonTarget ? `Cancel ${abandonTarget.courseCode} study block?` : 'Cancel study block?'}
        description="Cancelling marks this study block as abandoned and discards any unlogged active time. Segments you already logged remain safely recorded in Study Analytics."
        confirmLabel="Cancel Study Block"
        cancelLabel="Keep Studying"
        submitting={Boolean(abandonTarget && actionBusy === `abandon:${abandonTarget.id}`)}
        onCancel={() => setAbandonTarget(null)}
        onConfirm={() => void handleConfirmAbandon()}
      />

      {/* Delete Study Block Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete ${deleteTarget.courseCode} study block?` : 'Delete study block?'}
        description="Deleting this study block frees one of your 5 slots. Any completed study segments already recorded will remain in your Study Analytics history."
        confirmLabel="Delete Study Block"
        cancelLabel="Keep Block"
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

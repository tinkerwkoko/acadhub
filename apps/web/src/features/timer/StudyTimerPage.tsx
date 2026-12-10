import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { CheckCircle2, Pause, Play, Plus, RotateCcw, Timer as TimerIcon } from 'lucide-react';
import { ACADHUB_CONFIG } from '@acadhub/shared';
import { useSession } from '../../context/SessionContext';

type TimerMode = 'course' | 'stopwatch';

function formatFlipParts(totalSeconds: number) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return {
    hh: String(hrs).padStart(2, '0'),
    mm: String(mins).padStart(2, '0'),
    ss: String(secs).padStart(2, '0')
  };
}

export function StudyTimerPage() {
  const { timers, addCourseTimer, recordTimerSeconds, showToast } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialMode: TimerMode = searchParams.get('mode') === 'stopwatch' ? 'stopwatch' : 'course';

  const [mode, setMode] = useState<TimerMode>(initialMode);
  const [activeTimerId, setActiveTimerId] = useState<string>(timers[0]?.id ?? '');
  const [running, setRunning] = useState(false);
  const [sessionSec, setSessionSec] = useState(0);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newTargetMin, setNewTargetMin] = useState(45);

  const activeTimer = useMemo(
    () => timers.find((t) => t.id === activeTimerId) ?? timers[0] ?? null,
    [timers, activeTimerId]
  );

  useEffect(() => {
    if (!running) return;
    const interval = window.setInterval(() => {
      setSessionSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [running]);

  const switchMode = (nextMode: TimerMode) => {
    setRunning(false);
    setSessionSec(0);
    setMode(nextMode);
    if (nextMode === 'stopwatch') {
      setSearchParams({ mode: 'stopwatch' });
    } else {
      setSearchParams({});
    }
  };

  const displaySeconds = useMemo(() => {
    if (mode === 'stopwatch' || !activeTimer) {
      return sessionSec;
    }
    const targetSec = activeTimer.targetMin * 60;
    const remaining = targetSec - (activeTimer.elapsedSec + sessionSec);
    return Math.max(0, remaining);
  }, [mode, activeTimer, sessionSec]);

  const { hh, mm, ss } = formatFlipParts(displaySeconds);

  const handleFinishSession = () => {
    setRunning(false);
    if (sessionSec === 0) {
      showToast('Start the timer first to log study time');
      return;
    }
    if (mode === 'course' && activeTimer) {
      recordTimerSeconds(activeTimer.id, sessionSec);
      const minsLogged = Math.max(1, Math.round(sessionSec / 60));
      showToast(`Logged ${minsLogged} min toward ${activeTimer.code}`);
    } else {
      recordTimerSeconds(null, sessionSec, 'OPEN');
      const minsLogged = Math.max(1, Math.round(sessionSec / 60));
      showToast(`Logged ${minsLogged} min open stopwatch session`);
    }
    setSessionSec(0);
  };

  const handleCreateTimer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCode.trim() || !newTitle.trim()) return;
    if (timers.length >= ACADHUB_CONFIG.maxAllocatedCourseTimers) {
      showToast(`Maximum ${ACADHUB_CONFIG.maxAllocatedCourseTimers} course timers reached`);
      return;
    }
    addCourseTimer({
      code: newCode.trim().toUpperCase(),
      title: newTitle.trim(),
      targetMin: Number(newTargetMin) || 45
    });
    setNewCode('');
    setNewTitle('');
    setNewTargetMin(45);
    setShowAddForm(false);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink tracking-tight">
            Study Timer
          </h1>
          <p className="text-sm text-slateWarm mt-1">
            Allocate daily study goals across up to {ACADHUB_CONFIG.maxAllocatedCourseTimers} courses, or run an open stopwatch for as long as you read.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-oat text-xs font-semibold">
          <button
            type="button"
            onClick={() => switchMode('course')}
            className={`px-4 py-2 rounded-full cursor-pointer transition-colors ${
              mode === 'course' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
            }`}
          >
            Course Timers (up to {ACADHUB_CONFIG.maxAllocatedCourseTimers})
          </button>
          <button
            type="button"
            onClick={() => switchMode('stopwatch')}
            className={`px-4 py-2 rounded-full cursor-pointer transition-colors ${
              mode === 'stopwatch' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
            }`}
          >
            Open Stopwatch
          </button>
        </div>
      </div>

      {/* Flip-style Split-Tile Clock */}
      <section className="card-float p-8 sm:p-10 text-center space-y-6 bg-white">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-wineSoft text-wineSoftInk text-xs font-semibold">
          <TimerIcon size={14} />
          {mode === 'stopwatch'
            ? 'Open Stopwatch · Records as long as you study'
            : activeTimer
            ? `${activeTimer.code} · ${activeTimer.title} (${activeTimer.targetMin} min goal)`
            : 'Select a course timer below'}
        </div>

        <div className="flex items-center justify-center gap-3 sm:gap-5">
          {[
            { value: hh, label: 'Hours' },
            { value: mm, label: 'Minutes' },
            { value: ss, label: 'Seconds' }
          ].map((part, idx) => (
            <div key={part.label} className="flex items-center gap-3 sm:gap-5">
              <div className="flex flex-col items-center gap-2">
                <div className="flip-tile w-24 h-24 sm:w-32 sm:h-32 rounded-2xl flex items-center justify-center font-mono text-4xl sm:text-6xl font-bold text-white tracking-tight">
                  {part.value}
                </div>
                <span className="text-[11px] uppercase tracking-wider font-semibold text-stoneWarm">
                  {part.label}
                </span>
              </div>
              {idx < 2 ? (
                <span className="font-mono text-3xl sm:text-5xl font-bold text-wine -mt-6">:</span>
              ) : null}
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            className="px-7 py-3 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            {running ? <Pause size={16} /> : <Play size={16} />}
            {running ? 'Pause' : sessionSec > 0 ? 'Resume' : 'Start Focus'}
          </button>

          <button
            type="button"
            onClick={handleFinishSession}
            className="px-6 py-3 rounded-full bg-wineSoft hover:bg-wineSoft/80 text-wineSoftInk text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <CheckCircle2 size={16} />
            Finish &amp; Log Session
          </button>

          <button
            type="button"
            onClick={() => {
              setRunning(false);
              setSessionSec(0);
            }}
            className="px-5 py-3 rounded-full bg-oat hover:bg-oat/80 text-ink text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw size={15} />
            Reset
          </button>
        </div>
      </section>

      {/* Allocated Course Timers Grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-ink">
              Allocated Course Timers ({timers.length}/{ACADHUB_CONFIG.maxAllocatedCourseTimers})
            </h2>
            <p className="text-xs text-slateWarm mt-0.5">
              Tap any course card to load its remaining time into the flip clock above.
            </p>
          </div>
          {timers.length < ACADHUB_CONFIG.maxAllocatedCourseTimers ? (
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} />
              Add Course Timer
            </button>
          ) : (
            <span className="px-3.5 py-1.5 rounded-full bg-oat text-xs font-semibold text-slateWarm">
              5 of 5 course timers allocated
            </span>
          )}
        </div>

        {showAddForm ? (
          <form onSubmit={handleCreateTimer} className="card-float p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Course code</label>
              <input
                type="text"
                required
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                placeholder="e.g. CSC 315"
                className="w-full px-3.5 py-2 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Course title</label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Software Engineering"
                className="w-full px-3.5 py-2 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Goal (minutes)</label>
              <input
                type="number"
                min={10}
                max={300}
                required
                value={newTargetMin}
                onChange={(e) => setNewTargetMin(Number(e.target.value))}
                className="w-full px-3.5 py-2 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
              />
            </div>
            <button
              type="submit"
              className="py-2.5 px-5 rounded-xl bg-wine hover:bg-wineHover text-white text-sm font-semibold cursor-pointer"
            >
              Save Timer
            </button>
          </form>
        ) : null}

        {timers.length === 0 ? (
          <div className="card-float p-8 text-center space-y-2.5">
            <p className="font-serif text-xl font-semibold text-ink">No course timers created yet</p>
            <p className="text-xs text-slateWarm max-w-md mx-auto">
              Add up to {ACADHUB_CONFIG.maxAllocatedCourseTimers} course timers with your daily minute goals, or switch to Open Stopwatch above to start tracking immediately.
            </p>
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
            >
              + Add Your First Course Timer
            </button>
          </div>
        ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {timers.map((timer) => {
            const totalElapsed =
              timer.elapsedSec + (mode === 'course' && activeTimer?.id === timer.id ? sessionSec : 0);
            const pct = Math.min(100, Math.round((totalElapsed / (timer.targetMin * 60)) * 100));
            const isSelected = mode === 'course' && activeTimer?.id === timer.id;
            return (
              <button
                key={timer.id}
                type="button"
                onClick={() => {
                  setMode('course');
                  setActiveTimerId(timer.id);
                  setRunning(false);
                  setSessionSec(0);
                }}
                className={`text-left p-5 rounded-2xl transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-wineSoft ring-1 ring-wine/40 shadow-[0_12px_28px_-14px_rgba(142,45,62,0.28)]'
                    : 'card-float'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-wine">{timer.code}</span>
                  <span className="font-mono text-xs font-semibold text-slateWarm">{pct}%</span>
                </div>
                <h3 className="font-serif text-lg font-semibold text-ink mt-1">{timer.title}</h3>
                <p className="text-xs text-slateWarm mt-1">
                  {Math.round(totalElapsed / 60)} min completed of {timer.targetMin} min goal
                </p>
                <div className="w-full h-2 rounded-full bg-oat mt-4 overflow-hidden">
                  <div className="h-full rounded-full bg-wine transition-all" style={{ width: `${pct}%` }} />
                </div>
              </button>
            );
          })}
        </div>
        )}
      </section>
    </div>
  );
}

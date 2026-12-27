import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { Buddy } from './Buddy';

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** A real stopwatch in the browser. It never saves, and says so beside it. */
export function FlipStopwatch() {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [running, setRunning] = useState(false);
  const elapsedRef = useRef(0);

  useEffect(() => {
    if (!running) return;
    const startedAt = performance.now() - elapsedRef.current;
    const id = window.setInterval(() => {
      elapsedRef.current = performance.now() - startedAt;
      setElapsedMs(elapsedRef.current);
    }, 200);
    return () => window.clearInterval(id);
  }, [running]);

  const total = Math.floor(elapsedMs / 1000);
  const parts = [
    { label: 'hours', value: pad(Math.floor(total / 3600)) },
    { label: 'minutes', value: pad(Math.floor(total / 60) % 60) },
    { label: 'seconds', value: pad(total % 60) }
  ];

  return (
    <div className="relative">
      <Buddy
        key={String(running)}
        kind="clock"
        mood={running ? 'happy' : 'sleepy'}
        className={`mx-auto -mb-3 w-28 lg:w-36 aspect-square ${running ? 'hop' : 'wobble'}`}
      />
      <div role="timer" aria-label={parts.map((p) => `${Number(p.value)} ${p.label}`).join(', ')} className="grid grid-cols-3 gap-2 sm:gap-4">
        {parts.map((part) => (
          <div key={part.label} aria-hidden="true">
            <div className="flip-tile grid place-items-center aspect-[5/6] sm:aspect-square [perspective:600px]">
              <span
                key={part.value}
                className="flip-digit font-mono font-semibold leading-none text-[clamp(3rem,13vw,7rem)] lg:text-[clamp(4rem,7vw,6.5rem)]"
              >
                {part.value}
              </span>
            </div>
            <p className="mt-2 text-center text-sm text-body/75">{part.label}</p>
          </div>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setRunning((r) => !r)} className="btn btn-light">
          {running ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
          {running ? 'Pause' : elapsedMs > 0 ? 'Resume' : 'Start studying'}
        </button>
        {elapsedMs > 0 ? (
          <button
            type="button"
            onClick={() => {
              setRunning(false);
              elapsedRef.current = 0;
              setElapsedMs(0);
            }}
            className="btn text-body hover:bg-white/10"
          >
            <RotateCcw size={18} aria-hidden="true" />
            Reset
          </button>
        ) : null}
        <p className="text-sm text-body/75">This one is just for trying. Sign in to save your sessions.</p>
      </div>
    </div>
  );
}

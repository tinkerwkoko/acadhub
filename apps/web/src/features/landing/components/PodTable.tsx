import { useEffect, useRef, useState } from 'react';
import { BookOpen, Cookie, Moon, Play, Timer, User } from 'lucide-react';
import { Paper } from './Papers';

const VOICE = [6, 11, 16, 9, 13, 18, 12, 7, 14, 17, 10, 6, 12, 15, 8, 5];

const SEATS = [
  { icon: User, color: 'bg-wine text-white', role: 'You', says: 'Who has cracked question 3?', at: 'left-1/2 top-0 -translate-x-1/2' },
  { icon: Moon, color: 'bg-oxblood text-white', role: 'The night reader', says: null, at: 'right-0 top-[29%]' },
  { icon: Timer, color: 'bg-wineMuted text-oxblood', role: 'The timekeeper', says: '25 minutes on trees, then we compare answers.', at: 'right-[13%] bottom-0' },
  { icon: BookOpen, color: 'bg-white text-wine', role: 'The one who read ahead', says: 'Did that topic yesterday. I will explain it.', at: 'left-[13%] bottom-0' },
  { icon: Cookie, color: 'bg-wineSoft text-wine', role: 'The snack plug', says: 'I have chin chin. Carry on.', at: 'left-0 top-[29%]' }
];

function VoiceNote() {
  return (
    <span className="flex items-center gap-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-wine text-white">
        <Play size={14} fill="currentColor" aria-hidden="true" />
      </span>
      <span aria-hidden="true" className="flex h-5 items-center gap-[3px]">
        {VOICE.map((h, i) => (
          <span key={i} className="talk w-[3px] rounded-full bg-wine" style={{ height: h, animationDelay: `${i * 60}ms` }} />
        ))}
      </span>
      <span className="text-sm">
        <span className="sr-only">Voice note, </span>0:24
      </span>
    </span>
  );
}

/**
 * An example Course Pod. Coursemates sit down one by one once it is on screen, and each brings a message.
 * The fifth closes it, as in the app. The button does the same by hand.
 */
export function PodTable() {
  const ref = useRef<HTMLDivElement>(null);
  const [filled, setFilled] = useState(2);
  const [seen, setSeen] = useState(false);
  const left = SEATS.length - filled;

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const watch = new IntersectionObserver(([entry]) => setSeen(Boolean(entry?.isIntersecting)), { threshold: 0.4 });
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!seen || left === 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setTimeout(() => setFilled((n) => Math.min(SEATS.length, n + 1)), 1700);
    return () => window.clearTimeout(id);
  }, [seen, left]);

  return (
    <div ref={ref} className="grid sm:grid-cols-2 items-center gap-6 lg:gap-8">
      <div className="mx-auto w-full max-w-[340px]">
        <ul aria-label="Seats" className="relative aspect-square">
          <li aria-hidden="true" className="absolute inset-[15%] grid place-items-center overflow-hidden rounded-full bg-oatDeep">
            <span className="flex text-[7px] sm:text-[8px]">
              <Paper kind="past" className="-mr-[4em] min-h-[17em] -rotate-12" />
              <Paper kind="checklist" className="mt-[3em] min-h-[17em] rotate-6" />
            </span>
          </li>
          {SEATS.map((seat, i) => (
            <li key={seat.role} className={`absolute size-[25%] ${seat.at}`}>
              {i < filled ? (
                <span className={`pop-in grid size-full place-items-center rounded-full shadow-[var(--shadow-card-hover)] ring-4 ring-body ${seat.color}`}>
                  <seat.icon aria-hidden="true" className="size-2/5" strokeWidth={1.75} />
                  <span className="sr-only">{seat.role}</span>
                </span>
              ) : (
                <span className="grid size-full place-items-center rounded-full border-2 border-dashed border-wineMuted bg-body text-sm font-semibold text-slateWarm">
                  Free
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-[28px] bg-white p-4 sm:p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-baseline justify-between gap-3 px-1">
          <h3 className="t-subheading">CSC 301 pod</h3>
          <p className="text-sm text-slateWarm">Example</p>
        </div>
        <ul className="mt-3 flex min-h-[440px] flex-col gap-3">
          {SEATS.slice(0, filled).map((seat, i) => (
            <li key={seat.role} className={`pop-in flex items-end gap-2 ${i === 0 ? 'flex-row-reverse' : ''}`}>
              <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full ${seat.color} ${i === 3 ? '!bg-oatDeep' : ''}`}>
                <seat.icon size={16} />
              </span>
              <span className={`max-w-[84%] rounded-2xl px-4 py-2.5 text-base ${i === 0 ? 'rounded-br-md bg-wineSoft' : 'rounded-bl-md bg-oatSoft'}`}>
                <span className="block text-sm font-semibold text-slateWarm">{seat.role}</span>
                {seat.says ?? <VoiceNote />}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="px-1 text-base font-semibold">{left === 0 ? 'Full house.' : `${left} ${left === 1 ? 'seat' : 'seats'} left`}</p>
          <button type="button" onClick={() => setFilled(left === 0 ? 2 : filled + 1)} className="btn btn-quiet">
            {left === 0 ? 'Start another pod' : 'Add a coursemate'}
          </button>
        </div>
      </div>
    </div>
  );
}

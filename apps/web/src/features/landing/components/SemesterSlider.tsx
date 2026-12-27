import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { Buddy, type BuddyKind, type BuddyMood } from './Buddy';
import { LAST_STAGE, wheelTarget } from './semesterScroll';

const STAGES: {
  when: string;
  feeling: string;
  title: string;
  body: string;
  to: string;
  cta: string;
  kind: BuddyKind;
  mood: BuddyMood;
}[] = [
  {
    when: 'Week 1',
    feeling: '“New semester, new me.”',
    title: 'Pick your courses',
    body: 'Choose your level and track. Your shelf and matching pool are ready in under two minutes.',
    to: '/courses',
    cta: 'Explore courses',
    kind: 'bag',
    mood: 'happy'
  },
  {
    when: 'Week 4',
    feeling: '“Which group chat was that PDF in?”',
    title: 'Save your materials',
    body: 'Handouts, topic checklists and past questions sit under their course code. Save them in the app and they open offline for 60 days.',
    to: '/how-it-works',
    cta: 'See how it works',
    kind: 'paper',
    mood: 'worried'
  },
  {
    when: 'Week 8',
    feeling: '“Motivation has left the chat.”',
    title: 'Find your people',
    body: 'Match 1-to-1 with a reliable coursemate, or join a Course Pod of up to five.',
    to: '/pods-matching',
    cta: 'How matching works',
    kind: 'mug',
    mood: 'sleepy'
  },
  {
    when: 'Exam week',
    feeling: '“Bring it on.”',
    title: 'Walk in prepared',
    body: 'Test yourself in Study Mode or Humane Exam Mode until the questions start to feel familiar.',
    to: '/auth/signup',
    cta: 'Start free',
    kind: 'book',
    mood: 'smug'
  }
];

/** Matches the .semester-track rule in tokens.css: very short or very tall windows get the section without pinning. */
const PINS = '(min-height: 600px) and (max-height: 1800px)';

/**
 * The semester, one scroll at a time. The section holds still while the page scrolls behind it, and each
 * turn of the wheel moves on one stage. Touch, keyboard and the line itself follow the same scroll position.
 */
export function SemesterSlider() {
  const trackRef = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(0);
  const at = Math.round(value);

  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track || !window.matchMedia(PINS).matches) return null;
    const pane = track.firstElementChild as HTMLElement;
    return {
      start: track.getBoundingClientRect().top + window.scrollY,
      step: (track.offsetHeight - pane.offsetHeight) / LAST_STAGE
    };
  }, []);

  const go = useCallback(
    (to: number, behavior: ScrollBehavior = 'smooth') => {
      const m = measure();
      if (m) window.scrollTo({ top: m.start + to * m.step, behavior });
      else setValue(to);
    },
    [measure]
  );

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let steppedAt = -Infinity;
    let lastAt = -Infinity;
    let lastSize = 0;

    const root = document.documentElement;
    let holding = 0;
    const release = () => {
      window.clearTimeout(holding);
      root.style.overflow = '';
      root.style.scrollbarGutter = '';
    };
    const hold = () => {
      release();
      root.style.scrollbarGutter = 'stable';
      root.style.overflow = 'hidden';
      holding = window.setTimeout(release, 900);
    };

    const follow = () => {
      const m = measure();
      if (m) setValue(Math.min(LAST_STAGE, Math.max(0, (window.scrollY - m.start) / m.step)));
    };

    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const m = measure();
      if (!m) return;
      const delta = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? window.innerHeight : 1);
      const size = Math.abs(delta);
      const since = e.timeStamp - steppedAt;
      // A trackpad keeps sending ever smaller events after the fingers lift. They belong to the last step.
      const coasting = since < 3000 && e.timeStamp - lastAt < 120 && size <= lastSize * 1.2 && (since < 1100 || size < 12);
      lastAt = e.timeStamp;
      lastSize = size;
      if (since < 650 || coasting) {
        e.preventDefault();
        return;
      }
      const target = wheelTarget(window.scrollY, delta, m.start, m.step);
      if (target === null) return;
      e.preventDefault();
      steppedAt = e.timeStamp;
      // Browsers will not let a page stop a swipe that began further up, so hold the page itself for a moment.
      if (!e.cancelable) hold();
      go(target);
    };

    // Only listen while the section is close, so the rest of the page scrolls untouched.
    const near = new IntersectionObserver(
      ([entry]) => {
        window.removeEventListener('wheel', wheel);
        window.removeEventListener('scroll', follow);
        if (!entry?.isIntersecting) return;
        follow();
        window.addEventListener('scroll', follow, { passive: true });
        if (!calm) window.addEventListener('wheel', wheel, { passive: false });
      },
      { rootMargin: '50% 0px' }
    );
    near.observe(track);
    return () => {
      release();
      near.disconnect();
      window.removeEventListener('wheel', wheel);
      window.removeEventListener('scroll', follow);
    };
  }, [go, measure]);

  return (
    <div ref={trackRef} className="semester-track">
      <div className="semester-pane page flex flex-col">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-x-10 gap-y-2">
          <h2 id="semester-heading" className="t-heading">
            How is your semester going?
          </h2>
          <p className="semester-hint text-base sm:text-lg text-body/80">Keep scrolling. There is something here for every week.</p>
        </div>

        <div className="grid flex-1 items-center py-4">
          {STAGES.map((stage, i) => (
            <div
              key={stage.when}
              inert={i !== at}
              className="semester-stage [grid-area:1/1] grid md:grid-cols-[minmax(0,1fr)_auto] items-center gap-x-12 gap-y-5"
              data-place={i === at ? 'now' : i < at ? 'past' : 'next'}
            >
              <div className="order-2 md:order-1">
                <p className="text-lg sm:text-xl font-semibold text-honeyLight">{stage.feeling}</p>
                <h3 className="semester-title mt-2">{stage.title}</h3>
                <p className="mt-3 lg:mt-5 max-w-[46ch] text-base sm:text-lg text-body/85">{stage.body}</p>
                <Link to={stage.to} className="btn btn-light mt-5 lg:mt-8">
                  {stage.cta}
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
              </div>
              <div className="semester-disc order-1 md:order-2">
                <Buddy kind={stage.kind} mood={stage.mood} className="wobble w-[68%] aspect-square" />
              </div>
            </div>
          ))}
        </div>

        <div>
          <input
            type="range"
            min={0}
            max={LAST_STAGE}
            step={0.01}
            value={value}
            onChange={(e) => go(Number(e.target.value), 'instant')}
            onPointerUp={() => go(at)}
            onKeyDown={(e) => {
              const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
              if (!by) return;
              e.preventDefault();
              go(Math.min(LAST_STAGE, Math.max(0, at + by)));
            }}
            aria-label="Move through the semester"
            aria-valuetext={`${STAGES[at]!.when}: ${STAGES[at]!.title}`}
            className="fun-range w-full"
            style={{ '--fill': `${(value / LAST_STAGE) * 100}%` } as React.CSSProperties}
          />
          <div className="flex justify-between">
            {STAGES.map((s, i) => (
              <button
                key={s.when}
                type="button"
                aria-pressed={i === at}
                onClick={() => go(i)}
                className={`min-h-11 text-sm sm:text-base font-bold cursor-pointer transition-colors ${i === at ? 'text-honeyLight' : 'text-body/85 hover:text-body'}`}
              >
                {s.when}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

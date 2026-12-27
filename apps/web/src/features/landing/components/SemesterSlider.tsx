import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { Paper, type PaperKind } from './Papers';
import { LAST_STAGE, wheelTarget } from './semesterScroll';

const STAGES: { when: string; feeling: string; title: string; body: string; to: string; cta: string; papers: [PaperKind, PaperKind] }[] = [
  {
    when: 'Week 1',
    feeling: '“New semester, new me.”',
    title: 'Pick your courses',
    body: 'Choose your level and track. Your shelf and matching pool are ready in under two minutes.',
    to: '/courses',
    cta: 'Explore courses',
    papers: ['courses', 'checklist']
  },
  {
    when: 'Week 4',
    feeling: '“Which group chat was that PDF in?”',
    title: 'Save your materials',
    body: 'Handouts, topic checklists and past questions sit under their course code. Save them in the app and they open offline for 60 days.',
    to: '/how-it-works',
    cta: 'See how it works',
    papers: ['past', 'courses']
  },
  {
    when: 'Week 8',
    feeling: '“Motivation has left the chat.”',
    title: 'Find your people',
    body: 'Match 1-to-1 with a reliable coursemate, or join a Course Pod of up to five.',
    to: '/pods-matching',
    cta: 'How matching works',
    papers: ['pod', 'past']
  },
  {
    when: 'Exam week',
    feeling: '“Bring it on.”',
    title: 'Walk in prepared',
    body: 'Test yourself in Study Mode or Humane Exam Mode until the questions start to feel familiar.',
    to: '/auth/signup',
    cta: 'Start free',
    papers: ['quiz', 'checklist']
  }
];

/** Matches the .semester-track rule in tokens.css: very short or very tall windows get the section without pinning. */
const PINS = '(min-height: 600px) and (max-height: 1800px)';

/**
 * The four steps, one scroll at a time. The panel holds still while the page scrolls behind it, and each
 * turn of the wheel moves on one step. Touch, keyboard and the line follow the same scroll position.
 */
export function SemesterSlider() {
  const trackRef = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(0);
  const at = Math.round(value);

  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track || !window.matchMedia(PINS).matches) return null;
    const pane = track.firstElementChild as HTMLElement;
    const { paddingTop, paddingBottom } = getComputedStyle(track);
    const above = parseFloat(paddingTop);
    return {
      start: track.getBoundingClientRect().top + window.scrollY + above - parseFloat(getComputedStyle(pane).top),
      step: (track.offsetHeight - above - parseFloat(paddingBottom) - pane.offsetHeight) / LAST_STAGE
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
      <div className="semester-pane page">
        <h2 id="semester-heading" className="t-title">
          From week one to exam week
        </h2>

        <div className="relative mt-6 lg:mt-8">
          <span aria-hidden="true" className="absolute inset-x-0 top-[9px] h-0.5 rounded-full bg-wineMuted" />
          <span
            aria-hidden="true"
            className="absolute left-0 top-[9px] h-0.5 rounded-full bg-wine"
            style={{ width: `${Math.min(100, (value / (LAST_STAGE + 1)) * 100)}%` }}
          />
          <ol className="relative grid grid-cols-4">
            {STAGES.map((s, i) => (
              <li key={s.when}>
                <button
                  type="button"
                  aria-current={i === at ? 'step' : undefined}
                  onClick={() => go(i)}
                  className="group flex min-h-11 w-full flex-col items-start gap-2 text-left cursor-pointer"
                >
                  <span className={`size-5 rounded-full border-4 transition-colors ${i <= at ? 'border-wine' : 'border-wineMuted'} ${i === at ? 'bg-wine' : 'bg-white'}`} />
                  <span className={`text-sm sm:text-base font-bold transition-colors ${i === at ? 'text-wine' : 'text-slateWarm group-hover:text-ink'}`}>{s.when}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>

        <div className="mt-4 lg:mt-5 grid overflow-hidden rounded-[28px] bg-oat">
          {STAGES.map((stage, i) => (
            <div
              key={stage.when}
              inert={i !== at}
              className="semester-stage [grid-area:1/1] grid md:grid-cols-2 gap-x-8"
              data-place={i === at ? 'now' : i < at ? 'past' : 'next'}
            >
              <div className="self-center p-6 sm:p-8 lg:p-12">
                <p className="text-base sm:text-lg font-semibold text-wine">{stage.feeling}</p>
                <h3 className="t-heading mt-1">{stage.title}</h3>
                <p className="mt-3 max-w-[46ch] text-base sm:text-lg text-slateWarm">{stage.body}</p>
                <Link to={stage.to} className="link-arrow mt-2">
                  {stage.cta}
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
              </div>
              <div className="semester-papers relative">
                <Paper kind={stage.papers[1]} className="absolute left-[2%] lg:left-[8%] top-[24%] min-h-[21em] -rotate-6" />
                <Paper kind={stage.papers[0]} className="absolute left-[32%] lg:left-[40%] top-[10%] min-h-[21em] rotate-3" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

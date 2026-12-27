import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ArrowRight } from 'lucide-react';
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
 * The four steps as a carousel. The cards hold still while the page scrolls behind them, and each turn of
 * the wheel brings in the next one. Arrows, sideways swipes and tapping a card move the same scroll position.
 */
export function SemesterSlider() {
  const trackRef = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(0);
  const swipe = useRef<{ x: number; y: number } | null>(null);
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
        <div className="flex items-end justify-between gap-6">
          <h2 id="semester-heading" className="t-title">
            From week one to exam week
          </h2>
          <div className="flex shrink-0 gap-2">
            <button type="button" aria-label="Previous step" disabled={at === 0} onClick={() => go(at - 1)} className="pager !bg-oat">
              <ArrowLeft size={18} aria-hidden="true" />
            </button>
            <button type="button" aria-label="Next step" disabled={at === LAST_STAGE} onClick={() => go(at + 1)} className="pager !bg-oat">
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        <ol
          className="semester-cards mt-6 lg:mt-8"
          style={{ '--at': value } as React.CSSProperties}
          onTouchStart={(e) => {
            const t = e.touches[0];
            swipe.current = t ? { x: t.clientX, y: t.clientY } : null;
          }}
          onTouchEnd={(e) => {
            const from = swipe.current;
            const t = e.changedTouches[0];
            swipe.current = null;
            if (!from || !t) return;
            const dx = t.clientX - from.x;
            if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(t.clientY - from.y) * 1.5) return;
            go(Math.min(LAST_STAGE, Math.max(0, at + (dx < 0 ? 1 : -1))));
          }}
        >
          {STAGES.map((stage, i) => (
            <li
              key={stage.when}
              aria-current={i === at ? 'step' : undefined}
              onClick={i === at ? undefined : () => go(i)}
              className={`semester-card ${i % 2 ? 'bg-wineSoft' : 'bg-oat'} ${i === at ? '' : 'cursor-pointer'}`}
            >
              {/* Cards at the side are a peek: tapping one brings it in, and its link stays out of reach until then. */}
              <div inert={i !== at} className="grid h-full md:grid-cols-2 gap-x-8">
                <div className="self-center p-6 sm:p-8 lg:p-12">
                  <p className="inline-block rounded-full bg-white px-4 py-1.5 text-sm font-bold text-wine">{stage.when}</p>
                  <h3 className="t-heading mt-4">{stage.title}</h3>
                  <p className="mt-1 text-base sm:text-lg font-semibold text-wine">{stage.feeling}</p>
                  <p className="mt-3 max-w-[46ch] text-base sm:text-lg text-slateWarm">{stage.body}</p>
                  <Link to={stage.to} className="link-arrow mt-2">
                    {stage.cta}
                    <ArrowRight size={18} aria-hidden="true" />
                  </Link>
                </div>
                <div className="semester-papers relative">
                  <Paper kind={stage.papers[1]} className="absolute left-[2%] top-[24%] min-h-[24em] -rotate-6" />
                  <Paper kind={stage.papers[0]} className="absolute left-[34%] top-[10%] min-h-[24em] rotate-3" />
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

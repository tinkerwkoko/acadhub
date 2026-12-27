import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Pause, Play } from 'lucide-react';
import { StepScene, type SceneKind } from './StepScene';

const STAGES: { when: string; feeling: string; title: string; body: string; to: string; cta: string; scene: SceneKind }[] = [
  {
    when: 'Week 1',
    feeling: '“New semester, new me.”',
    title: 'Pick your courses',
    body: 'Choose your level and track. Your shelf and matching pool are ready in under two minutes.',
    to: '/courses',
    cta: 'Explore courses',
    scene: 'courses'
  },
  {
    when: 'Week 4',
    feeling: '“Which group chat was that PDF in?”',
    title: 'Save your materials',
    body: 'Handouts, topic checklists and past questions sit under their course code. Save them in the app and they open offline for 60 days.',
    to: '/how-it-works',
    cta: 'See how it works',
    scene: 'materials'
  },
  {
    when: 'Week 8',
    feeling: '“Motivation has left the chat.”',
    title: 'Find your people',
    body: 'Match 1-to-1 with a reliable coursemate, or join a Course Pod of up to five.',
    to: '/pods-matching',
    cta: 'How matching works',
    scene: 'match'
  },
  {
    when: 'Exam week',
    feeling: '“Bring it on.”',
    title: 'Walk in prepared',
    body: 'Test yourself in Study Mode or Humane Exam Mode until the questions start to feel familiar.',
    to: '/auth/signup',
    cta: 'Start free',
    scene: 'practice'
  }
];

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const LAST = STAGES.length - 1;

/**
 * The four steps, told like a story: once the section is in view the week bars fill and the cards move on by
 * themselves, once through. Touching anything hands over control. The page itself always scrolls normally.
 */
export function SemesterSlider() {
  const rowRef = useRef<HTMLOListElement>(null);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [seen, setSeen] = useState(false);

  /** Where the row must be scrolled to for each card to sit in the middle, or against the end of the row. */
  const stops = useCallback(() => {
    const row = rowRef.current;
    if (!row) return [];
    const max = row.scrollWidth - row.clientWidth;
    return Array.from(row.children, (card) => {
      const el = card as HTMLElement;
      return Math.min(max, Math.max(0, el.offsetLeft - row.offsetLeft + el.offsetWidth / 2 - row.clientWidth / 2));
    });
  }, []);

  const go = (to: number) => rowRef.current?.scrollTo({ left: stops()[to], behavior: calm() ? 'auto' : 'smooth' });

  const follow = () => {
    const left = rowRef.current?.scrollLeft ?? 0;
    const gaps = stops().map((stop) => Math.abs(stop - left));
    setAt(gaps.indexOf(Math.min(...gaps)));
  };

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    if (!calm()) setPlaying(true);
    const view = new IntersectionObserver(([entry]) => setSeen(Boolean(entry?.isIntersecting)), { threshold: 0.6 });
    view.observe(row);
    return () => view.disconnect();
  }, []);

  const take = () => setPlaying(false);

  return (
    <div>
      <div className="page">
        <div className="flex items-center justify-between gap-4">
          <h2 id="semester-heading" className="t-title">
            From week one to exam week
          </h2>
          <button
            type="button"
            aria-label={playing ? 'Pause the weeks' : 'Play the weeks'}
            onClick={() => {
              if (!playing && at === LAST) go(0);
              setPlaying(!playing);
            }}
            className="grid motion-reduce:hidden size-11 shrink-0 place-items-center rounded-full bg-oat hover:bg-oatDeep transition-colors cursor-pointer"
          >
            {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
          </button>
        </div>
        <div role="group" aria-label="Weeks" className="mt-4 lg:mt-6 grid grid-cols-4 gap-2 sm:gap-4">
          {STAGES.map((stage, i) => (
            <button
              key={stage.when}
              type="button"
              aria-pressed={i === at}
              onClick={() => {
                take();
                go(i);
              }}
              className={`min-h-11 pt-3 text-left text-sm sm:text-base cursor-pointer transition-colors ${i === at ? 'font-semibold text-ink' : 'text-slateWarm hover:text-ink'}`}
            >
              <span aria-hidden="true" className="mb-2 block h-1 overflow-hidden rounded-full bg-oatDeep">
                {i > at ? null : (
                  <span
                    key={String(playing && i === at)}
                    className={`block h-full rounded-full bg-wine ${playing && i === at ? 'story-fill' : ''}`}
                    style={{ animationPlayState: seen ? 'running' : 'paused' }}
                    onAnimationEnd={() => (at === LAST ? take() : go(at + 1))}
                  />
                )}
              </span>
              {stage.when}
            </button>
          ))}
        </div>
      </div>

      <ol
        ref={rowRef}
        className="semester-cards mt-4 lg:mt-6"
        onScroll={follow}
        onPointerDown={take}
        onFocus={take}
        onWheel={(e) => Math.abs(e.deltaX) > Math.abs(e.deltaY) && take()}
      >
        {STAGES.map((stage, i) => (
          <li
            key={stage.when}
            aria-current={i === at ? 'step' : undefined}
            onClick={i === at ? undefined : () => go(i)}
            className={`semester-card ${i % 2 ? 'bg-wineSoft' : 'bg-oat'} ${i === at ? '' : 'cursor-pointer'}`}
          >
            {/* Cards at the side are a peek: tapping one brings it in, and its link stays out of reach until then. */}
            <div inert={i !== at} className="grid h-full grid-cols-1 md:grid-cols-2 content-center items-center gap-4 lg:gap-12 p-5 sm:p-8 lg:px-12 lg:py-10">
              <div>
                <p className="text-base text-slateWarm">{stage.feeling}</p>
                <h3 className="t-heading mt-2">{stage.title}</h3>
                <p className="t-body mt-3">{stage.body}</p>
                <Link to={stage.to} className="link-arrow mt-2">
                  {stage.cta}
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
              </div>
              <StepScene kind={stage.scene} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

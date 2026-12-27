import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { StepScene, type SceneKind } from './StepScene';

const WEEKS: { name: string; mark: string; mood: string; quote: string; title: string; body: string; to: string; cta: string; scene: SceneKind; color: string }[] = [
  {
    name: 'Week 1',
    mark: '1',
    mood: 'Fresh',
    quote: '“New semester, new me.”',
    title: 'Pick your courses.',
    body: 'Choose your level and track. Your shelf and matching pool are ready in under two minutes.',
    to: '/courses',
    cta: 'Explore courses',
    scene: 'courses',
    color: 'bg-oat'
  },
  {
    name: 'Week 4',
    mark: '4',
    mood: 'Scattered',
    quote: '“Which group chat was that PDF in?”',
    title: 'Save your materials.',
    body: 'Handouts, checklists and past questions sit under their course code, and open offline for 60 days once you save them in the app.',
    to: '/how-it-works',
    cta: 'See how it works',
    scene: 'materials',
    color: 'bg-wineSoft'
  },
  {
    name: 'Week 8',
    mark: '8',
    mood: 'Tired',
    quote: '“Motivation has left the chat.”',
    title: 'Find your people.',
    body: 'Match 1-to-1 with a reliable coursemate, or join a Course Pod of up to five.',
    to: '/pods-matching',
    cta: 'How matching works',
    scene: 'match',
    color: 'bg-oatDeep'
  },
  {
    name: 'Exam week',
    mark: '!',
    mood: 'Ready',
    quote: '“Bring it on.”',
    title: 'Walk in prepared.',
    body: 'Test yourself in Study Mode or Humane Exam Mode until the questions start to feel familiar.',
    to: '/auth/signup',
    cta: 'Start free',
    scene: 'practice',
    color: 'bg-wineMuted'
  }
];

/** Four weeks side by side, all in sight. Point at one, tap it or tab to it and it opens while the others make room. */
export function SemesterPanels() {
  const [open, setOpen] = useState(0);
  const waiting = useRef(0);
  useEffect(() => () => window.clearTimeout(waiting.current), []);

  return (
    <div className="weeks-room">
      <ol className="weeks">
        {WEEKS.map((week, i) => (
          <li
            key={week.name}
            data-open={i === open}
            className={`week ${week.color}`}
            onPointerEnter={(e) => {
              // Only side by side: stacked panels would jump under the mouse. The short wait ignores a mouse passing through.
              if (e.pointerType !== 'mouse' || !window.matchMedia('(min-width: 1200px)').matches) return;
              waiting.current = window.setTimeout(() => setOpen(i), 110);
            }}
            onPointerLeave={() => window.clearTimeout(waiting.current)}
          >
            <h3>
              <button type="button" aria-expanded={i === open} aria-controls={`week-${i}`} onClick={() => setOpen(i)} className="week-tab">
                <span className="week-name">{week.name}</span>
                <span aria-hidden="true" className="week-mark">
                  {week.mark}
                </span>
                <span className="week-mood">{week.mood}</span>
              </button>
            </h3>
            <div id={`week-${i}`} inert={i !== open} className="week-body">
              <div className="week-inside">
                <div className="week-words">
                  <p className="t-heading">{week.quote}</p>
                  <p className="t-body mt-3">
                    <strong className="font-semibold text-ink">{week.title}</strong> {week.body}
                  </p>
                  <Link to={week.to} className="link-arrow mt-2">
                    {week.cta}
                    <ArrowRight size={18} aria-hidden="true" />
                  </Link>
                </div>
                <StepScene kind={week.scene} />
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

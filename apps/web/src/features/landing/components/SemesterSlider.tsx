import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { Buddy, type BuddyKind, type BuddyMood } from './Buddy';

const STAGES: {
  when: string;
  feeling: string;
  title: string;
  body: string;
  to: string;
  cta: string;
  kind: BuddyKind;
  mood: BuddyMood;
  color: string;
}[] = [
  {
    when: 'Week 1',
    feeling: '“New semester, new me.”',
    title: 'Pick your courses',
    body: 'Choose your level and track. Your shelf and matching pool are ready in under two minutes.',
    to: '/courses',
    cta: 'Explore courses',
    kind: 'puff',
    mood: 'happy',
    color: 'var(--color-mint)'
  },
  {
    when: 'Week 4',
    feeling: '“Which group chat was that PDF in?”',
    title: 'Save your materials',
    body: 'Handouts, topic checklists and past questions sit under their course code. Save them in the app and they open offline for 60 days.',
    to: '/how-it-works',
    cta: 'See how it works',
    kind: 'paper',
    mood: 'worried',
    color: 'var(--color-sky)'
  },
  {
    when: 'Week 8',
    feeling: '“Motivation has left the chat.”',
    title: 'Find your people',
    body: 'Match 1-to-1 with a reliable coursemate, or join a Course Pod of up to five.',
    to: '/pods-matching',
    cta: 'How matching works',
    kind: 'mug',
    mood: 'sleepy',
    color: 'var(--color-tango)'
  },
  {
    when: 'Exam week',
    feeling: '“Bring it on.”',
    title: 'Walk in prepared',
    body: 'Test yourself in Study Mode or Humane Exam Mode until the questions start to feel familiar.',
    to: '/auth/signup',
    cta: 'Start free',
    kind: 'book',
    mood: 'smug',
    color: 'var(--color-sun)'
  }
];

/** Drag through the semester: the mood changes, and so does what AcadHub does for you. */
export function SemesterSlider() {
  const [value, setValue] = useState(0);
  const at = Math.round(value);
  const stage = STAGES[at]!;

  return (
    <div>
      <div
        className="rounded-[36px] p-6 sm:p-10 lg:p-14 grid sm:grid-cols-[200px_minmax(0,1fr)] lg:grid-cols-[320px_minmax(0,1fr)] items-center gap-6 lg:gap-16 transition-colors duration-500"
        style={{ backgroundColor: stage.color }}
      >
        <div key={`buddy-${at}`} className="pop-in justify-self-center">
          <Buddy
            kind={stage.kind}
            mood={stage.mood}
            className="wobble w-36 sm:w-48 lg:w-72 aspect-square"
          />
        </div>
        <div key={`text-${at}`} aria-live="polite" className="pop-in min-h-[272px] sm:min-h-[256px] flex flex-col justify-center">
          <p className="text-lg font-semibold">{stage.feeling}</p>
          <h3 className="t-title mt-2">{stage.title}</h3>
          <p className="mt-3 text-lg max-w-[46ch]">{stage.body}</p>
          <Link to={stage.to} className="btn btn-ink mt-6 self-start">
            {stage.cta}
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </div>
      <div className="mt-8 px-1">
        <input
          type="range"
          min={0}
          max={3}
          step={0.01}
          value={value}
          onChange={(e) => setValue(Number(e.target.value))}
          onPointerUp={() => setValue(Math.round(value))}
          onKeyDown={(e) => {
            const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
            if (!step) return;
            e.preventDefault();
            setValue(Math.min(3, Math.max(0, at + step)));
          }}
          aria-label="Move through the semester"
          aria-valuetext={`${stage.when}: ${stage.title}`}
          className="fun-range w-full"
          style={{ '--fill': `${(value / 3) * 100}%` } as React.CSSProperties}
        />
        <div className="mt-1 flex justify-between">
          {STAGES.map((s, i) => (
            <button
              key={s.when}
              type="button"
              aria-pressed={i === at}
              onClick={() => setValue(i)}
              className={`min-h-11 text-sm sm:text-base font-bold cursor-pointer transition-colors ${i === at ? 'text-wine' : 'text-slateWarm hover:text-ink'}`}
            >
              {s.when}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

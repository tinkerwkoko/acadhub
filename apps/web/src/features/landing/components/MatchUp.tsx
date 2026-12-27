import { useState } from 'react';
import { Check, Shuffle } from 'lucide-react';

const ASKS = [
  { key: 'course', label: 'Course', options: ['CSC 301', 'CSC 305', 'CSC 311'] },
  { key: 'time', label: 'Best time', options: ['Early Mornings', 'Weekday Evenings', 'Late Nights'] },
  { key: 'style', label: 'Style', options: ['Quiet', 'Discussion', 'Mixed'] }
] as const;

/** Examples, named by habit and never by a made-up name. */
const COURSEMATES = [
  { role: 'The night reader', picks: ['CSC 301', 'Late Nights', 'Quiet'] },
  { role: 'The explainer', picks: ['CSC 305', 'Weekday Evenings', 'Discussion'] },
  { role: 'The early bird', picks: ['CSC 311', 'Early Mornings', 'Mixed'] }
];

const RESULT = ['Nothing in common yet', 'One thing in common', 'Two things in common', 'You two should talk'];

/** You and an example coursemate as two halves of one card. Every answer you share pulls the halves closer. */
export function MatchUp() {
  const [mine, setMine] = useState<string[]>(['CSC 301', 'Weekday Evenings', 'Quiet']);
  const [who, setWho] = useState(0);
  const mate = COURSEMATES[who]!;
  const same = mate.picks.map((pick, i) => pick === mine[i]);
  const count = same.filter(Boolean).length;

  const half = (title: string, picks: string[], side: 'left' | 'right') => (
    <div className={`match-half match-${side}`}>
      <p className="flex min-h-12 items-end font-semibold leading-tight">{title}</p>
      <ul className="mt-4 space-y-2">
        {picks.map((pick, i) => (
          <li key={ASKS[i]!.key} className="match-row" data-same={same[i]}>
            {pick}
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-x-12">
      <div className="lg:col-span-6">
        <h2 className="t-title">Find your kind of reader</h2>
        <p className="t-body mt-4 !max-w-[46ch]">
          Tell us your courses, your best time and how you like to read. You see coursemates who fit, and the reasons why.
        </p>
        <div className="mt-8 space-y-5">
          {ASKS.map((ask, i) => (
            <div key={ask.key} role="group" aria-label={ask.label}>
              <p className="text-sm font-semibold text-slateWarm">{ask.label}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {ask.options.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={mine[i] === option}
                    onClick={() => setMine(mine.map((m, n) => (n === i ? option : m)))}
                    className="pick"
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="lg:col-span-6">
        <div className="match" data-count={count}>
          {half('You', mine, 'left')}
          <span className="match-seal" aria-hidden="true">
            <Check size={26} strokeWidth={3} />
          </span>
          <div key={who} className="contents">
            {half(mate.role, mate.picks, 'right')}
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
          <p role="status" className="text-base font-semibold">
            {RESULT[count]}
          </p>
          <button type="button" onClick={() => setWho((who + 1) % COURSEMATES.length)} className="btn btn-quiet">
            <Shuffle size={18} aria-hidden="true" />
            Try another coursemate
          </button>
        </div>
        <p className="mt-3 text-center text-sm text-slateWarm">Example coursemates</p>
      </div>
    </div>
  );
}

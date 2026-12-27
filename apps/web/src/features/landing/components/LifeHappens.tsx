import { useState } from 'react';
import { BatteryLow, Check, GraduationCap, Phone } from 'lucide-react';

const EXCUSES = [
  { icon: Phone, label: 'Mum is calling', gone: 'Pick up. She will ask if you have eaten.' },
  { icon: BatteryLow, label: 'Battery died', gone: 'Go and find light. No rush.' },
  { icon: GraduationCap, label: 'Class is starting', gone: 'Run. You are already late.' }
];

const ANSWERS = ['B', 'A', 'D', null, null];

/** Leave the quiz for any reason and come back to the same answers, as the app does. An example, and nothing is stored. */
export function LifeHappens({ children }: { children: React.ReactNode }) {
  const [away, setAway] = useState<number | null>(null);
  const [back, setBack] = useState(false);
  const excuse = away === null ? null : EXCUSES[away]!;

  return (
    <div className="grid items-center gap-x-12 gap-y-10 lg:grid-cols-12">
      <div className="lg:col-span-5">
        {children}
        <p className="mt-7 text-sm font-semibold text-slateWarm">Interrupt this quiz</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {EXCUSES.map((e, i) => (
            <button key={e.label} type="button" aria-pressed={away === i} onClick={() => setAway(i)} className="pick inline-flex items-center gap-2">
              <e.icon size={18} aria-hidden="true" />
              {e.label}
            </button>
          ))}
        </div>
      </div>

      <div className="lg:col-span-6 lg:col-start-7">
        <div className="away" data-away={away !== null}>
          <div className="away-quiz" inert={away !== null}>
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="t-subheading">CSC 305 quiz</h3>
              <p className="text-sm text-slateWarm">Example</p>
            </div>
            <ol className="mt-4">
              {ANSWERS.map((answer, i) => (
                <li key={i} className="flex min-h-12 items-center justify-between gap-4 border-t border-divider">
                  <span className={answer ? 'font-semibold' : 'text-slateWarm'}>Question {i + 1}</span>
                  {answer ? (
                    <span className="grid size-8 place-items-center rounded-full bg-wine text-sm font-semibold text-white">{answer}</span>
                  ) : (
                    <span className="size-8 rounded-full border-2 border-dashed border-wineMuted" />
                  )}
                </li>
              ))}
            </ol>
            <p className="mt-3 flex items-center gap-2 text-base font-semibold">
              <Check size={18} strokeWidth={3} aria-hidden="true" className="text-wine" />
              {back ? 'Welcome back. 3 of 5, still saved' : '3 of 5 answered, saved'}
            </p>
          </div>
          <div className="away-note" role="status">
            {excuse ? (
              <div key={away} className="pop-in">
                <excuse.icon size={36} strokeWidth={1.75} aria-hidden="true" className="mx-auto text-wine" />
                <p className="mx-auto mt-4 max-w-[22ch] text-xl font-semibold leading-snug">{excuse.gone}</p>
                <button
                  type="button"
                  onClick={() => {
                    setAway(null);
                    setBack(true);
                  }}
                  className="btn btn-primary mt-6"
                >
                  I am back
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

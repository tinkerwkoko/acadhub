import { Check } from 'lucide-react';
import { Paper } from '../landing/components/Papers';

/** The form on one side and a picture of what is waiting on the other. Phones get the form alone. */
export function AuthFrame({ aside, wide = false, children }: { aside: React.ReactNode; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={`page grid flex-1 gap-10 pb-10 lg:gap-14 ${wide ? 'lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]' : 'lg:grid-cols-2'}`}>
      <div className={wide ? 'mx-auto w-full min-w-0 max-w-[620px] py-4' : 'step-enter mx-auto w-full max-w-[440px] py-6 sm:py-12 lg:self-center lg:py-8'}>{children}</div>
      <div className="sticky top-6 hidden h-[calc(100svh-116px)] min-h-[560px] place-items-center self-start overflow-hidden rounded-[36px] bg-oat p-8 lg:grid">{aside}</div>
    </div>
  );
}

const STEPS = ['Create your account', 'Confirm your email', 'Pick your courses', 'Open your first past question'];

/** Fills in as a new student signs up: their name as they type it, then a tick for every step behind them. */
export function SemesterCard({ name, done }: { name: string; done: number }) {
  const first = name.trim().split(/\s+/)[0];
  return (
    <>
      <span className="absolute left-[4%] top-[7%] text-[15px]">
        <Paper kind="past" className="-rotate-6" />
      </span>
      <span className="absolute bottom-[5%] right-[4%] text-[15px]">
        <Paper kind="checklist" className="rotate-6" />
      </span>
      <div className="paper relative w-full max-w-[380px] rotate-1 !p-8">
        <p className="t-heading break-words">{first ? `${first}’s semester` : 'Your semester'}</p>
        <ol className="mt-5">
          {STEPS.map((step, i) => (
            <li key={step} aria-current={i === done ? 'step' : undefined} className="flex items-center gap-4 border-t border-divider py-3.5 first:border-t-0">
              <span
                className={`grid size-9 shrink-0 place-items-center rounded-full font-semibold ${
                  i < done ? 'bg-wine text-white' : i === done ? 'bg-wineSoft text-wine' : 'bg-oat text-slateWarm'
                }`}
              >
                {i < done ? <Check size={18} strokeWidth={3} aria-label="Done" /> : i + 1}
              </span>
              <span className={i === done ? 'text-lg font-semibold' : 'text-lg text-slateWarm'}>{step}</span>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}

/** For students coming back: the papers they left on the table. */
export function PapersWaiting() {
  return (
    <div className="grid justify-items-center gap-10">
      <p className="t-title max-w-[14ch] text-center text-oxblood">That past question will not read itself.</p>
      <div aria-hidden="true" className="flex text-[14px]">
        <Paper kind="quiz" className="-mr-16 translate-y-6 -rotate-6" />
        <Paper kind="past" className="z-10 min-h-[19em]" />
        <Paper kind="pod" className="-ml-16 hidden translate-y-10 rotate-6 xl:block" />
      </div>
    </div>
  );
}

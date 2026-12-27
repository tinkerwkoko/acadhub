import { useState } from 'react';
import { Check, Mic } from 'lucide-react';

/** The study papers used as pictures on the website. Decoration only: the same things are said in the copy beside them. */
export type PaperKind = 'courses' | 'past' | 'checklist' | 'pod' | 'quiz';

const Lines = ({ widths }: { widths: string[] }) => (
  <span className="grid gap-[0.55em]">
    {widths.map((width, i) => (
      <span key={i} className="play-draw block h-[0.4em] rounded-full bg-oat" style={{ width }} />
    ))}
  </span>
);

const Head = ({ kind, title }: { kind: string; title: string }) => (
  <span className="mb-[1em] block">
    <span className="block text-[0.8em] font-bold text-wine">{kind}</span>
    <span className="mt-[0.2em] block font-serif text-[1.25em] font-semibold leading-tight">{title}</span>
  </span>
);

const Tick = ({ on, children }: { on?: boolean; children: React.ReactNode }) => (
  <span className="flex items-center gap-[0.6em] py-[0.42em] font-semibold">
    <span className={`grid size-[1.4em] shrink-0 place-items-center rounded-[0.4em] ${on ? 'bg-wine text-white' : 'bg-oat'}`}>
      {on ? <Check className="play-pop size-[0.9em]" strokeWidth={3.5} /> : null}
    </span>
    <span className={on ? '' : 'text-slateWarm'}>{children}</span>
  </span>
);

const PAPERS: Record<PaperKind, React.ReactNode> = {
  courses: (
    <>
      <Head kind="First semester" title="My courses" />
      <Tick on>CSC 301</Tick>
      <Tick on>CSC 305</Tick>
      <Tick on>CSC 311</Tick>
      <Tick>CSC 309</Tick>
    </>
  ),
  past: (
    <>
      <Head kind="Past question" title="CSC 301" />
      <span className="mb-[0.6em] block font-semibold">Answer question 1 and any other three.</span>
      <Lines widths={['100%', '92%', '64%']} />
      <span className="mt-[1.1em] block">
        <Lines widths={['96%', '100%', '78%', '42%']} />
      </span>
    </>
  ),
  checklist: (
    <>
      <Head kind="Topic checklist" title="Data structures" />
      <Tick on>Linked lists</Tick>
      <Tick on>Stacks, queues</Tick>
      <Tick on>Trees</Tick>
      <Tick>Hashing</Tick>
    </>
  ),
  pod: (
    <>
      <Head kind="Course Pod" title="Four in, one seat left" />
      <span className="flex">
        {['bg-wine', 'bg-wineMuted', 'bg-oatDeep', 'bg-oxblood', ''].map((color, i) => (
          <span key={i} className={`play-pop -mr-[0.4em] size-[2.6em] rounded-full border-[0.2em] ${color ? `border-white ${color}` : 'border-dashed border-wineMuted bg-white'}`} />
        ))}
      </span>
      <span className="mt-[1.1em] flex items-center gap-[0.6em] rounded-full bg-oat p-[0.45em] pr-[1em]">
        <span className="grid size-[2.1em] shrink-0 place-items-center rounded-full bg-wine text-white">
          <Mic className="size-[1.1em]" />
        </span>
        <span className="flex flex-1 items-center justify-between">
          {[5, 9, 14, 8, 12, 16, 7, 11, 5, 9, 6].map((h, i) => (
            <span key={i} className="play-talk w-[0.2em] rounded-full bg-wine" style={{ height: `${h / 12}em` }} />
          ))}
        </span>
      </span>
    </>
  ),
  quiz: (
    <>
      <Head kind="Practice quiz" title="Which sort stays O(n log n)?" />
      {['Quicksort', 'Merge sort', 'Bubble sort'].map((option) => (
        <span
          key={option}
          className={`mb-[0.5em] flex items-center justify-between rounded-[0.7em] px-[0.8em] py-[0.5em] font-semibold ${option === 'Merge sort' ? 'bg-emerald-100' : 'bg-oatSoft'}`}
        >
          {option}
          {option === 'Merge sort' ? <Check className="play-pop size-[1.1em]" strokeWidth={3} /> : null}
        </span>
      ))}
    </>
  )
};

/** One sheet. Everything inside is sized in em, so the font size sets the size of the paper. */
export function Paper({ kind, className = '' }: { kind: PaperKind; className?: string }) {
  return (
    <span aria-hidden="true" className={`paper block w-[15em] shrink-0 text-left leading-snug text-ink ${className}`}>
      {PAPERS[kind]}
    </span>
  );
}

const FAN: { kind: PaperKind; place: string; tilt: string }[] = [
  { kind: 'courses', place: 'relative hidden md:block', tilt: '-rotate-6 translate-y-10' },
  { kind: 'past', place: 'relative', tilt: '-rotate-3 translate-y-4' },
  { kind: 'checklist', place: 'relative z-10', tilt: 'rotate-1' },
  { kind: 'quiz', place: 'relative hidden sm:block', tilt: 'rotate-3 translate-y-5' },
  { kind: 'pod', place: 'relative hidden md:block', tilt: 'rotate-6 translate-y-11' }
];

/** Papers tucked behind the edge of the next section. Point at one, or tap it, and it pops up and plays. */
export function PaperFan() {
  const [up, setUp] = useState<number | null>(null);
  return (
    <div aria-hidden="true" className="flex h-[240px] lg:h-[250px] items-start justify-center text-[14px] lg:text-[17px]">
      {FAN.map((p, i) => (
        <span
          key={p.kind}
          data-up={up === i || undefined}
          onPointerEnter={(e) => e.pointerType === 'mouse' && setUp(i)}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setUp(null)}
          onPointerUp={(e) => e.pointerType !== 'mouse' && setUp(up === i ? null : i)}
          className={`paper-slot deal ${p.place}`}
          style={{ animationDelay: `${250 + Math.abs(i - 2) * 110}ms`, translate: up === null || up === i ? undefined : `${i < up ? -14 : 14}px 0` }}
        >
          <Paper kind={p.kind} className={`paper-lift -mx-1.5 min-h-[21em] ${p.tilt}`} />
        </span>
      ))}
    </div>
  );
}

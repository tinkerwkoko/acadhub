import { Check, FileText } from 'lucide-react';

/** One small picture of the app per step. Decoration: the card's own text says the same thing. */
export type SceneKind = 'courses' | 'materials' | 'match' | 'practice';

const nth = (i: number) => ({ '--i': i }) as React.CSSProperties;

const Tick = ({ i }: { i: number }) => (
  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-oat">
    <span className="scene-pop grid size-6 place-items-center rounded-full bg-wine text-white" style={nth(i)}>
      <Check size={14} strokeWidth={3} />
    </span>
  </span>
);

const Chip = ({ on, children }: { on?: boolean; children: React.ReactNode }) => (
  <span className={`rounded-full px-3 py-1.5 text-sm font-semibold ${on ? 'bg-wineSoft text-wine' : 'bg-oatSoft text-slateWarm'}`}>{children}</span>
);

/** On a phone two rows are enough, so the third one waits for a wider screen. */
const Row = ({ i, children }: { i: number; children: React.ReactNode }) => (
  <span className={`items-center gap-3 border-t border-divider py-2.5 ${i > 1 ? 'hidden md:flex' : 'flex'}`}>{children}</span>
);

const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const YOU = [1, 3, 5];
const THEM = [0, 1, 3];

const SCENES: Record<SceneKind, React.ReactNode> = {
  courses: (
    <>
      <span className="flex gap-2 overflow-hidden whitespace-nowrap pb-3 md:pb-4">
        <Chip on>300 level</Chip>
        <Chip on>Full-Time</Chip>
        <span className="hidden lg:flex">
          <Chip>Part-Time</Chip>
        </span>
      </span>
      {['Data Structures & Algorithms', 'Operating Systems', 'Design & Analysis of Algorithms'].map((name, i) => (
        <Row key={name} i={i}>
          <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
          <Tick i={i} />
        </Row>
      ))}
    </>
  ),
  materials: (
    <>
      <span className="block pb-3 md:pb-4 font-semibold">CSC 301 shelf</span>
      {[
        ['Second semester exam', 'Past question'],
        ['Linked lists', 'Lecture note'],
        ['Trees worksheet', 'Handout']
      ].map(([name, kind], i) => (
        <Row key={name} i={i}>
          <FileText size={20} className="shrink-0 text-wine" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{name}</span>
            <span className="hidden md:block text-sm text-slateWarm">{kind}, saved offline</span>
          </span>
          <Tick i={i} />
        </Row>
      ))}
    </>
  ),
  match: (
    <>
      <span className="block pb-3 md:pb-4 font-semibold">You both read on Tuesday and Thursday</span>
      <span className="grid grid-cols-[auto_repeat(7,minmax(0,1fr))] items-center gap-1.5 sm:gap-2 text-center text-sm">
        <span />
        {DAYS.map((d, i) => (
          <span key={i} className="text-slateWarm">
            {d}
          </span>
        ))}
        {(
          [
            ['You', YOU],
            ['Them', THEM]
          ] as const
        ).map(([who, free]) => [
          <span key={who} className="pr-2 text-left font-semibold">
            {who}
          </span>,
          ...DAYS.map((_, i) => (
            <span key={who + i} className={`h-8 md:h-12 rounded-lg ${free.includes(i) ? 'bg-wineMuted' : 'bg-oatSoft'}`}>
              {YOU.includes(i) && THEM.includes(i) ? <span className="scene-pop block size-full rounded-lg bg-wine" style={nth(i)} /> : null}
            </span>
          ))
        ])}
      </span>
    </>
  ),
  practice: (
    <>
      <span className="block pb-3 md:pb-4 font-semibold">CSC 301 practice</span>
      {(
        [
          ['Linked lists', 0.95],
          ['Trees', 0.8],
          ['Hashing', 0.55]
        ] as const
      ).map(([topic, score], i) => (
        <span key={topic} className={`border-t border-divider py-2.5 md:py-3.5 ${i > 1 ? 'hidden md:block' : 'block'}`}>
          <span className="flex justify-between gap-3">
            <span className="font-semibold">{topic}</span>
            <span className="text-sm text-slateWarm">{score > 0.7 ? 'Ready' : 'One more round'}</span>
          </span>
          <span className="mt-2 block h-2 overflow-hidden rounded-full bg-oat">
            <span className="block h-full" style={{ width: `${score * 100}%` }}>
              <span className="scene-fill block h-full rounded-full bg-wine" style={nth(i)} />
            </span>
          </span>
        </span>
      ))}
    </>
  )
};

export function StepScene({ kind }: { kind: SceneKind }) {
  return (
    <span aria-hidden="true" className="block rounded-2xl bg-white p-4 sm:p-6 text-base shadow-[var(--shadow-card)]">
      {SCENES[kind]}
    </span>
  );
}

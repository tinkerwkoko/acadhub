import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Check, X } from 'lucide-react';
import { ScrollReveal } from '../../../components/ScrollReveal';

const CARDS = [
  { code: 'CSC 301', says: 'The last thing you push onto a stack is the first thing to come off.', answer: true, why: 'Last in, first out. Like the plate on top of the pile.' },
  { code: 'CSC 311', says: 'Quicksort is O(n log n), no matter the input.', answer: false, why: 'Unlucky pivots can drag it down to O(n²).' },
  { code: 'CSC 305', says: 'Giving a program more memory frames can cause more page faults.', answer: true, why: 'With first in, first out it can. That surprise is called Belady’s anomaly.' },
  { code: 'CSC 301', says: 'A hash table keeps its keys in sorted order.', answer: false, why: 'Hashing scatters the keys. If you need order, use a balanced tree.' },
  { code: 'CSC 311', says: 'Binary search works on any list you give it.', answer: false, why: 'Only a sorted one. Otherwise it throws away the wrong half.' }
];

const TOTAL = CARDS.length;
/** How far a card must be dragged, in px, before letting go counts as an answer. */
const THROW = 80;
const CONFETTI = ['var(--color-wine)', 'var(--color-oatDeep)', 'var(--color-wineMuted)'];

function place(offset: number, left: boolean, drag: number) {
  if (offset < 0) return `translateX(${left ? -140 : 140}%) rotate(${left ? -18 : 18}deg)`;
  if (offset === 0) return `translateX(${drag}px) rotate(${drag / 18}deg)`;
  return [`rotate(4deg) translateY(6px)`, `rotate(-5deg) translateY(10px)`][offset - 1] ?? 'rotate(-5deg) translateY(10px) scale(0.96)';
}

/** Five statements to throw left (False) or right (True). Each card flips to say why, and the sheet beside it is shaded and marked. Nothing is stored. */
export function TrueFalseDeck({ children }: { children: React.ReactNode }) {
  const [at, setAt] = useState(0);
  const [picks, setPicks] = useState<boolean[]>([]);
  const [drag, setDrag] = useState<number | null>(null);
  const startX = useRef(0);
  const nextRef = useRef<HTMLButtonElement>(null);
  const falseRef = useRef<HTMLButtonElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);

  const answered = picks.length > at;
  const done = at === TOTAL;
  const score = picks.filter((pick, i) => pick === CARDS[i]?.answer).length;
  const leaning = drag === null || Math.abs(drag) < THROW ? null : drag > 0;

  // The buttons a keyboard user needs next only become reachable after the state changes.
  const focusSoon = (ref: React.RefObject<HTMLButtonElement | null>) => requestAnimationFrame(() => ref.current?.focus({ preventScroll: true }));

  const answer = (pick: boolean) => {
    if (answered || done) return;
    setPicks([...picks, pick]);
    focusSoon(nextRef);
  };
  const next = () => {
    setAt(at + 1);
    focusSoon(at + 1 === TOTAL ? againRef : falseRef);
  };
  const again = () => {
    setAt(0);
    setPicks([]);
    focusSoon(falseRef);
  };

  const choice = (value: boolean) => {
    const Icon = value ? Check : X;
    const chosen = answered && picks[at] === value;
    return (
      <button
        ref={value ? undefined : falseRef}
        type="button"
        aria-disabled={answered}
        onClick={() => answer(value)}
        className={`deck-choice ${value ? 'deck-true' : 'deck-false'} ${done ? 'invisible' : ''} ${
          leaning === value || chosen ? 'bg-wine text-white scale-105' : answered ? 'bg-white opacity-45' : 'bg-white hover:bg-wineSoft cursor-pointer'
        }`}
      >
        <Icon size={28} strokeWidth={2.5} aria-hidden="true" />
        {value ? 'True' : 'False'}
      </button>
    );
  };

  return (
    <div className="quiz">
      <ScrollReveal effect="stagger" className="quiz-intro">
        {children}
      </ScrollReveal>
      <ScrollReveal effect="side" className="quiz-deck deck">
        {choice(false)}
        <div className="deck-pile">
          {CARDS.map((card, i) => {
            const offset = i - at;
            const current = offset === 0;
            const flipped = picks.length > i;
            const right = picks[i] === card.answer;
            return (
              <div
                key={card.says}
                inert={!current}
                className="deck-card"
                style={{
                  zIndex: TOTAL - i,
                  opacity: offset < 0 || offset > 2 ? 0 : 1,
                  transform: place(offset, picks[i] === false, current && drag !== null ? drag : 0),
                  transition: current && drag !== null ? 'none' : undefined
                }}
                onPointerDown={(e) => {
                  if (!current || answered || e.button !== 0) return;
                  startX.current = e.clientX;
                  setDrag(0);
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (current && drag !== null) setDrag(e.clientX - startX.current);
                }}
                onPointerUp={() => {
                  if (!current || drag === null) return;
                  setDrag(null);
                  if (leaning !== null) answer(leaning);
                }}
                onPointerCancel={() => setDrag(null)}
              >
                <div className="deck-flip" data-flipped={flipped}>
                  <div aria-hidden={flipped} className="deck-face bg-white">
                    <p className="flex justify-between text-sm text-slateWarm">
                      <span>{card.code}</span>
                      <span>
                        {i + 1} of {TOTAL}
                      </span>
                    </p>
                    <h3 className="t-heading">{card.says}</h3>
                    <p className="text-sm text-slateWarm">Throw it left or right, or tap a button.</p>
                  </div>
                  <div inert={!flipped} className={`deck-face deck-back ${right ? 'bg-wineSoft' : 'bg-white'}`}>
                    <p className="flex items-center gap-2 text-base font-semibold">
                      <span className={`grid size-8 place-items-center rounded-full ${right ? 'bg-wine text-white' : 'bg-oat'}`}>
                        {card.answer ? <Check size={16} strokeWidth={3} aria-hidden="true" /> : <X size={16} strokeWidth={3} aria-hidden="true" />}
                      </span>
                      It is {card.answer ? 'true' : 'false'}
                    </p>
                    <div>
                      <h3 className="t-heading">{right ? 'You got it' : 'Got you there'}</h3>
                      <p className="t-lead mt-3">{card.why}</p>
                    </div>
                    <button ref={current ? nextRef : undefined} type="button" onClick={next} className="btn btn-primary">
                      {i + 1 < TOTAL ? 'Next card' : 'See my score'}
                      <ArrowRight size={18} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          <div inert={!done} className="deck-card" style={{ opacity: done ? 1 : 0, transform: done ? 'none' : 'scale(0.92)' }}>
            <div className="deck-face items-center bg-white text-center">
              <p className="text-sm text-slateWarm">Your script</p>
              <div>
                <p className="relative mx-auto grid h-28 w-44 place-items-center text-wine">
                  {done ? (
                    <svg aria-hidden="true" viewBox="0 0 176 112" className="strike absolute inset-0 size-full">
                      <path d="M150 26 C110 2 40 4 18 38 C-4 74 44 106 98 102 C150 98 180 66 158 36 C146 20 118 12 92 14" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
                    </svg>
                  ) : null}
                  <span className="t-title">
                    {score} / {TOTAL}
                  </span>
                </p>
                <h3 className="t-subheading mt-4">{score === TOTAL ? 'Show off' : score >= 3 ? 'You have been reading' : 'That is what practice is for'}</h3>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <button ref={againRef} type="button" onClick={again} className="btn btn-quiet">
                  Go again
                </button>
                <Link to="/auth/signup" className="btn btn-primary">
                  Start free
                </Link>
              </div>
            </div>
          </div>

          {answered && picks[at] === CARDS[at]?.answer ? (
            <span key={at} aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/3 z-10">
              {Array.from({ length: 22 }, (_, i) => (
                <i
                  key={i}
                  className="confetti"
                  style={
                    {
                      '--dx': `${Math.cos(i * 2.4) * (110 + (i % 5) * 42)}px`,
                      '--dy': `${Math.sin(i * 2.4) * (70 + (i % 4) * 30) - 90}px`,
                      '--turn': `${i * 97}deg`,
                      backgroundColor: CONFETTI[i % CONFETTI.length]
                    } as React.CSSProperties
                  }
                />
              ))}
            </span>
          ) : null}
        </div>
        {choice(true)}
      </ScrollReveal>

      <ScrollReveal delayMs={160} className="quiz-sheet">
        <div className="sheet">
          <p className="flex items-baseline justify-between gap-4">
            <span className="font-semibold">Answer sheet</span>
            <span className="text-sm text-slateWarm">{done ? 'Pens down' : 'We mark as you go'}</span>
          </p>
          <ol aria-label="Your answers" className="cascade mt-3">
            {CARDS.map((card, i) => {
              const marked = picks.length > i;
              const right = picks[i] === card.answer;
              return (
                <li key={card.says} className={`sheet-row ${i === at ? 'bg-wineSoft' : ''}`}>
                  <span className="sr-only">
                    Card {i + 1}: {!marked ? 'not answered' : right ? 'right' : 'wrong'}
                  </span>
                  <span aria-hidden="true" className="w-4 font-semibold">
                    {i + 1}
                  </span>
                  <span aria-hidden="true" className="flex-1 text-slateWarm">
                    {card.code}
                  </span>
                  {[true, false].map((value) => (
                    <span key={String(value)} aria-hidden="true" className={`sheet-bubble ${marked && picks[i] === value ? 'sheet-shaded' : ''}`}>
                      {value ? 'T' : 'F'}
                    </span>
                  ))}
                  <span aria-hidden="true" className="grid w-7 place-items-center text-wine">
                    {marked ? right ? <Check size={24} strokeWidth={3} className="pop-in" /> : <X size={24} strokeWidth={3} className="pop-in" /> : null}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="mt-3 flex items-baseline justify-between border-t-2 border-dotted border-oatDeep pt-4">
            <span className="text-slateWarm">Score</span>
            <span key={score} className="t-subheading pop-in">
              {score} / {TOTAL}
            </span>
          </p>
        </div>
      </ScrollReveal>
      <p role="status" className="sr-only">
        {done ? `You scored ${score} out of ${TOTAL}.` : answered ? `${picks[at] === CARDS[at]?.answer ? 'Right' : 'Wrong'}. ${CARDS[at]?.why}` : ''}
      </p>
    </div>
  );
}

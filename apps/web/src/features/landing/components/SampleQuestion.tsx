import { useState } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import { Buddy } from './Buddy';

const QUESTIONS = [
  {
    ask: 'You need to find a student record by matric number in constant time on average. Which structure fits best?',
    answer: 1,
    options: [
      { text: 'Linked list', why: 'A linked list checks one record after another, so lookups slow down as the list grows.' },
      { text: 'Hash table', why: 'Hashing the matric number points almost straight at the record, however many students there are.' },
      { text: 'Balanced binary search tree', why: 'Close. A balanced tree finds it in O(log n), which is fast but not constant time.' },
      { text: 'Stack', why: 'A stack only gives you the item on top. Anything deeper has to be popped first.' }
    ]
  },
  {
    ask: 'Which sorting algorithm stays O(n log n) even in the worst case?',
    answer: 2,
    options: [
      { text: 'Quicksort', why: 'Fast on average, but unlucky pivots can drag it down to O(n²).' },
      { text: 'Insertion sort', why: 'Lovely on small or nearly sorted lists, O(n²) in the worst case.' },
      { text: 'Merge sort', why: 'It always halves the list and merges in linear time, so the input order cannot hurt it.' },
      { text: 'Bubble sort', why: 'Everyone’s first sort, but O(n²) in the worst case.' }
    ]
  },
  {
    ask: 'With which page replacement policy can adding more frames cause more page faults?',
    answer: 0,
    options: [
      { text: 'First in, first out', why: 'Yes. That surprise is called Belady’s anomaly, and FIFO can suffer from it.' },
      { text: 'Least recently used', why: 'LRU is a stack algorithm, so extra frames never make it worse.' },
      { text: 'Optimal', why: 'Optimal is also a stack algorithm, so extra frames never make it worse.' }
    ]
  }
];

const CONFETTI = ['var(--color-sun)', 'var(--color-bubble)', 'var(--color-tango)', 'var(--color-mint)', 'var(--color-wine)'];

/** Working questions so visitors can feel Study Mode before signing up. Nothing is stored. */
export function SampleQuestion() {
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const question = QUESTIONS[at];

  if (!question) {
    return (
      <div className="pop-in rounded-[32px] bg-white p-8 text-center shadow-[var(--shadow-card)]">
        <Buddy kind="book" mood={score > 1 ? 'smug' : 'happy'} className="wobble mx-auto w-36 aspect-square" />
        <h3 className="t-heading mt-4">
          {score} out of {QUESTIONS.length}
        </h3>
        <p className="mt-2 text-base text-slateWarm">
          {score === QUESTIONS.length ? 'Show off. Now do it in the exam hall.' : 'Not bad. That is what practice is for.'}
        </p>
        <button
          type="button"
          onClick={() => {
            setAt(0);
            setPicked(null);
            setScore(0);
          }}
          className="btn btn-quiet mt-6"
        >
          Go again
        </button>
      </div>
    );
  }

  const correct = picked === question.answer;
  return (
    <div className="relative rounded-[32px] bg-white p-6 sm:p-8 shadow-[var(--shadow-card)]">
      <Buddy
        key={picked ?? 'waiting'}
        kind="calc"
        mood={picked === null ? 'smug' : correct ? 'happy' : 'shock'}
        className={`absolute -top-14 right-6 w-24 aspect-square ${picked === null ? '' : correct ? 'hop' : 'shiver'}`}
      />
      {correct ? (
        <span key={at} aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/3">
          {Array.from({ length: 22 }, (_, i) => (
            <i
              key={i}
              className="confetti"
              style={
                {
                  '--dx': `${Math.cos(i * 2.4) * (90 + (i % 5) * 42)}px`,
                  '--dy': `${Math.sin(i * 2.4) * (70 + (i % 4) * 30) - 90}px`,
                  '--turn': `${i * 97}deg`,
                  backgroundColor: CONFETTI[i % CONFETTI.length]
                } as React.CSSProperties
              }
            />
          ))}
        </span>
      ) : null}
      <p className="text-sm font-bold text-wine">
        Question {at + 1} of {QUESTIONS.length}
      </p>
      <h3 className="mt-2 pr-16 sm:pr-24 text-xl leading-7 font-bold" id="sample-question">
        {question.ask}
      </h3>
      <div role="group" aria-labelledby="sample-question" className="mt-6 grid gap-2">
        {question.options.map((option, i) => {
          const right = picked !== null && i === question.answer;
          const wrong = picked === i && !right;
          return (
            <button
              key={option.text}
              type="button"
              aria-pressed={picked === i}
              aria-disabled={picked !== null}
              onClick={() => {
                if (picked !== null) return;
                setPicked(i);
                if (i === question.answer) setScore((s) => s + 1);
              }}
              className={`min-h-13 px-5 py-3 rounded-2xl text-left text-base font-semibold flex items-center justify-between gap-4 transition-colors ${
                right ? 'bg-mint' : wrong ? 'bg-bubble' : picked === null ? 'bg-oatSoft hover:bg-sun cursor-pointer' : 'bg-oatSoft text-slateWarm'
              }`}
            >
              <span>{option.text}</span>
              {right ? <Check size={20} aria-label="Correct answer" /> : null}
              {wrong ? <X size={20} aria-label="Not this one" /> : null}
            </button>
          );
        })}
      </div>
      <div className="mt-4 min-h-[108px] sm:min-h-[72px] flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
        <p aria-live="polite" className="text-base text-slateWarm">
          {picked === null ? 'Go on, pick one. Nobody is watching.' : question.options[picked]?.why}
        </p>
        {picked === null ? null : (
          <button
            type="button"
            onClick={() => {
              setAt(at + 1);
              setPicked(null);
            }}
            className="btn btn-sm btn-ink shrink-0"
          >
            {at + 1 < QUESTIONS.length ? 'Next' : 'My score'}
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

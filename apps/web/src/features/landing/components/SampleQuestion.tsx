import { useState } from 'react';
import { Check, X } from 'lucide-react';

const OPTIONS = [
  { text: 'Linked list', why: 'A linked list checks one record after another, so lookups slow down as the list grows.' },
  { text: 'Hash table', why: 'Hashing the matric number points almost straight at the record, however many students there are.' },
  { text: 'Balanced binary search tree', why: 'Close. A balanced tree finds it in O(log n), which is fast but not constant time.' },
  { text: 'Stack', why: 'A stack only gives you the item on top. Anything deeper has to be popped first.' }
];
const ANSWER = 1;

/** A working question so visitors can feel Study Mode before signing up. Nothing is stored. */
export function SampleQuestion() {
  const [picked, setPicked] = useState<number | null>(null);

  return (
    <div className="bg-card rounded-2xl p-6 sm:p-8 shadow-[var(--shadow-card)]">
      <p className="text-sm font-semibold text-wine">Try a sample question</p>
      <h3 className="t-subheading mt-3" id="sample-question">
        You need to find a student record by matric number in constant time on average. Which structure fits best?
      </h3>
      <div role="group" aria-labelledby="sample-question" className="mt-6 grid gap-2">
        {OPTIONS.map((option, i) => {
          const right = picked !== null && i === ANSWER;
          const wrong = picked === i && i !== ANSWER;
          return (
            <button
              key={option.text}
              type="button"
              aria-pressed={picked === i}
              onClick={() => setPicked(i)}
              className={`min-h-12 px-4 py-3 rounded-xl border text-left text-base flex items-center justify-between gap-4 transition-colors cursor-pointer ${
                right
                  ? 'border-ink bg-ink text-body font-semibold'
                  : wrong
                    ? 'border-wine bg-wineSoft text-wineSoftInk'
                    : 'border-divider hover:border-ink'
              }`}
            >
              <span>{option.text}</span>
              {right ? <Check size={20} aria-label="Correct answer" /> : null}
              {wrong ? <X size={20} aria-label="Not this one" /> : null}
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className="mt-4 min-h-[72px] sm:min-h-12 text-base text-slateWarm">
        {picked === null ? 'Pick an answer to see the explanation.' : OPTIONS[picked]?.why}
      </p>
    </div>
  );
}

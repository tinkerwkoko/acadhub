import { useState } from 'react';
import { Buddy, type BuddyKind, type BuddyMood } from './Buddy';

const SEATS: { kind: BuddyKind; mood: BuddyMood; role: string }[] = [
  { kind: 'bag', mood: 'happy', role: 'You' },
  { kind: 'mug', mood: 'sleepy', role: 'The night reader' },
  { kind: 'clock', mood: 'shock', role: 'The timekeeper' },
  { kind: 'book', mood: 'smug', role: 'The one who read ahead' },
  { kind: 'jollof', mood: 'happy', role: 'The snack plug' }
];

/** Fill the five seats of a Course Pod. The fifth closes it, as in the app. */
export function PodTable() {
  const [filled, setFilled] = useState(1);
  const full = filled === SEATS.length;

  return (
    <div>
      <ul className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-3 xl:grid-cols-5 gap-x-3 gap-y-5">
        {SEATS.map((seat, i) => (
          <li key={seat.role} className="flex flex-col items-center text-center">
            <span className="grid aspect-square w-full max-w-36 place-items-center rounded-full bg-wine/8">
              {i < filled ? <Buddy kind={seat.kind} mood={full ? 'happy' : seat.mood} className={`w-[84%] aspect-square ${full ? 'hop' : 'pop-in'}`} /> : null}
            </span>
            <span className={`mt-2 min-h-10 text-sm font-bold ${i < filled ? '' : 'opacity-75'}`}>{i < filled ? seat.role : 'Empty seat'}</span>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <button type="button" onClick={() => setFilled(full ? 1 : filled + 1)} className="btn btn-primary">
          {full ? 'Start another pod' : 'Add a coursemate'}
        </button>
        <p role="status" className="text-base font-semibold">
          {full ? 'Pod full. No gatecrashers.' : `${SEATS.length - filled} ${SEATS.length - filled === 1 ? 'seat' : 'seats'} left`}
        </p>
      </div>
    </div>
  );
}

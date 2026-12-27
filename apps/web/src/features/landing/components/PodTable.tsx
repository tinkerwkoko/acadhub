import { useState } from 'react';
import { BookOpen, Cookie, Moon, Timer, User } from 'lucide-react';

const SEATS = [
  { icon: User, color: 'bg-wine text-white', role: 'You' },
  { icon: Moon, color: 'bg-oxblood text-white', role: 'The night reader' },
  { icon: Timer, color: 'bg-wineMuted text-oxblood', role: 'The timekeeper' },
  { icon: BookOpen, color: 'bg-oatDeep text-oxblood', role: 'The one who read ahead' },
  { icon: Cookie, color: 'bg-wineSoft text-wine', role: 'The snack plug' }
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
            {i < filled ? (
              <span className={`pop-in grid aspect-square w-full max-w-28 place-items-center rounded-full ${seat.color}`}>
                <seat.icon aria-hidden="true" className="size-2/5" strokeWidth={1.75} />
              </span>
            ) : (
              <span className="aspect-square w-full max-w-28 rounded-full border-2 border-dashed border-wineMuted" />
            )}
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

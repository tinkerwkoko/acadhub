import { useState } from 'react';
import { Check } from 'lucide-react';
import { calculateStudyTier } from '@acadhub/shared';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WEEKS = [0, 1, 2, 3];
const START = [1, 3, 8, 10, 12, 15, 17];
const BADGE: Record<string, string> = { Bronze: 'bg-wineMuted text-oxblood', Silver: 'bg-wine text-white', Gold: 'bg-oxblood text-white' };

/** The app's own rule, past the first two weeks when every account is New. */
const tierFor = (days: number) => calculateStudyTier({ accountAgeDays: 30, rollingFourWeekQualifyingDays: days });

/** Four weeks to fill in. Tap the days you would read and watch the Study Tier follow. Nothing is stored. */
export function StudyDays() {
  const [read, setRead] = useState<number[]>(START);
  const count = read.length;
  const tier = tierFor(count);
  let toGo = 0;
  while (count + toGo < 28 && tierFor(count + toGo) === tier) toGo += 1;
  const next = tierFor(count + toGo);

  return (
    <div className="rounded-[28px] bg-oat p-5 sm:p-8">
      <div className="flex items-center justify-between gap-4">
        <h3 className="t-subheading">Tap the days you will read</h3>
        <button
          type="button"
          disabled={count === 0}
          onClick={() => setRead([])}
          className="min-h-11 shrink-0 text-sm font-semibold text-wine underline-offset-4 hover:underline disabled:opacity-50 cursor-pointer disabled:cursor-default"
        >
          Clear
        </button>
      </div>

      <div className="mt-4 grid grid-cols-7 gap-1.5 sm:gap-2">
        {DAYS.map((day) => (
          <span key={day} aria-hidden="true" className="text-center text-sm text-slateWarm">
            {day.slice(0, 1)}
          </span>
        ))}
        {WEEKS.map((week) =>
          DAYS.map((day, d) => {
            const id = week * 7 + d;
            const on = read.includes(id);
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                aria-label={`Week ${week + 1}, ${day}`}
                onClick={() => setRead(on ? read.filter((x) => x !== id) : [...read, id])}
                style={{ '--n': id } as React.CSSProperties}
                className={`day grid h-11 sm:h-12 place-items-center rounded-xl cursor-pointer transition-colors ${on ? 'bg-wine text-white' : 'bg-white hover:bg-wineSoft'}`}
              >
                {on ? <Check size={18} strokeWidth={3} aria-hidden="true" className="pop-in" /> : null}
              </button>
            );
          })
        )}
      </div>

      <div className="mt-6 flex items-center gap-4">
        <span key={tier} className={`pop-in grid h-14 min-w-24 shrink-0 place-items-center rounded-2xl px-4 text-lg font-semibold ${BADGE[tier] ?? 'bg-white'}`}>
          {tier}
        </span>
        <p role="status" className="text-base">
          <span className="block font-semibold">
            {count} {count === 1 ? 'day' : 'days'} in four weeks
          </span>
          <span className="block text-slateWarm">
            {next === tier ? 'The top tier. Now rest a little.' : `${toGo} more ${toGo === 1 ? 'day' : 'days'} to reach ${next}.`}
          </span>
        </p>
      </div>
    </div>
  );
}

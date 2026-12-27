import { useState } from 'react';
import { calculateStudyTier } from '@acadhub/shared';

const TOTAL = 28;
const DAYS = Array.from({ length: TOTAL }, (_, i) => i + 1);
const FILL: Record<string, string> = { Bronze: 'bg-wineMuted', Silver: 'bg-wine', Gold: 'bg-oxblood' };
const SAYS: Record<string, string> = {
  Bronze: 'You have started. That is the hard part.',
  Silver: 'Twice a week or more. People can count on you.',
  Gold: 'Three times a week or more. Serious something.'
};

/** The app's own rule, past the first two weeks when every account is New. */
const tierFor = (days: number) => calculateStudyTier({ accountAgeDays: 30, rollingFourWeekQualifyingDays: days });

/** Drag through 28 days and the Study Tier follows. Nothing is stored. */
export function TierSlider() {
  const [days, setDays] = useState(5);
  const tier = tierFor(days);
  return (
    <div className="rounded-[28px] bg-white p-5 shadow-[var(--shadow-card)] sm:p-8">
      <div className="flex min-h-[112px] items-end justify-between gap-4">
        <div>
          <p key={tier} className="pop-in t-title text-oxblood">
            {tier}
          </p>
          <p className="mt-2 text-slateWarm">{days === 0 ? 'Everyone starts somewhere.' : SAYS[tier]}</p>
        </div>
        <p className="shrink-0 text-right">
          <span className="block text-3xl font-bold tracking-tight">{days}</span>
          <span className="text-sm text-slateWarm">{days === 1 ? 'day' : 'days'}</span>
        </p>
      </div>
      <div aria-hidden="true" className="mt-6 flex h-32 items-end gap-[3px] sm:h-40 sm:gap-1">
        {DAYS.map((d) => (
          <span
            key={d}
            className={`flex-1 rounded-full transition-colors duration-240 ${d <= days ? FILL[tierFor(d)] : 'bg-oat'}`}
            style={{ height: `${22 + (78 * d) / TOTAL}%` }}
          />
        ))}
      </div>
      <label className="mt-4 block">
        <span className="font-semibold">Days you read in four weeks</span>
        <input
          type="range"
          min={0}
          max={TOTAL}
          value={days}
          aria-valuetext={`${days} days, ${tier}`}
          onChange={(e) => setDays(Number(e.target.value))}
          className="slide mt-1 w-full"
        />
      </label>
    </div>
  );
}

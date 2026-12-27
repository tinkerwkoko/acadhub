import { useState } from 'react';
import { Check } from 'lucide-react';
import { ACADHUB_CONFIG } from '@acadhub/shared';
import { Segments } from './Segments';

const MONTHS = ['First', 'Second', 'Third', 'Fourth'];
const PRICE = ACADHUB_CONFIG.studentPlusPriceNgnMonthly;

/** What each way of paying looks like over four months. */
export function PayMonths() {
  const [way, setWay] = useState<'once' | 'auto'>('once');
  const paid = way === 'once' ? 1 : MONTHS.length;
  return (
    <div className="rounded-[28px] bg-white p-5 shadow-[var(--shadow-card)] sm:p-8">
      <Segments<'once' | 'auto'>
        label="How you pay"
        value={way}
        onChange={setWay}
        options={[
          { value: 'once', label: 'One month' },
          { value: 'auto', label: 'Auto-renew' }
        ]}
      />
      <ol className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {MONTHS.map((month, i) => {
          const on = i < paid;
          return (
            <li
              key={month}
              className={`flex min-h-[132px] flex-col justify-between rounded-2xl p-4 transition-colors duration-240 ${on ? 'bg-wineSoft' : 'bg-oatSoft'}`}
              style={{ transitionDelay: `${i * 80}ms` }}
            >
              <span className="text-sm font-semibold text-slateWarm">{month}</span>
              {on ? (
                <span className="pop-in" style={{ animationDelay: `${i * 80}ms` }}>
                  <Check size={20} strokeWidth={3} aria-hidden="true" className="text-wine" />
                  <span className="mt-1 block text-xl font-bold">₦{PRICE}</span>
                </span>
              ) : (
                <span className="text-slateWarm">Back on Free</span>
              )}
            </li>
          );
        })}
      </ol>
      <p role="status" className="mt-5 min-h-[52px] sm:min-h-0">
        {way === 'once' ? 'You pay once. Pay again only when you want another month.' : 'You pay every month until you turn it off.'}
      </p>
    </div>
  );
}

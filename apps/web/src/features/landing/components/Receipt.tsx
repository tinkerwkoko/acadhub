import { useState } from 'react';
import { ACADHUB_CONFIG } from '@acadhub/shared';
import { Segments } from './Segments';

type Plan = 'pilot' | 'free' | 'plus';

const { studentPlusPriceNgnMonthly: PRICE, freePastQuestionCourseAllowance: FREE_COURSES, dailyAiQuotaFree, dailyAiQuotaPlus } = ACADHUB_CONFIG;

const CORE = ['Courses and topic checklists', 'Course Pods and matching', 'Practice quizzes', 'Study timer and progress'];

const PLANS: Record<Plan, { title: string; when: string; extra: [string, string][]; total: number; per: string; thanks: string }> = {
  pilot: {
    title: 'Pilot Access',
    when: 'Today',
    extra: [['Offline past questions', 'Every course']],
    total: 0,
    per: 'for the whole pilot',
    thanks: 'Nothing to pay. Go and read.'
  },
  free: {
    title: 'Free',
    when: 'After the pilot',
    extra: [
      ['Offline past questions', `${FREE_COURSES} courses`],
      ['Made-for-you notes', `${dailyAiQuotaFree} a day`]
    ],
    total: 0,
    per: 'forever',
    thanks: 'Still nothing to pay.'
  },
  plus: {
    title: 'Student Plus',
    when: 'After the pilot',
    extra: [
      ['Offline past questions', 'Every course'],
      ['Made-for-you notes', `${dailyAiQuotaPlus} a day`]
    ],
    total: PRICE,
    per: 'a month',
    thanks: 'Only if you want more.'
  }
};

/** Each plan printed as a receipt. Prices and limits come from the shared config, never typed here. */
export function Receipt() {
  const [plan, setPlan] = useState<Plan>('pilot');
  const p = PLANS[plan];
  return (
    <div className="mx-auto w-full max-w-[440px]">
      <div className="text-center">
        <Segments<Plan>
          label="Plan"
          value={plan}
          onChange={setPlan}
          className="bg-white"
          options={[
            { value: 'pilot', label: 'Today' },
            { value: 'free', label: 'Free' },
            { value: 'plus', label: 'Plus' }
          ]}
        />
      </div>
      <div className="printer mt-7" aria-live="polite">
        <div className="printer-slot" aria-hidden="true" />
        <div className="printer-window">
          <div key={plan} className="receipt">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="t-subheading">{p.title}</h3>
              <p className="text-sm text-slateWarm">{p.when}</p>
            </div>
            <ul className="mt-4 space-y-2.5 border-t-2 border-dashed border-oatDeep pt-4">
              {CORE.map((name) => (
                <li key={name} className="flex justify-between gap-4">
                  <span>{name}</span>
                  <span className="shrink-0 font-semibold">₦0</span>
                </li>
              ))}
              {p.extra.map(([name, amount]) => (
                <li key={name} className="flex justify-between gap-4">
                  <span>{name}</span>
                  <span className="shrink-0 font-semibold text-wine">{amount}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-end justify-between gap-4 border-t-2 border-dashed border-oatDeep pt-4">
              <p className="font-semibold">Total</p>
              <p className="text-right">
                <span className="block text-4xl font-bold leading-none tracking-tight text-oxblood">₦{p.total}</span>
                <span className="mt-1 block text-sm text-slateWarm">{p.per}</span>
              </p>
            </div>
            <p className="mt-4 text-center text-slateWarm">{p.thanks}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

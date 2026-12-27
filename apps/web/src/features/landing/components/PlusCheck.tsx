import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { ACADHUB_CONFIG } from '@acadhub/shared';

const { studentPlusPriceNgnMonthly: PRICE, freePastQuestionCourseAllowance: FREE_COURSES, dailyAiQuotaFree, dailyAiQuotaPlus } = ACADHUB_CONFIG;
const MOST = 10;

interface CountProps {
  label: string;
  unit: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}

function Count({ label, unit, value, max, onChange }: CountProps) {
  const button = 'grid size-12 shrink-0 place-items-center rounded-full bg-oat cursor-pointer transition-colors hover:bg-oatDeep disabled:cursor-default disabled:opacity-40 disabled:hover:bg-oat';
  return (
    <div role="group" aria-label={label} className="flex items-center justify-between gap-4 border-t border-divider py-5 first:border-t-0">
      <p className="max-w-[20ch] font-semibold leading-snug">{label}</p>
      <div className="flex items-center gap-1 sm:gap-3">
        <button type="button" aria-label="One less" disabled={value === 0} onClick={() => onChange(value - 1)} className={button}>
          <Minus size={20} aria-hidden="true" />
        </button>
        <p aria-live="polite" className="w-16 text-center">
          <span key={value} className="pop-in block text-3xl font-bold leading-none tracking-tight">
            {value}
          </span>
          <span className="text-sm text-slateWarm">{unit}</span>
        </p>
        <button type="button" aria-label="One more" disabled={value === max} onClick={() => onChange(value + 1)} className={button}>
          <Plus size={20} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** Two questions that say honestly whether the free plan is enough. Limits come from the shared config. */
export function PlusCheck() {
  const [courses, setCourses] = useState(2);
  const [made, setMade] = useState(1);
  const plus = courses > FREE_COURSES || made > dailyAiQuotaFree;
  return (
    <div className="grid gap-x-10 gap-y-6 md:grid-cols-2 md:items-center">
      <div>
        <Count label="Courses you want to save offline" unit={courses === 1 ? 'course' : 'courses'} value={courses} max={MOST} onChange={setCourses} />
        <Count label="New notes or quizzes you want made" unit="a day" value={made} max={dailyAiQuotaPlus} onChange={setMade} />
      </div>
      <div role="status" className={`verdict ${plus ? 'bg-wineMuted' : 'bg-oat'}`}>
        <div key={String(plus)} className="pop-in">
          <p className="text-sm font-semibold">You need</p>
          <p className="t-title mt-1 text-oxblood">{plus ? 'Student Plus' : 'Free'}</p>
          <p className="mt-3">
            {plus ? `₦${PRICE} a month covers it. Stop when exams end.` : `Keep your ₦${PRICE}. Buy yourself something cold.`}
          </p>
        </div>
      </div>
    </div>
  );
}

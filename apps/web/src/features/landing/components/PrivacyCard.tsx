import { useState } from 'react';
import { Lock } from 'lucide-react';
import { Segments } from './Segments';

type Stage = 'before' | 'after';

const SHOWN = [
  ['Level', '300 level, Full-Time'],
  ['Shared courses', 'CSC 301, CSC 305'],
  ['Best time', 'Late Nights'],
  ['Study Tier', 'Silver']
];

/** What a coursemate sees of you before and after you both accept. An example, not a real student. */
export function PrivacyCard() {
  const [stage, setStage] = useState<Stage>('before');
  const open = stage === 'after';
  return (
    <div className="mx-auto w-full max-w-[460px]">
      <div className="text-center">
        <Segments<Stage>
          label="What they see"
          value={stage}
          onChange={setStage}
          options={[
            { value: 'before', label: 'Before you accept' },
            { value: 'after', label: 'After you both do' }
          ]}
        />
      </div>
      <div className="mt-6 rounded-[28px] bg-oat p-5 sm:p-6">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="t-subheading">Your card</h3>
          <p className="text-sm text-slateWarm">Example</p>
        </div>
        <dl className="mt-3">
          {SHOWN.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 border-t border-oatDeep py-2.5">
              <dt className="text-slateWarm">{label}</dt>
              <dd className="text-right font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-3 min-h-[132px]" aria-live="polite">
          {open ? (
            <div key="chat" className="space-y-2.5">
              <p className="pop-in ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-wineSoft px-4 py-2.5">Question 3 on Thursday night?</p>
              <p className="pop-in w-fit max-w-[85%] rounded-2xl rounded-bl-md bg-white px-4 py-2.5" style={{ animationDelay: '220ms' }}>
                I am in. Bring the 2022 paper.
              </p>
            </div>
          ) : (
            <div key="shut" className="pop-in flex min-h-[132px] flex-col items-center justify-center gap-2 rounded-2xl bg-oatDeep/70 px-4 text-center">
              <Lock size={22} aria-hidden="true" className="text-wine" />
              <p className="font-semibold">Chat is closed</p>
              <p className="text-sm text-slateWarm">It opens only when you both say yes.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

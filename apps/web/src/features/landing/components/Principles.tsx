import { Check, LockKeyhole, WifiOff } from 'lucide-react';
import { ScrollReveal } from '../../../components/ScrollReveal';
import { Paper } from './Papers';

const PRINCIPLES = [
  {
    title: 'Course first, never feed first',
    body: 'Every file, quiz, timer and study pod belongs to an actual course offering.',
    look: 'bg-oat lg:col-span-7',
    art: (
      <span className="flex pt-3">
        {['CSC 301', 'CSC 305', 'CSC 311', 'CSC 401'].map((code, i) => (
          <span key={code} className={`rule-tab ${i ? '-ml-14 sm:-ml-10' : ''} ${i % 2 ? 'bg-wineSoft' : 'bg-white'}`} style={{ '--i': i - 1.5 } as React.CSSProperties}>
            {code}
          </span>
        ))}
      </span>
    )
  },
  {
    title: 'Effort over group-chat noise',
    body: 'Private weekly consistency carries more weight than loud chats. There are no public rankings.',
    look: 'bg-wineSoft lg:col-span-5',
    art: (
      <span className="block w-full max-w-[340px] self-center pb-8">
        <span className="rule-noise ml-auto block w-fit rounded-2xl rounded-br-md bg-white px-4 py-2 text-base text-slateWarm">99+ new messages</span>
        <span className="cascade mt-5 grid grid-cols-7 gap-1.5">
          {[1, 1, 0, 1, 1, 0, 1].map((on, i) => (
            <span key={i} className={`grid aspect-square place-items-center rounded-full ${on ? 'bg-wine text-white' : 'bg-white'}`}>
              {on ? <Check size={18} strokeWidth={3} /> : null}
            </span>
          ))}
        </span>
      </span>
    )
  },
  {
    title: 'Built for everyday phones and low data',
    body: 'Light on data, with 60-day offline reading built into your library.',
    look: 'bg-oatDeep lg:col-span-5',
    art: (
      <span className="rule-phone">
        <span className="flex items-center justify-center gap-2 text-sm font-semibold text-slateWarm">
          <WifiOff size={16} /> No network
        </span>
        <span className="cascade mt-4 grid gap-2">
          {['Linked lists', 'Trees', 'Hashing'].map((name) => (
            <span key={name} className="flex items-center justify-between rounded-xl bg-oatSoft px-3 py-2 text-base font-semibold">
              {name}
              <Check size={18} strokeWidth={3} className="text-wine" />
            </span>
          ))}
        </span>
      </span>
    )
  },
  {
    title: 'Respectful privacy and protected content',
    body: 'NDPA-aligned privacy, zero ad trackers, and course files that stay inside the app.',
    look: 'bg-oat lg:col-span-7',
    art: (
      <span className="relative block h-[200px] w-[260px]">
        <Paper kind="past" className="rule-paper absolute left-[10px] top-0 text-[16px]" />
        <span className="absolute inset-x-0 bottom-0 grid h-[96px] place-items-center rounded-t-[24px] bg-wineMuted text-oxblood">
          <span className="grid size-14 place-items-center rounded-full bg-white">
            <LockKeyhole size={26} />
          </span>
        </span>
      </span>
    )
  }
];

/** What AcadHub is built on, one card each. The pictures repeat the words, so screen readers skip them. */
export function Principles() {
  return (
    <ul className="grid gap-4 lg:grid-cols-12 lg:gap-6">
      {PRINCIPLES.map((item) => (
        <li key={item.title} className={`flex ${item.look} rounded-[32px] overflow-hidden`}>
          <ScrollReveal className="rule flex w-full flex-col">
            <h3 className="t-heading">{item.title}</h3>
            <p className="t-body mt-3 max-w-[46ch] text-ink/75">{item.body}</p>
            <span aria-hidden="true" className="mt-auto flex h-[232px] pt-8 items-end justify-center">
              {item.art}
            </span>
          </ScrollReveal>
        </li>
      ))}
    </ul>
  );
}

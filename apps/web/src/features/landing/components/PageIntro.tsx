import { Buddy, type BuddyKind, type BuddyMood } from './Buddy';

interface PageIntroProps {
  title: string;
  lead?: React.ReactNode;
  children?: React.ReactNode;
  color?: 'bg-sun' | 'bg-bubble' | 'bg-sky' | 'bg-mint' | 'bg-tango';
  buddies?: [BuddyKind, BuddyMood][];
}

/** Opening block shared by every public page except the home page. */
export function PageIntro({ title, lead, children, color = 'bg-sun', buddies = [] }: PageIntroProps) {
  return (
    <header className={`${color} overflow-hidden`}>
      <div className="page grid lg:grid-cols-[minmax(0,1fr)_auto] items-end gap-x-12">
        <div className="pt-12 lg:pt-20 pb-10 lg:pb-32">
          <h1 className="t-title max-w-[18ch] rise-in">{title}</h1>
          {lead ? (
            <div className="mt-5 max-w-[56ch] text-lg leading-7 rise-in" style={{ animationDelay: '80ms' }}>
              {lead}
            </div>
          ) : null}
          {children ? (
            <div className="mt-8 rise-in" style={{ animationDelay: '160ms' }}>
              {children}
            </div>
          ) : null}
        </div>
        {/* The next section overlaps this one by 48px, so the characters stand on its edge. */}
        <div aria-hidden="true" className="flex items-end justify-center lg:justify-end pb-[42px]">
          {buddies.map(([kind, mood], i) => (
            <span key={kind} className="drop-in -mx-1" style={{ animationDelay: `${200 + i * 130}ms` }}>
              <Buddy kind={kind} mood={mood} className={`block ${i === 1 ? 'w-36 lg:w-52' : 'w-24 lg:w-36'} aspect-square`} />
            </span>
          ))}
        </div>
      </div>
    </header>
  );
}

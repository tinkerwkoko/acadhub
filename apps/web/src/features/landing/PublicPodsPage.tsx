import { useState } from 'react';
import { Link } from 'react-router';
import { UserRound, UsersRound } from 'lucide-react';
import { ScrollReveal } from '../../components/ScrollReveal';
import { MatchUp } from './components/MatchUp';
import { PodTable } from './components/PodTable';
import { PrivacyCard } from './components/PrivacyCard';

const DOORS = [
  { key: 'one', icon: UserRound, title: 'One coursemate', line: 'Someone who reads when you read.' },
  { key: 'five', icon: UsersRound, title: 'A pod of five', line: 'A group chat that stops at five.' }
] as const;

/** Two ways to study with people, as two doors on one panel. */
export function PublicPodsPage() {
  const [door, setDoor] = useState<(typeof DOORS)[number]['key']>('one');
  return (
    <>
      <section className="bg-oat">
        <div className="page py-10 lg:py-14">
          <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-end">
            <h1 className="max-w-[17ch] t-page text-oxblood rise-in">Study with people who actually show up.</h1>
            <Link to="/app/pods-partners" className="btn btn-primary shrink-0 rise-in" style={{ animationDelay: '80ms' }}>
              Find my people
            </Link>
          </div>

          <div className="mt-8 rise-in lg:mt-10" style={{ animationDelay: '160ms' }}>
            <div role="group" aria-label="How do you want to study?" className="doors">
              {DOORS.map((d) => (
                <button key={d.key} type="button" aria-pressed={door === d.key} aria-controls="door-panel" onClick={() => setDoor(d.key)} className="door">
                  <d.icon size={26} aria-hidden="true" className="door-icon" />
                  <span>
                    <span className="block text-lg font-bold leading-snug sm:text-xl">{d.title}</span>
                    <span className="mt-0.5 hidden text-slateWarm sm:block">{d.line}</span>
                  </span>
                </button>
              ))}
            </div>
            <div id="door-panel" className="door-panel">
              <div key={door} className="step-enter">
                {door === 'one' ? (
                  <MatchUp />
                ) : (
                  <div className="grid items-center gap-x-8 gap-y-8 lg:grid-cols-12">
                    <div className="lg:col-span-4">
                      <h2 className="t-title">Pull up five chairs</h2>
                      <p className="t-body mt-4">
                        A Course Pod is a group chat for one course. Join one that has space, or start yours and invite the serious ones.
                      </p>
                      <p className="t-body mt-4">Send a voice note when typing is too much.</p>
                    </div>
                    <div className="lg:col-span-8">
                      <PodTable />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white">
        <ScrollReveal className="page reveal-parts grid items-center gap-x-12 gap-y-8 py-12 lg:grid-cols-12 lg:py-16">
          <div className="lg:col-span-5">
            <h2 className="t-title">Keep your number to yourself</h2>
            <p className="t-body mt-4">
              Until you both accept, coursemates see how you study, not how to reach you. After that, a private chat opens inside AcadHub.
              Sharing a contact is up to you.
            </p>
            <p className="t-body mt-4">Changed your mind? Remove or block them whenever you like.</p>
          </div>
          <div className="lg:col-span-6 lg:col-start-7">
            <PrivacyCard />
          </div>
        </ScrollReveal>
      </section>
    </>
  );
}

import { useRef } from 'react';
import { Link } from 'react-router';
import { ScrollReveal } from '../../components/ScrollReveal';
import { MatchUp } from './components/MatchUp';
import { PodTable } from './components/PodTable';
import { PrivacyCard } from './components/PrivacyCard';

export function PublicPodsPage() {
  const podsRef = useRef<HTMLElement>(null);
  return (
    <>
      <section className="bg-oat">
        <div className="page pb-28 pt-14 text-center lg:pb-36 lg:pt-24">
          <h1 className="mx-auto max-w-[17ch] t-page text-oxblood rise-in">Study with people who actually show up.</h1>
          <p className="mx-auto mt-5 max-w-[46ch] t-lead text-balance rise-in" style={{ animationDelay: '80ms' }}>
            Pair up with one coursemate, or fill a pod of five. Same course, same goal, no dead group chats.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3 rise-in" style={{ animationDelay: '160ms' }}>
            <Link to="/app/pods-partners" className="btn btn-primary">
              Find my people
            </Link>
            <button type="button" onClick={() => podsRef.current?.scrollIntoView({ block: 'start' })} className="btn btn-light">
              See how a pod works
            </button>
          </div>
        </div>
      </section>

      <section className="slab slab-tall slab-lift bg-body">
        <ScrollReveal className="page reveal-parts">
          <MatchUp />
        </ScrollReveal>
      </section>

      <section className="slab slab-tall bg-white">
        <ScrollReveal className="page reveal-parts grid items-center gap-x-12 gap-y-10 lg:grid-cols-12">
          <div className="order-last lg:order-none lg:col-span-6">
            <PrivacyCard />
          </div>
          <div className="lg:col-span-5 lg:col-start-8">
            <h2 className="t-title">Keep your number to yourself</h2>
            <p className="t-body mt-4">
              Until you both accept, coursemates see how you study, not how to reach you. After that, a private chat opens inside AcadHub. Sharing a contact is up to you.
            </p>
            <p className="t-body mt-4">Changed your mind? Remove or block them whenever you like.</p>
          </div>
        </ScrollReveal>
      </section>

      <section ref={podsRef} className="slab slab-tall scroll-mt-16 bg-oat">
        <ScrollReveal className="page reveal-parts grid items-center gap-x-8 gap-y-10 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 className="t-title">Or pull up five chairs</h2>
            <p className="t-body mt-4">
              A Course Pod is a group chat for one course, and it stops at five. Join one that has space, or start yours and invite the serious ones.
            </p>
            <p className="t-body mt-4">Send a voice note when typing is too much.</p>
            <Link to="/app/pods-partners" className="btn btn-primary mt-7">
              Find a pod
            </Link>
          </div>
          <div className="lg:col-span-8">
            <PodTable />
          </div>
        </ScrollReveal>
      </section>
    </>
  );
}

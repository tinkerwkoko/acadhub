import { Link } from 'react-router';
import { Check } from 'lucide-react';
import { ScrollReveal } from '../../components/ScrollReveal';
import { PageIntro } from './components/PageIntro';
import { PodTable } from './components/PodTable';

const WAYS = [
  {
    title: '1-to-1 partner matching',
    body: 'Opt in each semester, pick your weekly reading slots and study style (Quiet, Discussion or Mixed), and match with coursemates taking the same courses.',
    points: [
      'No phone numbers, photos or emails shown before you both accept.',
      'Matched by schedule overlap (30%), study style (20%) and shared courses.',
      'A private thread in Messages, with unmatch, block and report one tap away.'
    ]
  },
  {
    title: 'Course Pods, up to five members',
    body: 'Discover open pods or create your own for a course. Every pod runs focused check-ins around real topics and past papers.',
    points: [
      'A strict five-member limit keeps discussions quiet, focused and accountable.',
      'Group chat in Messages with swipe-to-reply and voice notes.',
      'Archives after 30 inactive days, so dead groups clear out.'
    ]
  }
];

export function PublicPodsPage() {
  return (
    <>
      <PageIntro
        title="Study with people who actually show up."
        lead="Join a five-person Course Pod, or pair privately with one coursemate whose schedule overlaps yours."
        image={{ src: '/illustrations/partners.webp', width: 769, height: 678, alt: 'Two students working through a notebook together' }}
      >
        <div className="flex flex-wrap gap-3">
          <Link to="/app/pods-partners" className="btn btn-primary">
            Explore pods and matching
          </Link>
          <Link to="/how-it-works" className="btn btn-quiet">
            How Study Tiers work
          </Link>
        </div>
      </PageIntro>
      <section className="slab slab-lift bg-body">
        <ScrollReveal effect="stagger" className="page grid lg:grid-cols-2 gap-x-16 gap-y-12">
          {WAYS.map((way) => (
            <div key={way.title}>
              <h2 className="t-heading">{way.title}</h2>
              <p className="t-body mt-4">{way.body}</p>
              <ul className="mt-6 space-y-3">
                {way.points.map((point) => (
                  <li key={point} className="flex gap-3 text-base">
                    <Check size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-wine" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </ScrollReveal>
      </section>
      <section className="slab bg-oat">
        <ScrollReveal className="page grid lg:grid-cols-12 gap-x-8 gap-y-8 items-center">
          <h2 className="t-title lg:col-span-4">Try filling a pod</h2>
          <div className="lg:col-span-7 lg:col-start-6">
            <PodTable />
          </div>
        </ScrollReveal>
      </section>
    </>
  );
}

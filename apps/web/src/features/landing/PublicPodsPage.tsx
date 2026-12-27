import { Link } from 'react-router';
import { Check } from 'lucide-react';
import { ScrollReveal } from '../../components/ScrollReveal';
import { PageIntro } from './components/PageIntro';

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
      <div className="lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] items-center max-w-[1312px] mx-auto">
        <PageIntro
          title="Study with people who actually show up."
          lead="Join a five-person Course Pod, or pair privately with one coursemate whose schedule overlaps yours."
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
        <div className="px-4 sm:px-8 lg:pl-0 lg:pr-12 pb-12 lg:py-12">
          <img
            src="/illustrations/partners.webp"
            width={769}
            height={678}
            alt="Two students working through a notebook together"
            className="ink-in illus-blend w-full max-w-[560px] h-auto"
          />
        </div>
      </div>
      <section className="bg-white band">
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
    </>
  );
}

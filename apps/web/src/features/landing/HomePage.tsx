import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Check } from 'lucide-react';
import { ScrollReveal } from '../../components/ScrollReveal';
import { trackVisitorEvent } from '../../lib/analyticsClient';
import { INITIAL_COURSES } from '../../lib/seedData';
import { BuddyPile } from './components/BuddyPile';
import { CourseCards, TrackToggle } from './components/CourseCards';
import { CourseFinder } from './components/CourseFinder';
import { FlipStopwatch } from './components/FlipStopwatch';
import { PodTable } from './components/PodTable';
import { SampleQuestion } from './components/SampleQuestion';
import { StudentWall } from './components/StudentWall';

const STEPS = [
  {
    title: 'Pick your courses',
    body: 'Choose your level and track. Your shelf and matching pool are ready in under two minutes.',
    to: '/courses',
    cta: 'Explore courses'
  },
  {
    title: 'Save your materials',
    body: 'Handouts, topic checklists and past questions sit under their course code, offline for 60 days.',
    to: '/how-it-works',
    cta: 'See how it works'
  },
  {
    title: 'Find your people',
    body: 'Match 1-to-1 with a reliable coursemate, or join a Course Pod of up to five.',
    to: '/pods-matching',
    cta: 'How matching works'
  },
  {
    title: 'Walk in prepared',
    body: 'Test yourself in Study Mode or Humane Exam Mode, and watch your consistency grow.',
    to: '/auth/signup',
    cta: 'Start free'
  }
];

const PLANS = [
  {
    name: 'Pilot Access',
    price: '₦0',
    per: 'per semester',
    note: 'Open to verified students in our active pilot cohort, starting with LASU Computer Science, Full-Time and Part-Time.',
    points: [
      'Unlimited course pages, topic checklists and handouts',
      'Full offline past question shelf during the pilot',
      'AI topic notes, practice quizzes and Exam Mode',
      '1-to-1 matching, Course Pods with voice notes, and timers'
    ],
    to: '/auth/signup',
    cta: 'Get started free',
    primary: true
  },
  {
    name: 'Student Plus',
    price: '₦500',
    per: 'per month, after the pilot',
    note: 'Core tools and 3 past-question courses stay free forever. Upgrade when you need more.',
    points: [
      'Unlimited offline past questions across all your courses',
      'Higher daily AI note and quiz allowance',
      'Auto-renew or pay one month at a time',
      'Pay by Paystack card, bank transfer or USSD'
    ],
    to: '/pricing',
    cta: 'Compare the plans',
    primary: false
  }
];

export function HomePage() {
  const [track, setTrack] = useState<'full_time' | 'part_time'>('full_time');

  useEffect(() => {
    trackVisitorEvent('landing_view', '/');
  }, []);

  return (
    <>
      <section className="home-hero relative overflow-hidden bg-oat">
        <div className="home-hero-copy page pt-10 sm:pt-14 lg:pt-16 pb-[250px] sm:pb-[210px] lg:pb-[236px] text-center">
          <h1 className="t-mega rise-in">
            Your whole semester, <br className="hidden sm:block" />
            <span className="text-wine">minus the wahala.</span>
          </h1>
          <p className="mx-auto home-hero-lead mt-5 max-w-[44ch] text-lg sm:text-xl font-medium text-slateWarm rise-in" style={{ animationDelay: '80ms' }}>
            Past questions, quizzes and coursemates who actually show up, all sorted by your course code.
          </p>
          <div className="relative focus-within:z-20 mx-auto mt-8 max-w-[520px] rise-in" style={{ animationDelay: '160ms' }}>
            <CourseFinder />
          </div>
        </div>
        {/* Ends where the next section begins to overlap, so the pile lands on its edge. */}
        <div className="absolute inset-x-0 top-0 bottom-12 pointer-events-none [&>button]:pointer-events-auto">
          <BuddyPile />
        </div>
      </section>

      <section className="slab slab-lift bg-white" aria-labelledby="steps-heading">
        <div className="page">
          <h2 id="steps-heading" className="t-title max-w-[24ch]">
            From week one to exam week
          </h2>
          <ScrollReveal className="mt-10 lg:mt-14">
            <div aria-hidden="true" className="hidden lg:block h-0.5 rounded-full bg-wineMuted draw-line" />
            <ol className="grid sm:grid-cols-2 lg:grid-cols-4 gap-x-8">
              {STEPS.map((step, i) => (
                <li key={step.title} className="relative flex flex-col border-t-2 border-wineMuted lg:border-t-0 pt-6 pb-8 lg:pb-0">
                  <span
                    aria-hidden="true"
                    className={`seat absolute -top-[9px] left-0 size-4 rounded-full border-[3px] border-wine ${i === STEPS.length - 1 ? 'bg-wine' : 'bg-white'}`}
                    style={{ animationDelay: `${i * 240}ms` }}
                  />
                  <h3 className="t-subheading">{step.title}</h3>
                  <p className="t-body mt-2 flex-1">{step.body}</p>
                  <Link to={step.to} className="link-arrow mt-2 self-start">
                    {step.cta}
                    <ArrowRight size={18} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ol>
          </ScrollReveal>
        </div>
      </section>

      <section className="slab bg-body">
        <div className="page">
          <ScrollReveal className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8 lg:mb-10">
            <h2 className="t-title max-w-[18ch]">Start from your exact course</h2>
            <TrackToggle value={track} onChange={setTrack} />
          </ScrollReveal>
          <ScrollReveal>
            <CourseCards courses={INITIAL_COURSES.filter((c) => c.programme === track)} perPage={3} />
          </ScrollReveal>
          <p className="mt-4 text-center">
            <Link to="/courses" className="link-arrow">
              See every course <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </p>
        </div>
      </section>

      <section className="slab bg-oat">
        <div className="page grid lg:grid-cols-12 gap-x-8 gap-y-20 items-center">
          <ScrollReveal className="lg:col-span-5">
            <h2 className="t-title">Go on, test yourself</h2>
            <p className="mt-4 max-w-[44ch] text-lg">
              Past questions sorted by course and topic, plus quizzes made from your own course materials. Save them in the app and
              keep going when your data finishes.
            </p>
          </ScrollReveal>
          <ScrollReveal delayMs={120} className="lg:col-span-6 lg:col-start-7">
            <SampleQuestion />
          </ScrollReveal>
        </div>
      </section>

      <section className="slab bg-body">
        <div className="page grid lg:grid-cols-12 gap-x-8 gap-y-10 items-center">
          <ScrollReveal className="lg:col-span-7 order-2 lg:order-1">
            <PodTable />
          </ScrollReveal>
          <ScrollReveal className="lg:col-span-4 lg:col-start-9 order-1 lg:order-2">
            <h2 className="t-title">Five seats. Everyone reads.</h2>
            <p className="mt-4 text-lg">
              A Course Pod stops at five, so nobody hides at the back. Send a voice note when someone is stuck, or pair 1-to-1 with
              a coursemate who reads when you do.
            </p>
            <Link to="/pods-matching" className="link-arrow mt-4">
              See pods and matching <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </ScrollReveal>
        </div>
      </section>

      <section className="slab bg-white">
        <div className="page grid lg:grid-cols-12 gap-x-8 gap-y-10 items-center">
          <ScrollReveal className="lg:col-span-5">
            <h2 className="t-title">Your hours count. Nobody ranks them.</h2>
            <p className="mt-4 max-w-[44ch] text-lg">
              Wake the clock and start reading. Your Study Tier follows your consistency over four weeks, never your grades, and it
              stays off any public leaderboard.
            </p>
          </ScrollReveal>
          <ScrollReveal delayMs={120} className="lg:col-span-6 lg:col-start-7">
            <FlipStopwatch />
          </ScrollReveal>
        </div>
      </section>

      <section className="slab bg-oat">
        <StudentWall />
      </section>

      <section className="slab bg-body">
        <div className="page">
          <ScrollReveal className="text-center">
            <h2 className="t-title mx-auto max-w-[20ch]">Free during the pilot. ₦500 a month after, only if you want more.</h2>
          </ScrollReveal>
          <ScrollReveal effect="stagger" className="mx-auto mt-10 lg:mt-14 grid max-w-[1040px] md:grid-cols-2 gap-6">
            {PLANS.map((plan) => (
              <div key={plan.name} className={`flex flex-col rounded-[36px] p-7 sm:p-10 ${plan.primary ? 'bg-oat' : 'bg-white shadow-[var(--shadow-card)]'}`}>
                <h3 className="text-lg font-bold">{plan.name}</h3>
                <p className="mt-3 flex flex-wrap items-baseline gap-x-3">
                  <span className="t-mega">{plan.price}</span>
                  <span className="text-base font-medium">{plan.per}</span>
                </p>
                <p className="mt-4 text-base">{plan.note}</p>
                <ul className="mt-6 mb-8 space-y-3 flex-1">
                  {plan.points.map((point) => (
                    <li key={point} className="flex gap-3 text-base">
                      <Check size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-wine" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
                <Link to={plan.to} className={`btn ${plan.primary ? 'btn-primary' : 'btn-quiet'}`}>
                  {plan.cta}
                </Link>
              </div>
            ))}
          </ScrollReveal>
        </div>
      </section>
    </>
  );
}

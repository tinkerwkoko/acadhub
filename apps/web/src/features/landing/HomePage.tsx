import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Check } from 'lucide-react';
import { ScrollReveal } from '../../components/ScrollReveal';
import { trackVisitorEvent } from '../../lib/analyticsClient';
import { INITIAL_COURSES } from '../../lib/seedData';
import { TrackToggle } from './components/CourseCards';
import { CourseFinder } from './components/CourseFinder';
import { CoursePicker } from './components/CoursePicker';
import { FlipStopwatch } from './components/FlipStopwatch';
import { MaterialsShelf } from './components/MaterialsShelf';
import { PaperFan } from './components/Papers';
import { PodTable } from './components/PodTable';
import { SampleQuestion } from './components/SampleQuestion';
import { SemesterSlider } from './components/SemesterSlider';
import { StudentWall } from './components/StudentWall';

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
      <section className="relative isolate overflow-hidden bg-oat">
        <div className="page pt-10 sm:pt-14 lg:pt-16 pb-8 lg:pb-10 text-center">
          <h1 className="t-mega rise-in">
            Your whole semester, <br className="hidden sm:block" />
            <span className="text-wine">minus the wahala.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-[44ch] text-lg sm:text-xl font-medium text-slateWarm rise-in" style={{ animationDelay: '80ms' }}>
            Past questions, quizzes and coursemates who actually show up, all sorted by your course code.
          </p>
          <div className="relative focus-within:z-20 mx-auto mt-8 max-w-[520px] rise-in" style={{ animationDelay: '160ms' }}>
            <CourseFinder />
          </div>
        </div>
        <PaperFan />
      </section>

      <section className="slab-lift bg-white" aria-labelledby="semester-heading">
        <SemesterSlider />
      </section>

      <section className="slab bg-body">
        <div className="page grid lg:grid-cols-12 gap-x-8 gap-y-10 items-center">
          <ScrollReveal className="lg:col-span-5">
            <h2 className="t-title">Past questions and course materials, from day one</h2>
            <p className="mt-4 max-w-[44ch] text-lg">
              Add your courses in week one and each gets its own shelf. Past questions, lecture notes and handouts appear there as
              soon as we have checked and published them, all semester long.
            </p>
            <p className="mt-4 max-w-[44ch] text-lg">No scrolling through group chats. No PDF for the wrong course.</p>
            <Link to="/auth/signup" className="btn btn-primary mt-8">
              Set up my courses
            </Link>
          </ScrollReveal>
          <ScrollReveal delayMs={120} className="lg:col-span-6 lg:col-start-7">
            <MaterialsShelf />
          </ScrollReveal>
        </div>
      </section>

      <section className="slab bg-white">
        <div className="page">
          <ScrollReveal className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8 lg:mb-10">
            <div>
              <h2 className="t-title max-w-[18ch]">Start from your exact course</h2>
              <p className="mt-3 text-lg text-slateWarm">Pick one to see what is inside.</p>
            </div>
            <TrackToggle value={track} onChange={setTrack} />
          </ScrollReveal>
          <ScrollReveal>
            <CoursePicker key={track} courses={INITIAL_COURSES.filter((c) => c.programme === track)} />
          </ScrollReveal>
          <p className="mt-6">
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
              Start the clock and read. Your Study Tier follows your consistency over four weeks, never your grades, and it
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

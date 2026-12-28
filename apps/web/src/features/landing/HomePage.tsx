import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Check } from 'lucide-react';
import { ScrollReveal } from '../../components/ScrollReveal';
import { trackVisitorEvent } from '../../lib/analyticsClient';
import { INITIAL_COURSES } from '../../lib/seedData';
import { TrackToggle } from './components/CourseCards';
import { CourseFinder } from './components/CourseFinder';
import { CoursePicker } from './components/CoursePicker';
import { HeroScene } from './components/HeroScene';
import { MaterialsShelf } from './components/MaterialsShelf';
import { PaperFan } from './components/Papers';
import { PodTable } from './components/PodTable';
import { SemesterPanels } from './components/SemesterPanels';
import { Struck } from './components/Struck';
import { StudentWall } from './components/StudentWall';
import { StudyDays } from './components/StudyDays';
import { TrueFalseDeck } from './components/TrueFalseDeck';

const PLANS = [
  {
    name: 'Pilot Access',
    price: '₦0',
    per: 'per semester',
    note: 'Open to verified students in our active pilot cohort, starting with LASU Computer Science, Full-Time and Part-Time.',
    points: [
      'Unlimited course pages, topic checklists and handouts',
      'Full offline past question shelf during the pilot',
      'AI topic notes and practice quizzes',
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
        <HeroScene />
        <div className="hero-copy page relative focus-within:z-20 pt-24 sm:pt-12 lg:pt-14 pb-10 lg:pb-14 text-center">
          <h1 className="t-mega text-oxblood rise-in">
            Your exact courses, <br className="hidden sm:block" />
            minus the{' '}
            <Struck>wahala</Struck>
            .
          </h1>
          <p className="mx-auto mt-5 !max-w-[720px] t-lead text-balance rise-in" style={{ animationDelay: '80ms' }}>
            <strong className="font-semibold text-ink">Past questions, notes and quizzes for your school, department and level.</strong>{' '}
            <br className="hidden md:block" />
            Plus up to four coursemates taking the same course, to read them with.
          </p>
          <div className="relative focus-within:z-20 mx-auto mt-8 max-w-[520px] rise-in" style={{ animationDelay: '160ms' }}>
            <CourseFinder />
          </div>
          <p className="mt-4 text-balance text-base text-slateWarm rise-in" style={{ animationDelay: '220ms' }}>
            Free during the pilot, starting with LASU Computer Science.
          </p>
        </div>
        <PaperFan />
      </section>

      <section className="slab slab-tall slab-lift bg-body">
        <div className="page grid lg:grid-cols-12 gap-x-8 gap-y-10 items-center">
          <ScrollReveal effect="stagger" className="lg:col-span-5">
            <h2 className="t-title">Past questions and course materials, from day one</h2>
            <p className="t-lead mt-4 max-w-[46ch]">
              Add your courses in week one and each gets its own shelf. Past questions, lecture notes and handouts appear there as
              soon as we have checked and published them, all semester long.
            </p>
            <p className="t-lead mt-4 max-w-[46ch]">No scrolling through group chats. No PDF for the wrong course.</p>
            <Link to="/auth/signup" className="btn btn-primary mt-8">
              Set up my courses
            </Link>
          </ScrollReveal>
          <ScrollReveal effect="side" className="lg:col-span-6 lg:col-start-7">
            <MaterialsShelf />
          </ScrollReveal>
        </div>
      </section>

      <section className="slab slab-tall bg-white" aria-labelledby="semester-heading">
        <div className="page">
          <ScrollReveal effect="stagger" className="mx-auto max-w-2xl text-center">
            <h2 id="semester-heading" className="t-title">
              Every week has its own <Struck>wahala</Struck>
            </h2>
            <p className="t-lead mx-auto mt-4">Four moments every student knows, and what AcadHub does about them.</p>
          </ScrollReveal>
          <ScrollReveal className="reveal-parts mt-10 lg:mt-12">
            <SemesterPanels />
          </ScrollReveal>
        </div>
      </section>

      <section className="slab slab-tall bg-body">
        <div className="page">
          <ScrollReveal className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8 lg:mb-10">
            <div>
              <h2 className="t-title max-w-[18ch]">Start from your exact course</h2>
              <p className="t-lead mt-3">Pick one to see what is inside.</p>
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

      <section className="slab slab-tall bg-oat">
        <div className="page">
          <TrueFalseDeck>
            <h2 className="t-title">True or false? Quick.</h2>
            <p className="t-lead mt-4 max-w-[40ch]">
              Throw each card left or right and watch your sheet get marked. In the app, the quizzes come from your own course
              materials.
            </p>
          </TrueFalseDeck>
        </div>
      </section>

      <section className="slab slab-tall bg-body">
        <div className="page grid lg:grid-cols-12 gap-x-8 gap-y-10 items-center">
          <ScrollReveal effect="stagger" className="lg:col-span-4">
            <h2 className="t-title">Five seats. Everyone reads.</h2>
            <p className="t-lead mt-4">
              A Course Pod stops at five, so nobody hides at the back. Send a voice note when someone is stuck, or pair 1-to-1 with
              a coursemate who reads when you do.
            </p>
            <Link to="/pods-matching" className="link-arrow mt-4">
              See pods and matching <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </ScrollReveal>
          <ScrollReveal effect="side" className="lg:col-span-8">
            <PodTable />
          </ScrollReveal>
        </div>
      </section>

      <section className="slab slab-tall bg-white">
        <div className="page grid lg:grid-cols-12 gap-x-8 gap-y-10 items-center">
          <ScrollReveal effect="stagger" className="lg:col-span-5">
            <h2 className="t-title">Your hours count. Nobody ranks them.</h2>
            <p className="t-lead mt-4 max-w-[46ch]">
              Run the study timer for 20 minutes and the day counts. Eight days in four weeks makes you Silver, twelve makes you
              Gold. It is about showing up, never your grades, and there is no public leaderboard.
            </p>
          </ScrollReveal>
          <ScrollReveal effect="side" className="lg:col-span-6 lg:col-start-7">
            <StudyDays />
          </ScrollReveal>
        </div>
      </section>

      <section className="slab slab-tall bg-oat">
        <StudentWall />
      </section>

      <section className="slab slab-tall bg-body">
        <div className="page">
          <ScrollReveal className="text-center">
            <h2 className="t-title mx-auto max-w-[20ch]">Free during the pilot. ₦500 a month after, only if you want more.</h2>
          </ScrollReveal>
          <ScrollReveal effect="stagger" className="mx-auto mt-10 lg:mt-14 grid max-w-[1040px] md:grid-cols-2 gap-6">
            {PLANS.map((plan) => (
              <div key={plan.name} className={`flex flex-col rounded-[36px] p-7 sm:p-10 ${plan.primary ? 'bg-oat' : 'bg-white shadow-[var(--shadow-card)]'}`}>
                <h3 className="t-subheading">{plan.name}</h3>
                <p className="mt-3 flex flex-wrap items-baseline gap-x-3">
                  <span className="t-title">{plan.price}</span>
                  <span className="text-base text-slateWarm">{plan.per}</span>
                </p>
                <p className="t-body mt-4">{plan.note}</p>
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

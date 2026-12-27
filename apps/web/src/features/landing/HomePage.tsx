import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Check } from 'lucide-react';
import { ScrollReveal } from '../../components/ScrollReveal';
import { trackVisitorEvent } from '../../lib/analyticsClient';
import { INITIAL_COURSES } from '../../lib/seedData';
import { CourseIndex, TrackToggle } from './components/CourseIndex';
import { FlipStopwatch } from './components/FlipStopwatch';
import { SampleQuestion } from './components/SampleQuestion';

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
  const shownCourses = INITIAL_COURSES.filter((c) => c.programme === track).slice(0, 5);

  useEffect(() => {
    trackVisitorEvent('landing_view', '/');
  }, []);

  return (
    <>
      <section className="page pt-10 lg:pt-12 pb-16 lg:pb-20 grid lg:grid-cols-12 gap-x-8 gap-y-10 items-center">
        <div className="lg:col-span-7">
          <h1 className="t-display rise-in">Study with the right materials and the right people from week one.</h1>
          <p className="t-lead mt-6 rise-in" style={{ animationDelay: '80ms' }}>
            Your past questions, lecture handouts, practice quizzes and study partners in one quiet workspace that keeps
            working offline.
          </p>
          <div className="mt-8 flex flex-wrap gap-3 rise-in" style={{ animationDelay: '160ms' }}>
            <Link to="/auth/signup" className="btn btn-primary">
              Get started free
            </Link>
            <Link to="/courses" className="btn btn-quiet">
              Browse courses
            </Link>
          </div>
        </div>
        <div className="lg:col-span-5 lg:-ml-8 xl:-mr-8">
          <img
            src="/illustrations/hero-study.webp"
            width={660}
            height={592}
            alt="A student working at a desk with a laptop and a stack of course books"
            className="ink-in illus-blend w-full max-w-[480px] lg:max-w-none mx-auto h-auto"
          />
        </div>
      </section>

      <section className="page pb-16 lg:pb-24" aria-labelledby="semester-heading">
        <h2 id="semester-heading" className="t-heading max-w-[24ch]">
          From week one to exam week
        </h2>
        <ScrollReveal effect="none" className="mt-8 lg:mt-12">
          <div aria-hidden="true" className="hidden lg:block h-0.5 bg-ink draw-line" />
          <ol className="grid sm:grid-cols-2 lg:grid-cols-4 gap-x-8">
            {STEPS.map((step, i) => (
              <li
                key={step.title}
                className="relative flex flex-col border-t-2 border-ink lg:border-t-0 pt-6 pb-8 lg:pb-0"
              >
                <span
                  aria-hidden="true"
                  className="seat absolute -top-[9px] left-0 size-4 rounded-full border-2 border-ink bg-body"
                  style={{
                    animationDelay: `${i * 240}ms`,
                    backgroundColor: i === STEPS.length - 1 ? 'var(--color-wine)' : undefined
                  }}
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
      </section>

      <section className="bg-white band">
        <div className="page">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8 lg:mb-12">
            <h2 className="t-heading max-w-[18ch]">Start from your exact course</h2>
            <TrackToggle value={track} onChange={setTrack} />
          </div>
          <div key={track} className="step-enter">
            <CourseIndex courses={shownCourses} />
          </div>
          <Link to="/courses" className="link-arrow mt-6">
            See the full directory
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </section>

      <section className="bg-wineSoft band">
        <div className="page grid lg:grid-cols-12 gap-x-8 gap-y-10 items-center">
          <ScrollReveal className="lg:col-span-5">
            <h2 className="t-heading">Every topic, past question and practice test on one calm shelf.</h2>
            <p className="t-body mt-6">
              Save watermarked past papers on your phone, check off syllabus topics week by week, and practise with
              quizzes grounded in your course materials.
            </p>
            <img
              src="/illustrations/quizzes.webp"
              width={640}
              height={603}
              loading="lazy"
              alt="A student ticking answers on a practice paper"
              className="illus-blend mt-8 w-full max-w-[360px] h-auto"
            />
          </ScrollReveal>
          <div className="lg:col-span-6 lg:col-start-7">
            <SampleQuestion />
          </div>
        </div>
      </section>

      <section className="page band grid lg:grid-cols-12 gap-x-8 gap-y-10 items-center">
        <div className="lg:col-span-6">
          <img
            src="/illustrations/partners.webp"
            width={769}
            height={678}
            loading="lazy"
            alt="Two students working through a notebook together"
            className="illus-blend w-full h-auto"
          />
        </div>
        <ScrollReveal className="lg:col-span-5 lg:col-start-8">
          <h2 className="t-heading">Five seats. Everyone reads.</h2>
          <p className="t-body mt-6">
            A Course Pod stops at five members, so nobody hides at the back. Send a voice note when someone is stuck, reply
            to the exact question, or pair 1-to-1 with a coursemate who reads on your weekly schedule.
          </p>
          <div className="mt-8 flex gap-2 sm:gap-3" role="img" aria-label="A pod with four seats taken and one open">
            {[0, 1, 2, 3, 4].map((seat) => (
              <span
                key={seat}
                className={`seat size-12 sm:size-14 rounded-full ${
                  seat === 4 ? 'border-2 border-dashed border-wine' : seat === 0 ? 'bg-wine' : 'bg-wineMuted'
                }`}
                style={{ animationDelay: `${200 + seat * 120}ms` }}
              />
            ))}
          </div>
          <p className="mt-3 text-sm font-semibold text-wine">One seat open</p>
          <Link to="/pods-matching" className="link-arrow mt-4">
            See pods and matching
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </ScrollReveal>
      </section>

      <section className="bg-oxblood text-body on-dark band">
        <div className="page grid lg:grid-cols-12 gap-x-8 gap-y-10 items-center">
          <div className="lg:col-span-5">
            <h2 className="t-heading">Your hours count. Nobody ranks them.</h2>
            <p className="t-body mt-6 !text-body/85">
              Set study goals across five courses or run an open stopwatch. Your Study Tier follows your consistency over
              four weeks, never your grades, and it stays off any public leaderboard.
            </p>
          </div>
          <div className="lg:col-span-6 lg:col-start-7">
            <FlipStopwatch />
          </div>
        </div>
      </section>

      <section className="page band">
        <h2 className="t-heading max-w-[22ch]">Free during the pilot. ₦500 a month after, only if you want more.</h2>
        <div className="mt-8 lg:mt-12 grid lg:grid-cols-2 rounded-2xl bg-white shadow-[var(--shadow-card)] divide-y lg:divide-y-0 lg:divide-x divide-divider">
          {PLANS.map((plan) => (
            <div key={plan.name} className="p-6 sm:p-8 lg:p-12 flex flex-col">
              <h3 className="text-lg font-semibold">{plan.name}</h3>
              <p className="mt-4 flex flex-wrap items-baseline gap-x-3">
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
              <Link to={plan.to} className={`btn ${plan.primary ? 'btn-primary' : 'btn-quiet'} sm:self-start`}>
                {plan.cta}
              </Link>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-oat">
        <div className="page pt-16 lg:pt-24 pb-12 lg:pb-16 flex flex-col lg:flex-row lg:items-end justify-between gap-8">
          <h2 className="t-title max-w-[16ch]">Be ready for your semester from day one.</h2>
          <Link to="/auth/signup" className="btn btn-primary self-start lg:self-auto">
            Get started free
          </Link>
        </div>
      </section>
    </>
  );
}

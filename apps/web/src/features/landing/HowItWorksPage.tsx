import { Link } from 'react-router';
import { ScrollReveal } from '../../components/ScrollReveal';
import { PageIntro } from './components/PageIntro';

const STEPS = [
  { title: 'Pick your courses', copy: 'Choose your level and Full-Time or Part-Time track. Suggested week-one courses get your shelf and matching pool ready in under two minutes.' },
  { title: 'Open materials and save them offline', copy: 'Read verified past questions and lecture handouts in our protected reader, and save them in the app so they open offline for 60 days.' },
  { title: 'Practise with quizzes and notes', copy: 'Review concise topic notes built from your course materials, take MCQ or theory self-checks, and rehearse with Humane Exam Mode.' },
  { title: 'Match with partners and pods', copy: 'Match 1-to-1 privately or join a five-person Course Pod with voice notes and replies, then track your effort with Flip course timers.' }
];

const TIERS = [
  { name: 'New', note: 'First 14 days', height: '25%' },
  { name: 'Bronze', note: 'Steady starter', height: '50%' },
  { name: 'Silver', note: '3+ days weekly', height: '75%' },
  { name: 'Gold', note: '4-week rhythm', height: '100%' }
];

export function HowItWorksPage() {
  return (
    <>
      <PageIntro
        title="From week one to exam week in four steps."
        lead="Everything adapts to your institution, programme, level and courses, so you spend less time chasing files and more time studying with people who match your grit."
      />
      <section className="slab slab-lift bg-body">
        <div className="page grid lg:grid-cols-12 gap-x-8 gap-y-10 items-start">
          <div className="lg:col-span-5 lg:sticky lg:top-28 bg-body">
            <h2 className="t-title">The short version</h2>
            <img
              src="/illustrations/quizzes.webp"
              width={640}
              height={603}
              loading="lazy"
              alt="A student ticking answers on a practice paper"
              className="illus-blend mt-8 h-auto w-full max-w-[380px]"
            />
          </div>
          <ScrollReveal as="ol" effect="stagger" className="lg:col-span-6 lg:col-start-7">
            {STEPS.map((step, i) => (
              <li key={step.title} className="grid grid-cols-[48px_minmax(0,1fr)] py-8 border-b border-divider last:border-b-0">
                <span className="t-heading text-wine" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  <h3 className="t-subheading">{step.title}</h3>
                  <p className="t-body mt-2">{step.copy}</p>
                </div>
              </li>
            ))}
          </ScrollReveal>
        </div>
      </section>
      <section className="slab bg-oat">
        <div className="page grid lg:grid-cols-12 gap-x-8 gap-y-10 items-end">
        <ScrollReveal className="lg:col-span-5">
          <h2 className="t-title">Study Tiers without toxic leaderboards</h2>
          <p className="t-lead mt-4">
            Your Study Tier reflects consistency over a rolling four weeks, never your grades. New students start with a
            14-day grace tag before moving naturally through Bronze, Silver and Gold.
          </p>
          <Link to="/auth/signup" className="btn btn-primary mt-8">
            Get started free
          </Link>
        </ScrollReveal>
        <ScrollReveal as="ul" effect="stagger" className="lg:col-span-6 lg:col-start-7 grid grid-cols-4 gap-2 sm:gap-4">
          {TIERS.map((tier, i) => (
            <li key={tier.name} className="flex flex-col">
              <div aria-hidden="true" className="h-40 sm:h-56 flex items-end">
                <div
                  className={`w-full rounded-t-2xl ${['bg-white', 'bg-wineMuted', 'bg-wine', 'bg-oxblood'][i]}`}
                  style={{ height: tier.height }}
                />
              </div>
              <p className="mt-3 text-base font-semibold">{tier.name}</p>
              <p className="text-sm text-slateWarm">{tier.note}</p>
            </li>
          ))}
        </ScrollReveal>
        </div>
      </section>
    </>
  );
}

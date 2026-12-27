import { Link } from 'react-router';
import { ScrollReveal } from '../../components/ScrollReveal';
import { FirstNight } from './components/FirstNight';
import { LifeHappens } from './components/LifeHappens';
import { TierSlider } from './components/TierSlider';

export function HowItWorksPage() {
  return (
    <>
      <section className="bg-oat">
        <div className="page pb-28 pt-14 text-center lg:pb-36 lg:pt-24">
          <h1 className="mx-auto max-w-[16ch] t-page text-oxblood rise-in">Sign up tonight. <br />
            Start reading tonight.</h1>
          <p className="mx-auto mt-5 max-w-[46ch] t-lead text-balance rise-in" style={{ animationDelay: '80ms' }}>
            Four steps take you from a blank screen to your courses, your materials and your people. Try them here first.
          </p>
          <div className="mt-8 rise-in" style={{ animationDelay: '160ms' }}>
            <Link to="/auth/signup" className="btn btn-primary">
              Get started free
            </Link>
          </div>
        </div>
      </section>

      <section className="slab slab-tall slab-lift bg-body" aria-label="The four steps">
        <ScrollReveal className="page reveal-parts">
          <FirstNight />
        </ScrollReveal>
      </section>

      <section className="slab slab-tall bg-white">
        <ScrollReveal className="page reveal-parts">
          <LifeHappens>
            <h2 className="t-title">Life happens. Your answers stay.</h2>
            <p className="t-lead mt-4 max-w-[42ch]">
              Quizzes save as you go. Leave in the middle, come back later, and finish what you started.
            </p>
          </LifeHappens>
        </ScrollReveal>
      </section>

      <section className="slab slab-tall bg-oat">
        <ScrollReveal className="page reveal-parts grid items-center gap-x-12 gap-y-10 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <TierSlider />
          </div>
          <div className="order-first lg:order-none lg:col-span-5 lg:col-start-8">
            <h2 className="t-title">Showing up is the whole score</h2>
            <p className="t-lead mt-4">
              Start the study timer when you read. Twenty minutes and the day counts, and your days in the last four weeks set your
              Study Tier.
            </p>
            <p className="t-lead mt-4">
              Your first 14 days are marked New, so nobody rushes you. It is never about grades, and there is no public leaderboard.
            </p>
          </div>
        </ScrollReveal>
      </section>
    </>
  );
}

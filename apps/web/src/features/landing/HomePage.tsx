import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, BookOpen, Users } from 'lucide-react';
import { ScrollReveal } from '../../components/ScrollReveal';
import { trackVisitorEvent } from '../../lib/analyticsClient';
import { INITIAL_COURSES } from '../../lib/seedData';

export function HomePage() {
  const [track, setTrack] = useState<'full_time' | 'part_time'>('full_time');
  const shownCourses = INITIAL_COURSES.filter((c) => c.programme === track).slice(0, 3);

  useEffect(() => {
    trackVisitorEvent('landing_view', '/');
  }, []);

  return (
    <div>
      {/* Hero Section */}
      <section className="w-full bg-body pt-8 pb-20 lg:pt-14 lg:pb-24">
        <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 xl:px-16 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
          <ScrollReveal direction="up" className="lg:col-span-6 space-y-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-wine">Built for university students</p>
            <h1 className="font-serif text-4xl sm:text-5xl xl:text-[54px] font-semibold leading-[1.08] tracking-[-0.025em] text-ink">
              Study with the right materials and the right people from week one.
            </h1>
            <p className="text-base sm:text-lg leading-relaxed text-slateWarm max-w-xl">
              AcadHub brings your course past questions, lecture handouts, syllabus-grounded practice quizzes, and study partners who match your grit into one quiet workspace that keeps working offline.
            </p>
            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <Link
                to="/auth/signup"
                className="px-7 py-3.5 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold transition-all shadow-sm"
              >
                Get started free
              </Link>
              <Link
                to="/courses"
                className="px-7 py-3.5 rounded-full bg-white text-ink text-sm font-semibold card-float card-float-hover"
              >
                Browse courses &amp; quizzes
              </Link>
            </div>
            <div className="pt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-stoneWarm">
              <span>Organised by course code</span>
              <span>Readable offline on your phone</span>
              <span>No toxic leaderboards or chat clutter</span>
            </div>
          </ScrollReveal>

          <ScrollReveal direction="right" delayMs={120} className="lg:col-span-6">
            <div className="relative rounded-[28px] bg-oat p-6 sm:p-8">
              <img
                src="/illustrations/hero-study.jpg"
                alt="University student studying with organised course materials and notes"
                className="w-full h-auto rounded-2xl illus-blend block mx-auto"
              />
              <div className="mt-5 sm:mt-0 sm:absolute sm:top-6 sm:right-6 card-float px-4 py-3 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-wineSoft text-wine flex items-center justify-center shrink-0">
                  <BookOpen size={17} />
                </div>
                <div>
                  <p className="text-xs font-bold text-ink">Past Papers &amp; AI Quizzes</p>
                  <p className="text-xs text-slateWarm">Syllabus-grounded, saved offline</p>
                </div>
              </div>
              <div className="mt-3 sm:mt-0 sm:absolute sm:bottom-6 sm:left-6 card-float px-4 py-3 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-oat text-ink flex items-center justify-center shrink-0">
                  <Users size={17} />
                </div>
                <div>
                  <p className="text-xs font-bold text-ink">Partners &amp; 5-Person Pods</p>
                  <p className="text-xs text-slateWarm">Matched by course and study hours</p>
                </div>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* 4 Core Value Propositions (Pastel Wine Cards on Crisp White Band) */}
      <section className="w-full bg-white py-20">
        <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 xl:px-16">
          <ScrollReveal className="max-w-2xl mb-12">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-wine mb-2">Why students switch to AcadHub</p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-ink">
              Two core engines built to carry you through the entire semester.
            </h2>
          </ScrollReveal>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                title: 'Organised Past Papers & Offline Shelf',
                body: 'Every handout, topic checklist, and verified past question lives under its course code and stays saved offline for 60 days.',
                to: '/courses',
                cta: 'Explore courses'
              },
              {
                title: 'Topic Notes, Quizzes & Exam Mode',
                body: 'Review concise topic notes built from your course materials, then test yourself in Study Mode or Humane Exam Mode.',
                to: '/app/courses/csc-301?tab=quiz',
                cta: 'Try a practice quiz'
              },
              {
                title: '1-to-1 Partners & 5-Person Pods',
                body: 'Match privately with reliable classmates or collaborate inside small five-person pods with shared notes, links, and files.',
                to: '/pods-matching',
                cta: 'How matching works'
              },
              {
                title: 'Flip Course Timers & Private Study Tier',
                body: 'Allocate study goals across five courses or use an open stopwatch, and watch your private consistency tier grow.',
                to: '/app/timer',
                cta: 'Preview Study Timer'
              }
            ].map((card, i) => (
              <ScrollReveal key={card.title} delayMs={i * 90} className="h-full">
                <div className="h-full p-7 rounded-[20px] bg-wineSoft flex flex-col justify-between transition-transform duration-200 hover:-translate-y-1">
                  <div>
                    <h3 className="text-base font-bold text-oxblood">{card.title}</h3>
                    <p className="mt-2 text-sm text-ink/80 leading-relaxed">{card.body}</p>
                  </div>
                  <Link
                    to={card.to}
                    className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-wine hover:underline"
                  >
                    <span>{card.cta}</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                </div>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      {/* Course Directory Preview */}
      <section className="w-full bg-body py-20">
        <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 xl:px-16">
          <ScrollReveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-10">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-wine mb-2">Course Directory Preview</p>
              <h2 className="font-serif text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-ink">
                Start from your exact course offering
              </h2>
            </div>
            <div className="inline-flex items-center bg-oat p-1 rounded-full self-start">
              <button
                type="button"
                onClick={() => setTrack('full_time')}
                className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  track === 'full_time' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
                }`}
              >
                Full-Time
              </button>
              <button
                type="button"
                onClick={() => setTrack('part_time')}
                className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  track === 'part_time' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
                }`}
              >
                Part-Time
              </button>
            </div>
          </ScrollReveal>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
            {shownCourses.map((c, idx) => (
              <ScrollReveal key={c.slug} delayMs={idx * 100} className="h-full">
                <Link
                  to={`/app/courses/${c.slug}`}
                  className="h-full card-float card-float-hover p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className={`h-32 rounded-xl ${idx === 1 ? 'bg-wineSoft' : 'bg-oat'} p-5 flex flex-col justify-between mb-5`}>
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-wine">{c.code}</span>
                        <span className="px-2.5 py-0.5 rounded-full bg-white text-ink text-xs font-semibold">{c.level}</span>
                      </div>
                      <p className="font-serif text-lg font-semibold text-ink leading-snug">{c.title}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slateWarm font-medium">
                      <span>{c.pastPapersCount} past papers</span>
                      <span>•</span>
                      <span>{c.quizSetsCount} topic sets</span>
                      <span>•</span>
                      <span>{c.units} units</span>
                    </div>
                  </div>
                  <div className="mt-5 pt-4 border-t border-divider/60 flex items-center justify-between text-xs">
                    <span className="text-stoneWarm">Verified syllabus &amp; papers</span>
                    <span className="inline-flex items-center gap-1 font-bold text-wine">
                      <span>Open</span>
                      <ArrowRight size={13} aria-hidden="true" />
                    </span>
                  </div>
                </Link>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      {/* Feature Splits */}
      <section className="w-full bg-white py-20">
        <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 xl:px-16 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <ScrollReveal direction="left" className="lg:col-span-6">
            <div className="rounded-[24px] bg-oat p-6 sm:p-8">
              <img src="/illustrations/quizzes.jpg" alt="Syllabus checklist and quiz" className="w-full h-auto rounded-2xl illus-blend block mx-auto" />
            </div>
          </ScrollReveal>
          <ScrollReveal direction="right" delayMs={100} className="lg:col-span-6 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-wine">Core Value 1 · The Right Material</p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-ink">
              Every topic, past question, and practice test in one calm shelf.
            </h2>
            <p className="text-base text-slateWarm leading-relaxed">
              Save watermarked past papers on your phone, check off syllabus topics week by week, and practice with quizzes grounded directly in your course materials.
            </p>
          </ScrollReveal>
        </div>
      </section>

      <section className="w-full bg-body py-20">
        <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 xl:px-16 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <ScrollReveal direction="left" className="lg:col-span-6 order-2 lg:order-1 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-wine">Core Value 2 · The Right People</p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-ink">
              Small study pods with voice notes, replies, and real consistency.
            </h2>
            <p className="text-base text-slateWarm leading-relaxed">
              Drop quick voice-note explanations inside your five-person Course Pod, swipe any question to reply cleanly, or pair 1-to-1 with a coursemate who reads on your exact weekly schedule.
            </p>
          </ScrollReveal>
          <ScrollReveal direction="right" delayMs={100} className="lg:col-span-6 order-1 lg:order-2">
            <div className="rounded-[24px] bg-oat p-6 sm:p-8">
              <img src="/illustrations/partners.jpg" alt="Two university students studying together" className="w-full h-auto rounded-2xl illus-blend block mx-auto" />
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* Student Voices */}
      <section className="w-full bg-oat py-20">
        <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 xl:px-16">
          <ScrollReveal className="max-w-xl mb-12">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-wine mb-2">Student Voices</p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-ink">
              What students say after using it through test week.
            </h2>
          </ScrollReveal>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
            {[
              { initials: 'AB', name: 'Aisha Bello', sub: '200 Level · Computer Science', quote: '"Every semester I used to spend the first two weeks begging people on WhatsApp for past questions that half the time were for the wrong course. Having my outline, notes, and past papers sitting offline in one place just takes the stress out of starting."' },
              { initials: 'DA', name: 'David Adeyemi', sub: '300 Level · Full-Time', quote: '"I hate big study groups where twenty people join and only two actually read. My pod has four of us, we drop quick voice notes when someone gets stuck on a past paper, and seeing my own hours keeps me honest."' },
              { initials: 'SO', name: 'Samuel Okonkwo', sub: '400 Level · Part-Time', quote: '"With work during the week I mostly read late evenings and weekends. Matching 1-to-1 with another Part-Time classmate on the same schedule and running quick practice quizzes on the bus actually changed how I prep for exams."' }
            ].map((v, i) => (
              <ScrollReveal key={v.name} delayMs={i * 100} className="h-full">
                <div className="h-full card-float p-7 flex flex-col justify-between">
                  <p className="text-sm leading-relaxed text-ink">{v.quote}</p>
                  <div className="mt-6 pt-5 border-t border-divider/60 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-wineSoft text-wineSoftInk flex items-center justify-center text-xs font-bold">
                      {v.initials}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-ink">{v.name}</p>
                      <p className="text-xs text-slateWarm">{v.sub}</p>
                    </div>
                  </div>
                </div>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      {/* Centered Pricing (Pilot Free + ₦500/month Student Plus) */}
      <section className="w-full bg-body py-20">
        <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 xl:px-16">
          <ScrollReveal className="max-w-2xl mx-auto text-center mb-10">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-wine mb-2">Transparent Pricing</p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-ink">
              Free during the pilot. Simple monthly pricing after.
            </h2>
            <p className="mt-3 text-base text-slateWarm">
              No hidden fees. Once our opening pilot wraps up, upgrade anytime for ₦500 per month with optional auto-renew or pay one month at a time.
            </p>
          </ScrollReveal>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-7 max-w-4xl mx-auto">
            <ScrollReveal delayMs={0} className="h-full">
              <div className="h-full card-float p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-lg font-bold text-ink">Pilot Access</h3>
                    <span className="px-3 py-1 rounded-full bg-wineSoft text-wineSoftInk text-xs font-semibold">Pilot Free · Active</span>
                  </div>
                  <p className="mt-4 font-serif text-4xl font-semibold text-ink">
                    ₦0 <span className="text-sm font-sans font-normal text-slateWarm">/ semester</span>
                  </p>
                  <p className="mt-3 text-sm text-slateWarm">
                    Open to verified students in our active pilot cohort (launching first with LASU Computer Science Full-Time and Part-Time).
                  </p>
                  <ul className="mt-6 space-y-2.5 text-sm text-ink">
                    <li>• Unlimited course pages, topic checklists, and handouts</li>
                    <li>• Full offline past question shelf during the pilot</li>
                    <li>• AI topic notes, practice quizzes, and Exam Mode</li>
                    <li>• 1-to-1 matching, Course Pods with voice notes, and Timers</li>
                  </ul>
                </div>
                <Link
                  to="/auth/signup"
                  className="mt-8 w-full py-3.5 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold text-center transition-colors"
                >
                  Get started free
                </Link>
              </div>
            </ScrollReveal>

            <ScrollReveal delayMs={120} className="h-full">
              <div className="h-full card-float p-8 flex flex-col justify-between bg-white">
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-lg font-bold text-ink">Student Plus</h3>
                    <span className="px-3 py-1 rounded-full bg-oat text-slateWarm text-xs font-semibold">Monthly Plan</span>
                  </div>
                  <p className="mt-4 font-serif text-4xl font-semibold text-ink">
                    ₦500 <span className="text-sm font-sans font-normal text-slateWarm">/ month</span>
                  </p>
                  <p className="mt-3 text-sm text-slateWarm">
                    Core tools plus 3 free past-question courses stay free forever. Upgrade for unlimited past papers and higher AI allowances with full renewal flexibility.
                  </p>
                  <ul className="mt-6 space-y-2.5 text-sm text-slateWarm">
                    <li>• Simple ₦500 monthly plan with zero lock-in</li>
                    <li>• Choose auto-renew or pay one month at a time</li>
                    <li>• Unlimited offline past questions across all your courses</li>
                    <li>• Pay via Paystack card, bank transfer, or USSD</li>
                  </ul>
                </div>
                <Link
                  to="/pricing"
                  className="mt-8 w-full py-3.5 rounded-full bg-oat hover:bg-divider text-ink text-sm font-semibold text-center transition-colors"
                >
                  Compare Free vs. Plus
                </Link>
              </div>
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="w-full bg-white py-16">
        <ScrollReveal className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 xl:px-16">
          <div className="card-oxblood p-10 sm:p-14 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
            <div className="max-w-xl">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-wineMuted mb-2">Start from week one</p>
              <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-body leading-tight">
                Ready for your semester from day one.
              </h2>
              <p className="mt-2 text-sm text-body/80">
                Pick your courses, open verified past papers and notes, and match with study partners who share your grit in under two minutes.
              </p>
            </div>
            <Link
              to="/auth/signup"
              className="px-8 py-4 rounded-full bg-body hover:bg-oat text-oxblood text-sm font-bold transition-colors shrink-0"
            >
              Get started free
            </Link>
          </div>
        </ScrollReveal>
      </section>
    </div>
  );
}

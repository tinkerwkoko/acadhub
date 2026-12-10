import { Link } from 'react-router';

export function HowItWorksPage() {
  return (
    <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 xl:px-16 py-16 space-y-16">
      <div className="max-w-2xl mx-auto text-center space-y-3">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-wine">How AcadHub Works</p>
        <h1 className="font-serif text-3xl sm:text-5xl font-semibold text-ink leading-tight">
          Built around two core engines that carry your semester.
        </h1>
        <p className="text-base text-slateWarm leading-relaxed">
          Everything adapts to your institution, programme, level, and courses so you spend less time chasing files and more time actually studying with people who match your grit.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-7">
        <div className="card-soft-wine p-8 sm:p-9 space-y-4">
          <span className="px-3 py-1 rounded-full bg-white text-wineSoftInk text-xs font-bold">
            Core Value 1 · The Right Material
          </span>
          <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-oxblood">
            Every course handout, past paper, and quiz in one calm shelf.
          </h2>
          <p className="text-sm text-ink/80 leading-relaxed">
            No digging through 400-person WhatsApp groups. Open your exact course offering to check off syllabus topics, save watermarked past papers offline on your phone for 60 days, and test yourself with curriculum-grounded quizzes and Humane Exam Mode.
          </p>
        </div>
        <div className="card-float p-8 sm:p-9 space-y-4">
          <span className="px-3 py-1 rounded-full bg-oat text-ink text-xs font-bold">
            Core Value 2 · The Right People
          </span>
          <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-ink">
            Study with coursemates who share your schedule and grit.
          </h2>
          <p className="text-sm text-slateWarm leading-relaxed">
            Pair privately 1-to-1 with a reliable coursemate or join a five-person Course Pod with swipe-to-reply messages and voice notes. Log your sessions with Flip-style course timers and build a private Study Tier without public rankings.
          </p>
        </div>
      </div>

      <div className="space-y-6">
        <div className="text-center max-w-xl mx-auto">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-wine mb-1.5">Step by Step</p>
          <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-ink">
            From week one to exam week in four calm steps.
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            { step: 'STEP 01', title: 'Pick your courses', copy: 'Choose your level and Full-Time or Part-Time track. Week-one suggested courses get your shelf and matching pool ready in under two minutes.' },
            { step: 'STEP 02', title: 'Open materials & save offline', copy: 'Read verified past questions and lecture handouts in our protected reader and save them offline on your phone for 60 days.' },
            { step: 'STEP 03', title: 'Practice with quizzes & notes', copy: 'Review concise topic notes built from your course materials, take MCQ or theory self-checks, and rehearse with Humane Exam Mode.' },
            { step: 'STEP 04', title: 'Match with partners & pods', copy: 'Match 1-to-1 privately or join a five-person Course Pod with voice notes and replies, then track your effort with Flip course timers.' }
          ].map((s) => (
            <div key={s.step} className="card-float p-7 space-y-2.5">
              <span className="font-mono text-xs font-bold text-wine">{s.step}</span>
              <h3 className="text-base font-bold text-ink">{s.title}</h3>
              <p className="text-sm text-slateWarm leading-relaxed">{s.copy}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="card-float p-8 sm:p-10 max-w-4xl mx-auto space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-wine mb-2">Private Consistency System</p>
          <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-ink">
            How Study Tiers work without toxic leaderboards
          </h2>
          <p className="mt-2.5 text-sm text-slateWarm leading-relaxed">
            Your Study Tier reflects recent consistency over a rolling 4-week window, never your grades. New students start with a zero-judgement 14-day <strong className="text-ink">New</strong> grace tag before moving naturally through <strong className="text-ink">Bronze</strong>, <strong className="text-ink">Silver</strong>, and <strong className="text-ink">Gold</strong>.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          <div className="p-5 rounded-2xl bg-body text-center"><p className="text-sm font-bold text-wine">New</p><p className="text-xs text-slateWarm mt-1">First 14 days</p></div>
          <div className="p-5 rounded-2xl bg-body text-center"><p className="text-sm font-bold text-ink">Bronze</p><p className="text-xs text-slateWarm mt-1">Steady starter</p></div>
          <div className="p-5 rounded-2xl bg-wineSoft text-center"><p className="text-sm font-bold text-wineSoftInk">Silver</p><p className="text-xs text-wineSoftInk/80 mt-1">3+ days weekly</p></div>
          <div className="p-5 rounded-2xl bg-oat text-center"><p className="text-sm font-bold text-ink">Gold</p><p className="text-xs text-slateWarm mt-1">4-week rhythm</p></div>
        </div>
        <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-divider/60">
          <p className="text-xs text-slateWarm">Ready to try both engines for yourself?</p>
          <Link to="/auth/signup" className="px-6 py-3 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold">
            Get started free
          </Link>
        </div>
      </div>
    </div>
  );
}

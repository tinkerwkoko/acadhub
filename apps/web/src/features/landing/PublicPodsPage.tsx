import { Link } from 'react-router';

export function PublicPodsPage() {
  return (
    <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 xl:px-16 py-14 space-y-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 space-y-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-wine">Study Partners &amp; Course Pods</p>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink">
            Two calm ways to study with people who actually show up.
          </h1>
          <p className="text-base text-slateWarm leading-relaxed">
            Join a five-person Course Pod with swipe-to-reply discussions and quick voice notes, or pair 1-to-1 privately on schedule overlap.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              to="/app/pods-partners"
              className="px-6 py-3 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold"
            >
              Explore Pods &amp; Matching
            </Link>
            <Link
              to="/how-it-works"
              className="px-6 py-3 rounded-full bg-white text-ink text-sm font-semibold card-float"
            >
              See how Study Tiers work
            </Link>
          </div>
        </div>
        <div className="lg:col-span-6">
          <div className="rounded-[24px] bg-oat p-6 sm:p-8">
            <img
              src="/illustrations/partners.jpg"
              alt="Students studying together"
              className="w-full h-auto rounded-2xl illus-blend block mx-auto"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-7">
        <div className="card-float p-8 space-y-4">
          <span className="px-3 py-1 rounded-full bg-wineSoft text-wineSoftInk text-xs font-semibold">
            1-to-1 Partner Matching
          </span>
          <h2 className="font-serif text-2xl font-semibold text-ink">
            Private pairs built on schedule overlap and grit.
          </h2>
          <p className="text-sm text-slateWarm leading-relaxed">
            Opt in per semester, pick your weekly reading slots and study style (Quiet, Discussion, or Mixed), and match with coursemates taking the exact same courses.
          </p>
          <ul className="space-y-2 text-sm text-ink pt-1">
            <li>• Zero phone numbers, photos, or emails revealed before mutual acceptance.</li>
            <li>• Matched by schedule overlap (30%), study style (20%), and shared courses.</li>
            <li>• Direct private thread inside Messages plus 1-tap unmatch, block, and report controls.</li>
          </ul>
        </div>

        <div className="card-float p-8 space-y-4">
          <span className="px-3 py-1 rounded-full bg-oat text-ink text-xs font-semibold">
            Course Pods (Max 5 Members)
          </span>
          <h2 className="font-serif text-2xl font-semibold text-ink">
            Small course groups that never turn into spam.
          </h2>
          <p className="text-sm text-slateWarm leading-relaxed">
            Discover open pods or create your own per course. Every pod caps at five active members and runs focused check-ins around real topics and past papers.
          </p>
          <ul className="space-y-2 text-sm text-ink pt-1">
            <li>• Strict five-member limit keeps discussions quiet, focused, and accountable.</li>
            <li>• Dedicated group chat in Messages with swipe-to-reply and voice notes (VN).</li>
            <li>• Automatically archives after 30 inactive days so dead groups clear out.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

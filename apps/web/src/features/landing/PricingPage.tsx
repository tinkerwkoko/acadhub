import { Link } from 'react-router';

export function PricingPage() {
  return (
    <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 xl:px-16 py-16 space-y-12">
      <div className="max-w-2xl mx-auto text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-wine mb-2">Honest Student Pricing</p>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink">
          Free core tools forever. Simple ₦500/month upgrade after.
        </h1>
        <p className="mt-3 text-base text-slateWarm">
          Everything is free during our opening pilot. After the pilot, choose optional auto-renew or pay one month at a time via Paystack.
        </p>
      </div>

      <div className="card-float max-w-4xl mx-auto overflow-x-auto">
        <div className="min-w-[460px]">
          <div className="grid grid-cols-3 bg-oat px-4 sm:px-6 py-4 text-xs font-bold uppercase tracking-wider text-slateWarm gap-3">
            <span>Feature</span>
            <span className="text-center">Free Forever</span>
            <span className="text-center text-wine">Student Plus (₦500/mo)</span>
          </div>
          <div className="divide-y divide-divider/60 text-xs sm:text-sm">
            {[
              ['Courses, Topic Checklists & Handouts', 'Included', 'Included'],
              ['Course Pods & 1-to-1 Partner Matching', 'Included', 'Included'],
              ['Course Timers, Stopwatch & Analytics', 'Included', 'Included'],
              ['Offline Past Questions', '3 free courses / sem', 'Unlimited courses'],
              ['Daily Study Note & Quiz Generations', '1 / day (+ saved free)', '3 / day (+ saved free)'],
              ['Renewal Flexibility', 'Always free', 'Auto-renew or one-time']
            ].map(([feat, freeVal, plusVal]) => (
              <div key={feat} className="grid grid-cols-3 px-4 sm:px-6 py-4 gap-3 items-center">
                <span className="font-medium text-ink">{feat}</span>
                <span className="text-center text-slateWarm font-medium">{freeVal}</span>
                <span className="text-center text-wine font-semibold">{plusVal}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="text-center">
        <Link
          to="/auth/signup"
          className="inline-flex px-8 py-3.5 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold"
        >
          Get started free
        </Link>
      </div>
    </div>
  );
}

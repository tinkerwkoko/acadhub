import { Link } from 'react-router';
import { ACADHUB_CONFIG } from '@acadhub/shared';
import { ScrollReveal } from '../../components/ScrollReveal';
import { PayMonths } from './components/PayMonths';
import { PlusCheck } from './components/PlusCheck';
import { Receipt } from './components/Receipt';

const PRICE = ACADHUB_CONFIG.studentPlusPriceNgnMonthly;

/** Price and receipt together at the top, the two small tools side by side under them. */
export function PricingPage() {
  return (
    <>
      <section className="bg-oat">
        <div className="page grid items-center gap-x-12 gap-y-10 py-10 lg:grid-cols-2 lg:py-12">
          <div>
            <h1 className="t-page text-oxblood rise-in">Free now. ₦{PRICE} later, only if you want more.</h1>
            <p className="t-lead mt-5 max-w-[44ch] rise-in" style={{ animationDelay: '80ms' }}>
              Everything is free during the pilot. When it ends, the core stays free, and Student Plus is there if you need it.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3 rise-in" style={{ animationDelay: '160ms' }}>
              <Link to="/auth/signup" className="btn btn-primary">
                Get started free
              </Link>
              <p className="text-slateWarm">No card needed.</p>
            </div>
          </div>
          <Receipt />
        </div>
      </section>

      <section className="bg-white">
        <ScrollReveal className="page reveal-parts grid gap-6 py-12 lg:grid-cols-2 lg:py-16">
          <div className="rounded-[28px] bg-body p-5 sm:p-8">
            <h2 className="t-heading">Do you even need Plus?</h2>
            <PlusCheck />
          </div>
          <div className="rounded-[28px] bg-body p-5 sm:p-8">
            <h2 className="t-heading">Pay for one month, or let it run</h2>
            <PayMonths />
            <p className="mt-4 text-slateWarm">Payments will go through Paystack when Plus opens after the pilot.</p>
          </div>
        </ScrollReveal>
      </section>
    </>
  );
}

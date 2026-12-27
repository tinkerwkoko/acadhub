import { Link } from 'react-router';
import { ACADHUB_CONFIG } from '@acadhub/shared';
import { ScrollReveal } from '../../components/ScrollReveal';
import { PayMonths } from './components/PayMonths';
import { PlusCheck } from './components/PlusCheck';
import { Receipt } from './components/Receipt';

const PRICE = ACADHUB_CONFIG.studentPlusPriceNgnMonthly;

export function PricingPage() {
  return (
    <>
      <section className="bg-oat">
        <div className="page pb-28 pt-14 text-center lg:pb-36 lg:pt-24">
          <h1 className="mx-auto max-w-[18ch] t-page text-oxblood rise-in">Free now. ₦{PRICE} later, only if you want more.</h1>
          <p className="mx-auto mt-5 max-w-[46ch] t-lead text-balance rise-in" style={{ animationDelay: '80ms' }}>
            Everything is free during the pilot. When it ends, the core stays free, and Student Plus is there if you need it.
          </p>
          <div className="mt-8 rise-in" style={{ animationDelay: '160ms' }}>
            <Link to="/auth/signup" className="btn btn-primary">
              Get started free
            </Link>
          </div>
        </div>
      </section>

      <section className="slab slab-tall slab-lift bg-body">
        <ScrollReveal className="page reveal-parts grid items-center gap-x-12 gap-y-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <h2 className="t-title">See the receipt first</h2>
            <p className="t-lead mt-4 max-w-[42ch]">
              Switch between today, Free and Plus. Every line is what you get, and the total is what you pay.
            </p>
            <p className="t-lead mt-4 max-w-[42ch]">You do not need a card to sign up.</p>
          </div>
          <div className="lg:col-span-6 lg:col-start-7">
            <Receipt />
          </div>
        </ScrollReveal>
      </section>

      <section className="slab slab-tall bg-white">
        <ScrollReveal className="page reveal-parts">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="t-title">Do you even need Plus?</h2>
            <p className="t-lead mx-auto mt-4">Two questions. We will tell you if Free is enough once the pilot ends.</p>
          </div>
          <div className="mx-auto mt-10 max-w-[960px] lg:mt-14">
            <PlusCheck />
          </div>
        </ScrollReveal>
      </section>

      <section className="slab slab-tall bg-oat">
        <ScrollReveal className="page reveal-parts grid items-center gap-x-12 gap-y-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <h2 className="t-title">Pay for one month, or let it run</h2>
            <p className="t-lead mt-4 max-w-[42ch]">
              Only want Plus for exam month? Pay once and leave it there. Payments will go through Paystack when Plus opens after the
              pilot.
            </p>
          </div>
          <div className="lg:col-span-7">
            <PayMonths />
          </div>
        </ScrollReveal>
      </section>
    </>
  );
}

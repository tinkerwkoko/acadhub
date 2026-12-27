import { Link } from 'react-router';
import { ScrollReveal } from '../../components/ScrollReveal';
import { PageIntro } from './components/PageIntro';

const ROWS = [
  ['Courses, Topic Checklists & Handouts', 'Included', 'Included'],
  ['Course Pods & 1-to-1 Partner Matching', 'Included', 'Included'],
  ['Course Timers, Stopwatch & Analytics', 'Included', 'Included'],
  ['Offline Past Questions', '3 free courses / sem', 'Unlimited courses'],
  ['Daily Study Note & Quiz Generations', '1 / day (+ saved free)', '3 / day (+ saved free)'],
  ['Renewal Flexibility', 'Always free', 'Auto-renew or one-time']
];

export function PricingPage() {
  return (
    <>
      <PageIntro
        title="Free core tools forever. ₦500 a month if you want more."
        lead="Everything is free during our opening pilot. After it, choose optional auto-renew or pay one month at a time through Paystack."
        color="bg-tango"
        buddies={[['puff', 'smug'], ['calc', 'happy'], ['eraser', 'happy']]}
      >
        <Link to="/auth/signup" className="btn btn-primary">
          Get started free
        </Link>
      </PageIntro>
      <section className="slab bg-white">
        <ScrollReveal className="page">
          <table className="w-full table-fixed border-collapse text-left text-sm sm:text-base">
            <caption className="sr-only">Free and Student Plus compared</caption>
            <thead>
              <tr className="border-b border-divider align-bottom">
                <th scope="col" className="w-[40%] py-4 pr-3 font-semibold text-slateWarm">What you get</th>
                <th scope="col" className="py-4 px-2 sm:px-6">
                  <span className="t-subheading">Free</span>
                </th>
                <th scope="col" className="py-4 px-2 sm:px-6 bg-wineSoft rounded-t-xl text-wineSoftInk">
                  <span className="t-subheading">Plus</span>
                  <span className="block text-sm font-normal">₦500 a month</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map(([feature, free, plus]) => (
                <tr key={feature} className="border-b border-divider">
                  <th scope="row" className="py-5 pr-3 font-medium">{feature}</th>
                  <td className="py-5 px-2 sm:px-6 text-slateWarm">{free}</td>
                  <td className="py-5 px-2 sm:px-6 bg-wineSoft font-semibold text-wineSoftInk">{plus}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollReveal>
      </section>
    </>
  );
}

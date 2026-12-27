import { Fragment } from 'react';
import { Link } from 'react-router';
import { ArrowRight, MapPin } from 'lucide-react';
import { ScrollReveal } from '../../components/ScrollReveal';
import { FileSorter } from './components/FileSorter';

/** The same moment twice: how it goes in a course group chat, and how it goes here. */
const MOMENTS = [
  {
    chat: 'It is in the group. Scroll up.',
    title: 'Open the course and it is there',
    body: 'Past questions, notes and handouts sit under their course code, labelled by topic.'
  },
  {
    chat: 'Please, who can resend it? Mine is not opening.',
    title: 'Read it, even with no data',
    body: 'Save it once and it opens without data for 60 days.'
  },
  {
    chat: 'Who is reading tonight? Hello?',
    title: 'Meet someone who is',
    body: 'We match you by the courses you share, then by how and when you like to read.'
  },
  {
    chat: 'Hi dear, I got your number from the group.',
    title: 'Your number stays yours',
    body: 'A study partner sees your contact only if you add one, and only after you both say yes.'
  }
];

export function AboutPage() {
  return (
    <>
      <section className="overflow-x-clip bg-oat">
        <div className="page grid items-center gap-x-14 gap-y-8 py-10 lg:grid-cols-12 lg:py-14">
          <div className="rise-in lg:col-span-6">
            <h1 className="t-page text-oxblood">You should be reading, not looking for the PDF.</h1>
            <p className="mt-5 max-w-[46ch] text-lg leading-relaxed text-slateWarm">
              AcadHub is a study app for Nigerian university students. It keeps the past questions, notes, quizzes and coursemates for each
              of your courses in one place, so the night before a test goes into the test.
            </p>
            <Link to="/auth/signup" className="btn btn-primary mt-7">
              Get started free
            </Link>
          </div>
          <div className="rise-in lg:col-span-6" style={{ animationDelay: '100ms' }}>
            <FileSorter />
          </div>
        </div>
      </section>

      <section className="overflow-x-clip bg-body">
        <div className="page py-12 lg:py-16">
          <h2 className="t-title max-w-[20ch]">We built it because the group chat was not enough</h2>
          <div className="versus mt-8 lg:mt-10">
            <p aria-hidden="true" className="versus-side hidden pb-0 pt-8 font-semibold text-slateWarm lg:block">
              The group chat
            </p>
            <p aria-hidden="true" className="versus-side hidden bg-white pb-0 pt-8 font-semibold text-wine lg:block">
              AcadHub
            </p>
            {MOMENTS.map((m) => (
              <Fragment key={m.title}>
                <div className="versus-side max-lg:pb-4 max-lg:pt-7">
                  <ScrollReveal>
                    <p className="w-fit text-balance rounded-[22px] rounded-bl-md bg-body px-5 py-3 text-lg">
                      <span className="sr-only">In the group chat: </span>
                      {m.chat}
                    </p>
                  </ScrollReveal>
                </div>
                <div className="versus-side bg-white">
                  <ScrollReveal delayMs={180}>
                    <h3 className="text-xl font-semibold">
                      <span className="sr-only">On AcadHub: </span>
                      {m.title}
                    </h3>
                    <p className="mt-1 max-w-[44ch] text-slateWarm">{m.body}</p>
                  </ScrollReveal>
                </div>
              </Fragment>
            ))}
          </div>
        </div>
      </section>

      <section className="overflow-x-clip bg-white">
        <div className="page grid items-center gap-x-14 gap-y-8 py-12 lg:grid-cols-12 lg:py-16">
          <div className="lg:col-span-5">
            <h2 className="t-title">First stop, LASU</h2>
            <p className="mt-4 max-w-[46ch] text-slateWarm">
              We are starting with one department and getting it right: the real course list, for Full-Time and Part-Time. Other departments
              and campuses come after.
            </p>
            <Link to="/courses" className="link-arrow mt-2">
              See every course <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </div>
          <ScrollReveal as="ol" effect="stagger" className="stops lg:col-span-7">
            <li className="stop bg-wineSoft">
              <MapPin size={24} aria-hidden="true" className="text-wine" />
              <p className="mt-auto text-sm text-slateWarm">We are here</p>
              <p className="text-xl font-semibold leading-snug">LASU Computer Science</p>
            </li>
            <li className="stop bg-oat">
              <p className="mt-auto text-sm text-slateWarm">Next</p>
              <p className="text-xl font-semibold leading-snug">More LASU departments</p>
            </li>
            <li className="stop stop-open">
              <p className="mt-auto text-sm text-slateWarm">After that</p>
              <p className="text-xl font-semibold leading-snug">Your campus?</p>
              <Link to="/faq#message" className="link-arrow">
                Tell us <ArrowRight size={18} aria-hidden="true" />
              </Link>
            </li>
          </ScrollReveal>
        </div>
      </section>
    </>
  );
}

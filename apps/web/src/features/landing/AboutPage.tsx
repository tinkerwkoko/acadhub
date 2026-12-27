import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { ScrollReveal } from '../../components/ScrollReveal';
import { FileSorter } from './components/FileSorter';

const PROMISES = [
  { title: 'Your course comes first.', body: 'No feed and no noise. Everything sits under the course it belongs to.' },
  { title: 'Effort counts, not shouting.', body: 'Your reading days are private, and nobody is ranked.' },
  { title: 'It works on the phone you have.', body: 'Save what you need once, then read it without data for 60 days.' },
  { title: 'Your business stays yours.', body: 'No ad trackers. We build to the Nigeria Data Protection Act.' }
];

/** The About page is a letter: one sheet, read from top to bottom. */
export function AboutPage() {
  return (
    <section className="overflow-x-clip bg-oat">
      <div className="page py-10 lg:py-16">
        <article className="letter rise-in">
          <h1 className="t-page text-oxblood">Dear tired student,</h1>
          <p className="mt-7">
            You know this night. It is 11pm, the test is tomorrow, and someone swears the past question is in the group. So you scroll.
            And scroll.
          </p>
          <div className="my-9 rounded-[28px] bg-oat px-3 py-6 sm:px-8">
            <FileSorter />
          </div>
          <ScrollReveal>
            <p>
              By the time you find it, you are too tired to read it. <span className="mark">You were ready to work. The mess wore you out first.</span>
            </p>
            <p className="mt-5">
              So AcadHub puts everything under the course it belongs to. Open CSC 305 and the past questions, the notes, the quizzes and
              the people reading it are all in one place.
            </p>
          </ScrollReveal>

          <h2 className="t-title mt-12">What we promise you</h2>
          <ol className="mt-5">
            {PROMISES.map((item, i) => (
              <li key={item.title} className="border-t border-divider py-5 first:border-t-0">
                <ScrollReveal className="grid grid-cols-[2.25rem_1fr]">
                  <span aria-hidden="true" className="font-bold text-wine">
                    {i + 1}
                  </span>
                  <p>
                    <strong className="font-semibold">{item.title}</strong> <span className="text-slateWarm">{item.body}</span>
                  </p>
                </ScrollReveal>
              </li>
            ))}
          </ol>

          <ScrollReveal className="mt-10">
            <h2 className="t-title">Why only LASU for now?</h2>
            <p className="mt-4">
              Because <span className="mark">we would rather get one department right than do fifty badly.</span> We are starting with LASU
              Computer Science, Full-Time and Part-Time. Then we move, campus by campus.
            </p>
            <Link to="/courses" className="link-arrow mt-2">
              See every course <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </ScrollReveal>

          <ScrollReveal className="mt-12">
            <p>Now go and read something.</p>
            <p className="mt-1 font-semibold">The AcadHub team</p>
            <p className="mt-9 border-t border-divider pt-6 text-base text-slateWarm">
              P.S. Want your school next, or found something wrong?{' '}
              <Link to="/faq#message" className="font-semibold text-wine underline-offset-4 hover:underline">
                Write back
              </Link>
              . A person reads every message.
            </p>
          </ScrollReveal>
        </article>
      </div>
    </section>
  );
}

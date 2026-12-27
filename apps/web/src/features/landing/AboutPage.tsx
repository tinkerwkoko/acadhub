import { Link } from 'react-router';
import { ScrollReveal } from '../../components/ScrollReveal';
import { PageIntro } from './components/PageIntro';

const PRINCIPLES = [
  { title: 'Course first, never feed first', body: 'Every file, quiz, timer and study pod belongs to an actual course offering.' },
  { title: 'Effort over group-chat noise', body: 'Private weekly consistency carries more weight than loud chats. There are no public rankings.' },
  { title: 'Built for everyday phones and low data', body: 'Light on data, with 60-day offline reading built into your library.' },
  { title: 'Respectful privacy and protected content', body: 'NDPA-aligned privacy, zero ad trackers, and watermarked in-app reading.' }
];

export function AboutPage() {
  return (
    <>
      <PageIntro
        title="Built around how university semesters actually unfold."
        lead="AcadHub started from a simple truth: motivated students lose momentum chasing scattered PDFs across group chats, guessing which past questions match their syllabus, and studying alone on unreliable networks."
      />
      <section className="bg-white band">
        <div className="page grid lg:grid-cols-12 gap-x-8 gap-y-12 items-center">
          <div className="lg:col-span-5">
            <img
              src="/illustrations/partners.webp"
              width={769}
              height={678}
              alt="Two students working through a notebook together"
              className="ink-in illus-blend w-full h-auto"
            />
            <p className="t-body mt-6">
              We are building a calmer study home for university students everywhere. Our opening pilot is deliberately LASU
              Computer Science, Full-Time and Part-Time, so course coverage is complete before we expand.
            </p>
          </div>
          <ScrollReveal as="dl" effect="stagger" className="lg:col-span-6 lg:col-start-7">
            {PRINCIPLES.map((item) => (
              <div key={item.title} className="py-6 border-b border-divider last:border-b-0">
                <dt className="t-subheading">{item.title}</dt>
                <dd className="t-body mt-2">{item.body}</dd>
              </div>
            ))}
          </ScrollReveal>
        </div>
      </section>
      <section className="bg-oxblood text-body on-dark">
        <div className="page py-12 lg:py-16 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <h2 className="t-heading">Want AcadHub in your department?</h2>
          <Link to="/faq" className="btn btn-light self-start sm:self-auto shrink-0">
            Contact our team
          </Link>
        </div>
      </section>
    </>
  );
}

import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { ACADHUB_CONFIG } from '@acadhub/shared';
import { ScrollReveal } from '../../components/ScrollReveal';
import { AskThread } from './components/AskThread';
import { MessageForm } from './components/MessageForm';

export function FaqContactPage() {
  // Links such as /faq#message land on the form.
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#message') document.getElementById('message')?.scrollIntoView();
  }, [hash]);

  return (
    <>
      <section className="bg-oat">
        <div className="page pb-28 pt-14 text-center lg:pb-36 lg:pt-24">
          <h1 className="t-page text-oxblood rise-in">Go on, ask.</h1>
          <p className="mx-auto mt-5 max-w-[44ch] t-lead text-balance rise-in" style={{ animationDelay: '80ms' }}>
            Tap a question and we reply right here. If yours is not on the list, send us a message.
          </p>
          <div className="mt-8 rise-in" style={{ animationDelay: '160ms' }}>
            <button type="button" onClick={() => document.getElementById('message')?.scrollIntoView()} className="btn btn-primary">
              Send a message
            </button>
          </div>
        </div>
      </section>

      <section className="slab slab-lift bg-body" aria-label="Questions">
        <ScrollReveal className="page">
          <AskThread />
        </ScrollReveal>
      </section>

      <section id="message" className="slab slab-tall scroll-mt-16 bg-white">
        <ScrollReveal className="page reveal-parts grid items-center gap-x-12 gap-y-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <h2 className="t-title">Not on the list?</h2>
            <p className="t-lead mt-4 max-w-[40ch]">
              Write to us. A missing course, a wrong answer, an idea, a complaint. A person reads every one.
            </p>
            <dl className="mt-7 space-y-4">
              <div>
                <dt className="text-slateWarm">Email</dt>
                <dd>
                  <a href={`mailto:${ACADHUB_CONFIG.supportEmail}`} className="text-lg font-semibold text-wine underline-offset-4 hover:underline">
                    {ACADHUB_CONFIG.supportEmail}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-slateWarm">Phone and WhatsApp</dt>
                <dd className="text-lg font-semibold">{ACADHUB_CONFIG.supportPhone}</dd>
              </div>
            </dl>
          </div>
          <div className="lg:col-span-6 lg:col-start-7">
            <MessageForm />
          </div>
        </ScrollReveal>
      </section>
    </>
  );
}

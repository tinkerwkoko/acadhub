import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { ACADHUB_CONFIG } from '@acadhub/shared';
import { AskThread } from './components/AskThread';
import { MessageForm } from './components/MessageForm';

/** One page, two columns: the heading stays put while the chat and the form scroll beside it. */
export function FaqContactPage() {
  // Links such as /faq#message land on the form.
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#message') document.getElementById('message')?.scrollIntoView();
  }, [hash]);

  return (
    <section className="bg-body">
      <div className="page grid items-start gap-x-12 gap-y-8 py-10 lg:grid-cols-12 lg:py-14">
        <div className="lg:sticky lg:top-28 lg:col-span-4">
          <h1 className="t-page text-oxblood rise-in">Go on, ask.</h1>
          <p className="t-lead mt-4 max-w-[36ch] rise-in" style={{ animationDelay: '80ms' }}>
            Tap a question and we reply right here. If yours is not on the list,{' '}
            <button
              type="button"
              onClick={() => document.getElementById('message')?.scrollIntoView()}
              className="cursor-pointer font-semibold text-wine underline-offset-4 hover:underline"
            >
              send us a message
            </button>
            .
          </p>
        </div>
        <div className="space-y-6 rise-in lg:col-span-8" style={{ animationDelay: '160ms' }}>
          <AskThread />
          <section id="message" aria-labelledby="message-heading" className="scroll-mt-24 rounded-[28px] bg-white p-5 shadow-[var(--shadow-card)] sm:p-8">
            <h2 id="message-heading" className="t-heading">
              Not on the list?
            </h2>
            <p className="mt-2 text-slateWarm">
              Write to us here, email{' '}
              <a href={`mailto:${ACADHUB_CONFIG.supportEmail}`} className="font-semibold text-wine underline-offset-4 hover:underline">
                {ACADHUB_CONFIG.supportEmail}
              </a>{' '}
              or call or WhatsApp <span className="whitespace-nowrap font-semibold text-ink">{ACADHUB_CONFIG.supportPhone}</span>. A person
              reads every message.
            </p>
            <MessageForm />
          </section>
        </div>
      </div>
    </section>
  );
}

import { useEffect, useRef, useState } from 'react';
import { ACADHUB_CONFIG } from '@acadhub/shared';
import { Plus } from 'lucide-react';
import { ApiClientError, apiClient } from '../../lib/apiClient';
import { ScrollReveal } from '../../components/ScrollReveal';
import { PageIntro } from './components/PageIntro';

const FAQ_GROUPS = [
  {
    heading: 'Getting Started & Courses',
    items: [
      { q: 'Which universities and departments can use AcadHub?', a: 'AcadHub is built for university students everywhere. Our opening pilot is live with LASU Computer Science (both Full-Time and Part-Time) so course coverage is complete before expanding campus by campus.' },
      { q: 'Do I need a school email address or student ID number to sign up?', a: 'No. You can sign up with Google or any personal email address in under two minutes, with zero student ID verification hurdles.' },
      { q: 'Why are Full-Time and Part-Time courses separated?', a: 'Full-Time and Part-Time tracks often follow different timetables, lecturers, and assessment windows. Keeping their course spaces separate prevents mix-ups while still sharing verified departmental past papers.' },
      { q: 'What if my official semester course list is not out yet in week one?', a: 'AcadHub suggests likely week-one courses for your level and programme so you can open materials and find study partners immediately, then update your list anytime once official registration drops.' }
    ]
  },
  {
    heading: 'Studying, Offline Access & Pods',
    items: [
      { q: 'Can I read past questions when I have no mobile data?', a: 'Yes. Tap "Save offline" on any course material or past question to keep a protected copy inside the app for up to 60 days so revision keeps working in lecture halls or on transit.' },
      { q: 'How do 1-to-1 Partner Matching and 5-Person Pods protect my privacy?', a: 'Before mutual acceptance, match cards show only first name, level, shared courses, study style, and Study Tier. Phone numbers, photos, and emails stay hidden, and you can unmatch, block, or report in one tap.' },
      { q: 'What is a Study Tier, and will other students rank me?', a: 'There are zero public leaderboards. Your Study Tier (New, Bronze, Silver, or Gold) reflects your recent 4-week study consistency, never your grades, and every new student starts with a 14-day grace period.' },
      { q: 'What happens if a phone call or dropped network interrupts Exam Mode or my Timer?', a: 'Humane Exam Mode never auto-fails or disqualifies you for answering a call or briefly switching tabs. Both quiz answers and Study Timer sessions save locally on your phone and sync once your signal returns.' }
    ]
  },
  {
    heading: 'Pricing, Accuracy & Takedowns',
    items: [
      { q: 'How does pricing and renewal work after the pilot?', a: 'During the pilot semester everything is free. Afterward, core tools plus 3 free past-question courses stay free forever. Student Plus is ₦500 per month via Paystack, with optional auto-renew or paying one month at a time.' },
      { q: 'How do I flag a wrong quiz answer or request a content takedown?', a: 'Every AI study note and quiz question has a 2-tap Report button, and three distinct student flags automatically hide questionable items for review. Lecturers or rights holders can submit a takedown via the contact form beside this list; we respond within 2 working days.' }
    ]
  }
];

export function FaqContactPage() {
  // Links such as /faq#message land on the form.
  useEffect(() => {
    if (window.location.hash === '#message') document.getElementById('message')?.scrollIntoView();
  }, []);

  const [openKey, setOpenKey] = useState<string>('0-0');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ reference: string; email: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Kept while the same text is being retried, so a dropped response cannot save it twice.
  const lastAttempt = useRef({ content: '', requestId: '' });

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const fields = {
      name: String(data.get('name') ?? '').trim(),
      email: String(data.get('email') ?? '').trim(),
      message: String(data.get('message') ?? '').trim()
    };
    const content = JSON.stringify(fields);
    if (lastAttempt.current.content !== content) {
      lastAttempt.current = { content, requestId: crypto.randomUUID() };
    }

    setSending(true);
    setSent(null);
    setError(null);
    try {
      const { reference } = await apiClient.submitContactMessage({
        requestId: lastAttempt.current.requestId,
        ...fields
      });
      setSent({ reference, email: fields.email });
      lastAttempt.current = { content: '', requestId: '' };
      form.reset();
    } catch (err) {
      setError(
        err instanceof ApiClientError && err.isValidationError
          ? 'Please check your name, email address and message.'
          : err instanceof ApiClientError
            ? err.message
            : 'Something went wrong. Please try again.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <PageIntro
        title="Got questions? Ask away."
        color="bg-sky"
        buddies={[['clock', 'happy'], ['mug', 'happy'], ['paper', 'worried']]}
      />
      <section className="slab bg-body">
      <div className="page grid lg:grid-cols-12 gap-x-8 gap-y-12 items-start">
        <div className="lg:col-span-7 space-y-12">
          {FAQ_GROUPS.map((group, gIdx) => (
            <ScrollReveal key={group.heading}>
              <h2 className="t-subheading pb-4 border-b border-divider">{group.heading}</h2>
              {group.items.map((item, iIdx) => {
                const key = `${gIdx}-${iIdx}`;
                const isOpen = openKey === key;
                return (
                  <div key={key} className="border-b border-divider">
                    <h3>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={`faq-${key}`}
                        onClick={() => setOpenKey(isOpen ? '' : key)}
                        className="w-full py-5 flex items-center justify-between text-left gap-6 text-base font-semibold hover:text-wine transition-colors cursor-pointer"
                      >
                        {item.q}
                        <Plus
                          size={20}
                          aria-hidden="true"
                          className={`shrink-0 text-wine transition-transform duration-240 ${isOpen ? 'rotate-45' : ''}`}
                        />
                      </button>
                    </h3>
                    <div
                      id={`faq-${key}`}
                      inert={!isOpen}
                      className={`grid transition-[grid-template-rows] duration-240 ${isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
                    >
                      <div className="overflow-hidden">
                        <p className="t-body pb-6">{item.a}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </ScrollReveal>
          ))}
        </div>

        <div className="lg:col-span-4 lg:col-start-9 space-y-6">
          <div id="message" className="card-float scroll-mt-28 p-6 space-y-4">
            <div>
              <h2 className="t-subheading">Send us a message</h2>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="contact-name" className="block text-sm font-semibold text-ink mb-2">Full Name</label>
                <input
                  id="contact-name"
                  name="name"
                  autoComplete="name"
                  maxLength={100}
                  required
                  type="text"
                  placeholder="Your name"
                  className="w-full px-4 py-3 rounded-xl bg-body border border-divider text-base focus:border-wine"
                />
              </div>
              <div>
                <label htmlFor="contact-email" className="block text-sm font-semibold text-ink mb-2">Email Address</label>
                <input
                  id="contact-email"
                  name="email"
                  autoComplete="email"
                  maxLength={254}
                  required
                  type="email"
                  placeholder="you@example.com"
                  className="w-full px-4 py-3 rounded-xl bg-body border border-divider text-base focus:border-wine"
                />
              </div>
              <div>
                <label htmlFor="contact-message" className="block text-sm font-semibold text-ink mb-2">Message</label>
                <textarea
                  id="contact-message"
                  name="message"
                  maxLength={4000}
                  required
                  rows={4}
                  placeholder="Tell us how we can help..."
                  className="w-full px-4 py-3 rounded-xl bg-body border border-divider text-base focus:border-wine"
                />
              </div>
              <button
                type="submit"
                disabled={sending}
                className="btn btn-primary w-full"
              >
                {sending ? 'Sending…' : 'Send message'}
              </button>
            </form>
            <div aria-live="polite">
              {sent ? (
                <p className="p-3 rounded-xl bg-wineSoft text-wineSoftInk text-sm">
                  <strong>Message sent.</strong> Your reference is {sent.reference}. We reply to {sent.email} within 1 to 2
                  working days.
                </p>
              ) : null}
              {error ? (
                <p className="p-3 rounded-xl border border-wine text-wine text-sm">
                  <strong>Your message was not sent.</strong> {error} You can also email {ACADHUB_CONFIG.supportEmail}.
                </p>
              ) : null}
            </div>
          </div>

          <div className="card-soft-wine p-6 space-y-3">
            <p className="text-base font-semibold text-wineSoftInk">Direct Channels</p>
            <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm">
              <span className="text-wineSoftInk/80">Email</span>
              <span className="font-mono text-sm font-semibold text-wineSoftInk">{ACADHUB_CONFIG.supportEmail}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm">
              <span className="text-wineSoftInk/80">Phone &amp; WhatsApp</span>
              <span className="font-mono text-sm font-semibold text-wineSoftInk">{ACADHUB_CONFIG.supportPhone}</span>
            </div>
          </div>
        </div>
      </div>
      </section>
    </>
  );
}

import { useState } from 'react';
import { ACADHUB_CONFIG } from '@acadhub/shared';
import { Plus } from 'lucide-react';
import { useSession } from '../../context/SessionContext';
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
      { q: 'Can I read past questions when I have no mobile data?', a: 'Yes. Tap "Save offline" on any course material or past question to store a protected copy on your phone for up to 60 days so revision keeps working in lecture halls or on transit.' },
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
  const { showToast } = useSession();
  const [openKey, setOpenKey] = useState<string>('0-0');
  const [sent, setSent] = useState(false);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.currentTarget.reset();
    setSent(true);
    showToast('Support message received');
  };

  return (
    <>
      <PageIntro title="Questions, answers and direct support." />
      <div className="page pb-16 lg:pb-24 grid lg:grid-cols-12 gap-x-8 gap-y-12 items-start">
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
          <div className="card-float p-6 space-y-4">
            <div>
              <h2 className="t-subheading">Send us a message</h2>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="contact-name" className="block text-sm font-semibold text-ink mb-2">Full Name</label>
                <input
                  id="contact-name"
                  required
                  type="text"
                  placeholder="e.g. Aisha Bello"
                  className="w-full px-4 py-3 rounded-xl bg-body border border-divider text-base focus:border-wine"
                />
              </div>
              <div>
                <label htmlFor="contact-email" className="block text-sm font-semibold text-ink mb-2">Email Address</label>
                <input
                  id="contact-email"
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
                  required
                  rows={4}
                  placeholder="Tell us how we can help..."
                  className="w-full px-4 py-3 rounded-xl bg-body border border-divider text-base focus:border-wine"
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary w-full"
              >
                Send message
              </button>
            </form>
            {sent ? (
              <p className="p-3 rounded-xl bg-wineSoft text-wineSoftInk text-xs font-semibold">
                Message received. We reply within 1 to 2 working days.
              </p>
            ) : null}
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
    </>
  );
}

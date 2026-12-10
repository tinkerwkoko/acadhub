import { useState } from 'react';
import { ACADHUB_CONFIG } from '@acadhub/shared';
import { useSession } from '../../context/SessionContext';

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
    <div className="w-full max-w-[1200px] mx-auto px-5 sm:px-8 py-16 space-y-14">
      <div className="max-w-2xl mx-auto text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-wine mb-2">FAQ &amp; Support</p>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink">
          Questions, answers, and direct support.
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-7 space-y-7">
          {FAQ_GROUPS.map((group, gIdx) => (
            <div key={group.heading} className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-wine">{group.heading}</h2>
              {group.items.map((item, iIdx) => {
                const key = `${gIdx}-${iIdx}`;
                const isOpen = openKey === key;
                return (
                  <div key={key} className="card-float p-5">
                    <button
                      type="button"
                      onClick={() => setOpenKey(isOpen ? '' : key)}
                      className="w-full flex items-center justify-between text-left gap-4 cursor-pointer"
                    >
                      <span className="text-sm sm:text-base font-bold text-ink">{item.q}</span>
                      <span className="text-wine font-bold text-lg">{isOpen ? '−' : '+'}</span>
                    </button>
                    {isOpen ? (
                      <p className="mt-3 text-sm text-slateWarm leading-relaxed">{item.a}</p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="card-float p-7 space-y-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-wine">Contact Us</p>
              <h2 className="mt-1 font-serif text-2xl font-semibold text-ink">Send us a message</h2>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Full Name</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Aisha Bello"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Email Address</label>
                <input
                  required
                  type="email"
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Message</label>
                <textarea
                  required
                  rows={3}
                  placeholder="Tell us how we can help..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
                />
              </div>
              <button
                type="submit"
                className="w-full py-3 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold cursor-pointer"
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

          <div className="card-soft-wine p-6 space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-wineSoftInk">Direct Channels</p>
            <div className="flex items-center justify-between text-sm">
              <span className="text-wineSoftInk/80">Email</span>
              <span className="font-mono text-xs font-bold text-wineSoftInk">{ACADHUB_CONFIG.supportEmail}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-wineSoftInk/80">Phone &amp; WhatsApp</span>
              <span className="font-mono text-xs font-bold text-wineSoftInk">{ACADHUB_CONFIG.supportPhone}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

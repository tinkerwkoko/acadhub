import { Link } from 'react-router';
import { ScrollReveal } from '../../components/ScrollReveal';

export function PrivacyPolicyPage() {
  return (
    <div className="w-full max-w-3xl mx-auto px-4 sm:px-8 py-12 lg:py-20 space-y-10">
      <ScrollReveal>
        <h1 className="t-title">
          Privacy Policy
        </h1>
        <p className="mt-3 text-sm text-slateWarm">
          Effective December 2026 · Applies to acadhub (`acadhub.study`) and mobile offline storage.
        </p>
      </ScrollReveal>

      <ScrollReveal delayMs={80} className="space-y-10 text-base text-ink leading-relaxed">
        <section className="space-y-3">
          <h2 className="t-subheading">1. Information We Collect</h2>
          <p className="text-slateWarm">
            We collect only what is required to organize your university coursework and match you safely with classmates: your name, email address, institution, department, programme track (Full-Time or Part-Time), academic level, enrolled courses, optional exam timetable dates, study timer logs, and messages you send inside Course Pods or accepted 1-to-1 chats.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="t-subheading">2. Zero Pre-Match Personal Contact Exposure</h2>
          <p className="text-slateWarm">
            When you opt into 1-to-1 Study Partner matching, classmates see only your first name and last initial, level, shared courses, and Study Tier. Your email address and personal contact details are never displayed to other students before mutual acceptance.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="t-subheading">3. Offline Files &amp; Watermarking</h2>
          <p className="text-slateWarm">
            Past papers and handouts you choose to save offline are stored locally in your browser on your device and expire automatically after 60 days. To protect departmental academic materials from unauthorized redistribution, past papers displayed in the in-app reader carry a live diagonal watermark showing your name, email, and viewing date.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="t-subheading">4. Your Rights Under the Nigeria Data Protection Act (NDPA)</h2>
          <p className="text-slateWarm">
            You have the right to access, correct, export, or permanently delete your personal data at any time. You can toggle anonymous product analytics consent or permanently delete your account directly from Account &amp; Settings without contacting support.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="t-subheading">5. Infrastructure &amp; Third-Party Processors</h2>
          <p className="text-slateWarm">
            AcadHub runs on Supabase (database and authentication), Cloudflare Workers and R2 (private media delivery), Resend (transactional verification and password reset emails), and Paystack (Nigerian subscription payments). We never sell student data or show third-party ads.
          </p>
        </section>

        <section className="space-y-3 pt-4 border-t border-divider/60">
          <h2 className="t-subheading">6. Contact Us</h2>
          <p className="text-slateWarm">
            Questions about your data or privacy? Email{' '}
            <a href="mailto:hello@acadhub.study" className="font-semibold text-wine hover:underline">
              hello@acadhub.study
            </a>{' '}
            or visit our{' '}
            <Link to="/faq" className="font-semibold text-wine hover:underline">
              FAQ &amp; Contact page
            </Link>
            .
          </p>
        </section>
      </ScrollReveal>
    </div>
  );
}

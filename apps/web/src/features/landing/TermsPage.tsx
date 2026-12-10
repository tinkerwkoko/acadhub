import { Link } from 'react-router';
import { ScrollReveal } from '../../components/ScrollReveal';

export function TermsPage() {
  return (
    <div className="w-full max-w-4xl mx-auto px-5 sm:px-8 py-14 sm:py-20 space-y-10">
      <ScrollReveal>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-wine">Legal &amp; Platform Rules</p>
        <h1 className="mt-2 font-serif text-4xl sm:text-5xl font-semibold text-ink tracking-tight">
          Terms &amp; Conditions
        </h1>
        <p className="mt-3 text-sm text-slateWarm">
          Effective December 2026 · Plain-language rules for using acadhub (`acadhub.study`).
        </p>
      </ScrollReveal>

      <ScrollReveal delayMs={80} className="card-float p-7 sm:p-10 space-y-8 text-sm text-ink leading-relaxed">
        <section className="space-y-2.5">
          <h2 className="font-serif text-xl font-semibold text-ink">1. Eligibility &amp; Accounts</h2>
          <p className="text-slateWarm">
            AcadHub is built for university students. You are responsible for keeping your password private and providing accurate academic programme information (such as Full-Time or Part-Time) so your course materials and study pods stay properly organized.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="font-serif text-xl font-semibold text-ink">2. Pilot Access &amp; Student Plus Billing</h2>
          <p className="text-slateWarm">
            Access during our opening pilot cohort is free (₦0). After the pilot concludes, core study tools plus 3 past-question courses per semester remain free forever. Upgrading to Student Plus costs ₦500 per month via Paystack, with your choice to enable monthly auto-renew or pay one month at a time. You may cancel renewal anytime from Account &amp; Settings.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="font-serif text-xl font-semibold text-ink">3. Personal Study License for Course Materials</h2>
          <p className="text-slateWarm">
            Verified past papers, lecture handouts, and AI-generated syllabus notes are licensed strictly for your personal academic revision inside AcadHub. Stripping student watermarks, bulk-scraping files, or reselling materials from the platform is prohibited and may result in account suspension.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="font-serif text-xl font-semibold text-ink">4. Study Pods &amp; Community Conduct</h2>
          <p className="text-slateWarm">
            Course Pods (capped at 5 members) and 1-to-1 partner chats exist for focused academic collaboration. Harassment, spam, impersonation, or sharing exam-hall live cheating material is strictly forbidden. You can block any user or report questionable content directly in-app.
          </p>
        </section>

        <section className="space-y-2.5">
          <h2 className="font-serif text-xl font-semibold text-ink">5. AI Study Notes &amp; Practice Quizzes</h2>
          <p className="text-slateWarm">
            AI-generated summaries and quizzes are grounded in course materials to assist your revision, but they do not replace your lecturer&apos;s official handouts or instructions. Any quiz question flagged by 3 distinct students is automatically hidden for review.
          </p>
        </section>

        <section className="space-y-2.5 pt-4 border-t border-divider/60">
          <h2 className="font-serif text-xl font-semibold text-ink">6. Questions</h2>
          <p className="text-slateWarm">
            Reach us at{' '}
            <a href="mailto:hello@acadhub.study" className="font-semibold text-wine hover:underline">
              hello@acadhub.study
            </a>{' '}
            or review our{' '}
            <Link to="/privacy" className="font-semibold text-wine hover:underline">
              Privacy Policy
            </Link>
            .
          </p>
        </section>
      </ScrollReveal>
    </div>
  );
}

import { Link } from 'react-router';

export function AboutPage() {
  return (
    <div className="w-full max-w-4xl mx-auto px-5 sm:px-8 py-16 space-y-12">
      <div className="space-y-4">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-wine">About AcadHub</p>
        <h1 className="font-serif text-3xl sm:text-5xl font-semibold text-ink leading-tight">
          Built around how university semesters actually unfold.
        </h1>
        <p className="text-base sm:text-lg text-slateWarm leading-relaxed">
          AcadHub started from a simple truth: motivated students lose momentum chasing scattered PDFs across group chats, guessing which past questions match their syllabus, and studying alone on unreliable networks.
        </p>
        <p className="text-base text-slateWarm leading-relaxed">
          We are building a calmer study home for university students everywhere, starting our opening pilot deliberately with LASU Computer Science (Full-Time and Part-Time) so course coverage is complete before expanding wider.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="card-float p-7 space-y-2">
          <h2 className="text-base font-bold text-ink">Course First, Never Feed First</h2>
          <p className="text-sm text-slateWarm">Every file, quiz, timer, and study pod anchors directly to an actual course offering.</p>
        </div>
        <div className="card-float p-7 space-y-2">
          <h2 className="text-base font-bold text-ink">Effort Over Group-Chat Noise</h2>
          <p className="text-sm text-slateWarm">Private weekly consistency carries more weight than loud chats. Zero public rankings.</p>
        </div>
        <div className="card-float p-7 space-y-2">
          <h2 className="text-base font-bold text-ink">Built for Everyday Phones &amp; Low Data</h2>
          <p className="text-sm text-slateWarm">Lightweight on data with 60-day offline reading built right into your library.</p>
        </div>
        <div className="card-float p-7 space-y-2">
          <h2 className="text-base font-bold text-ink">Respectful Privacy &amp; Protected Content</h2>
          <p className="text-sm text-slateWarm">NDPA-aligned privacy, zero ad trackers, and watermarked in-app reading.</p>
        </div>
      </div>

      <div className="card-oxblood p-9 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h3 className="font-serif text-2xl font-semibold text-body">Want AcadHub in your department?</h3>
          <p className="mt-1 text-sm text-body/80">Send us a note on our FAQ &amp; Contact page.</p>
        </div>
        <Link to="/faq" className="px-6 py-3 rounded-full bg-body text-oxblood text-xs font-bold shrink-0">
          Contact our team
        </Link>
      </div>
    </div>
  );
}

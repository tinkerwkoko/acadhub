import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { ArrowRight } from 'lucide-react';

export interface LegalSection {
  id: string;
  title: string;
  /** The section in one sentence. The details under it are what counts. */
  short: string;
  body: React.ReactNode;
}

interface LegalPageProps {
  title: string;
  lead: string;
  updated: string;
  sections: LegalSection[];
  other: { to: string; label: string };
}

function goTo(id: string) {
  const section = document.getElementById(id);
  section?.scrollIntoView();
  section?.focus({ preventScroll: true });
}

/** Terms and Privacy: a contents panel that stays put, and one sheet with a plain summary on top of every section. */
export function LegalPage({ title, lead, updated, sections, other }: LegalPageProps) {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <div className="bg-body">
      <div className="page grid items-start gap-x-10 gap-y-6 py-6 lg:grid-cols-12 lg:py-12">
        <div className="rise-in rounded-[28px] bg-oat p-5 sm:p-8 lg:sticky lg:top-28 lg:col-span-4">
          <h1 className="t-page !text-[clamp(2.125rem,1.7rem+1.5vw,2.875rem)] text-oxblood">{title}</h1>
          <p className="mt-3 text-slateWarm">{lead}</p>
          <nav aria-label="On this page" className="mt-5">
            <ul>
              {sections.map((s) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      goTo(s.id);
                    }}
                    className="-mx-3 flex min-h-11 items-center rounded-xl px-3 font-semibold transition-colors hover:bg-white"
                  >
                    {s.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <p className="mt-5 text-sm text-slateWarm">{updated}</p>
          <Link to={other.to} className="link-arrow mt-1">
            {other.label} <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>

        <article className="rise-in rounded-[28px] bg-white px-5 shadow-[var(--shadow-card)] sm:px-10 lg:col-span-8" style={{ animationDelay: '80ms' }}>
          {sections.map((s) => (
            <section
              key={s.id}
              id={s.id}
              tabIndex={-1}
              aria-labelledby={`${s.id}-title`}
              className="scroll-mt-20 border-t border-divider py-8 outline-none first:border-t-0 sm:py-10"
            >
              <h2 id={`${s.id}-title`} className="t-heading">
                {s.title}
              </h2>
              <p className="mt-3 max-w-[60ch] rounded-2xl bg-wineSoft px-4 py-3 text-lg font-semibold leading-snug">{s.short}</p>
              <div className="legal">{s.body}</div>
            </section>
          ))}
        </article>
      </div>
    </div>
  );
}

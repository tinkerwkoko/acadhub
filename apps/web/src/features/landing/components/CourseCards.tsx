import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { CourseItem } from '../../../lib/seedData';
import { pageWindow } from './pagination';

/** Course cards, one page at a time, so the list stays tidy however many courses there are. */
export function CourseCards({ courses, perPage }: { courses: CourseItem[]; perPage: number }) {
  const [page, setPage] = useState(1);
  const topRef = useRef<HTMLDivElement>(null);
  const pages = Math.max(1, Math.ceil(courses.length / perPage));
  const listKey = courses.map((c) => c.slug).join();
  useEffect(() => setPage(1), [listKey]);

  const current = Math.min(page, pages);
  const start = (current - 1) * perPage;
  const shown = courses.slice(start, start + perPage);

  const go = (next: number) => {
    setPage(next);
    // On a phone the cards stack, so bring the first one back into view.
    if (topRef.current && topRef.current.getBoundingClientRect().top < 0) topRef.current.scrollIntoView({ block: 'start' });
  };

  return (
    <div ref={topRef} className="scroll-mt-24">
      <ul key={`${listKey}-${current}`} className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 lg:gap-6">
        {shown.map((c, i) => (
          <li key={c.slug} className="pop-in" style={{ animationDelay: `${i * 60}ms` }}>
            <Link to={`/app/courses/${c.slug}`} className="row-link card-float card-float-hover flex h-full flex-col p-5">
              <span className={`flex min-h-40 flex-col justify-between gap-6 rounded-xl p-5 ${(start + i) % 3 === 1 ? 'bg-wineSoft' : 'bg-oat'}`}>
                <span className="flex items-center justify-between gap-3">
                  <span className="font-mono text-sm font-bold text-wine">{c.code}</span>
                  <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold">{c.level}</span>
                </span>
                <span className="font-serif text-xl font-semibold leading-snug">{c.title}</span>
              </span>
              <span className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium text-slateWarm">
                <span>Past papers</span>
                <span aria-hidden="true">•</span>
                <span>Topic sets</span>
                <span aria-hidden="true">•</span>
                <span>{c.units} units</span>
              </span>
              <span className="mt-auto pt-5">
                <span className="flex items-center justify-between gap-3 border-t border-divider pt-4 text-sm">
                  <span className="text-slateWarm">{c.programme === 'full_time' ? 'Full-Time' : 'Part-Time'}</span>
                  <span className="inline-flex items-center gap-1 font-bold text-wine">
                    Open <ArrowRight size={16} aria-hidden="true" />
                  </span>
                </span>
              </span>
            </Link>
          </li>
        ))}
        {/* Hold the height on a short last page so the buttons below do not jump. */}
        {current > 1 && shown.length < Math.min(perPage, 3)
          ? <li aria-hidden="true" className="hidden lg:block min-h-[290px]" />
          : null}
      </ul>
      {pages > 1 ? (
        <nav aria-label="Course pages" className="mt-8 flex flex-wrap items-center justify-center gap-2">
          <button type="button" aria-label="Previous page" disabled={current === 1} onClick={() => go(current - 1)} className="pager">
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          {pageWindow(current, pages).map((p, i) =>
            p === 'gap' ? (
              <span key={`gap-${i}`} aria-hidden="true" className="px-1 text-slateWarm">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                aria-label={`Page ${p}`}
                aria-current={p === current ? 'page' : undefined}
                onClick={() => go(p)}
                className="pager"
              >
                {p}
              </button>
            )
          )}
          <button type="button" aria-label="Next page" disabled={current === pages} onClick={() => go(current + 1)} className="pager">
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </nav>
      ) : null}
      <p role="status" className="mt-3 text-center text-sm text-slateWarm">
        {courses.length === 0 ? '' : `Showing ${start + 1} to ${start + shown.length} of ${courses.length} courses`}
      </p>
    </div>
  );
}

export function TrackToggle({
  value,
  onChange
}: {
  value: CourseItem['programme'];
  onChange: (value: CourseItem['programme']) => void;
}) {
  return (
    <div role="group" aria-label="Programme track" className="relative inline-grid grid-cols-2 rounded-full bg-oat p-1">
      <span
        aria-hidden="true"
        className="absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-full bg-wine transition-transform duration-240"
        style={{ transform: value === 'part_time' ? 'translateX(100%)' : 'none' }}
      />
      {(['full_time', 'part_time'] as const).map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className={`relative min-h-11 px-5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
            value === key ? 'text-white' : 'text-slateWarm hover:text-ink'
          }`}
        >
          {key === 'full_time' ? 'Full-Time' : 'Part-Time'}
        </button>
      ))}
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import type { CourseItem } from '../../../lib/seedData';
import { Pager } from './Pager';
import { Segments } from './Segments';

const FOLDS = ['oat', 'wineSoft', 'oatDeep', 'wineMuted', 'oat'];

/** Course folders, one page at a time, so the list stays tidy however many courses there are. */
export function CourseCards({ courses, perPage, columns = 3 }: { courses: CourseItem[]; perPage: number; columns?: 2 | 3 }) {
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
      <ul key={`${listKey}-${current}`} className={`cascade grid gap-x-5 gap-y-6 sm:grid-cols-2 ${columns === 3 ? 'lg:grid-cols-3 lg:gap-x-6 lg:gap-y-10' : ''}`}>
        {shown.map((c, i) => (
          <li key={c.slug}>
            <Link to={`/app/courses/${c.slug}`} className="folder row-link" style={{ '--fold': `var(--color-${FOLDS[(start + i) % FOLDS.length]})` } as React.CSSProperties}>
              <span aria-hidden="true" className="folder-sheet left-[34%] rotate-3" />
              <span aria-hidden="true" className="folder-sheet left-[44%] -rotate-2">
                <span className="block h-1.5 w-3/5 rounded-full bg-wineMuted" />
                <span className="mt-2 block h-1.5 w-4/5 rounded-full bg-oat" />
              </span>
              <span className="folder-tab">{c.level.replace('L', ' level')}</span>
              <span className="folder-body">
                <span>
                  <span className="t-heading block font-bold">{c.code}</span>
                  <span className="mt-1 block text-lg leading-snug font-medium">{c.title}</span>
                </span>
                <span className="flex items-center justify-between gap-3 text-base">
                  <span className="text-ink/75">
                    {c.programme === 'full_time' ? 'Full-Time' : 'Part-Time'}, {c.units} units
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-wine">
                    Open <ArrowRight size={18} aria-hidden="true" />
                  </span>
                </span>
              </span>
            </Link>
          </li>
        ))}
        {/* Hold the height on a short last page so the buttons below do not jump. */}
        {current > 1 && shown.length < Math.min(perPage, 3)
          ? <li aria-hidden="true" className="hidden lg:block min-h-[280px]" />
          : null}
      </ul>
      <Pager current={current} pages={pages} onGo={go} />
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
    <Segments
      label="Programme track"
      options={[
        { value: 'full_time', label: 'Full-Time' },
        { value: 'part_time', label: 'Part-Time' }
      ]}
      value={value}
      onChange={onChange}
    />
  );
}

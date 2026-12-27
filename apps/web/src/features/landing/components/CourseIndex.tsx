import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { ScrollReveal } from '../../../components/ScrollReveal';
import type { CourseItem } from '../../../lib/seedData';

/** Courses set as a library index: code, title, details, all on one line where there is room. */
export function CourseIndex({ courses }: { courses: CourseItem[] }) {
  return (
    <ScrollReveal as="ul" effect="stagger">
      {courses.map((c) => (
        <li key={c.slug} className="border-b border-divider last:border-b-0">
          <Link
            to={`/app/courses/${c.slug}`}
            className="row-link group grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[136px_minmax(0,1fr)_200px_auto] items-center gap-x-6 gap-y-1 py-5 md:px-4 rounded-xl hover:bg-wineSoft transition-colors"
          >
            <span className="font-mono text-sm font-semibold text-wine">{c.code}</span>
            <span className="t-subheading col-start-1 md:col-start-auto text-ink">{c.title}</span>
            <span className="col-start-1 md:col-start-auto text-sm text-slateWarm">
              {c.level} · {c.units} units · {c.programme === 'full_time' ? 'Full-Time' : 'Part-Time'}
            </span>
            <ArrowRight
              size={20}
              aria-hidden="true"
              className="col-start-2 row-start-1 row-span-3 md:col-start-auto md:row-auto md:row-span-1 text-wine"
            />
          </Link>
        </li>
      ))}
    </ScrollReveal>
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

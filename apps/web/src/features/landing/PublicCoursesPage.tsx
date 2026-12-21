import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { INITIAL_COURSES } from '../../lib/seedData';

export function PublicCoursesPage() {
  const [query, setQuery] = useState('');
  const filtered = INITIAL_COURSES.filter(
    (c) => !query.trim() || `${c.code} ${c.title}`.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 xl:px-16 py-14 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-wine mb-2">Course Directory</p>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink">
            Every course organised by level, track, and topic.
          </h1>
          <p className="mt-2 text-sm text-slateWarm">
            Select any course to log in and open its topic checklist, verified past papers, and practice quizzes.
          </p>
        </div>
        <input
          id="public-courses-search"
          name="courseSearch"
          type="search"
          aria-label="Filter courses by code or title"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by code or title..."
          className="px-4 py-2.5 rounded-full bg-white border border-divider text-sm text-ink placeholder-stoneWarm focus:outline-none focus:border-wine w-full md:w-72"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filtered.map((c, idx) => (
          <Link
            key={c.slug}
            to={`/app/courses/${c.slug}`}
            className="card-float card-float-hover p-5 flex flex-col justify-between"
          >
            <div>
              <div className={`h-32 rounded-xl ${idx % 2 === 1 ? 'bg-wineSoft' : 'bg-oat'} p-5 flex flex-col justify-between mb-5`}>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-wine">{c.code}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-white text-ink text-xs font-semibold">{c.level}</span>
                </div>
                <p className="font-serif text-lg font-semibold text-ink leading-snug">{c.title}</p>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slateWarm font-medium">
                <span>{c.pastPapersCount} past papers</span>
                <span>•</span>
                <span>{c.quizSetsCount} topic sets</span>
                <span>•</span>
                <span>{c.units} units</span>
              </div>
            </div>
            <div className="mt-5 pt-4 border-t border-divider/60 flex items-center justify-between text-xs">
              <span className="text-stoneWarm">
                {c.programme === 'full_time' ? 'Full-Time Track' : 'Part-Time Track'}
              </span>
              <span className="inline-flex items-center gap-1 font-bold text-wine">
                <span>Open</span>
                <ArrowRight size={13} aria-hidden="true" />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

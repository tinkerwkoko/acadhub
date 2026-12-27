import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, Search } from 'lucide-react';
import { INITIAL_COURSES } from '../../../lib/seedData';

const compact = (value: string) => value.toLowerCase().replace(/\s+/g, '');
const SUGGESTED = INITIAL_COURSES.filter((c) => c.programme === 'full_time').slice(0, 3);

/** The home page search: type a course code or title and go straight to that course. */
export function CourseFinder() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const needle = compact(query);
  const matches = needle ? INITIAL_COURSES.filter((c) => compact(c.code + c.title).includes(needle)).slice(0, 4) : [];

  return (
    <form
      role="search"
      className="text-left"
      onSubmit={(e) => {
        e.preventDefault();
        navigate(matches[0] ? `/app/courses/${matches[0].slug}` : '/courses');
      }}
    >
      <div className="relative">
      <div className="flex items-center gap-2 rounded-full bg-white p-2 pl-5 shadow-[var(--shadow-card)] focus-within:ring-4 focus-within:ring-wine/25 transition-shadow">
        <Search size={20} aria-hidden="true" className="shrink-0 text-stoneWarm" />
        <input
          id="home-course-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Find your course by code or title"
          placeholder="Your course, e.g. CSC 301"
          autoComplete="off"
          className="bare-input min-w-0 flex-1 bg-transparent py-2 text-base text-ink placeholder-stoneWarm"
        />
        <button type="submit" className="btn btn-primary shrink-0 !px-5">
          Find it
        </button>
      </div>
      <div aria-live="polite">
        {needle ? (
          <div className="absolute inset-x-0 top-full z-20 mt-2 rounded-2xl bg-white p-2 shadow-[var(--shadow-card-hover)]">
            {matches.map((c) => (
              <Link
                key={c.slug}
                to={`/app/courses/${c.slug}`}
                className="row-link flex min-h-12 items-center gap-4 rounded-xl px-4 text-base hover:bg-oatSoft transition-colors"
              >
                <span className="shrink-0 font-mono text-sm font-bold text-wine">{c.code}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{c.title}</span>
                <ArrowRight size={18} aria-hidden="true" className="shrink-0 text-wine" />
              </Link>
            ))}
            {matches.length === 0 ? (
              <p className="px-4 py-3 text-base text-slateWarm">
                Not here yet. The pilot starts with LASU Computer Science, 300 and 400 level.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      </div>
      <p className="mt-3 flex flex-wrap items-center justify-center gap-x-1 text-sm">
        <span className="mr-1">Or jump to</span>
        {SUGGESTED.map((c) => (
          <Link
            key={c.slug}
            to={`/app/courses/${c.slug}`}
            className="inline-flex min-h-11 items-center px-2 font-bold text-wine underline-offset-4 hover:underline"
          >
            {c.code}
          </Link>
        ))}
      </p>
    </form>
  );
}

import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, Search } from 'lucide-react';
import { INITIAL_COURSES } from '../../../lib/seedData';

const compact = (value: string) => value.toLowerCase().replace(/\s+/g, '');

/** The home page search: type a course code or title and go straight to that course. */
export function CourseFinder() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const needle = compact(query);
  const matches = INITIAL_COURSES.filter((c) => c.programme === 'full_time' && compact(c.code + c.title).includes(needle)).slice(0, 3);

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        navigate(needle && matches[0] ? `/app/courses/${matches[0].slug}` : '/courses');
      }}
    >
      <div className="flex items-center gap-2 rounded-full bg-white p-2 pl-5 shadow-[var(--shadow-card)] focus-within:ring-4 focus-within:ring-wineMuted/70 transition-shadow">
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
          Find
        </button>
      </div>
      <div className="mt-3 min-h-[148px]" aria-live="polite">
        {matches.length > 0 ? (
          <ul>
            {matches.map((c) => (
              <li key={c.slug}>
                <Link
                  to={`/app/courses/${c.slug}`}
                  className="row-link flex min-h-12 items-center gap-4 rounded-xl px-5 text-base hover:bg-white/70 transition-colors"
                >
                  <span className="shrink-0 font-mono text-sm font-semibold text-wine">{c.code}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{c.title}</span>
                  <ArrowRight size={18} aria-hidden="true" className="shrink-0 text-wine" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-3 text-base text-slateWarm">
            We do not have that one yet. The pilot starts with LASU Computer Science, 300 and 400 level.
          </p>
        )}
      </div>
    </form>
  );
}

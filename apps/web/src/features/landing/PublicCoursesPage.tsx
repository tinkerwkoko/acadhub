import { useState } from 'react';
import { INITIAL_COURSES } from '../../lib/seedData';
import { CourseIndex } from './components/CourseIndex';
import { PageIntro } from './components/PageIntro';

export function PublicCoursesPage() {
  const [query, setQuery] = useState('');
  const filtered = INITIAL_COURSES.filter(
    (c) => !query.trim() || `${c.code} ${c.title}`.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <>
      <PageIntro
        title="Every course, by level and track."
        lead="Pick a course, then log in to open its topic checklist, past papers and practice quizzes."
      >
        <input
          id="public-courses-search"
          name="courseSearch"
          type="search"
          aria-label="Filter courses by code or title"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by code or title"
          className="min-h-12 px-5 rounded-full bg-white border border-stoneWarm text-base text-ink placeholder-stoneWarm focus:border-wine w-full max-w-md"
        />
      </PageIntro>
      <section className="bg-white pt-12 pb-16 lg:pb-24">
        <div className="page">
          {filtered.length > 0 ? (
            <CourseIndex courses={filtered} />
          ) : (
            <p className="t-body" role="status">
              No course matches “{query.trim()}”. Try a code such as CSC 301, or part of the title.
            </p>
          )}
        </div>
      </section>
    </>
  );
}

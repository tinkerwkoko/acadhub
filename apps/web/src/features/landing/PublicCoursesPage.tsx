import { useState } from 'react';
import { INITIAL_COURSES } from '../../lib/seedData';
import { CourseCards } from './components/CourseCards';
import { PageIntro } from './components/PageIntro';

const TRACKS = [
  { value: 'all', label: 'All tracks' },
  { value: 'full_time', label: 'Full-Time' },
  { value: 'part_time', label: 'Part-Time' }
];
const LEVELS = ['all', ...new Set(INITIAL_COURSES.map((c) => c.level))];

export function PublicCoursesPage() {
  const [query, setQuery] = useState('');
  const [track, setTrack] = useState('all');
  const [level, setLevel] = useState('all');
  const needle = query.trim().toLowerCase();
  const filtered = INITIAL_COURSES.filter(
    (c) =>
      (!needle || `${c.code} ${c.title}`.toLowerCase().includes(needle)) &&
      (track === 'all' || c.programme === track) &&
      (level === 'all' || c.level === level)
  );

  return (
    <>
      <PageIntro
        title="Every course, by level and track."
        lead="Pick a course, then log in to open its topic checklist, past papers and practice quizzes."
        color="bg-sun"
        buddies={[['eraser', 'happy'], ['book', 'smug'], ['clock', 'shock']]}
      />
      <section className="slab bg-body">
        <div className="page">
          <div className="mb-8 grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] gap-3">
            <input
              id="public-courses-search"
              name="courseSearch"
              type="search"
              aria-label="Filter courses by code or title"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by code or title"
              className="min-h-12 px-5 rounded-full bg-white border border-divider text-base text-ink placeholder-stoneWarm w-full col-span-2 sm:col-span-1"
            />
            <select aria-label="Track" value={track} onChange={(e) => setTrack(e.target.value)} className="min-h-12 px-5 rounded-full bg-white border border-divider text-base">
              {TRACKS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <select aria-label="Level" value={level} onChange={(e) => setLevel(e.target.value)} className="min-h-12 px-5 rounded-full bg-white border border-divider text-base">
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l === 'all' ? 'All levels' : l}
                </option>
              ))}
            </select>
          </div>
          {filtered.length > 0 ? (
            <CourseCards courses={filtered} perPage={6} />
          ) : (
            <p className="text-lg text-slateWarm" role="status">
              No course matches that. Try a code such as CSC 301, part of the title, or a different track or level.
            </p>
          )}
        </div>
      </section>
    </>
  );
}

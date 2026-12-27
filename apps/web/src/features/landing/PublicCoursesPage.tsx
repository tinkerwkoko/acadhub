import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { Search } from 'lucide-react';
import { ScrollReveal } from '../../components/ScrollReveal';
import { INITIAL_COURSES } from '../../lib/seedData';
import { CourseCards } from './components/CourseCards';
import { Segments } from './components/Segments';

const TRACKS = [
  { value: 'all', label: 'All tracks' },
  { value: 'full_time', label: 'Full-Time' },
  { value: 'part_time', label: 'Part-Time' }
];
const LEVELS = [
  { value: 'all', label: 'All levels' },
  ...[...new Set(INITIAL_COURSES.map((c) => c.level))].map((l) => ({ value: l, label: l.replace('L', ' level') }))
];
const compact = (value: string) => value.toLowerCase().replace(/\s+/g, '');

export function PublicCoursesPage() {
  const [query, setQuery] = useState('');
  const [track, setTrack] = useState('all');
  const [level, setLevel] = useState('all');
  const listRef = useRef<HTMLElement>(null);
  const needle = compact(query);
  const filtered = INITIAL_COURSES.filter(
    (c) =>
      (!needle || compact(c.code + c.title).includes(needle)) &&
      (track === 'all' || c.programme === track) &&
      (level === 'all' || c.level === level)
  );
  const count = `${filtered.length} ${filtered.length === 1 ? 'course' : 'courses'}`;
  const clear = () => {
    setQuery('');
    setTrack('all');
    setLevel('all');
  };

  return (
    <section className="bg-body">
      <div className="page grid items-start gap-x-10 gap-y-8 py-6 lg:grid-cols-12 lg:py-12">
        <div className="rounded-[28px] bg-oat p-5 sm:p-8 lg:sticky lg:top-28 lg:col-span-4 rise-in">
          <h1 className="t-page !text-[clamp(2.125rem,1.7rem+1.5vw,2.875rem)] text-oxblood">Which course is stressing you?</h1>
          <p className="mt-4 text-slateWarm">Pick it, then log in for its topic checklist, past papers and practice quizzes.</p>
          <form
            role="search"
            className="mt-6"
            onSubmit={(e) => {
              e.preventDefault();
              listRef.current?.scrollIntoView({ block: 'start' });
            }}
          >
            <div className="flex items-center gap-3 rounded-full bg-white px-5 py-1.5 transition-shadow focus-within:ring-4 focus-within:ring-wine/25">
              <Search size={20} aria-hidden="true" className="shrink-0 text-stoneWarm" />
              <input
                id="public-courses-search"
                name="courseSearch"
                type="search"
                aria-label="Filter courses by code or title"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="CSC 301 or algorithms"
                autoComplete="off"
                className="bare-input min-w-0 flex-1 bg-transparent py-2 text-base text-ink placeholder-stoneWarm"
              />
            </div>
          </form>
          <div className="mt-5 flex flex-col items-start gap-3 sm:flex-row lg:flex-col">
            <Segments label="Track" options={TRACKS} value={track} onChange={setTrack} className="bg-white" />
            <Segments label="Level" options={LEVELS} value={level} onChange={setLevel} className="bg-white" />
          </div>
          <p role="status" className="mt-6 font-semibold">
            {filtered.length ? `${count} ${needle ? (filtered.length === 1 ? 'matches' : 'match') : 'to pick from'}` : 'No match yet'}
          </p>
        </div>

        <div className="lg:col-span-8">
          <section ref={listRef} aria-label="Course list" className="scroll-mt-24">
            {filtered.length > 0 ? (
              <CourseCards courses={filtered} perPage={6} columns={2} />
            ) : (
              <div className="rounded-[28px] bg-oat px-6 py-14 text-center">
                <p className="t-lead mx-auto">
                  No course matches that. Try a code such as CSC 301, part of the title, or a different track or level.
                </p>
                <button type="button" onClick={clear} className="btn btn-primary mt-6">
                  Show every course
                </button>
              </div>
            )}
          </section>
          <ScrollReveal className="mt-10 flex flex-col items-start justify-between gap-5 rounded-[28px] bg-white p-6 shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:p-8">
            <div>
              <h2 className="t-heading">Not seeing yours?</h2>
              <p className="mt-2 max-w-[46ch] text-slateWarm">
                We are starting with LASU Computer Science, 300 and 400 level. Tell us what you are offering and it helps us decide what
                comes next.
              </p>
            </div>
            <Link to="/faq#message" className="btn btn-primary shrink-0">
              Tell us your course
            </Link>
          </ScrollReveal>
        </div>
      </div>
    </section>
  );
}

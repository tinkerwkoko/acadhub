import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { Search } from 'lucide-react';
import { ScrollReveal } from '../../components/ScrollReveal';
import { INITIAL_COURSES } from '../../lib/seedData';
import { CourseCards } from './components/CourseCards';
import { CourseShelf } from './components/CourseShelf';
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
    <>
      <section className="relative isolate overflow-hidden bg-oat">
        <svg aria-hidden="true" viewBox="0 0 1440 640" preserveAspectRatio="xMidYMid slice" className="pressed">
          <circle cx="170" cy="190" r="92" />
          <circle cx="170" cy="190" r="66" className="pressed-line" />
          <path d="M232 258 L250 240 L336 326 A13 13 0 0 1 318 344 Z" />
          <path d="M1210 150 L1390 118 L1418 280 L1238 312 Z" />
          <path className="pressed-line" d="M1238 178 L1364 156 M1243 206 L1340 189 M1248 234 L1374 212 M1253 262 L1320 250" />
          <path className="pressed-line" strokeDasharray="1 12" d="M350 350 C440 420 560 300 500 250 C450 210 400 290 470 330 C640 420 960 60 1190 200" />
        </svg>
        <div className="page relative pt-12 text-center lg:pt-16">
          <h1 className="t-page text-oxblood rise-in">Which course is stressing you?</h1>
          <p className="mx-auto mt-5 max-w-[46ch] t-lead text-balance rise-in" style={{ animationDelay: '80ms' }}>
            Pick a course, then log in to open its topic checklist, past papers and practice quizzes.
          </p>
          <form
            role="search"
            className="mx-auto mt-8 max-w-[520px] rise-in"
            style={{ animationDelay: '160ms' }}
            onSubmit={(e) => {
              e.preventDefault();
              listRef.current?.scrollIntoView({ block: 'start' });
            }}
          >
            <div className="flex items-center gap-2 rounded-full bg-white p-2 pl-5 shadow-[var(--shadow-card)] focus-within:ring-4 focus-within:ring-wine/25 transition-shadow">
              <Search size={20} aria-hidden="true" className="shrink-0 text-stoneWarm" />
              <input
                id="public-courses-search"
                name="courseSearch"
                type="search"
                aria-label="Filter courses by code or title"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Try CSC 301 or algorithms"
                autoComplete="off"
                className="bare-input min-w-0 flex-1 bg-transparent py-2 text-base text-ink placeholder-stoneWarm"
              />
              <button type="submit" className="btn btn-primary shrink-0 !px-5">
                Show me
              </button>
            </div>
          </form>
        </div>
        <CourseShelf courses={INITIAL_COURSES} matches={filtered} searching={Boolean(needle) || track !== 'all' || level !== 'all'} onPick={setQuery} />
      </section>

      <section ref={listRef} className="slab slab-lift scroll-mt-16 bg-body !pt-12 lg:!pt-16" aria-label="Course list">
        <div className="page">
          <div className="mb-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <p role="status" className="t-heading">
              {filtered.length ? `${count} ${needle ? (filtered.length === 1 ? 'matches' : 'match') : 'on the shelf'}` : 'Nothing on the shelf'}
            </p>
            <div className="flex flex-col items-start gap-3 sm:flex-row">
              <Segments label="Track" options={TRACKS} value={track} onChange={setTrack} />
              <Segments label="Level" options={LEVELS} value={level} onChange={setLevel} />
            </div>
          </div>
          {filtered.length > 0 ? (
            <ScrollReveal className="reveal-parts">
              <CourseCards courses={filtered} perPage={6} />
            </ScrollReveal>
          ) : (
            <div className="rounded-[32px] bg-oat px-6 py-14 text-center">
              <p className="t-lead mx-auto">
                No course matches that. Try a code such as CSC 301, part of the title, or a different track or level.
              </p>
              <button type="button" onClick={clear} className="btn btn-primary mt-6">
                Show every course
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="slab bg-white">
        <div className="page grid items-center gap-x-8 gap-y-12 lg:grid-cols-12">
          <ScrollReveal effect="stagger" className="lg:col-span-6">
            <h2 className="t-title">Not seeing yours?</h2>
            <p className="t-lead mt-4 max-w-[46ch]">
              The pilot starts with LASU Computer Science, 300 and 400 level. Tell us what you are offering, and it helps us decide what
              comes next.
            </p>
            <Link to="/faq#message" className="btn btn-primary mt-8">
              Tell us your course
            </Link>
          </ScrollReveal>
          <ScrollReveal effect="side" className="lg:col-span-5 lg:col-start-8">
            <div aria-hidden="true" className="slip mx-auto max-w-[420px]">
              <p className="t-subheading">Course wanted</p>
              {['Code', 'Title', 'Department'].map((field, i) => (
                <p key={field} className="slip-line">
                  <span className="text-slateWarm">{field}</span>
                  <span className={`h-2 rounded-full bg-white ${['w-1/4', 'w-3/5', 'w-2/5'][i]}`} />
                </p>
              ))}
              <p className="mt-5 text-slateWarm">Signed, a student who needs it</p>
            </div>
          </ScrollReveal>
        </div>
      </section>
    </>
  );
}

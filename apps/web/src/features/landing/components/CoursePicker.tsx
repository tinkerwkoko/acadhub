import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, ClipboardCheck, FileText, ListChecks, NotebookText, Users } from 'lucide-react';
import type { CourseItem } from '../../../lib/seedData';
import { Pager } from './Pager';

const PER_PAGE = 5;

const INSIDE = [
  { icon: FileText, name: 'Past questions', note: 'Labelled by session and topic' },
  { icon: NotebookText, name: 'Lecture notes and handouts', note: 'Read them in the app, online or offline' },
  { icon: ListChecks, name: 'Topic checklist', note: 'Tick off the syllabus as you cover it' },
  { icon: ClipboardCheck, name: 'Practice quizzes', note: 'Saved as you go, answers explained at the end' },
  { icon: Users, name: 'Course Pod', note: 'Up to five coursemates on the same course' }
];

function Folder({ course }: { course: CourseItem }) {
  return (
    <div className="step-enter rounded-[28px] bg-oat p-5 sm:p-8">
      <p className="font-mono text-base font-bold text-wine">{course.code}</p>
      <h3 className="t-heading mt-1">{course.title}</h3>
      <p className="mt-2 text-base text-slateWarm">
        {course.level} · {course.units} units · {course.programme === 'full_time' ? 'Full-Time' : 'Part-Time'}
      </p>
      <ul className="mt-6 divide-y divide-divider rounded-2xl bg-white px-4 sm:px-5">
        {INSIDE.map((item) => (
          <li key={item.name} className="flex items-center gap-4 py-3">
            <item.icon size={22} aria-hidden="true" className="shrink-0 text-wine" />
            <span>
              <span className="block text-base font-bold">{item.name}</span>
              <span className="block text-sm text-slateWarm">{item.note}</span>
            </span>
          </li>
        ))}
      </ul>
      <Link to={`/app/courses/${course.slug}`} className="btn btn-primary mt-6">
        Open {course.code}
        <ArrowRight size={18} aria-hidden="true" />
      </Link>
    </div>
  );
}

/** Pick a course on the left, see what is inside it on the right. On a phone it opens under the course. */
export function CoursePicker({ courses }: { courses: CourseItem[] }) {
  const [page, setPage] = useState(1);
  const [slug, setSlug] = useState<string | null>(null);
  const pages = Math.max(1, Math.ceil(courses.length / PER_PAGE));
  const current = Math.min(page, pages);
  const shown = courses.slice((current - 1) * PER_PAGE, current * PER_PAGE);
  const open = shown.find((c) => c.slug === slug) ?? shown[0];
  if (!open) return null;

  return (
    <div className="grid lg:grid-cols-12 gap-x-12 items-start">
      <div className="lg:col-span-5">
        <ul className="cascade space-y-1">
          {shown.map((c) => {
            const active = c.slug === open.slug;
            return (
              <li key={c.slug}>
                <button
                  type="button"
                  aria-expanded={active}
                  onClick={() => setSlug(c.slug)}
                  className={`flex w-full items-center gap-4 rounded-2xl px-4 py-4 text-left cursor-pointer transition-colors ${active ? 'bg-wineSoft' : 'hover:bg-oatSoft'}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono text-sm font-bold text-wine">{c.code}</span>
                    <span className="block text-lg font-semibold">{c.title}</span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold text-slateWarm">{c.level}</span>
                </button>
                {active ? (
                  <div className="my-2 lg:hidden">
                    <Folder course={c} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
        <Pager
          current={current}
          pages={pages}
          onGo={(next) => {
            setPage(next);
            setSlug(null);
          }}
        />
      </div>
      <div className="hidden lg:block lg:col-span-7">
        <Folder key={open.slug} course={open} />
      </div>
    </div>
  );
}

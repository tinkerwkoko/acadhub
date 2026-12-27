import type { CourseItem } from '../../../lib/seedData';

// Colour, height and lean of each book, repeated along the shelf.
const BOOKS = [
  ['bg-oxblood text-white', 88, 0],
  ['bg-white', 74, 0],
  ['bg-wineMuted text-oxblood', 96, 0],
  ['bg-oatDeep', 80, -3],
  ['bg-wineSoft text-oxblood', 70, 0],
  ['bg-body', 100, 0]
] as const;

/**
 * The course list as books standing behind the next section. Books that match the search rise and the rest sink.
 * Tapping one searches for it. A mouse and touch extra: the same courses are listed below as links.
 */
export function CourseShelf({ courses, matches, searching, onPick }: { courses: CourseItem[]; matches: CourseItem[]; searching: boolean; onPick: (code: string) => void }) {
  const found = new Set(matches.map((c) => c.slug));
  return (
    <div aria-hidden="true" className="shelf">
      {courses.map((course, i) => {
        const [look, height, lean] = BOOKS[i % BOOKS.length]!;
        return (
          <button
            key={course.slug}
            type="button"
            tabIndex={-1}
            onClick={() => onPick(course.code)}
            data-state={!searching ? undefined : found.has(course.slug) ? 'up' : 'down'}
            className="book deal"
            style={{ height: `${height}%`, rotate: `${lean}deg`, animationDelay: `${200 + i * 45}ms` }}
          >
            <span className={`book-spine ${look}`}>
              <span className="font-bold">{course.code}</span>
              <span className="book-title">{course.title}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

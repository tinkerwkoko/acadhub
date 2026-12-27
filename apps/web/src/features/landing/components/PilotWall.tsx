import { useState } from 'react';
import { Link } from 'react-router';
import { INITIAL_COURSES, type CourseItem } from '../../../lib/seedData';
import { TrackToggle } from './CourseCards';

const LEVELS = ['300L', '400L'] as const;
const COLORS = ['bg-oat', 'bg-wineSoft', 'bg-oatDeep', 'bg-wineMuted'];

/** The pilot's own course list as tiles, one track at a time. */
export function PilotWall() {
  const [track, setTrack] = useState<CourseItem['programme']>('full_time');
  return (
    <div>
      <TrackToggle value={track} onChange={setTrack} />
      <div key={track}>
        {LEVELS.map((level, row) => (
          <div key={level} className="mt-6">
            <h3 className="text-base font-semibold">{level.replace('L', ' level')}</h3>
            <ul className="cascade mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {INITIAL_COURSES.filter((c) => c.programme === track && c.level === level).map((course, i) => (
                <li key={course.slug}>
                  <Link to={`/app/courses/${course.slug}`} className={`wall-tile ${COLORS[(i + row * 2) % COLORS.length]}`}>
                    <span className="t-subheading font-bold">{course.code.replace(' PT', '')}</span>
                    <span className="text-sm leading-snug text-ink/75">{course.title.replace(/ \((PT|Part-Time)\)/, '')}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

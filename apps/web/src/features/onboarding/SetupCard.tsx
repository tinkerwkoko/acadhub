import type { AcademicCourseOffering } from '../../lib/apiClient';

const SHOWN = 6;

interface SetupCardProps {
  name: string;
  track: string | null;
  courses: AcademicCourseOffering[];
}

/** The semester as it stands so far: programme first, then each course as it is picked. */
export function SetupCard({ name, track, courses }: SetupCardProps) {
  const first = name.trim().split(/\s+/)[0];
  const units = courses.reduce((sum, c) => sum + c.units, 0);
  const extra = courses.length - SHOWN;
  return (
    <div className="paper w-full max-w-[400px] rotate-1 !p-8">
      <p className="t-heading break-words">{first ? `${first}’s semester` : 'Your semester'}</p>
      <p className="mt-1 text-slateWarm">{track ?? 'Choose your programme to start'}</p>
      <ul className="mt-5">
        {courses.slice(0, SHOWN).map((c) => (
          <li key={c.id} className="rise-in flex items-baseline gap-4 border-t border-divider py-3">
            <span className="w-20 shrink-0 font-semibold text-wine">{c.courseCode}</span>
            <span className="min-w-0 flex-1 truncate">{c.title}</span>
          </li>
        ))}
        {Array.from({ length: Math.max(0, 4 - courses.length) }, (_, i) => (
          <li key={`blank-${i}`} aria-hidden="true" className="flex items-center gap-4 border-t border-divider py-4">
            <span className="h-3 w-16 shrink-0 rounded-full bg-oat" />
            <span className="h-3 rounded-full bg-oat" style={{ width: `${[60, 45, 70, 52][i]}%` }} />
          </li>
        ))}
      </ul>
      <p className="border-t border-divider pt-4 font-semibold">
        {courses.length === 0
          ? 'Your courses go here'
          : `${extra > 0 ? `and ${extra} more. ` : ''}${courses.length} ${courses.length === 1 ? 'course' : 'courses'}, ${units} ${units === 1 ? 'unit' : 'units'}`}
      </p>
    </div>
  );
}

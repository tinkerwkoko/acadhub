import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { prioritizeCoursesByExam } from '@acadhub/shared';
import { COURSE_CATALOG } from '../../lib/seedData';
import { useSession } from '../../context/SessionContext';
import { ExamTimetableModal } from '../../components/ExamTimetableModal';

export function CoursesPage() {
  const { exams, profile, savedFiles, toggleCourseEnrollment } = useSession();
  const [modalOpen, setModalOpen] = useState(false);

  const trackCourses = useMemo(
    () => COURSE_CATALOG.filter((c) => c.programme === profile.programme && c.level === profile.level),
    [profile.programme, profile.level]
  );

  const enrolledCourses = useMemo(
    () => trackCourses.filter((c) => profile.enrolledCourseCodes.includes(c.code)),
    [trackCourses, profile.enrolledCourseCodes]
  );

  const availableToAdd = useMemo(
    () => trackCourses.filter((c) => !profile.enrolledCourseCodes.includes(c.code)),
    [trackCourses, profile.enrolledCourseCodes]
  );

  const todayIso = new Date().toISOString().slice(0, 10);
  const sortedExams = prioritizeCoursesByExam(exams, todayIso);

  return (
    <div className="space-y-12">
      {/* Independent Courses Section (Works from Week 1 without any Exam Timetable) */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl font-semibold text-ink">My Courses</h1>
            <p className="text-sm text-slateWarm mt-1">
              {enrolledCourses.length} registered {enrolledCourses.length === 1 ? 'course' : 'courses'} · {profile.programmeLabel}. Start studying from week one at your own pace.
            </p>
          </div>
        </div>

        {enrolledCourses.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {enrolledCourses.map((c) => {
              const matchExam = sortedExams.find((ex) => ex.courseCode === c.code);
              const topicMap = profile.topicProgressByCourse[c.code] ?? {};
              const covered = Object.values(topicMap).filter(Boolean).length;
              const pct = Math.min(100, Math.round((covered / 4) * 100));
              const savedCount = savedFiles.filter((f) => f.courseCode === c.code).length;

              return (
                <div key={c.slug} className="card-float card-float-hover p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-mono text-xs font-bold text-wine">{c.code}</span>
                      {matchExam ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-xs font-semibold">
                          Exam in {matchExam.daysUntilExam}d
                        </span>
                      ) : (
                        <span className="text-xs text-stoneWarm">{pct}% covered</span>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-ink">{c.title}</h3>
                    <p className="mt-1.5 text-xs text-slateWarm">
                      {c.pastPapersCount} past papers · {savedCount} saved offline
                    </p>
                    <div className="mt-4 h-1.5 rounded-full bg-oat overflow-hidden">
                      <div className="h-full bg-wine rounded-full transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <div className="mt-6 flex gap-2">
                    <Link
                      to={`/app/courses/${c.slug}`}
                      className="flex-1 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold text-center"
                    >
                      Open Shelf
                    </Link>
                    <Link
                      to={`/app/courses/${c.slug}?tab=quiz`}
                      className="flex-1 py-2.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold text-center"
                    >
                      Quiz
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="card-float p-8 text-center space-y-2">
            <p className="font-serif text-xl font-semibold text-ink">No courses selected yet</p>
            <p className="text-xs text-slateWarm">
              Pick from your {profile.programmeLabel} catalog below to add courses to your shelf.
            </p>
          </div>
        )}

        {/* Add Courses from Real Programme Catalog */}
        {availableToAdd.length > 0 ? (
          <div className="space-y-3 pt-2">
            <h2 className="text-sm font-bold text-ink">Add Courses from {profile.programmeLabel} Catalog</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {availableToAdd.map((c) => (
                <div key={c.code} className="p-4 rounded-2xl bg-white border border-divider/60 flex items-center justify-between gap-3">
                  <div>
                    <span className="font-mono text-xs font-bold text-wine">{c.code}</span>
                    <p className="text-sm font-semibold text-ink">{c.title}</p>
                    <p className="text-xs text-slateWarm">{c.units} Units · {c.pastPapersCount} past papers</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleCourseEnrollment(c.code)}
                    className="px-3.5 py-1.5 rounded-full bg-wineSoft hover:bg-wine hover:text-white text-wineSoftInk text-xs font-semibold shrink-0 transition-colors cursor-pointer"
                  >
                    + Add
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* Separate Optional Exam Timetable Card */}
      <section className="card-float p-6 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-wine">Optional · Add Whenever Released</span>
            <h2 className="mt-1 font-serif text-2xl font-semibold text-ink">Exam Timetable</h2>
            <p className="text-xs text-slateWarm mt-0.5">
              No timetable yet in week one? Study normally above, then add exam dates whenever your department publishes them.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
          >
            {exams.length > 0 ? 'Edit Exam Dates' : '+ Add Exam Dates'}
          </button>
        </div>

        {sortedExams.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {sortedExams.map((ex, i) => (
              <div key={ex.id} className="p-4 rounded-2xl bg-body flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold text-wine">
                    Priority {i + 1} · {ex.courseCode}
                  </span>
                  <p className="text-slateWarm mt-0.5">
                    {ex.examDate} ({ex.examTime})
                  </p>
                </div>
                <span className="font-mono font-bold text-ink">{ex.daysUntilExam}d left</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-5 rounded-2xl bg-body text-center space-y-1.5">
            <p className="text-sm font-bold text-ink">No exam dates added yet</p>
            <p className="text-xs text-slateWarm">
              Once your timetable drops, enter your dates here to prioritize urgent courses and detect Exam Week automatically.
            </p>
          </div>
        )}
      </section>

      <ExamTimetableModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </div>
  );
}

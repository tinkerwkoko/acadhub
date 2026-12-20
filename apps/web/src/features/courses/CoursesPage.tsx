import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '../../context/SessionContext';
import {
  apiClient,
  isApiConfigured,
  type AcademicCourseOffering,
  type AcademicLevel,
  type AcademicSemester,
  type EnrolledCourseWithProgress,
  type ExamEntryApiResponse
} from '../../lib/apiClient';
import { ExamTimetableModal } from '../../components/ExamTimetableModal';
import { formatApiErrorForUi, toAcademicLevel } from '../onboarding/onboardingController';
import {
  formatExamCountdownLabel,
  sortExamEntries,
  splitCatalogByEnrollment
} from './coursesController';

const LEVEL_OPTIONS: AcademicLevel[] = ['100L', '200L', '300L', '400L', '500L'];
const SEMESTER_OPTIONS: Array<{ value: AcademicSemester; label: string }> = [
  { value: 'first', label: 'First Semester' },
  { value: 'second', label: 'Second Semester' }
];

export function CoursesPage() {
  const { profile, savedFiles, refreshProfile, showToast } = useSession();

  const [enrolledCourses, setEnrolledCourses] = useState<EnrolledCourseWithProgress[]>([]);
  const [enrolledLoading, setEnrolledLoading] = useState<boolean>(isApiConfigured);
  const [enrolledError, setEnrolledError] = useState<string | null>(null);

  const [browseLevel, setBrowseLevel] = useState<AcademicLevel>(() => toAcademicLevel(profile.level));
  const [browseSemester, setBrowseSemester] = useState<AcademicSemester>(
    () => profile.activeSemester ?? 'first'
  );
  const [catalogOfferings, setCatalogOfferings] = useState<AcademicCourseOffering[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [exams, setExams] = useState<ExamEntryApiResponse[]>([]);
  const [examsLoading, setExamsLoading] = useState<boolean>(isApiConfigured);
  const [examsError, setExamsError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [busyOfferingId, setBusyOfferingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Sync default browse filter once backend profile hydrates
  useEffect(() => {
    if (profile.backendHydrated) {
      setBrowseLevel(toAcademicLevel(profile.level));
      setBrowseSemester(profile.activeSemester ?? 'first');
    }
  }, [profile.backendHydrated, profile.level, profile.activeSemester]);

  // Load enrolled courses (with real topic progress) and scheduled exams
  useEffect(() => {
    if (!isApiConfigured) {
      setEnrolledLoading(false);
      setExamsLoading(false);
      setEnrolledError('API base URL (VITE_API_BASE_URL) is not configured.');
      return;
    }

    const controller = new AbortController();
    setEnrolledLoading(true);
    setExamsLoading(true);
    setEnrolledError(null);
    setExamsError(null);

    apiClient
      .fetchEnrolledCourses(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setEnrolledCourses(items);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setEnrolledError(formatApiErrorForUi(err).error);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setEnrolledLoading(false);
        }
      });

    apiClient
      .fetchExams(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setExams(sortExamEntries(res.items));
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setExamsError(formatApiErrorForUi(err).error);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setExamsLoading(false);
        }
      });

    return () => controller.abort();
  }, [reloadTick]);

  // Load available programme catalogue offerings for the selected level & semester
  useEffect(() => {
    if (!isApiConfigured || !profile.programmeId) {
      setCatalogOfferings([]);
      setCatalogLoading(false);
      setCatalogError(null);
      return;
    }

    const controller = new AbortController();
    setCatalogLoading(true);
    setCatalogError(null);

    apiClient
      .fetchCourseOfferings({
        programmeId: profile.programmeId,
        academicLevel: browseLevel,
        semester: browseSemester,
        signal: controller.signal
      })
      .then((items) => {
        if (!controller.signal.aborted) {
          setCatalogOfferings(items);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setCatalogOfferings([]);
          setCatalogError(formatApiErrorForUi(err).error);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setCatalogLoading(false);
        }
      });

    return () => controller.abort();
  }, [profile.programmeId, browseLevel, browseSemester, reloadTick]);

  const availableToAdd = useMemo(
    () => splitCatalogByEnrollment(catalogOfferings, enrolledCourses),
    [catalogOfferings, enrolledCourses]
  );

  const examsByCode = useMemo(
    () => new Map(exams.map((ex) => [ex.courseCode.toUpperCase(), ex])),
    [exams]
  );

  const handleEnroll = useCallback(
    async (offering: AcademicCourseOffering) => {
      if (busyOfferingId) return;
      setBusyOfferingId(offering.id);
      setActionError(null);
      try {
        const added = await apiClient.enrollInCourse(offering.id);
        setEnrolledCourses((prev) =>
          [...prev, added].sort((a, b) => a.courseCode.localeCompare(b.courseCode))
        );
        void refreshProfile();
        showToast(`Enrolled in ${added.courseCode}`);
      } catch (err) {
        const msg = formatApiErrorForUi(err).error;
        setActionError(msg);
        showToast(msg);
      } finally {
        setBusyOfferingId(null);
      }
    },
    [busyOfferingId, refreshProfile, showToast]
  );

  const handleDrop = useCallback(
    async (course: EnrolledCourseWithProgress) => {
      if (busyOfferingId) return;
      setBusyOfferingId(course.courseOfferingId);
      setActionError(null);
      try {
        await apiClient.dropCourse(course.courseOfferingId);
        setEnrolledCourses((prev) =>
          prev.filter((item) => item.courseOfferingId !== course.courseOfferingId)
        );
        void refreshProfile();
        showToast(`Removed ${course.courseCode} from your courses`);
      } catch (err) {
        const msg = formatApiErrorForUi(err).error;
        setActionError(msg);
        showToast(msg);
      } finally {
        setBusyOfferingId(null);
      }
    },
    [busyOfferingId, refreshProfile, showToast]
  );

  return (
    <div className="space-y-12">
      {/* Enrolled Courses Shelf */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl font-semibold text-ink">My Courses</h1>
            <p className="text-sm text-slateWarm mt-1">
              {enrolledCourses.length} registered {enrolledCourses.length === 1 ? 'course' : 'courses'} ·{' '}
              {profile.programmeLabel}. Start studying from week one at your own pace.
            </p>
          </div>
          {!profile.programmeId ? (
            <Link
              to="/onboarding"
              className="px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
            >
              Complete Academic Setup
            </Link>
          ) : null}
        </div>

        {actionError ? (
          <div role="alert" className="p-3.5 rounded-xl bg-wineSoft/80 border border-wine/30 text-xs text-ink">
            {actionError}
          </div>
        ) : null}

        {enrolledError ? (
          <div role="alert" className="card-float p-6 flex flex-wrap items-center justify-between gap-3 text-xs text-ink">
            <span>Unable to load your enrolled courses: {enrolledError}</span>
            <button
              type="button"
              onClick={() => setReloadTick((t) => t + 1)}
              className="px-4 py-1.5 rounded-full bg-wine text-white font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : enrolledLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="card-float p-6 h-48 animate-pulse bg-white/70" />
            ))}
          </div>
        ) : enrolledCourses.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {enrolledCourses.map((c) => {
              const matchExam = examsByCode.get(c.courseCode.toUpperCase());
              const savedCount = savedFiles.filter((f) => f.courseCode === c.courseCode).length;
              const isDropping = busyOfferingId === c.courseOfferingId;

              return (
                <div key={c.courseOfferingId} className="card-float card-float-hover p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="font-mono text-xs font-bold text-wine">{c.courseCode}</span>
                      {matchExam && !matchExam.isPast ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-xs font-semibold">
                          Exam {formatExamCountdownLabel(matchExam).toLowerCase()}
                        </span>
                      ) : c.totalTopics > 0 ? (
                        <span className="text-xs text-stoneWarm">{c.progressPercent}% covered</span>
                      ) : (
                        <span className="text-xs text-stoneWarm">No topics yet</span>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-ink">{c.title}</h3>
                    <p className="mt-1.5 text-xs text-slateWarm">
                      {c.academicLevel} · {c.semester === 'second' ? 'Second' : 'First'} Semester · {c.units}{' '}
                      {c.units === 1 ? 'unit' : 'units'}
                      {savedCount > 0 ? ` · ${savedCount} offline` : ''}
                    </p>
                    <div className="mt-4 h-1.5 rounded-full bg-oat overflow-hidden">
                      <div
                        className="h-full bg-wine rounded-full transition-all"
                        style={{ width: `${c.progressPercent}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-stoneWarm">
                      {c.totalTopics > 0
                        ? `${c.completedTopics} of ${c.totalTopics} syllabus ${c.totalTopics === 1 ? 'topic' : 'topics'} completed`
                        : 'Syllabus topics not yet published for this course'}
                    </p>
                  </div>
                  <div className="mt-6 flex items-center gap-2">
                    <Link
                      to={`/app/courses/${c.slug}`}
                      className="flex-1 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold text-center"
                    >
                      Open Course
                    </Link>
                    <button
                      type="button"
                      disabled={isDropping}
                      onClick={() => void handleDrop(c)}
                      className="px-3.5 py-2.5 rounded-full bg-oat hover:bg-wineSoft hover:text-wine text-ink text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      {isDropping ? 'Dropping...' : 'Drop'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="card-float p-8 text-center space-y-2">
            <p className="font-serif text-xl font-semibold text-ink">No courses enrolled yet</p>
            <p className="text-xs text-slateWarm">
              Pick from your {profile.programmeLabel} catalogue below to add courses to your shelf.
            </p>
          </div>
        )}

        {/* Browse Programme Catalogue */}
        <div className="space-y-4 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-ink">
                Browse Available Courses {profile.programmeName ? `· ${profile.programmeName}` : ''}
              </h2>
              <p className="text-xs text-slateWarm mt-0.5">
                Showing existing catalogue offerings for your programme.
              </p>
            </div>

            {profile.programmeId ? (
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex bg-oat p-0.5 rounded-full text-[11px] font-semibold" role="group" aria-label="Filter catalogue by level">
                  {LEVEL_OPTIONS.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setBrowseLevel(lvl)}
                      aria-pressed={browseLevel === lvl}
                      className={`px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                        browseLevel === lvl ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
                <div className="inline-flex bg-oat p-0.5 rounded-full text-[11px] font-semibold" role="group" aria-label="Filter catalogue by semester">
                  {SEMESTER_OPTIONS.map((sem) => (
                    <button
                      key={sem.value}
                      type="button"
                      onClick={() => setBrowseSemester(sem.value)}
                      aria-pressed={browseSemester === sem.value}
                      className={`px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                        browseSemester === sem.value ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
                      }`}
                    >
                      {sem.value === 'first' ? '1st Sem' : '2nd Sem'}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {!profile.programmeId ? (
            <div className="p-6 rounded-2xl bg-white border border-divider/60 text-center space-y-2">
              <p className="text-xs font-semibold text-ink">Select your institution and programme first</p>
              <p className="text-xs text-slateWarm">
                Complete quick onboarding so AcadHub can show courses matching your programme and study mode.
              </p>
              <Link
                to="/onboarding"
                className="inline-flex px-4 py-2 rounded-full bg-wine text-white text-xs font-semibold"
              >
                Go to Onboarding
              </Link>
            </div>
          ) : catalogError ? (
            <div role="alert" className="p-4 rounded-2xl bg-white border border-wine/30 flex items-center justify-between text-xs text-ink">
              <span>Unable to load course catalogue: {catalogError}</span>
              <button
                type="button"
                onClick={() => setReloadTick((t) => t + 1)}
                className="text-wine font-semibold underline cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : catalogLoading ? (
            <div className="p-6 rounded-2xl bg-white border border-divider/60 text-center text-xs text-slateWarm">
              Loading {browseLevel} ({browseSemester} semester) courses...
            </div>
          ) : availableToAdd.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {availableToAdd.map((c) => {
                const isAdding = busyOfferingId === c.id;
                return (
                  <div
                    key={c.id}
                    className="p-4 rounded-2xl bg-white border border-divider/60 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-xs font-bold text-wine">{c.courseCode}</span>
                      <p className="text-sm font-semibold text-ink truncate">{c.title}</p>
                      <p className="text-xs text-slateWarm">
                        {c.academicLevel} · {c.units} {c.units === 1 ? 'Unit' : 'Units'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isAdding}
                      onClick={() => void handleEnroll(c)}
                      className="px-3.5 py-1.5 rounded-full bg-wineSoft hover:bg-wine hover:text-white text-wineSoftInk text-xs font-semibold shrink-0 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isAdding ? 'Adding...' : '+ Enrol'}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-5 rounded-2xl bg-white border border-divider/60 text-center text-xs text-slateWarm">
              {catalogOfferings.length > 0
                ? `You are already enrolled in all available ${browseLevel} (${browseSemester} semester) courses.`
                : `No catalogue courses published for ${browseLevel} (${browseSemester} semester) yet.`}
            </div>
          )}
        </div>
      </section>

      {/* Live Exam Timetable Section */}
      <section className="card-float p-6 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-wine">
              Optional · Synced Across Devices
            </span>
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
            {exams.length > 0 ? 'Manage Exam Dates' : '+ Add Exam Dates'}
          </button>
        </div>

        {examsError ? (
          <div role="alert" className="p-4 rounded-xl bg-body text-xs text-wine flex items-center justify-between">
            <span>Unable to load exam timetable: {examsError}</span>
            <button
              type="button"
              onClick={() => setReloadTick((t) => t + 1)}
              className="underline font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : examsLoading ? (
          <div className="p-5 rounded-2xl bg-body text-center text-xs text-slateWarm">
            Loading exam timetable...
          </div>
        ) : exams.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {exams.map((ex, i) => (
              <div key={ex.id} className="p-4 rounded-2xl bg-body flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-bold text-wine">
                    {ex.isPast ? 'Past' : `Priority ${i + 1}`} · {ex.courseCode}
                  </span>
                  <p className="text-ink font-medium truncate mt-0.5">{ex.courseTitle}</p>
                  <p className="text-slateWarm mt-0.5">
                    {ex.examDate} ({ex.examTime})
                  </p>
                </div>
                <span className="font-mono font-bold text-ink shrink-0">
                  {formatExamCountdownLabel(ex)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-5 rounded-2xl bg-body text-center space-y-1.5">
            <p className="text-sm font-bold text-ink">No exam dates added yet</p>
            <p className="text-xs text-slateWarm">
              Once your timetable drops, enter your dates here to track countdowns and prioritize urgent courses.
            </p>
          </div>
        )}
      </section>

      <ExamTimetableModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onChanged={(nextItems) => setExams(nextItems)}
      />
    </div>
  );
}

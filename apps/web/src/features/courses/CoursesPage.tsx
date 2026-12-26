import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Pencil, Trash2 } from 'lucide-react';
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
import {
  DropCourseConfirmDialog,
  type DropCourseTarget
} from '../../components/DropCourseConfirmDialog';
import { ExamTimetableModal } from '../../components/ExamTimetableModal';
import {
  CatalogOfferingsSkeleton,
  CoursesGridSkeleton,
  ExamTimetableSkeleton
} from '../../components/Skeletons';
import { formatApiErrorForUi, toAcademicLevel } from '../onboarding/onboardingController';
import { CourseSuggestionsPanel, VERIFICATION_LABELS } from './CourseSuggestionsPanel';
import {
  formatExamCountdownBadge,
  formatExamCountdownLabel,
  sortOnboardingOfferings,
  splitCatalogByEnrollment
} from './coursesController';

const LEVEL_OPTIONS: AcademicLevel[] = ['100L', '200L', '300L', '400L', '500L'];
const SEMESTER_FILTER_OPTIONS: Array<{ value: 'all' | AcademicSemester; label: string }> = [
  { value: 'all', label: 'All Semesters' },
  { value: 'first', label: '1st Sem' },
  { value: 'second', label: '2nd Sem' }
];

export function CoursesPage() {
  const {
    isAuthenticated,
    authLoading,
    profile,
    savedFiles,
    enrolledCoursesWithProgress,
    coursesLoaded,
    coursesLoading,
    coursesError,
    liveExams,
    examsLoaded,
    examsLoading,
    examsError,
    refreshProfile,
    refreshEnrolledCourses,
    refreshExams,
    syncEnrolledCourses,
    syncLiveExams,
    showToast
  } = useSession();

  const [browseLevel, setBrowseLevel] = useState<AcademicLevel>(() => toAcademicLevel(profile.level));
  const [browseSemester, setBrowseSemester] = useState<'all' | AcademicSemester>('all');
  const [enrolledSemesterFilter, setEnrolledSemesterFilter] = useState<'all' | AcademicSemester>('all');
  const [catalogOfferings, setCatalogOfferings] = useState<AcademicCourseOffering[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalEditExamId, setModalEditExamId] = useState<string | null>(null);
  const [confirmDeleteExamId, setConfirmDeleteExamId] = useState<string | null>(null);
  const [busyExamId, setBusyExamId] = useState<string | null>(null);

  const [busyOfferingId, setBusyOfferingId] = useState<string | null>(null);
  const [dropCandidate, setDropCandidate] = useState<DropCourseTarget | null>(null);
  const [dropError, setDropError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [catalogReloadTick, setCatalogReloadTick] = useState(0);

  // Sync default browse level once backend profile hydrates
  useEffect(() => {
    if (profile.backendHydrated) {
      setBrowseLevel(toAcademicLevel(profile.level));
    }
  }, [profile.backendHydrated, profile.level]);

  // Ensure enrolled courses and exams are freshly hydrated whenever auth session is active
  useEffect(() => {
    if (authLoading || !isAuthenticated || !isApiConfigured) return;
    if (!coursesLoaded && !coursesLoading) {
      void refreshEnrolledCourses();
    }
    if (!examsLoaded && !examsLoading) {
      void refreshExams();
    }
  }, [
    authLoading,
    isAuthenticated,
    coursesLoaded,
    coursesLoading,
    examsLoaded,
    examsLoading,
    refreshEnrolledCourses,
    refreshExams
  ]);

  // Load available programme catalogue offerings for the selected level (& optional semester)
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
        ...(browseSemester !== 'all' ? { semester: browseSemester } : {}),
        signal: controller.signal
      })
      .then((items) => {
        if (!controller.signal.aborted) {
          setCatalogOfferings(sortOnboardingOfferings(items, profile.activeSemester ?? 'first'));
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
  }, [profile.programmeId, profile.activeSemester, browseLevel, browseSemester, catalogReloadTick]);

  const availableToAdd = useMemo(
    () => splitCatalogByEnrollment(catalogOfferings, enrolledCoursesWithProgress),
    [catalogOfferings, enrolledCoursesWithProgress]
  );

  const examsByCode = useMemo(
    () => new Map(liveExams.map((ex) => [ex.courseCode.toUpperCase(), ex])),
    [liveExams]
  );

  const enrolledSemesterGroups = useMemo(() => {
    const first = enrolledCoursesWithProgress.filter((c) => c.semester !== 'second');
    const second = enrolledCoursesWithProgress.filter((c) => c.semester === 'second');
    const allGroups: Array<{
      semester: AcademicSemester;
      label: string;
      courses: EnrolledCourseWithProgress[];
      totalUnits: number;
      sessions: string[];
    }> = [
      {
        semester: 'first',
        label: 'First Semester',
        courses: first,
        totalUnits: first.reduce((sum, c) => sum + c.units, 0),
        sessions: Array.from(new Set(first.map((c) => c.academicSession || '2025/2026')))
      },
      {
        semester: 'second',
        label: 'Second Semester',
        courses: second,
        totalUnits: second.reduce((sum, c) => sum + c.units, 0),
        sessions: Array.from(new Set(second.map((c) => c.academicSession || '2025/2026')))
      }
    ];
    return enrolledSemesterFilter === 'all'
      ? allGroups
      : allGroups.filter((g) => g.semester === enrolledSemesterFilter);
  }, [enrolledCoursesWithProgress, enrolledSemesterFilter]);

  const firstSemesterEnrolledCount = useMemo(
    () => enrolledCoursesWithProgress.filter((c) => c.semester !== 'second').length,
    [enrolledCoursesWithProgress]
  );
  const secondSemesterEnrolledCount = useMemo(
    () => enrolledCoursesWithProgress.filter((c) => c.semester === 'second').length,
    [enrolledCoursesWithProgress]
  );

  const handleEnroll = useCallback(
    async (offering: AcademicCourseOffering) => {
      if (busyOfferingId) return;
      setBusyOfferingId(offering.id);
      setActionError(null);
      try {
        const added = await apiClient.enrollInCourse(offering.id);
        syncEnrolledCourses((prev) => [
          ...prev.filter((item) => item.courseOfferingId !== added.courseOfferingId),
          added
        ]);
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
    [busyOfferingId, syncEnrolledCourses, refreshProfile, showToast]
  );

  const handleRequestDrop = useCallback(
    (course: EnrolledCourseWithProgress) => {
      if (busyOfferingId) return;
      setDropError(null);
      setDropCandidate({
        courseOfferingId: course.courseOfferingId,
        courseCode: course.courseCode,
        title: course.title
      });
    },
    [busyOfferingId]
  );

  const handleCancelDrop = useCallback(() => {
    if (busyOfferingId) return;
    setDropCandidate(null);
    setDropError(null);
  }, [busyOfferingId]);

  const handleConfirmDrop = useCallback(
    async (course: DropCourseTarget) => {
      if (busyOfferingId) return;
      setBusyOfferingId(course.courseOfferingId);
      setDropError(null);
      setActionError(null);
      try {
        await apiClient.dropCourse(course.courseOfferingId);
        syncEnrolledCourses((prev) =>
          prev.filter((item) => item.courseOfferingId !== course.courseOfferingId)
        );
        void refreshProfile();
        setDropCandidate(null);
        showToast(`Removed ${course.courseCode} from your courses`);
      } catch (err) {
        const msg = formatApiErrorForUi(err).error;
        setDropError(msg);
      } finally {
        setBusyOfferingId(null);
      }
    },
    [busyOfferingId, syncEnrolledCourses, refreshProfile, showToast]
  );

  const handleOpenAddExam = () => {
    setModalEditExamId(null);
    setModalOpen(true);
  };

  const handleOpenEditExam = (examId: string) => {
    setConfirmDeleteExamId(null);
    setModalEditExamId(examId);
    setModalOpen(true);
  };

  const handleConfirmDeleteExam = async (ex: ExamEntryApiResponse) => {
    if (busyExamId) return;
    setBusyExamId(ex.id);
    setActionError(null);
    try {
      await apiClient.deleteExam(ex.id);
      syncLiveExams(liveExams.filter((item) => item.id !== ex.id));
      setConfirmDeleteExamId(null);
      showToast(`Removed ${ex.courseCode} exam`);
    } catch (err) {
      const msg = formatApiErrorForUi(err).error;
      setActionError(msg);
      showToast(msg);
    } finally {
      setBusyExamId(null);
    }
  };

  return (
    <div className="space-y-12">
      {/* Enrolled Courses Shelf (ALL enrolled courses — no 4-course cap) */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl font-semibold text-ink">My Courses</h1>
            <p className="text-sm text-slateWarm mt-1">
              {coursesLoading && !coursesLoaded
                ? `Loading your registered courses · ${profile.programmeLabel}`
                : `${enrolledCoursesWithProgress.length} registered ${
                    enrolledCoursesWithProgress.length === 1 ? 'course' : 'courses'
                  } · ${profile.programmeLabel}. Start studying from week one at your own pace.`}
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

        {coursesError && !coursesLoaded ? (
          <div role="alert" className="card-float p-6 flex flex-wrap items-center justify-between gap-3 text-xs text-ink">
            <span>Unable to load your enrolled courses: {coursesError}</span>
            <button
              type="button"
              onClick={() => void refreshEnrolledCourses()}
              className="px-4 py-1.5 rounded-full bg-wine text-white font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : coursesLoading && !coursesLoaded ? (
          <CoursesGridSkeleton count={3} />
        ) : enrolledCoursesWithProgress.length > 0 ? (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                className="inline-flex flex-wrap bg-oat p-0.5 rounded-full text-xs font-semibold"
                role="group"
                aria-label="Filter enrolled courses by semester"
              >
                <button
                  type="button"
                  onClick={() => setEnrolledSemesterFilter('all')}
                  aria-pressed={enrolledSemesterFilter === 'all'}
                  className={`px-3.5 py-1.5 rounded-full cursor-pointer transition-colors ${
                    enrolledSemesterFilter === 'all'
                      ? 'bg-wine text-white'
                      : 'text-slateWarm hover:text-ink'
                  }`}
                >
                  All Semesters ({enrolledCoursesWithProgress.length})
                </button>
                <button
                  type="button"
                  onClick={() => setEnrolledSemesterFilter('first')}
                  aria-pressed={enrolledSemesterFilter === 'first'}
                  className={`px-3.5 py-1.5 rounded-full cursor-pointer transition-colors ${
                    enrolledSemesterFilter === 'first'
                      ? 'bg-wine text-white'
                      : 'text-slateWarm hover:text-ink'
                  }`}
                >
                  First Semester ({firstSemesterEnrolledCount})
                </button>
                <button
                  type="button"
                  onClick={() => setEnrolledSemesterFilter('second')}
                  aria-pressed={enrolledSemesterFilter === 'second'}
                  className={`px-3.5 py-1.5 rounded-full cursor-pointer transition-colors ${
                    enrolledSemesterFilter === 'second'
                      ? 'bg-wine text-white'
                      : 'text-slateWarm hover:text-ink'
                  }`}
                >
                  Second Semester ({secondSemesterEnrolledCount})
                </button>
              </div>
              <span className="text-xs text-stoneWarm font-medium">
                {enrolledCoursesWithProgress.reduce((sum, c) => sum + c.units, 0)} total units across both semesters
              </span>
            </div>

            {enrolledSemesterGroups.map((group) => (
              <div key={group.semester} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-divider/70">
                  <div className="flex items-center gap-2.5">
                    <h2 className="font-serif text-xl font-semibold text-ink">{group.label}</h2>
                    {group.sessions.length > 0 ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-oatSoft text-ink text-[11px] font-semibold">
                        {group.sessions.join(' · ')}
                      </span>
                    ) : null}
                  </div>
                  <span className="text-xs font-semibold text-slateWarm">
                    {group.courses.length} {group.courses.length === 1 ? 'course' : 'courses'} ·{' '}
                    {group.totalUnits} {group.totalUnits === 1 ? 'unit' : 'units'}
                  </span>
                </div>

                {group.courses.length === 0 ? (
                  <div className="p-5 rounded-2xl bg-white border border-divider/60 text-xs text-slateWarm flex flex-wrap items-center justify-between gap-3">
                    <span>No {group.label} courses confirmed yet.</span>
                    <a
                      href="#likely-courses"
                      className="text-wine font-semibold hover:underline"
                    >
                      Review likely {group.label} courses ↓
                    </a>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {group.courses.map((c) => {
                      const matchExam = examsByCode.get(c.courseCode.toUpperCase());
                      const savedCount = savedFiles.filter((f) => f.courseCode === c.courseCode).length;
                      const isDropping = busyOfferingId === c.courseOfferingId;
                      const provenance = VERIFICATION_LABELS[c.verificationStatus ?? 'curated'];

                      return (
                        <div key={c.courseOfferingId} className="card-float card-float-hover p-5 flex flex-col justify-between">
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono text-xs font-bold text-wine">{c.courseCode}</span>
                                <span className="px-2 py-0.5 rounded-full bg-emerald-100/80 border border-emerald-300 text-emerald-900 text-[10px] font-semibold">
                                  Confirmed
                                </span>
                                <span
                                  title={provenance.description}
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${provenance.className}`}
                                >
                                  {provenance.label}
                                </span>
                              </div>
                              {matchExam && !matchExam.isPast ? (
                                <span className="px-2 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[11px] font-semibold shrink-0">
                                  Exam {formatExamCountdownLabel(matchExam).toLowerCase()}
                                </span>
                              ) : c.totalTopics > 0 ? (
                                <span className="text-[11px] text-stoneWarm shrink-0">{c.progressPercent}%</span>
                              ) : null}
                            </div>
                            <h3 className="text-sm sm:text-base font-bold text-ink leading-snug">{c.title}</h3>
                            <p className="mt-1.5 text-xs text-slateWarm">
                              {c.academicLevel} · {c.units} {c.units === 1 ? 'unit' : 'units'}
                              {savedCount > 0 ? ` · ${savedCount} offline` : ''}
                            </p>
                            <div className="mt-3.5 h-1.5 rounded-full bg-oat overflow-hidden">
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
                          <div className="mt-5 flex items-center gap-2">
                            <Link
                              to={`/app/courses/${c.slug}`}
                              className="flex-1 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold text-center"
                            >
                              Open Course
                            </Link>
                            <button
                              type="button"
                              disabled={isDropping}
                              aria-label={`Drop ${c.courseCode}`}
                              onClick={() => handleRequestDrop(c)}
                              className="px-3.5 py-2 rounded-full bg-oat hover:bg-wineSoft hover:text-wine text-ink text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                            >
                              Drop
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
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
                  {SEMESTER_FILTER_OPTIONS.map((sem) => (
                    <button
                      key={sem.value}
                      type="button"
                      onClick={() => setBrowseSemester(sem.value)}
                      aria-pressed={browseSemester === sem.value}
                      className={`px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                        browseSemester === sem.value ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
                      }`}
                    >
                      {sem.label}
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
                onClick={() => setCatalogReloadTick((t) => t + 1)}
                className="text-wine font-semibold underline cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : catalogLoading ? (
            <CatalogOfferingsSkeleton count={3} />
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
                        {c.academicLevel} · {c.semester === 'second' ? '2nd Sem' : '1st Sem'} ·{' '}
                        {c.units} {c.units === 1 ? 'Unit' : 'Units'}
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
                ? `You are already enrolled in all available ${browseLevel}${
                    browseSemester !== 'all' ? ` (${browseSemester} semester)` : ''
                  } courses.`
                : `No catalogue courses published for ${browseLevel}${
                    browseSemester !== 'all' ? ` (${browseSemester} semester)` : ''
                  } yet.`}
            </div>
          )}
        </div>
      </section>

      {/* Adaptive Semester Course Suggestions & Add Missing Course */}
      {profile.programmeId ? (
        <CourseSuggestionsPanel
          programmeId={profile.programmeId}
          academicLevel={browseLevel}
          semester={browseSemester === 'all' ? undefined : browseSemester}
          onCoursesUpdated={() => {
            setCatalogReloadTick((t) => t + 1);
            void refreshEnrolledCourses();
            void refreshProfile();
          }}
          showToast={showToast}
        />
      ) : null}

      {/* Live Exam Timetable Section with Per-Entry Edit & Delete */}
      <section id="exam-timetable" className="card-float p-6 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-wine">
              Optional · Synced Across Devices
            </span>
            <h2 className="mt-1 font-serif text-2xl font-semibold text-ink">Exam Timetable</h2>
            <p className="text-xs text-slateWarm mt-0.5">
              Add your exam dates when released, or edit and delete individual entries anytime.
            </p>
          </div>
          <button
            type="button"
            onClick={handleOpenAddExam}
            className="px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
          >
            + Add Exam Date
          </button>
        </div>

        {examsError ? (
          <div role="alert" className="p-4 rounded-xl bg-body text-xs text-wine flex items-center justify-between">
            <span>Unable to load exam timetable: {examsError}</span>
            <button
              type="button"
              onClick={() => void refreshExams()}
              className="underline font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : examsLoading && !examsLoaded ? (
          <ExamTimetableSkeleton variant="cards" />
        ) : liveExams.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {liveExams.map((ex, i) => {
              const confirmingDelete = confirmDeleteExamId === ex.id;
              const isBusy = busyExamId === ex.id;

              return (
                <div
                  key={ex.id}
                  className="p-4 rounded-2xl bg-body flex flex-col justify-between gap-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-bold text-wine">
                        {ex.isPast ? 'Past' : `Priority ${i + 1}`} · {ex.courseCode}
                      </span>
                      <p className="text-ink font-semibold truncate mt-0.5">{ex.courseTitle}</p>
                      <p className="text-slateWarm mt-0.5">
                        {ex.examDate} · {ex.examTime}
                      </p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-wineSoft text-wineSoftInk font-mono font-bold shrink-0">
                      {formatExamCountdownBadge(ex)}
                    </span>
                  </div>

                  {confirmingDelete ? (
                    <div
                      role="alert"
                      className="p-2.5 rounded-xl bg-wineSoft/75 border border-wine/30 space-y-2"
                    >
                      <p className="text-ink font-medium">
                        Delete <strong>{ex.courseCode}</strong> exam?
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteExamId(null)}
                          className="flex-1 py-1 rounded-full bg-white text-ink font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleConfirmDeleteExam(ex)}
                          className="flex-1 py-1 rounded-full bg-oxblood hover:bg-wine text-white font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? 'Deleting...' : 'Confirm'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 pt-1 border-t border-divider/50">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleOpenEditExam(ex.id)}
                        aria-label={`Edit ${ex.courseCode} exam`}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-full bg-white border border-divider/70 hover:bg-oat text-ink font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Pencil size={12} />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteExamId(ex.id)}
                        aria-label={`Delete ${ex.courseCode} exam`}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-full bg-white border border-divider/70 hover:bg-wineSoft hover:text-wine text-slateWarm font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 size={12} />
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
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

      <DropCourseConfirmDialog
        course={dropCandidate}
        submitting={Boolean(dropCandidate && busyOfferingId === dropCandidate.courseOfferingId)}
        error={dropError}
        onCancel={handleCancelDrop}
        onConfirm={(course) => void handleConfirmDrop(course)}
      />

      <ExamTimetableModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setModalEditExamId(null);
        }}
        initialEditExamId={modalEditExamId}
        onChanged={syncLiveExams}
      />
    </div>
  );
}

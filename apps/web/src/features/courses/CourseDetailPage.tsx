import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Download, HardDrive, Lock, Trash2 } from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import {
  ApiClientError,
  apiClient,
  isApiConfigured,
  type CourseDetailResponse,
  type CourseTopicItem
} from '../../lib/apiClient';
import type { OfflineMaterialRecord } from '../../lib/offlineDb';
import {
  getOfflineDaysRemaining,
  listOfflineMaterialsForUser,
  removeOfflineMaterialForUser
} from '../../lib/offlineMaterialsService';
import { CourseDetailSkeleton } from '../../components/Skeletons';
import { WatermarkedPdfReader } from '../../components/WatermarkedPdfReader';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import { applyTopicProgressToDetail } from './coursesController';

export function CourseDetailPage() {
  const { courseSlug } = useParams();
  const [searchParams] = useSearchParams();
  const {
    isAuthenticated,
    authLoading,
    profile,
    refreshProfile,
    refreshEnrolledCourses,
    syncCourseTopicProgress,
    showToast
  } = useSession();

  const [course, setCourse] = useState<CourseDetailResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(isApiConfigured);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [enrolling, setEnrolling] = useState(false);
  const [busyTopicId, setBusyTopicId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [subTab, setSubTab] = useState<'topics' | 'materials'>(
    searchParams.get('tab') === 'materials' ? 'materials' : 'topics'
  );
  const [offlineCopies, setOfflineCopies] = useState<OfflineMaterialRecord[]>([]);
  const [activeOfflineCopy, setActiveOfflineCopy] = useState<OfflineMaterialRecord | null>(null);
  const [removingOfflineId, setRemovingOfflineId] = useState<string | null>(null);

  useEffect(() => {
    if (!profile.id || !courseSlug) {
      setOfflineCopies([]);
      setActiveOfflineCopy(null);
      return;
    }
    let cancelled = false;
    void listOfflineMaterialsForUser({ userId: profile.id }).then((records) => {
      if (cancelled) return;
      const matching = records.filter((r) => r.courseSlug === courseSlug);
      setOfflineCopies(matching);
      setActiveOfflineCopy((curr) =>
        curr && matching.some((m) => m.materialId === curr.materialId) ? curr : null
      );
    });
    return () => {
      cancelled = true;
    };
  }, [profile.id, courseSlug]);

  const handleRemoveOfflineCopy = async (record: OfflineMaterialRecord) => {
    if (!profile.id || removingOfflineId) return;
    setRemovingOfflineId(record.materialId);
    try {
      await removeOfflineMaterialForUser({
        userId: profile.id,
        materialId: record.materialId
      });
      setOfflineCopies((prev) => prev.filter((item) => item.materialId !== record.materialId));
      setActiveOfflineCopy((curr) => (curr?.materialId === record.materialId ? null : curr));
      showToast(`Removed offline copy of ${record.title}`);
    } finally {
      setRemovingOfflineId(null);
    }
  };

  useEffect(() => {
    if (authLoading || !isAuthenticated) {
      return;
    }
    if (!courseSlug) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    if (!isApiConfigured) {
      setLoading(false);
      setLoadError('API base URL (VITE_API_BASE_URL) is not configured.');
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setNotFound(false);
    setLoadError(null);
    setActionError(null);

    apiClient
      .fetchCourseDetail(courseSlug, controller.signal)
      .then((detail) => {
        if (!controller.signal.aborted) {
          setCourse(detail);
          if (detail.isEnrolled) {
            syncCourseTopicProgress(detail.slug, detail.progress);
          }
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiClientError && err.statusCode === 404) {
          setCourse(null);
          setNotFound(true);
          return;
        }
        setCourse(null);
        setLoadError(formatApiErrorForUi(err).error);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [authLoading, isAuthenticated, profile.id, courseSlug, reloadTick, syncCourseTopicProgress]);

  const handleEnrollHere = useCallback(async () => {
    if (!course || enrolling) return;
    setEnrolling(true);
    setActionError(null);
    try {
      await apiClient.enrollInCourse(course.courseOfferingId);
      setCourse((prev) => (prev ? { ...prev, isEnrolled: true } : prev));
      void Promise.all([refreshEnrolledCourses(), refreshProfile()]);
      showToast(`Enrolled in ${course.courseCode}`);
    } catch (err) {
      const msg = formatApiErrorForUi(err).error;
      setActionError(msg);
      showToast(msg);
    } finally {
      setEnrolling(false);
    }
  }, [course, enrolling, refreshEnrolledCourses, refreshProfile, showToast]);

  const handleToggleTopic = useCallback(
    async (topic: CourseTopicItem) => {
      if (!course || busyTopicId) return;
      if (!course.isEnrolled) {
        setActionError('Enrol in this course first to track your syllabus progress.');
        return;
      }

      setBusyTopicId(topic.id);
      setActionError(null);
      try {
        const updated = await apiClient.updateTopicProgress(
          course.slug,
          topic.id,
          !topic.completed
        );
        setCourse((prev) => (prev ? applyTopicProgressToDetail(prev, updated) : prev));
        syncCourseTopicProgress(course.slug, updated.progress);
      } catch (err) {
        const msg = formatApiErrorForUi(err).error;
        setActionError(msg);
        showToast(msg);
      } finally {
        setBusyTopicId(null);
      }
    },
    [course, busyTopicId, syncCourseTopicProgress, showToast]
  );

  if (loading) {
    return <CourseDetailSkeleton />;
  }

  if (notFound) {
    return (
      <div className="space-y-6">
        <Link to="/app/courses" className="text-xs font-semibold text-wine hover:underline inline-block">
          ← Back to Courses
        </Link>
        <div className="card-float p-8 sm:p-10 text-center space-y-3 max-w-xl mx-auto">
          <h1 className="font-serif text-2xl font-semibold text-ink">Course not found</h1>
          <p className="text-sm text-slateWarm">
            We could not find a course matching &ldquo;{courseSlug}&rdquo; in your programme catalogue.
          </p>
          <div className="pt-2">
            <Link
              to="/app/courses"
              className="inline-flex px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
            >
              Return to My Courses
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !course) {
    return (
      <div className="space-y-6">
        <Link to="/app/courses" className="text-xs font-semibold text-wine hover:underline inline-block">
          ← Back to Courses
        </Link>
        <div role="alert" className="card-float p-8 text-center space-y-3 max-w-xl mx-auto">
          <h1 className="font-serif text-2xl font-semibold text-ink">Unable to load course</h1>
          <p className="text-xs text-slateWarm">{loadError ?? 'Please try again.'}</p>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            className="px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/app/courses" className="text-xs font-semibold text-wine hover:underline mb-2 inline-block">
            ← Back to Courses
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="px-3 py-1 rounded-full bg-wineSoft text-wineSoftInk font-mono text-xs font-bold">
              {course.courseCode}
            </span>
            <span className="px-3 py-1 rounded-full bg-oat text-slateWarm text-xs font-semibold">
              {course.academicLevel} · {course.semester === 'second' ? 'Second' : 'First'} Semester · {course.units}{' '}
              {course.units === 1 ? 'Unit' : 'Units'}
            </span>
            {course.isEnrolled ? (
              <span className="px-3 py-1 rounded-full bg-white border border-divider text-ink text-xs font-semibold">
                Enrolled ✓
              </span>
            ) : null}
          </div>
          <h1 className="mt-2 font-serif text-3xl sm:text-4xl font-semibold text-ink">{course.title}</h1>
          {course.description ? (
            <p className="mt-1.5 text-sm text-slateWarm max-w-2xl">{course.description}</p>
          ) : null}
        </div>

        <div className="flex items-center gap-3">
          {!course.isEnrolled ? (
            <button
              type="button"
              disabled={enrolling}
              onClick={() => void handleEnrollHere()}
              className="px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {enrolling ? 'Enrolling...' : '+ Enrol in Course'}
            </button>
          ) : null}
          <Link
            to="/app/pods-partners"
            className="px-5 py-2.5 rounded-full bg-white card-float text-xs font-semibold text-ink hover:bg-oatSoft"
          >
            Course Pods
          </Link>
        </div>
      </div>

      {actionError ? (
        <div role="alert" className="p-3.5 rounded-xl bg-wineSoft/80 border border-wine/30 text-xs text-ink">
          {actionError}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 border-b border-divider pb-3">
        <button
          type="button"
          onClick={() => setSubTab('topics')}
          className={`px-4 py-2 rounded-full text-xs font-semibold cursor-pointer ${
            subTab === 'topics' ? 'bg-wine text-white' : 'bg-oat text-slateWarm'
          }`}
        >
          Syllabus Topics &amp; Progress
        </button>
        <button
          type="button"
          onClick={() => setSubTab('materials')}
          className={`px-4 py-2 rounded-full text-xs font-semibold cursor-pointer ${
            subTab === 'materials' ? 'bg-wine text-white' : 'bg-oat text-slateWarm'
          }`}
        >
          PDF Reader &amp; Upcoming Library
        </button>
      </div>

      {subTab === 'topics' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-6">
            <div className="card-float p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-ink">Syllabus Topic Checklist</h2>
                  <p className="text-xs text-slateWarm mt-0.5">
                    {course.isEnrolled
                      ? 'Tick off topics as you cover them. Your progress is saved across devices.'
                      : 'Enrol in this course above to track and save your topic completion.'}
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-wineSoft text-wineSoftInk text-xs font-bold font-mono">
                  {course.progress.completedTopics}/{course.progress.totalTopics} · {course.progress.progressPercent}%
                </span>
              </div>

              <div className="h-2 rounded-full bg-oat overflow-hidden">
                <div
                  className="h-full bg-wine rounded-full transition-all"
                  style={{ width: `${course.progress.progressPercent}%` }}
                />
              </div>

              {course.topics.length > 0 ? (
                <div className="space-y-2.5 text-xs">
                  {course.topics.map((topic) => {
                    const isBusy = busyTopicId === topic.id;
                    return (
                      <label
                        key={topic.id}
                        className={`flex items-center justify-between gap-3 p-3.5 rounded-xl transition-colors ${
                          course.isEnrolled ? 'cursor-pointer' : 'opacity-75 cursor-not-allowed'
                        } ${topic.completed ? 'bg-wineSoft/50' : 'bg-body'}`}
                      >
                        <span className="flex items-center gap-3 font-medium text-ink">
                          <input
                            type="checkbox"
                            checked={topic.completed}
                            disabled={!course.isEnrolled || isBusy}
                            onChange={() => void handleToggleTopic(topic)}
                            className="accent-wine h-4 w-4"
                          />
                          <span>
                            <span className="font-mono text-[11px] text-stoneWarm mr-2">
                              {String(topic.sortOrder).padStart(2, '0')}
                            </span>
                            {topic.title}
                          </span>
                        </span>
                        <span className="text-[11px] font-semibold text-wine shrink-0">
                          {isBusy ? 'Saving...' : topic.completed ? 'Completed' : 'Remaining'}
                        </span>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <div className="p-6 rounded-2xl bg-body text-center space-y-1.5">
                  <p className="text-sm font-bold text-ink">No syllabus topics published yet</p>
                  <p className="text-xs text-slateWarm">
                    Topics for {course.courseCode} have not been published in the catalogue yet. Progress tracking will appear here once topics are added.
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="card-float p-6 space-y-3">
              <h2 className="text-sm font-bold text-ink">Course Summary</h2>
              <dl className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slateWarm">Course Code</dt>
                  <dd className="font-mono font-bold text-ink">{course.courseCode}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slateWarm">Level &amp; Semester</dt>
                  <dd className="font-semibold text-ink">
                    {course.academicLevel} · {course.semester === 'second' ? 'Second' : 'First'} Semester
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slateWarm">Credit Units</dt>
                  <dd className="font-semibold text-ink">{course.units}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slateWarm">Completed Topics</dt>
                  <dd className="font-semibold text-wine">
                    {course.progress.completedTopics} of {course.progress.totalTopics}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="card-float p-6 space-y-2.5">
              <h2 className="text-sm font-bold text-ink">Shared Notes &amp; Practice Quizzes</h2>
              <p className="text-xs text-slateWarm leading-relaxed">
                Course-grounded past papers, shared topic notes, and practice quizzes are scheduled in upcoming library and course-bank modules.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Offline Materials & Verified Course Library */}
          <div className="card-float p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-ink">
                  Course Materials &amp; Offline Reading
                </h2>
                <p className="text-xs text-slateWarm mt-0.5">
                  Save verified past papers and handouts on your device for up to 60 days of offline reading.
                </p>
              </div>
              <Link
                to="/app/library"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold"
              >
                <HardDrive size={13} />
                My Offline Library
              </Link>
            </div>

            {!course.isEnrolled ? (
              <div className="p-4 rounded-2xl bg-body flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-slateWarm">
                  Enrol in <strong className="text-ink">{course.courseCode}</strong> to access and save verified course materials offline.
                </span>
                <button
                  type="button"
                  disabled={enrolling}
                  onClick={() => void handleEnrollHere()}
                  className="px-4 py-1.5 rounded-full bg-wine text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {enrolling ? 'Enrolling...' : '+ Enrol in Course'}
                </button>
              </div>
            ) : offlineCopies.length > 0 ? (
              <div className="space-y-2.5">
                {offlineCopies.map((copy) => {
                  const daysLeft = getOfflineDaysRemaining(copy);
                  const isRemoving = removingOfflineId === copy.materialId;
                  return (
                    <div
                      key={copy.id}
                      className="p-4 rounded-2xl bg-body flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-wineSoft text-wineSoftInk font-semibold">
                            Offline Ready ✓
                          </span>
                          <span className="text-stoneWarm">
                            {copy.sizeMb} MB · {daysLeft} {daysLeft === 1 ? 'day' : 'days'} remaining
                          </span>
                        </div>
                        <p className="text-sm font-bold text-ink mt-1 truncate">{copy.title}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setActiveOfflineCopy(copy)}
                          className="px-3.5 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white font-semibold cursor-pointer"
                        >
                          Read Offline
                        </button>
                        <button
                          type="button"
                          disabled={isRemoving}
                          onClick={() => void handleRemoveOfflineCopy(copy)}
                          aria-label={`Remove offline copy of ${copy.title}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-divider/70 hover:bg-wineSoft hover:text-wine text-slateWarm font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 size={12} />
                          {isRemoving ? 'Removing...' : 'Remove'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-5 rounded-2xl bg-body flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 max-w-xl">
                  <p className="text-sm font-bold text-ink">
                    No published PDF materials for {course.courseCode} yet
                  </p>
                  <p className="text-xs text-slateWarm leading-relaxed">
                    Once verified past papers and handouts are published through AcadHub&apos;s protected R2 library, an eligible <strong className="text-ink">Save Offline</strong> button will appear here for authorized downloads.
                  </p>
                </div>
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-oat text-stoneWarm text-xs font-semibold cursor-not-allowed shrink-0"
                >
                  <Download size={13} />
                  Save Offline (Unavailable)
                </button>
              </div>
            )}
          </div>

          {activeOfflineCopy?.blob ? (
            <WatermarkedPdfReader
              courseCode={course.courseCode}
              documentTitle={activeOfflineCopy.title}
              pdfBlob={activeOfflineCopy.blob}
              watermarkOwner={profile.fullName}
              watermarkEmail={profile.email || 'student@acadhub.study'}
              offlineDaysLeft={getOfflineDaysRemaining(activeOfflineCopy)}
            />
          ) : null}

          {/* Student PDF Contributions — Temporarily Unavailable (Coming Soon) */}
          <div
            data-testid="student-contributions-coming-soon"
            className="card-float p-6 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="space-y-1 max-w-xl">
              <div className="flex items-center gap-2">
                <Lock size={14} className="text-wine" />
                <span className="px-2.5 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[11px] font-bold">
                  Coming Soon
                </span>
              </div>
              <h3 className="font-serif text-lg font-semibold text-ink">
                Student Material Contributions
              </h3>
              <p className="text-xs text-slateWarm leading-relaxed">
                Submitting past questions and lecture handouts for review is temporarily unavailable while our private moderation and review pipeline is being prepared. Unreviewed uploads cannot enter the shared library.
              </p>
            </div>
            <span className="px-4 py-2 rounded-full bg-oat text-stoneWarm text-xs font-semibold shrink-0">
              Contributions Unavailable
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

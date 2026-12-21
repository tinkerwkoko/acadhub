import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowRight, ArrowUpRight, Check, CheckCircle2, Plus, X } from 'lucide-react';
import { LeavePodConfirmDialog, type LeavePodTarget } from '../../components/ConfirmDialog';
import { useSession } from '../../context/SessionContext';
import { PodDetailSkeleton, PodsGridSkeleton } from '../../components/Skeletons';
import {
  apiClient,
  isApiConfigured,
  type CoursePodDetail,
  type CoursePodSummary,
  type PodStatus
} from '../../lib/apiClient';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import {
  buildCreatePodPayload,
  buildUpdatePodPayload,
  canJoinPod,
  canLeavePod,
  canRemoveMember,
  filterPodsForUi,
  getDisplayInitials,
  getJoinPolicyLabel,
  type EditPodFormState
} from './podsController';

const MAX_MEMBER_OPTIONS = [2, 3, 4, 5] as const;

export function PodsPartnersPage() {
  const {
    profile,
    partners,
    refreshPods: refreshSessionPods,
    togglePartnerRequest,
    completeMatchingOnboarding,
    showToast
  } = useSession();

  const enrolledCourses = profile.enrolledCourses;
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<'mine' | 'discover'>(
    searchParams.get('tab') === 'discover' ? 'discover' : 'mine'
  );

  const handleSwitchTab = useCallback(
    (nextTab: 'mine' | 'discover') => {
      setTab(nextTab);
      setSearchParams(nextTab === 'discover' ? { tab: 'discover' } : {}, { replace: true });
    },
    [setSearchParams]
  );
  const [courseFilter, setCourseFilter] = useState('');
  const [myPodStatusFilter, setMyPodStatusFilter] = useState<'active' | 'inactive' | 'all'>('active');
  const [search, setSearch] = useState('');

  // Live Course Pods data from NestJS API
  const [myPods, setMyPods] = useState<CoursePodSummary[]>([]);
  const [discoverPods, setDiscoverPods] = useState<CoursePodSummary[]>([]);
  const [podsLoaded, setPodsLoaded] = useState(false);
  const [podsLoading, setPodsLoading] = useState<boolean>(isApiConfigured);
  const [podsError, setPodsError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Create Pod modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [createCourseId, setCreateCourseId] = useState('');
  const [createName, setCreateName] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createSlot, setCreateSlot] = useState('');
  const [createMaxMembers, setCreateMaxMembers] = useState<number>(5);
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Pod Details & creator management modal state
  const [activePodId, setActivePodId] = useState<string | null>(null);
  const [podDetail, setPodDetail] = useState<CoursePodDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailActionBusy, setDetailActionBusy] = useState<string | null>(null);

  // Edit pod form inside details modal (creator only)
  const [editingPod, setEditingPod] = useState(false);
  const [editForm, setEditForm] = useState<EditPodFormState>({
    name: '',
    description: '',
    checkInSlot: '',
    maxMembers: 5,
    status: 'active'
  });
  const [editError, setEditError] = useState<string | null>(null);

  // Per-card quick action busy state (join/leave) and leave confirmation dialog
  const [busyPodId, setBusyPodId] = useState<string | null>(null);
  const [leaveCandidate, setLeaveCandidate] = useState<LeavePodTarget | null>(null);
  const [leaveError, setLeaveError] = useState<string | null>(null);

  // Keep default createCourseId synced to first enrolled course when available
  useEffect(() => {
    if (!createCourseId && enrolledCourses[0]) {
      setCreateCourseId(enrolledCourses[0].courseOfferingId);
    } else if (
      createCourseId &&
      enrolledCourses.length > 0 &&
      !enrolledCourses.some((c) => c.courseOfferingId === createCourseId)
    ) {
      setCreateCourseId(enrolledCourses[0]!.courseOfferingId);
    }
  }, [createCourseId, enrolledCourses]);

  // Load both My Pods and Discover Pods from live NestJS API
  useEffect(() => {
    if (!isApiConfigured) {
      setPodsLoading(false);
      setPodsError('Course Pods are temporarily unavailable right now.');
      return;
    }

    const controller = new AbortController();
    setPodsLoading(true);
    setPodsError(null);

    Promise.all([
      apiClient.fetchPods({ scope: 'mine', signal: controller.signal }),
      apiClient.fetchPods({ scope: 'discover', signal: controller.signal })
    ])
      .then(([mine, discover]) => {
        if (controller.signal.aborted) return;
        setMyPods(mine);
        setDiscoverPods(discover);
        setPodsLoaded(true);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setPodsError(formatApiErrorForUi(err).error);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setPodsLoading(false);
        }
      });

    return () => controller.abort();
  }, [reloadTick, profile.enrolledCourses.length]);

  const refreshPods = useCallback(() => {
    setReloadTick((t) => t + 1);
    void refreshSessionPods();
  }, [refreshSessionPods]);

  // Load Pod Details when a pod is opened
  useEffect(() => {
    if (!activePodId || !isApiConfigured) {
      setPodDetail(null);
      setDetailError(null);
      setEditingPod(false);
      return;
    }

    const controller = new AbortController();
    setDetailLoading(true);
    setDetailError(null);
    setEditingPod(false);

    apiClient
      .fetchPodDetail(activePodId, controller.signal)
      .then((detail) => {
        if (controller.signal.aborted) return;
        setPodDetail(detail);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setPodDetail(null);
        setDetailError(formatApiErrorForUi(err).error);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setDetailLoading(false);
        }
      });

    return () => controller.abort();
  }, [activePodId]);

  const archivedMyPodsCount = useMemo(
    () => myPods.filter((p) => p.status === 'inactive').length,
    [myPods]
  );

  const filteredMyPods = useMemo(() => {
    const byCourse = filterPodsForUi(myPods, { courseOfferingId: courseFilter });
    if (myPodStatusFilter === 'all') return byCourse;
    return byCourse.filter((pod) => pod.status === myPodStatusFilter);
  }, [myPods, courseFilter, myPodStatusFilter]);

  const filteredDiscoverPods = useMemo(
    () => filterPodsForUi(discoverPods, { courseOfferingId: courseFilter, search }),
    [discoverPods, courseFilter, search]
  );

  const openCreateModal = () => {
    setCreateError(null);
    if (!createCourseId && enrolledCourses[0]) {
      setCreateCourseId(enrolledCourses[0].courseOfferingId);
    }
    setCreateOpen(true);
  };

  const handleCreatePod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createSubmitting) return;

    const built = buildCreatePodPayload({
      courseOfferingId: createCourseId,
      name: createName,
      description: createDescription,
      checkInSlot: createSlot,
      maxMembers: createMaxMembers
    });

    if (!built.ok) {
      setCreateError(built.error);
      return;
    }

    setCreateSubmitting(true);
    setCreateError(null);
    try {
      const created = await apiClient.createPod(built.payload);
      setCreateName('');
      setCreateDescription('');
      setCreateSlot('');
      setCreateMaxMembers(5);
      setCreateOpen(false);
      setTab('mine');
      setPodDetail(created);
      setActivePodId(created.id);
      refreshPods();
      showToast(`Created ${created.name} (1/${created.maxMembers} members)`);
    } catch (err) {
      setCreateError(formatApiErrorForUi(err).error);
    } finally {
      setCreateSubmitting(false);
    }
  };

  const handleJoinPod = async (podId: string) => {
    if (busyPodId || detailActionBusy) return;
    setBusyPodId(podId);
    setDetailActionBusy('join');
    setDetailError(null);
    setPodsError(null);
    try {
      const joined = await apiClient.joinPod(podId);
      if (activePodId === podId) {
        setPodDetail(joined);
      }
      // Keep the student on their current view (Discover Pods stays on Discover)
      // and update both Discover and My Pods cleanly without losing existing memberships.
      setDiscoverPods((prev) =>
        prev.map((pod) =>
          pod.id === podId
            ? {
                ...pod,
                memberCount: joined.memberCount,
                isFull: joined.isFull,
                isMember: true,
                myRole: joined.myRole
              }
            : pod
        )
      );
      setMyPods((prev) => [joined, ...prev.filter((pod) => pod.id !== joined.id)]);
      void refreshSessionPods();
      showToast(`Joined ${joined.name}`);
    } catch (err) {
      const msg = formatApiErrorForUi(err).error;
      if (activePodId === podId) {
        setDetailError(msg);
      } else {
        setPodsError(msg);
      }
      showToast(msg);
    } finally {
      setBusyPodId(null);
      setDetailActionBusy(null);
    }
  };

  const handleRequestLeavePod = (pod: CoursePodSummary) => {
    if (busyPodId || detailActionBusy) return;
    setLeaveError(null);
    setLeaveCandidate({
      id: pod.id,
      name: pod.name,
      courseCode: pod.course.courseCode
    });
  };

  const handleCancelLeavePod = () => {
    if (busyPodId || detailActionBusy === 'leave') return;
    setLeaveCandidate(null);
    setLeaveError(null);
  };

  const handleConfirmLeavePod = async (pod: LeavePodTarget) => {
    if (busyPodId || detailActionBusy) return;
    setBusyPodId(pod.id);
    setDetailActionBusy('leave');
    setLeaveError(null);
    setDetailError(null);
    try {
      await apiClient.leavePod(pod.id);
      if (activePodId === pod.id) {
        setActivePodId(null);
        setPodDetail(null);
      }
      setMyPods((prev) => prev.filter((item) => item.id !== pod.id));
      setDiscoverPods((prev) =>
        prev.map((item) =>
          item.id === pod.id
            ? {
                ...item,
                isMember: false,
                myRole: null,
                memberCount: Math.max(1, item.memberCount - 1),
                isFull: false
              }
            : item
        )
      );
      setLeaveCandidate(null);
      refreshPods();
      showToast(`Left ${pod.name}`);
    } catch (err) {
      const msg = formatApiErrorForUi(err).error;
      setLeaveError(msg);
      showToast(msg);
    } finally {
      setBusyPodId(null);
      setDetailActionBusy(null);
    }
  };

  const startEditingPod = (detail: CoursePodDetail) => {
    setEditForm({
      name: detail.name,
      description: detail.description ?? '',
      checkInSlot: detail.checkInSlot,
      maxMembers: detail.maxMembers,
      status: detail.status
    });
    setEditError(null);
    setEditingPod(true);
  };

  const handleSavePodEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!podDetail || detailActionBusy) return;

    const built = buildUpdatePodPayload(podDetail, editForm);
    if (!built.ok) {
      setEditError(built.error);
      return;
    }

    setDetailActionBusy('edit');
    setEditError(null);
    try {
      const updated = await apiClient.updatePod(podDetail.id, built.payload);
      setPodDetail(updated);
      setEditingPod(false);
      refreshPods();
      showToast('Course Pod updated');
    } catch (err) {
      setEditError(formatApiErrorForUi(err).error);
    } finally {
      setDetailActionBusy(null);
    }
  };

  const handleRemoveMember = async (podId: string, memberUserId: string, memberName: string) => {
    if (detailActionBusy) return;
    setDetailActionBusy(`remove-${memberUserId}`);
    setDetailError(null);
    try {
      const updated = await apiClient.removePodMember(podId, memberUserId);
      setPodDetail(updated);
      refreshPods();
      showToast(`Removed ${memberName} from ${updated.name}`);
    } catch (err) {
      const msg = formatApiErrorForUi(err).error;
      setDetailError(msg);
      showToast(msg);
    } finally {
      setDetailActionBusy(null);
    }
  };

  return (
    <div className="space-y-12">
      {/* Course Pods (My Pods | Discover Pods + Create Pod) */}
      <section className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl font-semibold text-ink">Course Pods</h1>
            <p className="text-sm text-slateWarm mt-1">
              Small five-person study pods tied to your enrolled courses. Join an open pod or start your own.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex bg-oat p-1 rounded-full text-xs" role="tablist" aria-label="Course Pods view">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'mine'}
                onClick={() => handleSwitchTab('mine')}
                className={`px-4 py-1.5 rounded-full font-semibold cursor-pointer ${
                  tab === 'mine' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
                }`}
              >
                My Pods{podsLoaded ? ` (${myPods.length})` : ''}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'discover'}
                onClick={() => handleSwitchTab('discover')}
                className={`px-4 py-1.5 rounded-full font-semibold cursor-pointer ${
                  tab === 'discover' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
                }`}
              >
                Discover Pods{podsLoaded ? ` (${discoverPods.length})` : ''}
              </button>
            </div>
            <button
              type="button"
              onClick={openCreateModal}
              disabled={enrolledCourses.length === 0}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold cursor-pointer"
            >
              <Plus size={14} aria-hidden="true" />
              <span>Create Pod</span>
            </button>
          </div>
        </div>

        {podsError ? (
          <div
            role="alert"
            className="p-4 rounded-2xl bg-wineSoft/70 border border-wine/30 flex items-center justify-between gap-3"
          >
            <p className="text-xs text-ink font-medium">{podsError}</p>
            <button
              type="button"
              onClick={refreshPods}
              className="px-3.5 py-1.5 rounded-full bg-wine text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : null}

        {enrolledCourses.length === 0 ? (
          <div className="card-float p-8 text-center space-y-3">
            <h2 className="font-serif text-xl font-semibold text-ink">
              Enroll in courses to browse or create Course Pods
            </h2>
            <p className="text-xs text-slateWarm max-w-md mx-auto">
              Course Pods are scoped strictly to the courses you are enrolled in this semester. Add your courses in onboarding first.
            </p>
            <div className="pt-1">
              <Link
                to="/onboarding"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
              >
                <span>Select Your Courses</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : podsLoading && !podsLoaded ? (
          <PodsGridSkeleton count={4} />
        ) : tab === 'mine' ? (
          <div className="space-y-5">
            {myPods.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  {enrolledCourses.length > 1 ? (
                    <div className="flex items-center gap-2">
                      <label htmlFor="my-pods-course-filter" className="text-xs font-semibold text-slateWarm">
                        Course:
                      </label>
                      <select
                        id="my-pods-course-filter"
                        value={courseFilter}
                        onChange={(e) => setCourseFilter(e.target.value)}
                        className="px-3.5 py-2 rounded-full bg-white border border-divider text-xs text-ink"
                      >
                        <option value="">All enrolled courses</option>
                        {enrolledCourses.map((c) => (
                          <option key={c.courseOfferingId} value={c.courseOfferingId}>
                            {c.courseCode} · {c.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                  {archivedMyPodsCount > 0 ? (
                    <div
                      className="inline-flex items-center gap-1 p-1 rounded-full bg-oat text-[11px] font-semibold"
                      role="group"
                      aria-label="Filter My Pods by status"
                    >
                      {(
                        [
                          { key: 'active', label: 'Active' },
                          { key: 'inactive', label: `Archived (${archivedMyPodsCount})` },
                          { key: 'all', label: 'All' }
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setMyPodStatusFilter(opt.key)}
                          className={`px-3 py-1 rounded-full transition-colors cursor-pointer ${
                            myPodStatusFilter === opt.key
                              ? 'bg-wine text-white'
                              : 'text-slateWarm hover:text-ink'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
                <span className="text-xs text-slateWarm">Max 1 active pod per course each semester</span>
              </div>
            ) : null}

            {filteredMyPods.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {filteredMyPods.map((pod) => (
                  <div key={pod.id} className="card-float p-6 flex flex-col justify-between space-y-4">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-wine">
                            {pod.course.courseCode}
                          </span>
                          {pod.status === 'inactive' ? (
                            <span className="px-2 py-0.5 rounded-full bg-oat text-stoneWarm text-[10px] font-semibold">
                              Archived
                            </span>
                          ) : null}
                          {pod.isCreator ? (
                            <span className="px-2 py-0.5 rounded-full bg-oat text-ink text-[10px] font-semibold">
                              Leader
                            </span>
                          ) : null}
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-xs font-semibold">
                          {pod.memberCount}/{pod.maxMembers} members
                        </span>
                      </div>
                      <h3 className="text-lg font-bold text-ink">{pod.name}</h3>
                      <p className="text-xs text-slateWarm mt-1">
                        {pod.description || pod.course.title}
                      </p>
                      <p className="text-xs text-stoneWarm mt-2">
                        Check-in: {pod.checkInSlot} · Created by {pod.creator.fullName}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-divider/60">
                      <span className="text-[11px] text-stoneWarm">
                        {getJoinPolicyLabel(pod.joinPolicy)}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {canLeavePod(pod) ? (
                          <button
                            type="button"
                            disabled={busyPodId === pod.id}
                            onClick={() => handleRequestLeavePod(pod)}
                            className="px-3.5 py-2 rounded-full bg-oat hover:bg-divider/60 text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {busyPodId === pod.id ? 'Leaving...' : 'Leave'}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => setActivePodId(pod.id)}
                          className="px-3.5 py-2 rounded-full bg-oat hover:bg-divider/60 text-ink text-xs font-semibold cursor-pointer"
                        >
                          {pod.isCreator ? 'Quick Edit' : 'Details'}
                        </button>
                        <Link
                          to={`/app/pods/${pod.id}?tab=messages`}
                          state={{ fromTab: 'mine' }}
                          className="px-3.5 py-2 rounded-full bg-oat hover:bg-divider/60 text-ink text-xs font-semibold"
                        >
                          Open Chat
                        </Link>
                        <Link
                          to={`/app/pods/${pod.id}`}
                          state={{ fromTab: 'mine' }}
                          className="inline-flex items-center gap-1 px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
                        >
                          <span>Open Pod</span>
                          <ArrowUpRight size={13} aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="card-float p-8 text-center space-y-3">
                <h3 className="font-serif text-xl font-semibold text-ink">
                  You are not in any Course Pod yet
                </h3>
                <p className="text-xs text-slateWarm max-w-md mx-auto">
                  Pods are never auto-assigned. Start a fresh 5-person pod for one of your enrolled courses or discover open pods from classmates.
                </p>
                <div className="flex justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus size={14} aria-hidden="true" />
                    <span>Create Your First Pod</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchTab('discover')}
                    className="px-5 py-2.5 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
                  >
                    Discover Pods
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                <input
                  id="discover-pods-search"
                  name="podSearch"
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search open pods"
                  placeholder="Search open pods by course code or topic..."
                  className="w-full sm:w-80 px-4 py-2.5 rounded-full bg-white border border-divider text-sm focus:outline-none focus:border-wine"
                />
                {enrolledCourses.length > 1 ? (
                  <select
                    id="discover-pods-course-filter"
                    name="podCourseFilter"
                    aria-label="Filter pods by enrolled course"
                    value={courseFilter}
                    onChange={(e) => setCourseFilter(e.target.value)}
                    className="px-3.5 py-2.5 rounded-full bg-white border border-divider text-xs text-ink"
                  >
                    <option value="">All enrolled courses</option>
                    {enrolledCourses.map((c) => (
                      <option key={c.courseOfferingId} value={c.courseOfferingId}>
                        {c.courseCode}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>
              <span className="text-xs text-slateWarm">Max 1 active pod per course each semester</span>
            </div>

            {filteredDiscoverPods.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {filteredDiscoverPods.map((pod) => (
                  <div key={pod.id} className="card-float p-6 flex flex-col justify-between space-y-4">
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-mono text-xs font-bold text-wine">
                          {pod.course.courseCode}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            pod.isFull ? 'bg-oat text-stoneWarm' : 'bg-wineSoft text-wineSoftInk'
                          }`}
                        >
                          {pod.isFull
                            ? `Full (${pod.memberCount}/${pod.maxMembers})`
                            : `${pod.memberCount}/${pod.maxMembers} members`}
                        </span>
                      </div>
                      <h3 className="text-lg font-bold text-ink">{pod.name}</h3>
                      <p className="text-xs text-slateWarm mt-1">
                        {pod.description || pod.course.title}
                      </p>
                      <p className="text-xs text-stoneWarm mt-2">
                        Check-in: {pod.checkInSlot} · Created by {pod.creator.fullName} ·{' '}
                        {getJoinPolicyLabel(pod.joinPolicy)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-divider/60">
                      <button
                        type="button"
                        onClick={() => setActivePodId(pod.id)}
                        className="px-3.5 py-2 rounded-full bg-oat hover:bg-divider/60 text-ink text-xs font-semibold cursor-pointer"
                      >
                        View Details
                      </button>
                      {pod.isMember ? (
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-wineSoft text-wineSoftInk text-[11px] font-semibold">
                            <CheckCircle2 size={12} aria-hidden="true" />
                            <span>Joined</span>
                          </span>
                          <Link
                            to={`/app/pods/${pod.id}`}
                            state={{ fromTab: 'discover' }}
                            className="inline-flex items-center gap-1 px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
                          >
                            <span>Open Pod</span>
                            <ArrowUpRight size={13} aria-hidden="true" />
                          </Link>
                        </div>
                      ) : pod.isFull ? (
                        <button
                          type="button"
                          disabled
                          className="px-4 py-2 rounded-full bg-oat text-stoneWarm text-xs font-semibold cursor-not-allowed"
                        >
                          Pod Full
                        </button>
                      ) : canJoinPod(pod) ? (
                        <button
                          type="button"
                          disabled={busyPodId === pod.id}
                          onClick={() => void handleJoinPod(pod.id)}
                          className="px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {busyPodId === pod.id ? 'Joining...' : 'Join Pod'}
                        </button>
                      ) : (
                        <span className="px-3 py-1.5 rounded-full bg-oat text-stoneWarm text-xs font-semibold">
                          Direct Join Unavailable
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="card-float p-8 text-center space-y-3">
                <p className="font-serif text-xl font-semibold text-ink">
                  No open pods found for your enrolled courses yet
                </p>
                <p className="text-xs text-slateWarm max-w-md mx-auto">
                  As classmates create open pods for your enrolled courses, they appear here automatically. You can launch a pod right now.
                </p>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>Create the First Pod</span>
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 1-to-1 Study Partners */}
      <section className="space-y-5">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-ink">1-to-1 Study Partners</h2>
          <p className="text-sm text-slateWarm mt-1">
            Contact details stay private until accepted. Accepted partners appear in your Messages inbox.
          </p>
        </div>

        {partners.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {partners.map((p) => (
              <div key={p.id} className="card-float p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-wineSoft text-wineSoftInk flex items-center justify-center text-xs font-bold">
                        {p.initials}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-ink">{p.name}</p>
                        <p className="text-xs text-slateWarm">{p.levelLabel}</p>
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-oat text-ink text-[11px] font-semibold">
                      {p.tier}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-wine mb-1">{p.sharedCourses}</p>
                  <p className="text-xs text-slateWarm">{p.whyMatch}</p>
                </div>

                {p.accepted && p.dmThreadId ? (
                  <Link
                    to={`/app/messages?thread=${p.dmThreadId}`}
                    className="mt-5 w-full py-2.5 rounded-full bg-wineSoft hover:bg-wineMuted/40 text-wineSoftInk text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <span>Message {p.name.split(' ')[0]}</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => togglePartnerRequest(p.id)}
                    className={`mt-5 w-full py-2.5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      p.requested ? 'bg-wineSoft text-wineSoftInk' : 'bg-wine hover:bg-wineHover text-white'
                    }`}
                  >
                    {p.requested ? (
                      <>
                        <Check size={13} aria-hidden="true" />
                        <span>Request Sent</span>
                      </>
                    ) : (
                      <span>Send 1-to-1 Request</span>
                    )}
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="card-float p-8 text-center space-y-3">
            <h3 className="font-serif text-xl font-semibold text-ink">
              {profile.matchingOptIn ? 'Waiting for classmates in your programme' : 'Partner matching is currently off'}
            </h3>
            <p className="text-xs text-slateWarm max-w-md mx-auto">
              {profile.matchingOptIn
                ? 'Private 1-to-1 suggestions unlock automatically once at least 4 verified classmates in your programme opt in.'
                : 'Opt in to match privately with classmates who share your courses, schedule, and consistency.'}
            </p>
            {!profile.matchingOptIn ? (
              <button
                type="button"
                onClick={completeMatchingOnboarding}
                className="px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
              >
                Opt into 1-to-1 Matching
              </button>
            ) : null}
          </div>
        )}
      </section>

      {/* Create Pod Modal */}
      {createOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-pod-title"
          className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4"
        >
          <div className="card-float max-w-md w-full p-6 sm:p-8 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div>
                <h3 id="create-pod-title" className="font-serif text-xl font-semibold text-ink">
                  Create a Course Pod
                </h3>
                <p className="text-xs text-slateWarm mt-0.5">
                  Starts with you as pod leader (max 5 members).
                </p>
              </div>
              <button
                type="button"
                aria-label="Close create pod dialog"
                onClick={() => setCreateOpen(false)}
                className="text-stoneWarm hover:text-ink cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {createError ? (
              <div role="alert" className="p-3 rounded-xl bg-oatSoft border border-wine/25 text-xs text-ink">
                {createError}
              </div>
            ) : null}

            <form onSubmit={(e) => void handleCreatePod(e)} className="space-y-4">
              <div>
                <label htmlFor="pod-create-course" className="block text-xs font-semibold text-ink mb-1.5">
                  Enrolled Course
                </label>
                <select
                  id="pod-create-course"
                  value={createCourseId}
                  onChange={(e) => setCreateCourseId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm"
                  required
                >
                  {enrolledCourses.map((c) => (
                    <option key={c.courseOfferingId} value={c.courseOfferingId}>
                      {c.courseCode} · {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="pod-create-name" className="block text-xs font-semibold text-ink mb-1.5">
                  Pod Name
                </label>
                <input
                  id="pod-create-name"
                  type="text"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="e.g. CSC 301 Recursion & Graphs Pod"
                  maxLength={80}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm"
                  required
                />
              </div>

              <div>
                <label htmlFor="pod-create-description" className="block text-xs font-semibold text-ink mb-1.5">
                  Description / Study Agenda (optional)
                </label>
                <textarea
                  id="pod-create-description"
                  rows={3}
                  value={createDescription}
                  onChange={(e) => setCreateDescription(e.target.value)}
                  placeholder="What topics or past questions will your pod focus on?"
                  maxLength={280}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm resize-none"
                />
              </div>

              <div>
                <label htmlFor="pod-create-slot" className="block text-xs font-semibold text-ink mb-1.5">
                  Weekly Check-in Slot
                </label>
                <input
                  id="pod-create-slot"
                  type="text"
                  value={createSlot}
                  onChange={(e) => setCreateSlot(e.target.value)}
                  placeholder="e.g. Tue & Thu · 7:00 PM"
                  maxLength={80}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm"
                  required
                />
              </div>

              <div>
                <label htmlFor="pod-create-cap" className="block text-xs font-semibold text-ink mb-1.5">
                  Max Members
                </label>
                <select
                  id="pod-create-cap"
                  value={createMaxMembers}
                  onChange={(e) => setCreateMaxMembers(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm"
                >
                  {MAX_MEMBER_OPTIONS.map((cap) => (
                    <option key={cap} value={cap}>
                      {cap} members
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-[11px] text-slateWarm">
                  New Course Pods are open to enrolled coursemates until capacity is reached.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={createSubmitting}
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSubmitting}
                  className="px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {createSubmitting ? 'Creating...' : 'Create Pod'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Pod Details & Creator Management Modal */}
      {activePodId ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pod-detail-title"
          className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4"
        >
          <div className="card-float max-w-lg w-full p-6 sm:p-8 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-xs font-bold text-wine">
                  {podDetail
                    ? `${podDetail.course.courseCode} · ${podDetail.course.title}`
                    : 'Course Pod'}
                </p>
                <h3 id="pod-detail-title" className="font-serif text-xl font-semibold text-ink mt-0.5">
                  {podDetail ? podDetail.name : 'Loading pod details...'}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close pod details"
                onClick={() => setActivePodId(null)}
                className="text-stoneWarm hover:text-ink cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {detailLoading ? (
              <PodDetailSkeleton />
            ) : detailError && !podDetail ? (
              <div role="alert" className="p-4 rounded-xl bg-oatSoft border border-wine/25 text-xs text-ink">
                {detailError}
              </div>
            ) : podDetail ? (
              <>
                {detailError ? (
                  <div role="alert" className="p-3 rounded-xl bg-oatSoft border border-wine/25 text-xs text-ink">
                    {detailError}
                  </div>
                ) : null}

                {!editingPod ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-0.5 rounded-full bg-wineSoft text-wineSoftInk font-semibold">
                        {podDetail.memberCount}/{podDetail.maxMembers} members
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-oat text-ink font-semibold">
                        {podDetail.status === 'active' ? 'Active' : 'Archived'}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-body text-slateWarm font-medium">
                        {getJoinPolicyLabel(podDetail.joinPolicy)}
                      </span>
                    </div>

                    {podDetail.joinPolicy === 'approval_required' && !podDetail.isMember ? (
                      <div className="p-3 rounded-xl bg-oat/70 text-xs text-slateWarm">
                        This pod requires approval to join. Direct joining is currently unavailable.
                      </div>
                    ) : null}

                    <div className="p-4 rounded-2xl bg-body space-y-2 text-xs">
                      <div>
                        <p className="font-semibold text-ink">Description</p>
                        <p className="text-slateWarm mt-0.5">
                          {podDetail.description || 'No study agenda added yet.'}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-x-6 gap-y-1 pt-1 text-stoneWarm">
                        <span>Check-in: {podDetail.checkInSlot}</span>
                        <span>
                          Created by {podDetail.creator.fullName} ({podDetail.creator.studyTier} Tier)
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-ink uppercase tracking-wide">
                          Members ({podDetail.members.length})
                        </h4>
                        {podDetail.isCreator ? (
                          <button
                            type="button"
                            onClick={() => startEditingPod(podDetail)}
                            className="text-xs font-semibold text-wine hover:underline cursor-pointer"
                          >
                            Edit Pod Details
                          </button>
                        ) : null}
                      </div>

                      <div className="space-y-2">
                        {podDetail.members.map((member) => (
                          <div
                            key={member.userId}
                            className="p-3 rounded-xl bg-body flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="w-8 h-8 rounded-full bg-wine text-white flex items-center justify-center text-[11px] font-bold shrink-0">
                                {getDisplayInitials(member.fullName)}
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-ink truncate">
                                  {member.fullName}
                                </p>
                                <p className="text-[11px] text-slateWarm">
                                  {member.role === 'leader' ? 'Pod Leader' : 'Member'} ·{' '}
                                  {member.studyTier} Tier
                                </p>
                              </div>
                            </div>
                            {canRemoveMember(podDetail, member) ? (
                              <button
                                type="button"
                                disabled={detailActionBusy === `remove-${member.userId}`}
                                onClick={() =>
                                  void handleRemoveMember(
                                    podDetail.id,
                                    member.userId,
                                    member.fullName
                                  )
                                }
                                className="px-3 py-1 rounded-full bg-oat hover:bg-wineSoft text-xs font-semibold text-wine cursor-pointer disabled:opacity-50"
                              >
                                {detailActionBusy === `remove-${member.userId}`
                                  ? 'Removing...'
                                  : 'Remove'}
                              </button>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-divider/60">
                      <Link
                        to={`/app/pods/${podDetail.id}`}
                        state={{ fromTab: tab }}
                        onClick={() => setActivePodId(null)}
                        className="inline-flex items-center gap-1 px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
                      >
                        <span>Open Pod Workspace</span>
                        <ArrowUpRight size={13} aria-hidden="true" />
                      </Link>
                      {canJoinPod(podDetail) ? (
                        <button
                          type="button"
                          disabled={detailActionBusy === 'join'}
                          onClick={() => void handleJoinPod(podDetail.id)}
                          className="px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {detailActionBusy === 'join' ? 'Joining...' : 'Join Pod'}
                        </button>
                      ) : null}
                      {canLeavePod(podDetail) ? (
                        <button
                          type="button"
                          disabled={detailActionBusy === 'leave'}
                          onClick={() => handleRequestLeavePod(podDetail)}
                          className="px-5 py-2 rounded-full bg-oat hover:bg-divider/60 text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {detailActionBusy === 'leave' ? 'Leaving...' : 'Leave Pod'}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setActivePodId(null)}
                        className="px-4 py-2 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleSavePodEdit(e)} className="space-y-4">
                    {editError ? (
                      <div role="alert" className="p-3 rounded-xl bg-wineSoft/80 border border-wine/30 text-xs text-ink">
                        {editError}
                      </div>
                    ) : null}

                    <div>
                      <label htmlFor="pod-edit-name" className="block text-xs font-semibold text-ink mb-1.5">
                        Pod Name
                      </label>
                      <input
                        id="pod-edit-name"
                        type="text"
                        value={editForm.name}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, name: e.target.value }))}
                        maxLength={80}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm"
                        required
                      />
                    </div>

                    <div>
                      <label htmlFor="pod-edit-description" className="block text-xs font-semibold text-ink mb-1.5">
                        Description / Study Agenda
                      </label>
                      <textarea
                        id="pod-edit-description"
                        rows={3}
                        value={editForm.description}
                        onChange={(e) =>
                          setEditForm((prev) => ({ ...prev, description: e.target.value }))
                        }
                        maxLength={280}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm resize-none"
                      />
                    </div>

                    <div>
                      <label htmlFor="pod-edit-slot" className="block text-xs font-semibold text-ink mb-1.5">
                        Weekly Check-in Slot
                      </label>
                      <input
                        id="pod-edit-slot"
                        type="text"
                        value={editForm.checkInSlot}
                        onChange={(e) =>
                          setEditForm((prev) => ({ ...prev, checkInSlot: e.target.value }))
                        }
                        maxLength={80}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm"
                        required
                      />
                    </div>

                    {podDetail.joinPolicy === 'approval_required' ? (
                      <div className="p-3 rounded-xl bg-oat/70 text-xs text-slateWarm">
                        This pod uses approval-based joining (direct join unavailable). Saving details preserves its current join policy.
                      </div>
                    ) : null}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="pod-edit-cap" className="block text-xs font-semibold text-ink mb-1.5">
                          Max Members
                        </label>
                        <select
                          id="pod-edit-cap"
                          value={editForm.maxMembers}
                          onChange={(e) =>
                            setEditForm((prev) => ({
                              ...prev,
                              maxMembers: Number(e.target.value)
                            }))
                          }
                          className="w-full px-3 py-2 rounded-xl bg-body border border-divider text-sm"
                        >
                          {MAX_MEMBER_OPTIONS.map((cap) => (
                            <option
                              key={cap}
                              value={cap}
                              disabled={cap < podDetail.memberCount}
                            >
                              {cap} members
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label htmlFor="pod-edit-status" className="block text-xs font-semibold text-ink mb-1.5">
                          Status
                        </label>
                        <select
                          id="pod-edit-status"
                          value={editForm.status}
                          onChange={(e) =>
                            setEditForm((prev) => ({
                              ...prev,
                              status: e.target.value as PodStatus
                            }))
                          }
                          className="w-full px-3 py-2 rounded-xl bg-body border border-divider text-sm"
                        >
                          <option value="active">Active</option>
                          <option value="inactive">Archived</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        disabled={detailActionBusy === 'edit'}
                        onClick={() => setEditingPod(false)}
                        className="px-4 py-2 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={detailActionBusy === 'edit'}
                        className="px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {detailActionBusy === 'edit' ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                  </form>
                )}
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      <LeavePodConfirmDialog
        pod={leaveCandidate}
        submitting={detailActionBusy === 'leave'}
        error={leaveError}
        onCancel={handleCancelLeavePod}
        onConfirm={(target) => void handleConfirmLeavePod(target)}
      />
    </div>
  );
}

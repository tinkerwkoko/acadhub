import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowUpRight, MessageSquare, RefreshCw, UserRound, Users } from 'lucide-react';
import { PodMessagesSkeleton } from '../../components/Skeletons';
import { useSession } from '../../context/SessionContext';
import {
  apiClient,
  isApiConfigured,
  type CoursePodSummary,
  type PartnerDmThreadSummary,
  type PartnerLatestMessagePreview,
  type PodLatestMessagePreview
} from '../../lib/apiClient';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import { PartnerConversationPanel } from '../matching/PartnerConversationPanel';
import { formatAcademicLine, sortPartnerThreadsForInbox } from '../matching/matchingController';
import { PodConversationPanel } from '../pods/PodConversationPanel';
import { formatInboxTimestamp, sortPodsForInbox } from '../pods/podMessagingController';

type InboxFilter = 'pods' | 'partner';

const POD_SEEN_STORAGE_KEY_PREFIX = 'acadhub_pod_seen_msg:';
const PARTNER_SEEN_STORAGE_KEY_PREFIX = 'acadhub_partner_seen_msg:';

function readSeenMap(prefix: string, userId: string | undefined): Record<string, string> {
  if (!userId || typeof sessionStorage === 'undefined') return {};
  try {
    const raw = sessionStorage.getItem(`${prefix}${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, string>;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function writeSeenMap(
  prefix: string,
  userId: string | undefined,
  map: Record<string, string>
): void {
  if (!userId || typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(`${prefix}${userId}`, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Unified student Messages inbox with strict separation between:
 * - Course Pod Group Conversations (`GET /api/v1/pods?scope=mine`)
 * - 1-to-1 Study Partner Direct Messages (`GET /api/v1/matching/threads`)
 */
export function MessagesPage() {
  const {
    isAuthenticated,
    authLoading,
    profile,
    livePods,
    refreshPods: refreshSessionPods,
    showToast
  } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();

  const requestedPodId = searchParams.get('pod');
  const requestedThreadId = searchParams.get('thread');
  const requestedTab = searchParams.get('tab');

  const [filter, setFilter] = useState<InboxFilter>(() =>
    requestedTab === 'partner' || Boolean(requestedThreadId) ? 'partner' : 'pods'
  );

  // Sync tab when navigating with explicit ?tab=partner or ?thread=... or ?pod=...
  useEffect(() => {
    if (requestedTab === 'partner' || requestedThreadId) {
      setFilter('partner');
    } else if (requestedTab === 'pods' || requestedPodId) {
      setFilter('pods');
    }
  }, [requestedTab, requestedThreadId, requestedPodId]);

  // --- Course Pods inbox state ---
  const [pods, setPods] = useState<CoursePodSummary[]>(livePods);
  const [loadingPods, setLoadingPods] = useState<boolean>(livePods.length === 0 && isApiConfigured);
  const [podsError, setPodsError] = useState<string | null>(null);
  const [podReloadTick, setPodReloadTick] = useState(0);
  const [seenMessageByPod, setSeenMessageByPod] = useState<Record<string, string>>(() =>
    readSeenMap(POD_SEEN_STORAGE_KEY_PREFIX, profile.id)
  );

  // --- 1-to-1 Partner DMs inbox state ---
  const [partnerThreads, setPartnerThreads] = useState<PartnerDmThreadSummary[]>([]);
  const [loadingPartnerThreads, setLoadingPartnerThreads] = useState<boolean>(isApiConfigured);
  const [partnerThreadsError, setPartnerThreadsError] = useState<string | null>(null);
  const [partnerReloadTick, setPartnerReloadTick] = useState(0);
  const [seenMessageByPartnerThread, setSeenMessageByPartnerThread] = useState<
    Record<string, string>
  >(() => readSeenMap(PARTNER_SEEN_STORAGE_KEY_PREFIX, profile.id));

  // Reload seen maps when account changes
  useEffect(() => {
    setSeenMessageByPod(readSeenMap(POD_SEEN_STORAGE_KEY_PREFIX, profile.id));
    setSeenMessageByPartnerThread(readSeenMap(PARTNER_SEEN_STORAGE_KEY_PREFIX, profile.id));
  }, [profile.id]);

  // Fetch authoritative My Pods list (with latestMessage previews)
  useEffect(() => {
    if (authLoading || !isAuthenticated || !profile.id) {
      setPods([]);
      setLoadingPods(false);
      return;
    }
    if (!isApiConfigured) {
      setLoadingPods(false);
      setPodsError('Messaging service is currently unavailable.');
      return;
    }

    const controller = new AbortController();
    setLoadingPods(true);
    setPodsError(null);

    apiClient
      .fetchPods({ scope: 'mine', signal: controller.signal })
      .then((items) => {
        if (controller.signal.aborted) return;
        setPods(items);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setPodsError(formatApiErrorForUi(err).error);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingPods(false);
        }
      });

    return () => controller.abort();
  }, [authLoading, isAuthenticated, profile.id, podReloadTick]);

  // Fetch authoritative 1-to-1 Partner DM threads
  useEffect(() => {
    if (authLoading || !isAuthenticated || !profile.id) {
      setPartnerThreads([]);
      setLoadingPartnerThreads(false);
      return;
    }
    if (!isApiConfigured) {
      setLoadingPartnerThreads(false);
      setPartnerThreadsError('Messaging service is currently unavailable.');
      return;
    }

    const controller = new AbortController();
    setLoadingPartnerThreads(true);
    setPartnerThreadsError(null);

    apiClient
      .fetchPartnerThreads(controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        setPartnerThreads(items);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setPartnerThreadsError(formatApiErrorForUi(err).error);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingPartnerThreads(false);
        }
      });

    return () => controller.abort();
  }, [authLoading, isAuthenticated, profile.id, partnerReloadTick]);

  // Absorb newly added pods from SessionContext if local list is empty
  useEffect(() => {
    if (pods.length === 0 && livePods.length > 0 && !loadingPods && !podsError) {
      setPods(livePods);
    }
  }, [livePods, pods.length, loadingPods, podsError]);

  const sortedPods = useMemo(() => sortPodsForInbox(pods), [pods]);
  const sortedPartnerThreads = useMemo(
    () => sortPartnerThreadsForInbox(partnerThreads),
    [partnerThreads]
  );

  const activePod = useMemo(() => {
    if (requestedPodId) {
      const exact = sortedPods.find((p) => p.id === requestedPodId);
      if (exact) return exact;
    }
    return sortedPods[0] ?? null;
  }, [requestedPodId, sortedPods]);

  const activePartnerThread = useMemo(() => {
    if (requestedThreadId) {
      const exact = sortedPartnerThreads.find((t) => t.threadId === requestedThreadId);
      if (exact) return exact;
    }
    return sortedPartnerThreads[0] ?? null;
  }, [requestedThreadId, sortedPartnerThreads]);

  // Mark active pod's latest message as seen when viewing Pod Chats
  useEffect(() => {
    if (filter !== 'pods' || !activePod?.id || !activePod.latestMessage?.id) return;
    const msgId = activePod.latestMessage.id;
    setSeenMessageByPod((prev) => {
      if (prev[activePod.id] === msgId) return prev;
      const next = { ...prev, [activePod.id]: msgId };
      writeSeenMap(POD_SEEN_STORAGE_KEY_PREFIX, profile.id, next);
      return next;
    });
  }, [filter, activePod?.id, activePod?.latestMessage?.id, profile.id]);

  // Mark active partner thread's latest message as seen when viewing 1-to-1 DMs
  useEffect(() => {
    if (
      filter !== 'partner' ||
      !activePartnerThread?.threadId ||
      !activePartnerThread.latestMessage?.id
    ) {
      return;
    }
    const msgId = activePartnerThread.latestMessage.id;
    setSeenMessageByPartnerThread((prev) => {
      if (prev[activePartnerThread.threadId] === msgId) return prev;
      const next = { ...prev, [activePartnerThread.threadId]: msgId };
      writeSeenMap(PARTNER_SEEN_STORAGE_KEY_PREFIX, profile.id, next);
      return next;
    });
  }, [
    filter,
    activePartnerThread?.threadId,
    activePartnerThread?.latestMessage?.id,
    profile.id
  ]);

  const podUnreadCount = useMemo(
    () =>
      sortedPods.filter(
        (pod) =>
          Boolean(pod.latestMessage) &&
          !pod.latestMessage!.isMine &&
          seenMessageByPod[pod.id] !== pod.latestMessage!.id
      ).length,
    [sortedPods, seenMessageByPod]
  );

  const partnerUnreadCount = useMemo(
    () =>
      sortedPartnerThreads.filter(
        (t) =>
          Boolean(t.latestMessage) &&
          !t.latestMessage!.isMine &&
          seenMessageByPartnerThread[t.threadId] !== t.latestMessage!.id
      ).length,
    [sortedPartnerThreads, seenMessageByPartnerThread]
  );

  const switchFilter = useCallback(
    (next: InboxFilter) => {
      setFilter(next);
      if (next === 'partner') {
        const nextThread = activePartnerThread?.threadId;
        setSearchParams(nextThread ? { tab: 'partner', thread: nextThread } : { tab: 'partner' }, {
          replace: true
        });
      } else {
        const nextPod = activePod?.id;
        setSearchParams(nextPod ? { pod: nextPod } : {}, { replace: true });
      }
    },
    [activePartnerThread?.threadId, activePod?.id, setSearchParams]
  );

  const selectPod = useCallback(
    (podId: string) => {
      setFilter('pods');
      setSearchParams({ pod: podId });
    },
    [setSearchParams]
  );

  const selectPartnerThread = useCallback(
    (threadId: string) => {
      setFilter('partner');
      setSearchParams({ tab: 'partner', thread: threadId });
    },
    [setSearchParams]
  );

  const handleMembershipRevoked = useCallback(() => {
    setPodReloadTick((v) => v + 1);
    void refreshSessionPods();
  }, [refreshSessionPods]);

  const handlePartnerAccessRevoked = useCallback(() => {
    setPartnerReloadTick((v) => v + 1);
  }, []);

  const handleLatestPodMessageChange = useCallback(
    (podId: string, latest: PodLatestMessagePreview | null) => {
      setPods((prev) =>
        prev.map((pod) =>
          pod.id === podId
            ? {
                ...pod,
                latestMessage: latest,
                lastActivityAt: latest?.createdAt ?? pod.lastActivityAt
              }
            : pod
        )
      );
      if (latest?.id) {
        setSeenMessageByPod((prev) => {
          if (prev[podId] === latest.id) return prev;
          const next = { ...prev, [podId]: latest.id };
          writeSeenMap(POD_SEEN_STORAGE_KEY_PREFIX, profile.id, next);
          return next;
        });
      }
    },
    [profile.id]
  );

  const handleLatestPartnerMessageChange = useCallback(
    (threadId: string, latest: PartnerLatestMessagePreview | null) => {
      setPartnerThreads((prev) =>
        prev.map((t) =>
          t.threadId === threadId
            ? {
                ...t,
                latestMessage: latest,
                lastActivityAt: latest?.createdAt ?? t.lastActivityAt
              }
            : t
        )
      );
      if (latest?.id) {
        setSeenMessageByPartnerThread((prev) => {
          if (prev[threadId] === latest.id) return prev;
          const next = { ...prev, [threadId]: latest.id };
          writeSeenMap(PARTNER_SEEN_STORAGE_KEY_PREFIX, profile.id, next);
          return next;
        });
      }
    },
    [profile.id]
  );

  const handleRefreshActiveInbox = () => {
    if (filter === 'pods') {
      setPodReloadTick((v) => v + 1);
      void refreshSessionPods();
    } else {
      setPartnerReloadTick((v) => v + 1);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink tracking-tight">
            Messages
          </h1>
          <p className="text-xs sm:text-sm text-slateWarm mt-0.5">
            {filter === 'pods'
              ? 'Your Course Pod group chats, private to current pod members.'
              : 'Private 1-to-1 conversations with accepted study partners.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-oat text-xs font-semibold">
            <button
              type="button"
              onClick={() => switchFilter('pods')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full transition-colors cursor-pointer ${
                filter === 'pods' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
              }`}
            >
              <Users size={13} aria-hidden="true" />
              <span>Pod Chats ({sortedPods.length})</span>
              {podUnreadCount > 0 && filter !== 'pods' ? (
                <span
                  aria-label={`${podUnreadCount} unread pod chats`}
                  className="w-2 h-2 rounded-full bg-wine shrink-0"
                />
              ) : null}
            </button>
            <button
              type="button"
              onClick={() => switchFilter('partner')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full transition-colors cursor-pointer ${
                filter === 'partner' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
              }`}
            >
              <UserRound size={13} aria-hidden="true" />
              <span>1-to-1 DMs ({sortedPartnerThreads.length})</span>
              {partnerUnreadCount > 0 && filter !== 'partner' ? (
                <span
                  aria-label={`${partnerUnreadCount} unread 1-to-1 chats`}
                  className="w-2 h-2 rounded-full bg-wine shrink-0"
                />
              ) : null}
            </button>
          </div>

          <button
            type="button"
            disabled={filter === 'pods' ? loadingPods : loadingPartnerThreads}
            onClick={handleRefreshActiveInbox}
            aria-label={
              filter === 'pods' ? 'Refresh Pod conversations' : 'Refresh 1-to-1 conversations'
            }
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-full bg-white border border-divider/70 hover:bg-oatSoft text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              size={12}
              className={
                (filter === 'pods' ? loadingPods : loadingPartnerThreads)
                  ? 'animate-spin motion-reduce:animate-none'
                  : ''
              }
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Error banners */}
      {podsError && filter === 'pods' ? (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-wineSoft/75 border border-wine/25 text-xs text-ink flex items-center justify-between gap-3"
        >
          <span>{podsError}</span>
          <button
            type="button"
            onClick={() => setPodReloadTick((v) => v + 1)}
            className="px-3.5 py-1.5 rounded-full bg-wine text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      ) : null}

      {partnerThreadsError && filter === 'partner' ? (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-wineSoft/75 border border-wine/25 text-xs text-ink flex items-center justify-between gap-3"
        >
          <span>{partnerThreadsError}</span>
          <button
            type="button"
            onClick={() => setPartnerReloadTick((v) => v + 1)}
            className="px-3.5 py-1.5 rounded-full bg-wine text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* VIEW 1: 1-TO-1 PARTNER DIRECT MESSAGES */}
      {filter === 'partner' ? (
        loadingPartnerThreads && sortedPartnerThreads.length === 0 ? (
          <div className="card-float p-6">
            <PodMessagesSkeleton />
          </div>
        ) : sortedPartnerThreads.length === 0 ? (
          <div className="card-float p-8 sm:p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-oat text-wine inline-flex items-center justify-center mx-auto">
              <UserRound size={22} aria-hidden="true" />
            </div>
            <h2 className="font-serif text-xl font-semibold text-ink">
              No 1-to-1 partner conversations yet
            </h2>
            <p className="text-xs sm:text-sm text-slateWarm max-w-md mx-auto leading-relaxed">
              Private 1-to-1 conversations unlock automatically once a study partner request is accepted. Discover compatible partners or review your incoming requests to get started.
            </p>
            <div className="pt-1 flex flex-wrap justify-center gap-2.5">
              <Link
                to="/app/pods-partners#study-partners"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
              >
                <UserRound size={14} aria-hidden="true" />
                <span>Find Study Partners</span>
              </Link>
              <button
                type="button"
                onClick={() => switchFilter('pods')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer"
              >
                <Users size={14} aria-hidden="true" />
                <span>View Pod Chats</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* 1-to-1 Partner Thread Directory */}
            <aside
              aria-label="1-to-1 Study Partner conversations"
              className="lg:col-span-4 card-float p-2.5 sm:p-3 space-y-1.5 max-h-[240px] lg:max-h-[640px] overflow-y-auto"
            >
              {sortedPartnerThreads.map((thread) => {
                const isActive = activePartnerThread?.threadId === thread.threadId;
                const latest = thread.latestMessage ?? null;
                const hasUnread =
                  Boolean(latest) &&
                  !latest!.isMine &&
                  !isActive &&
                  seenMessageByPartnerThread[thread.threadId] !== latest!.id;
                const timestamp = formatInboxTimestamp(latest?.createdAt ?? thread.lastActivityAt);

                return (
                  <button
                    key={thread.threadId}
                    type="button"
                    onClick={() => selectPartnerThread(thread.threadId)}
                    className={`w-full text-left p-3 sm:p-3.5 rounded-2xl transition-colors cursor-pointer ${
                      isActive ? 'bg-wineSoft' : 'hover:bg-body'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-wine">
                        <UserRound size={12} aria-hidden="true" />
                        <span>{thread.courseCode ? `1-to-1 · ${thread.courseCode}` : '1-to-1 Partner'}</span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {hasUnread ? (
                          <span
                            aria-label="New unread partner message"
                            className="w-2 h-2 rounded-full bg-wine shrink-0"
                          />
                        ) : null}
                        <span className="text-[11px] text-stoneWarm">{timestamp}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <p
                        className={`text-sm text-ink truncate ${
                          hasUnread ? 'font-bold' : 'font-semibold'
                        }`}
                      >
                        {thread.partner.displayName}
                      </p>
                      <span className="px-2 py-0.5 rounded-full bg-oat text-ink text-[10px] font-semibold shrink-0">
                        {thread.partner.studyTier}
                      </span>
                    </div>
                    <p
                      className={`text-xs truncate mt-0.5 ${
                        hasUnread ? 'text-ink font-medium' : 'text-slateWarm'
                      }`}
                    >
                      {latest
                        ? `${latest.senderFirstName}: ${latest.bodyPreview}`
                        : `Say hello to ${thread.partner.firstName}`}
                    </p>
                  </button>
                );
              })}
            </aside>

            {/* Active 1-to-1 Partner Conversation */}
            <section className="lg:col-span-8 space-y-3 min-w-0">
              {activePartnerThread ? (
                <>
                  <div className="card-float px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-wineSoft text-wineSoftInk flex items-center justify-center text-xs font-bold shrink-0">
                        {activePartnerThread.partner.initials}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-serif text-base sm:text-lg font-semibold text-ink truncate">
                            {activePartnerThread.partner.displayName}
                          </h2>
                          <span className="px-2 py-0.5 rounded-full bg-oat text-slateWarm text-[10px] font-semibold">
                            1-to-1 Partner
                          </span>
                        </div>
                        <p className="text-[11px] text-slateWarm truncate">
                          {formatAcademicLine(activePartnerThread.partner)}
                          {activePartnerThread.partner.contactHandle
                            ? ` · ${activePartnerThread.partner.contactHandle}`
                            : ''}
                        </p>
                      </div>
                    </div>
                    <Link
                      to="/app/pods-partners#study-partners"
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold shrink-0"
                    >
                      <span>Manage Partner</span>
                      <ArrowUpRight size={13} aria-hidden="true" />
                    </Link>
                  </div>

                  <PartnerConversationPanel
                    threadId={activePartnerThread.threadId}
                    partner={activePartnerThread.partner}
                    currentUserId={profile.id ?? ''}
                    onShowToast={showToast}
                    onAccessRevoked={handlePartnerAccessRevoked}
                    onLatestMessageChange={handleLatestPartnerMessageChange}
                    heightClassName="h-[min(68dvh,580px)] min-h-[380px]"
                  />
                </>
              ) : null}
            </section>
          </div>
        )
      ) : loadingPods && sortedPods.length === 0 ? (
        <div className="card-float p-6">
          <PodMessagesSkeleton />
        </div>
      ) : sortedPods.length === 0 ? (
        <div className="card-float p-8 sm:p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-oat text-wine inline-flex items-center justify-center mx-auto">
            <MessageSquare size={22} aria-hidden="true" />
          </div>
          <h2 className="font-serif text-xl font-semibold text-ink">No Course Pod chats yet</h2>
          <p className="text-xs sm:text-sm text-slateWarm max-w-md mx-auto leading-relaxed">
            Join or create a Course Pod for one of your enrolled courses to start messaging classmates, sharing worked photos, and sending voice notes.
          </p>
          <div className="pt-1">
            <Link
              to="/app/pods-partners"
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
            >
              <Users size={14} aria-hidden="true" />
              <span>Browse Course Pods</span>
            </Link>
          </div>
        </div>
      ) : (
        /* VIEW 2: COURSE POD GROUP CONVERSATIONS (Module 4 — preserved untouched) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <aside
            aria-label="Course Pod conversations"
            className="lg:col-span-4 card-float p-2.5 sm:p-3 space-y-1.5 max-h-[240px] lg:max-h-[640px] overflow-y-auto"
          >
            {sortedPods.map((pod) => {
              const isActive = activePod?.id === pod.id;
              const latest = pod.latestMessage ?? null;
              const hasUnread =
                Boolean(latest) &&
                !latest!.isMine &&
                !isActive &&
                seenMessageByPod[pod.id] !== latest!.id;
              const timestamp = formatInboxTimestamp(latest?.createdAt ?? pod.lastActivityAt);

              return (
                <button
                  key={pod.id}
                  type="button"
                  onClick={() => selectPod(pod.id)}
                  className={`w-full text-left p-3 sm:p-3.5 rounded-2xl transition-colors cursor-pointer ${
                    isActive ? 'bg-wineSoft' : 'hover:bg-body'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-wine">
                      <Users size={12} aria-hidden="true" />
                      <span>{pod.course.courseCode}</span>
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {hasUnread ? (
                        <span
                          aria-label="New unread message"
                          className="w-2 h-2 rounded-full bg-wine shrink-0"
                        />
                      ) : null}
                      <span className="text-[11px] text-stoneWarm">{timestamp}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <p
                      className={`text-sm text-ink truncate ${
                        hasUnread ? 'font-bold' : 'font-semibold'
                      }`}
                    >
                      {pod.name}
                    </p>
                    {pod.status === 'inactive' ? (
                      <span className="px-2 py-0.5 rounded-full bg-oat text-stoneWarm text-[10px] font-semibold shrink-0">
                        Archived
                      </span>
                    ) : null}
                  </div>
                  <p
                    className={`text-xs truncate mt-0.5 ${
                      hasUnread ? 'text-ink font-medium' : 'text-slateWarm'
                    }`}
                  >
                    {latest
                      ? `${latest.senderFirstName}: ${latest.bodyPreview}`
                      : `No messages yet · ${pod.memberCount}/${pod.maxMembers} members`}
                  </p>
                </button>
              );
            })}
          </aside>

          <section className="lg:col-span-8 space-y-3 min-w-0">
            {activePod ? (
              <>
                <div className="card-float px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-wineSoft text-wineSoftInk font-mono text-[11px] font-bold">
                        {activePod.course.courseCode}
                      </span>
                      <h2 className="font-serif text-base sm:text-lg font-semibold text-ink truncate">
                        {activePod.name}
                      </h2>
                    </div>
                  </div>
                  <Link
                    to={`/app/pods/${activePod.id}?tab=messages`}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold shrink-0"
                  >
                    <span>Open Pod Workspace</span>
                    <ArrowUpRight size={13} aria-hidden="true" />
                  </Link>
                </div>

                <PodConversationPanel
                  podId={activePod.id}
                  podName={activePod.name}
                  podStatus={activePod.status}
                  isMember={activePod.isMember}
                  currentUserId={profile.id ?? ''}
                  onShowToast={showToast}
                  onMembershipRevoked={handleMembershipRevoked}
                  onLatestMessageChange={handleLatestPodMessageChange}
                  heightClassName="h-[min(68dvh,580px)] min-h-[380px]"
                />
              </>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}

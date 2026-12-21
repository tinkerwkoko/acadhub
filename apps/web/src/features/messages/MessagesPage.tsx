import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowUpRight, MessageSquare, RefreshCw, UserRound, Users } from 'lucide-react';
import { PodMessagesSkeleton } from '../../components/Skeletons';
import { useSession } from '../../context/SessionContext';
import {
  apiClient,
  isApiConfigured,
  type CoursePodSummary,
  type PodLatestMessagePreview
} from '../../lib/apiClient';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import { PodConversationPanel } from '../pods/PodConversationPanel';
import { formatInboxTimestamp, sortPodsForInbox } from '../pods/podMessagingController';

type InboxFilter = 'pods' | 'partner';

const SEEN_STORAGE_KEY_PREFIX = 'acadhub_pod_seen_msg:';

function readSeenMap(userId: string | undefined): Record<string, string> {
  if (!userId || typeof sessionStorage === 'undefined') return {};
  try {
    const raw = sessionStorage.getItem(`${SEEN_STORAGE_KEY_PREFIX}${userId}`);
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

function writeSeenMap(userId: string | undefined, map: Record<string, string>): void {
  if (!userId || typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(`${SEEN_STORAGE_KEY_PREFIX}${userId}`, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Unified student Messages inbox.
 * - Fetches live Course Pod conversations (`GET /api/v1/pods?scope=mine`) directly
 *   on mount and stays synchronized with `SessionContext.livePods`, so every active
 *   Pod conversation opened in Pods & Partners appears immediately here with real
 *   latest-message previews, timestamps, and unread indicators.
 * - 1-to-1 Study Partner DMs remain strictly separate for Module 5.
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
  const [filter, setFilter] = useState<InboxFilter>('pods');

  const [pods, setPods] = useState<CoursePodSummary[]>(livePods);
  const [loadingPods, setLoadingPods] = useState<boolean>(livePods.length === 0 && isApiConfigured);
  const [podsError, setPodsError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [seenMessageByPod, setSeenMessageByPod] = useState<Record<string, string>>(() =>
    readSeenMap(profile.id)
  );

  // Reload seen map when account changes
  useEffect(() => {
    setSeenMessageByPod(readSeenMap(profile.id));
  }, [profile.id]);

  // Fetch authoritative My Pods list (with latestMessage previews) whenever Messages mounts or refreshes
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
  }, [authLoading, isAuthenticated, profile.id, reloadTick]);

  // Also absorb any newly added pods from SessionContext if local list is still empty
  useEffect(() => {
    if (pods.length === 0 && livePods.length > 0 && !loadingPods && !podsError) {
      setPods(livePods);
    }
  }, [livePods, pods.length, loadingPods, podsError]);

  const requestedPodId = searchParams.get('pod');
  const sortedPods = useMemo(() => sortPodsForInbox(pods), [pods]);

  const activePod = useMemo(() => {
    if (requestedPodId) {
      const exact = sortedPods.find((p) => p.id === requestedPodId);
      if (exact) return exact;
    }
    return sortedPods[0] ?? null;
  }, [requestedPodId, sortedPods]);

  // Mark active pod's latest message as seen
  useEffect(() => {
    if (!activePod?.id || !activePod.latestMessage?.id) return;
    const msgId = activePod.latestMessage.id;
    setSeenMessageByPod((prev) => {
      if (prev[activePod.id] === msgId) return prev;
      const next = { ...prev, [activePod.id]: msgId };
      writeSeenMap(profile.id, next);
      return next;
    });
  }, [activePod?.id, activePod?.latestMessage?.id, profile.id]);

  const selectPod = useCallback(
    (podId: string) => {
      setSearchParams({ pod: podId });
    },
    [setSearchParams]
  );

  const handleMembershipRevoked = useCallback(() => {
    setReloadTick((v) => v + 1);
    void refreshSessionPods();
  }, [refreshSessionPods]);

  const handleLatestMessageChange = useCallback(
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
          writeSeenMap(profile.id, next);
          return next;
        });
      }
    },
    [profile.id]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink tracking-tight">
            Messages
          </h1>
          <p className="text-xs sm:text-sm text-slateWarm mt-0.5">
            Your Course Pod group chats, private to current pod members.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-oat text-xs font-semibold">
            <button
              type="button"
              onClick={() => setFilter('pods')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full transition-colors cursor-pointer ${
                filter === 'pods' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
              }`}
            >
              <Users size={13} aria-hidden="true" />
              <span>Pod Chats ({sortedPods.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setFilter('partner')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full transition-colors cursor-pointer ${
                filter === 'partner' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
              }`}
            >
              <UserRound size={13} aria-hidden="true" />
              <span>1-to-1 DMs</span>
            </button>
          </div>
          {filter === 'pods' ? (
            <button
              type="button"
              disabled={loadingPods}
              onClick={() => {
                setReloadTick((v) => v + 1);
                void refreshSessionPods();
              }}
              aria-label="Refresh Pod conversations"
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-full bg-white border border-divider/70 hover:bg-oatSoft text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                size={12}
                className={loadingPods ? 'animate-spin motion-reduce:animate-none' : ''}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          ) : null}
        </div>
      </div>

      {podsError && filter === 'pods' ? (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-wineSoft/75 border border-wine/25 text-xs text-ink flex items-center justify-between gap-3"
        >
          <span>{podsError}</span>
          <button
            type="button"
            onClick={() => setReloadTick((v) => v + 1)}
            className="px-3.5 py-1.5 rounded-full bg-wine text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      ) : null}

      {filter === 'partner' ? (
        <div className="card-float p-8 sm:p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-oat text-wine inline-flex items-center justify-center mx-auto">
            <UserRound size={22} aria-hidden="true" />
          </div>
          <h2 className="font-serif text-xl font-semibold text-ink">
            1-to-1 Study Partner DMs are coming next
          </h2>
          <p className="text-xs sm:text-sm text-slateWarm max-w-md mx-auto leading-relaxed">
            Private 1-to-1 study partner matching and direct messages stay strictly separate from Course Pods and will launch once partner matching opens.
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setFilter('pods')}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
            >
              <Users size={14} aria-hidden="true" />
              <span>View Course Pod Chats</span>
            </button>
          </div>
        </div>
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Pod Thread Directory */}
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

          {/* Active Pod Conversation */}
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
                  onLatestMessageChange={handleLatestMessageChange}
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

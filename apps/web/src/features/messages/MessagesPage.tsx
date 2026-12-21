import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowUpRight, MessageSquare, UserRound, Users } from 'lucide-react';
import { PodMessagesSkeleton } from '../../components/Skeletons';
import { useSession } from '../../context/SessionContext';
import { PodConversationPanel } from '../pods/PodConversationPanel';

type InboxFilter = 'pods' | 'partner';

/**
 * Unified student Messages inbox.
 * - Course Pod Group Chats are live and backed by the NestJS Pod Messaging API
 *   via `<PodConversationPanel />`.
 * - 1-to-1 Study Partner DMs remain strictly separate and arrive in Module 5.
 */
export function MessagesPage() {
  const { profile, livePods, podsLoading, podsLoaded, refreshPods, showToast } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const [filter, setFilter] = useState<InboxFilter>('pods');

  const requestedPodId = searchParams.get('pod');

  const sortedPods = useMemo(() => {
    return [...livePods].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
      return new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime();
    });
  }, [livePods]);

  const activePod = useMemo(() => {
    if (requestedPodId) {
      const exact = sortedPods.find((p) => p.id === requestedPodId);
      if (exact) return exact;
    }
    return sortedPods[0] ?? null;
  }, [requestedPodId, sortedPods]);

  const selectPod = (podId: string) => {
    setSearchParams({ pod: podId });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink tracking-tight">
            Messages
          </h1>
          <p className="text-sm text-slateWarm mt-1">
            Your Course Pod group chats, private to current pod members.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-oat text-xs font-semibold shrink-0">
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
      </div>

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
      ) : podsLoading && !podsLoaded ? (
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
            className="lg:col-span-4 card-float p-2.5 sm:p-3 space-y-1.5 max-h-[260px] lg:max-h-[680px] overflow-y-auto"
          >
            {sortedPods.map((pod) => {
              const isActive = activePod?.id === pod.id;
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
                    <span className="text-[11px] text-stoneWarm shrink-0">
                      {pod.memberCount}/{pod.maxMembers} members
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <p className="font-semibold text-sm text-ink truncate">{pod.name}</p>
                    {pod.status === 'inactive' ? (
                      <span className="px-2 py-0.5 rounded-full bg-oat text-stoneWarm text-[10px] font-semibold shrink-0">
                        Archived
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-slateWarm truncate mt-0.5">
                    Check-in: {pod.checkInSlot}
                  </p>
                </button>
              );
            })}
          </aside>

          {/* Active Pod Conversation */}
          <section className="lg:col-span-8 space-y-3 min-w-0">
            {activePod ? (
              <>
                <div className="card-float px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2">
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
                    to={`/app/pods/${activePod.id}`}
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
                  onMembershipRevoked={() => {
                    void refreshPods();
                  }}
                  heightClassName="h-[min(72dvh,640px)] min-h-[420px]"
                />
              </>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}

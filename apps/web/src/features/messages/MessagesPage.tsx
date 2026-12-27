import { Link } from 'react-router';
import { ArrowRight, RefreshCw, Users } from 'lucide-react';
import { useSession } from '../../context/SessionContext';

/**
 * Inbox of the student's real Course Pod chats. Conversations live in each pod's workspace,
 * where messages are saved by the API. Voice notes stay out until audio storage exists.
 */
export function MessagesPage() {
  const { livePods, podsLoaded, podsLoading, podsError, refreshPods } = useSession();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink tracking-tight">
          Messages
        </h1>
        <p className="text-sm text-slateWarm mt-1">
          Open a Course Pod to read and send messages in its group chat.
        </p>
      </div>

      {podsError ? (
        <div role="alert" className="card-float p-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink">{podsError}</p>
          <button
            type="button"
            onClick={() => void refreshPods()}
            disabled={podsLoading}
            className="px-4 py-2 rounded-full bg-oat text-ink text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
          >
            <RefreshCw size={14} aria-hidden="true" />
            Try again
          </button>
        </div>
      ) : null}

      {livePods.length > 0 ? (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {livePods.map((pod) => (
            <li key={pod.id}>
              <Link
                to={`/app/pods/${pod.id}?tab=messages`}
                className="card-float p-5 flex items-center justify-between gap-4 hover:bg-oatSoft transition-colors"
              >
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-wine">
                    <Users size={13} aria-hidden="true" />
                    {pod.course.courseCode}
                  </span>
                  <p className="font-semibold text-sm text-ink mt-1 truncate">{pod.name}</p>
                  <p className="text-xs text-slateWarm mt-0.5">
                    {pod.memberCount}/{pod.maxMembers} members
                    {pod.status === 'inactive' ? ' · Archived' : ''}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-wine shrink-0">
                  Open chat
                  <ArrowRight size={13} aria-hidden="true" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : podsLoaded ? (
        <div className="card-float p-10 text-center space-y-3">
          <p className="font-serif text-xl font-semibold text-ink">No conversations yet</p>
          <p className="text-xs text-slateWarm max-w-sm mx-auto">
            Create or join a Course Pod and its group chat will appear here.
          </p>
          <Link
            to="/app/pods-partners"
            className="inline-flex px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
          >
            Explore Course Pods
          </Link>
        </div>
      ) : !podsError ? (
        <p role="status" className="text-sm text-slateWarm">
          Loading your pod chats...
        </p>
      ) : null}
    </div>
  );
}

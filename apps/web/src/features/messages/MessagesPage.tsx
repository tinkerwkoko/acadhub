import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CornerUpLeft, Mic, Pause, Play, Send, Square, Users, UserRound, X } from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import type { ChatMessageItem } from '../../lib/seedData';

type ThreadFilter = 'all' | 'pod' | 'partner';

export function MessagesPage() {
  const { threads, sendMessage, showToast } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const [filter, setFilter] = useState<ThreadFilter>('all');
  const [draft, setDraft] = useState('');
  const [replyTarget, setReplyTarget] = useState<{ author: string; snippet: string } | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [swipingId, setSwipingId] = useState<string | null>(null);
  const swipeStartX = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const filteredThreads = useMemo(() => {
    if (filter === 'all') return threads;
    return threads.filter((t) => t.kind === filter);
  }, [threads, filter]);

  const requestedId = searchParams.get('thread');
  const activeThread = useMemo(() => {
    if (requestedId) {
      const exact = threads.find((t) => t.id === requestedId);
      if (exact) return exact;
    }
    return filteredThreads[0] ?? threads[0] ?? null;
  }, [requestedId, threads, filteredThreads]);

  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => {
      setRecordSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeThread?.id, activeThread?.messages.length]);

  const selectThread = (id: string) => {
    setSearchParams({ thread: id });
    setReplyTarget(null);
    setPlayingId(null);
  };

  const triggerReply = (msg: ChatMessageItem) => {
    setReplyTarget({
      author: msg.author,
      snippet: msg.kind === 'voice_note' ? `Voice note (${msg.duration ?? '0:15'})` : msg.text.slice(0, 72)
    });
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !draft.trim()) return;
    sendMessage(activeThread.id, {
      kind: 'text',
      text: draft.trim(),
      replyTo: replyTarget
    });
    setDraft('');
    setReplyTarget(null);
  };

  const toggleVoiceRecording = () => {
    if (!activeThread) return;
    if (!isRecording) {
      setRecordSeconds(0);
      setIsRecording(true);
      return;
    }
    const mins = Math.floor(recordSeconds / 60);
    const secs = Math.max(2, recordSeconds % 60);
    const formatted = `${mins}:${String(secs).padStart(2, '0')}`;
    setIsRecording(false);
    setRecordSeconds(0);
    sendMessage(activeThread.id, {
      kind: 'voice_note',
      duration: formatted,
      text: 'Voice note recorded in chat',
      replyTo: replyTarget
    });
    setReplyTarget(null);
    showToast(`Voice note sent (${formatted})`);
  };

  const onPointerDownMsg = (id: string, clientX: number) => {
    swipeStartX.current = clientX;
    setSwipingId(id);
  };

  const onPointerUpMsg = (msg: ChatMessageItem, clientX: number) => {
    if (swipeStartX.current !== null && swipingId === msg.id) {
      const delta = clientX - swipeStartX.current;
      if (Math.abs(delta) >= 36) {
        triggerReply(msg);
      }
    }
    swipeStartX.current = null;
    setSwipingId(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink tracking-tight">
            Messages
          </h1>
          <p className="text-sm text-slateWarm mt-1">
            Your course pod group chats and 1-to-1 partner conversations in one quiet inbox.
          </p>
        </div>
        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-oat text-xs font-semibold">
          {(
            [
              { key: 'all', label: `All (${threads.length})` },
              { key: 'pod', label: `Pod GCs (${threads.filter((t) => t.kind === 'pod').length})` },
              { key: 'partner', label: `1-to-1 (${threads.filter((t) => t.kind === 'partner').length})` }
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`px-3.5 py-1.5 rounded-full transition-colors cursor-pointer ${
                filter === tab.key ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Inbox Sidebar */}
        <aside className="lg:col-span-4 card-float p-3 space-y-1.5 max-h-[640px] overflow-y-auto">
          {filteredThreads.map((thread) => {
            const isActive = activeThread?.id === thread.id;
            const lastMsg = thread.messages[thread.messages.length - 1];
            return (
              <button
                key={thread.id}
                type="button"
                onClick={() => selectThread(thread.id)}
                className={`w-full text-left p-3.5 rounded-2xl transition-colors cursor-pointer ${
                  isActive ? 'bg-wineSoft' : 'hover:bg-body'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-wine">
                    {thread.kind === 'pod' ? <Users size={12} /> : <UserRound size={12} />}
                    {thread.code}
                  </span>
                  <span className="text-[11px] text-stoneWarm">{lastMsg?.time ?? ''}</span>
                </div>
                <p className="font-semibold text-sm text-ink mt-1 truncate">{thread.name}</p>
                <p className="text-xs text-slateWarm truncate mt-0.5">
                  {lastMsg
                    ? lastMsg.kind === 'voice_note'
                      ? `${lastMsg.author}: Voice note (${lastMsg.duration ?? '0:20'})`
                      : `${lastMsg.author}: ${lastMsg.text}`
                    : thread.subtitle}
                </p>
              </button>
            );
          })}
          {filteredThreads.length === 0 ? (
            <div className="p-6 text-center text-xs text-slateWarm">
              No conversations in this filter yet.
            </div>
          ) : null}
        </aside>

        {/* Right Active Conversation Pane */}
        <section className="lg:col-span-8 card-float flex flex-col h-[640px] overflow-hidden">
          {activeThread ? (
            <>
              <div className="px-6 py-4 border-b border-divider/60 flex flex-wrap items-center justify-between gap-3 bg-white">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[11px] font-bold">
                      {activeThread.code}
                    </span>
                    <h2 className="font-serif text-xl font-semibold text-ink">{activeThread.name}</h2>
                  </div>
                  <p className="text-xs text-slateWarm mt-0.5">{activeThread.subtitle}</p>
                </div>
                {activeThread.members ? (
                  <div className="flex items-center -space-x-2">
                    {activeThread.members.map((initials) => (
                      <span
                        key={initials}
                        className="w-8 h-8 rounded-full bg-wineSoft border-2 border-white text-wineSoftInk text-[11px] font-bold flex items-center justify-center"
                      >
                        {initials}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              {activeThread.agenda ? (
                <div className="px-6 py-2.5 bg-body border-b border-divider/50 text-xs text-slateWarm">
                  <strong className="text-ink">Pinned agenda:</strong> {activeThread.agenda}
                </div>
              ) : null}

              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-4 bg-body/55">
                <p className="text-[11px] text-center text-stoneWarm">
                  Tip: Swipe any message or tap Reply to quote it. Voice notes stay compressed for low mobile data.
                </p>
                {activeThread.messages.map((msg) => {
                  const isPlaying = playingId === msg.id;
                  return (
                    <div
                      key={msg.id}
                      onPointerDown={(e) => onPointerDownMsg(msg.id, e.clientX)}
                      onPointerUp={(e) => onPointerUpMsg(msg, e.clientX)}
                      className={`flex flex-col ${msg.mine ? 'items-end' : 'items-start'} select-none`}
                    >
                      <div className="flex items-center gap-2 mb-1 px-1 text-[11px] text-stoneWarm">
                        <span className="font-semibold text-slateWarm">{msg.mine ? 'You' : msg.author}</span>
                        <span>· {msg.time}</span>
                      </div>

                      <div className="group flex items-center gap-2 max-w-[85%] sm:max-w-[78%]">
                        {msg.mine ? (
                          <button
                            type="button"
                            onClick={() => triggerReply(msg)}
                            aria-label="Reply to message"
                            className="opacity-70 hover:opacity-100 p-1.5 rounded-full hover:bg-oat text-slateWarm cursor-pointer"
                          >
                            <CornerUpLeft size={14} />
                          </button>
                        ) : null}

                        <div
                          className={`rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-[0_2px_10px_-4px_rgba(29,25,23,0.08)] ${
                            msg.mine
                              ? 'bg-wine text-white rounded-br-md'
                              : 'bg-white text-ink border border-divider/50 rounded-bl-md'
                          }`}
                        >
                          {msg.replyTo ? (
                            <div
                              className={`mb-2 px-3 py-1.5 rounded-xl text-xs border-l-2 ${
                                msg.mine
                                  ? 'bg-white/15 border-white/70 text-white/90'
                                  : 'bg-body border-wine text-slateWarm'
                              }`}
                            >
                              <p className="font-bold text-[11px]">{msg.replyTo.author}</p>
                              <p className="truncate">{msg.replyTo.snippet}</p>
                            </div>
                          ) : null}

                          {msg.kind === 'voice_note' ? (
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-3 min-w-[200px]">
                                <button
                                  type="button"
                                  onClick={() => setPlayingId(isPlaying ? null : msg.id)}
                                  className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
                                    msg.mine ? 'bg-white text-wine' : 'bg-wine text-white'
                                  }`}
                                  aria-label={isPlaying ? 'Pause voice note' : 'Play voice note'}
                                >
                                  {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                                </button>
                                <div className="flex-1 flex items-center gap-1 h-5">
                                  {[10, 18, 12, 20, 14, 19, 11, 16, 13, 18, 9, 15].map((h, i) => (
                                    <span
                                      key={i}
                                      style={{ height: `${h}px` }}
                                      className={`w-1 rounded-full ${
                                        msg.mine
                                          ? isPlaying
                                            ? 'bg-white'
                                            : 'bg-white/60'
                                          : isPlaying
                                          ? 'bg-wine'
                                          : 'bg-wine/40'
                                      }`}
                                    />
                                  ))}
                                </div>
                                <span className="font-mono text-xs font-semibold">
                                  {msg.duration ?? '0:24'}
                                </span>
                              </div>
                              <p className={`text-xs ${msg.mine ? 'text-white/85' : 'text-slateWarm'}`}>
                                {msg.text}
                              </p>
                            </div>
                          ) : (
                            <p>{msg.text}</p>
                          )}
                        </div>

                        {!msg.mine ? (
                          <button
                            type="button"
                            onClick={() => triggerReply(msg)}
                            aria-label="Reply to message"
                            className="opacity-70 hover:opacity-100 p-1.5 rounded-full hover:bg-oat text-slateWarm cursor-pointer"
                          >
                            <CornerUpLeft size={14} />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Reply Preview + Composer */}
              <div className="p-4 bg-white border-t border-divider/60 space-y-2.5">
                {replyTarget ? (
                  <div className="px-3.5 py-2 rounded-xl bg-wineSoft/70 border-l-2 border-wine flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <span className="font-bold text-wineSoftInk">Replying to {replyTarget.author}</span>
                      <p className="text-slateWarm truncate">{replyTarget.snippet}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyTarget(null)}
                      aria-label="Cancel reply"
                      className="text-slateWarm hover:text-ink cursor-pointer"
                    >
                      <X size={15} />
                    </button>
                  </div>
                ) : null}

                <form onSubmit={handleSendText} className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={toggleVoiceRecording}
                    className={`px-3.5 py-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                      isRecording
                        ? 'bg-oxblood text-white'
                        : 'bg-oat text-ink hover:bg-wineSoft hover:text-wineSoftInk'
                    }`}
                  >
                    {isRecording ? <Square size={14} /> : <Mic size={14} />}
                    {isRecording ? `Send VN (0:${String(recordSeconds).padStart(2, '0')})` : 'VN'}
                  </button>

                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={`Message ${activeThread.name}...`}
                    className="flex-1 px-4 py-2.5 rounded-full bg-body border border-divider/80 text-sm text-ink placeholder:text-stoneWarm focus:outline-none focus:border-wine"
                  />

                  <button
                    type="submit"
                    disabled={!draft.trim()}
                    className="px-4 py-2.5 rounded-full bg-wine hover:bg-wineHover disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send size={14} />
                    Send
                  </button>
                </form>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-3">
              <p className="font-serif text-xl font-semibold text-ink">No conversations yet</p>
              <p className="text-xs text-slateWarm max-w-sm">
                Create or join a Course Pod, or match 1-to-1 with a classmate, and your group chats and messages will appear here.
              </p>
              <Link
                to="/app/pods-partners"
                className="px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
              >
                Explore Pods &amp; Partners
              </Link>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

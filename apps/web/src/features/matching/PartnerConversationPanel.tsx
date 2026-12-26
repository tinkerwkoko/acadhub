import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  Check,
  Copy,
  Loader2,
  MessageSquare,
  Pencil,
  RefreshCw,
  Reply,
  Send,
  ShieldAlert,
  Trash2,
  WifiOff,
  X
} from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { PodMessagesSkeleton } from '../../components/Skeletons';
import {
  ApiClientError,
  apiClient,
  isApiConfigured,
  type PartnerDmMessageItem,
  type PartnerLatestMessagePreview,
  type PartnerPersonSummary
} from '../../lib/apiClient';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import {
  createClientMutationId,
  formatMessageTimestamp,
  isScrollContainerNearBottom
} from '../pods/podMessagingController';
import {
  formatPartnerReplySnippet,
  mergePartnerDmMessages
} from './matchingController';

interface OptimisticDmMessage {
  clientMutationId: string;
  body: string;
  replyToMessageId: string | null;
  status: 'sending' | 'failed';
  error?: string;
  createdAt: string;
}

export interface PartnerConversationPanelProps {
  threadId: string;
  partner: PartnerPersonSummary;
  currentUserId: string;
  onShowToast: (message: string) => void;
  onAccessRevoked?: () => void;
  onLatestMessageChange?: (threadId: string, latest: PartnerLatestMessagePreview | null) => void;
  heightClassName?: string;
}

function toLatestPreview(msg: PartnerDmMessageItem | undefined): PartnerLatestMessagePreview | null {
  if (!msg) return null;
  return {
    id: msg.id,
    bodyPreview: msg.isDeleted ? 'Message deleted' : formatPartnerReplySnippet(msg),
    senderFirstName: msg.isMine ? 'You' : msg.senderFirstName,
    isMine: msg.isMine,
    isDeleted: msg.isDeleted,
    createdAt: msg.createdAt
  };
}

function formatDayDivider(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-NG', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function PartnerConversationPanel({
  threadId,
  partner,
  currentUserId,
  onShowToast,
  onAccessRevoked,
  onLatestMessageChange,
  heightClassName = 'h-[min(68dvh,580px)] min-h-[380px]'
}: PartnerConversationPanelProps) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const messageRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const highlightTimerRef = useRef<number | null>(null);
  const isNearBottomRef = useRef<boolean>(true);
  const loadSeqRef = useRef<number>(0);
  const lastReportedLatestKeyRef = useRef<string>('');

  // Keep parent callbacks in refs so parent re-renders NEVER trigger fetch/blinking loops
  const onShowToastRef = useRef(onShowToast);
  const onAccessRevokedRef = useRef(onAccessRevoked);
  const onLatestMessageChangeRef = useRef(onLatestMessageChange);
  onShowToastRef.current = onShowToast;
  onAccessRevokedRef.current = onAccessRevoked;
  onLatestMessageChangeRef.current = onLatestMessageChange;

  const [messages, setMessages] = useState<PartnerDmMessageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accessRevoked, setAccessRevoked] = useState(false);

  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [hasMoreNewer, setHasMoreNewer] = useState(false);
  const [nextBeforeCursor, setNextBeforeCursor] = useState<{
    createdAt: string;
    id: string;
  } | null>(null);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [unreadBelowCount, setUnreadBelowCount] = useState(0);
  const [visualViewportMaxHeight, setVisualViewportMaxHeight] = useState<number | null>(null);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [pendingOutbound, setPendingOutbound] = useState<OptimisticDmMessage[]>([]);
  const [replyTarget, setReplyTarget] = useState<PartnerDmMessageItem | null>(null);
  const [editingMessage, setEditingMessage] = useState<PartnerDmMessageItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PartnerDmMessageItem | null>(null);
  const [deletingMessage, setDeletingMessage] = useState(false);

  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [jumpingQuoteId, setJumpingQuoteId] = useState<string | null>(null);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Adapt panel max-height cleanly when mobile virtual keyboard opens
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const updateHeight = () => {
      const available = Math.floor(vv.height - 120);
      setVisualViewportMaxHeight(available > 260 ? available : 260);
    };
    updateHeight();
    vv.addEventListener('resize', updateHeight);
    return () => vv.removeEventListener('resize', updateHeight);
  }, []);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  // Auto-resize composer textarea cleanly up to 112px without pushing outer viewport
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [draft]);

  /**
   * Internal scroll ONLY — NEVER calls scrollIntoView() so composer stays anchored above taskbar/keyboard.
   */
  const scrollListToBottom = useCallback((smooth: boolean = false) => {
    window.requestAnimationFrame(() => {
      const container = listRef.current;
      if (!container) return;
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (smooth && !prefersReducedMotion && typeof container.scrollTo === 'function') {
        container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
      } else {
        container.scrollTop = container.scrollHeight;
      }
      isNearBottomRef.current = true;
      setUnreadBelowCount(0);
    });
  }, []);

  const loadLatestMessages = useCallback(
    async (opts?: { silent?: boolean; signal?: AbortSignal }) => {
      if (!isApiConfigured) {
        setLoading(false);
        setError('Messaging service is currently unavailable.');
        return;
      }
      const seq = ++loadSeqRef.current;
      if (!opts?.silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const page = await apiClient.fetchPartnerDmMessages(threadId, {
          limit: 40,
          signal: opts?.signal
        });
        if (opts?.signal?.aborted || seq !== loadSeqRef.current) return;
        setMessages(page.items);
        setHasMoreOlder(page.hasMoreOlder);
        setHasMoreNewer(page.hasMoreNewer);
        setNextBeforeCursor(page.nextBeforeCursor);
        setAccessRevoked(false);
        setError(null);
        scrollListToBottom(false);
      } catch (err) {
        if (opts?.signal?.aborted || seq !== loadSeqRef.current) return;
        if (err instanceof ApiClientError && (err.statusCode === 403 || err.statusCode === 404)) {
          setAccessRevoked(true);
          setError('This 1-to-1 study partnership is no longer active.');
          onAccessRevokedRef.current?.();
        } else {
          setError(formatApiErrorForUi(err).error);
        }
      } finally {
        if (!opts?.signal?.aborted && seq === loadSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [threadId, scrollListToBottom]
  );

  // Clean reset & load ONLY when threadId or currentUserId changes
  useEffect(() => {
    const controller = new AbortController();
    setMessages([]);
    setPendingOutbound([]);
    setReplyTarget(null);
    setEditingMessage(null);
    setDeleteTarget(null);
    setDraft('');
    setUnreadBelowCount(0);
    setAccessRevoked(false);
    setError(null);
    lastReportedLatestKeyRef.current = '';

    void loadLatestMessages({ signal: controller.signal });
    return () => controller.abort();
  }, [threadId, currentUserId, loadLatestMessages]);

  // Notify parent inbox of latest message (deduplicated)
  useEffect(() => {
    const latest = toLatestPreview(messages[messages.length - 1]);
    const latestKey = latest
      ? `${threadId}:${latest.id}:${latest.isDeleted}:${latest.bodyPreview}`
      : `${threadId}:empty`;
    if (latestKey !== lastReportedLatestKeyRef.current) {
      lastReportedLatestKeyRef.current = latestKey;
      onLatestMessageChangeRef.current?.(threadId, latest);
    }
  }, [messages, threadId]);

  // Reliable incremental polling every 12s when tab is visible & online
  useEffect(() => {
    if (accessRevoked || !isOnline || hasMoreNewer) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const last = messages[messages.length - 1];
      void apiClient
        .fetchPartnerDmMessages(threadId, {
          limit: 40,
          afterCreatedAt: last?.createdAt,
          afterId: last?.id
        })
        .then((page) => {
          if (page.items.length === 0) return;
          setMessages((prev) => {
            const { merged, newlyAddedCount } = mergePartnerDmMessages(prev, page.items);
            if (newlyAddedCount > 0) {
              if (isNearBottomRef.current) {
                scrollListToBottom(true);
              } else {
                setUnreadBelowCount((c) => c + newlyAddedCount);
              }
            }
            return merged;
          });
        })
        .catch((err) => {
          if (err instanceof ApiClientError && err.statusCode === 403) {
            setAccessRevoked(true);
            setError('This 1-to-1 study partnership is no longer active.');
            onAccessRevokedRef.current?.();
          }
        });
    }, 12_000);

    return () => window.clearInterval(interval);
  }, [threadId, accessRevoked, isOnline, hasMoreNewer, messages, scrollListToBottom]);

  const handleLoadOlder = async () => {
    if (loadingOlder || !hasMoreOlder || !nextBeforeCursor) return;
    setLoadingOlder(true);
    const container = listRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;
    const prevScrollTop = container?.scrollTop ?? 0;

    try {
      const page = await apiClient.fetchPartnerDmMessages(threadId, {
        limit: 40,
        beforeCreatedAt: nextBeforeCursor.createdAt,
        beforeId: nextBeforeCursor.id
      });
      setMessages((prev) => mergePartnerDmMessages(page.items, prev).merged);
      setHasMoreOlder(page.hasMoreOlder);
      setNextBeforeCursor(page.nextBeforeCursor);
      window.requestAnimationFrame(() => {
        if (container) {
          container.scrollTop = container.scrollHeight - prevScrollHeight + prevScrollTop;
        }
      });
    } catch (err) {
      onShowToastRef.current(formatApiErrorForUi(err).error);
    } finally {
      setLoadingOlder(false);
    }
  };

  const scrollMessageIntoInternalView = useCallback((messageId: string) => {
    const targetEl = messageRefs.current.get(messageId);
    const container = listRef.current;
    if (!targetEl || !container) return;
    const targetTop =
      targetEl.offsetTop - Math.max(0, (container.clientHeight - targetEl.clientHeight) / 2);
    if (typeof container.scrollTo === 'function') {
      container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
    } else {
      container.scrollTop = Math.max(0, targetTop);
    }
    setHighlightedMessageId(messageId);
    if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => setHighlightedMessageId(null), 2000);
  }, []);

  const handleJumpToQuotedMessage = async (quotedId: string) => {
    if (messageRefs.current.has(quotedId)) {
      scrollMessageIntoInternalView(quotedId);
      return;
    }
    setJumpingQuoteId(quotedId);
    try {
      const page = await apiClient.fetchPartnerDmMessages(threadId, {
        aroundMessageId: quotedId,
        limit: 40
      });
      setMessages(page.items);
      setHasMoreOlder(page.hasMoreOlder);
      setHasMoreNewer(page.hasMoreNewer);
      setNextBeforeCursor(page.nextBeforeCursor);
      window.requestAnimationFrame(() => scrollMessageIntoInternalView(quotedId));
    } catch (err) {
      onShowToastRef.current(formatApiErrorForUi(err).error);
    } finally {
      setJumpingQuoteId(null);
    }
  };

  const deliverMessage = async (outbound: OptimisticDmMessage) => {
    setSending(true);
    try {
      const saved = await apiClient.sendPartnerDmMessage(threadId, {
        body: outbound.body,
        replyToMessageId: outbound.replyToMessageId,
        clientMutationId: outbound.clientMutationId
      });
      setPendingOutbound((prev) =>
        prev.filter((item) => item.clientMutationId !== outbound.clientMutationId)
      );
      setMessages((prev) => mergePartnerDmMessages(prev, [saved]).merged);
      scrollListToBottom(true);
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 403) {
        setAccessRevoked(true);
        setPendingOutbound([]);
        setError('This 1-to-1 study partnership is no longer active.');
        onAccessRevokedRef.current?.();
      } else {
        const msg = formatApiErrorForUi(err).error;
        setPendingOutbound((prev) =>
          prev.map((item) =>
            item.clientMutationId === outbound.clientMutationId
              ? { ...item, status: 'failed', error: msg }
              : item
          )
        );
      }
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending || accessRevoked) return;

    if (editingMessage) {
      setSending(true);
      try {
        const updated = await apiClient.editPartnerDmMessage(threadId, editingMessage.id, {
          body: trimmed
        });
        setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        setEditingMessage(null);
        setDraft('');
        onShowToastRef.current('Message updated');
      } catch (err) {
        onShowToastRef.current(formatApiErrorForUi(err).error);
      } finally {
        setSending(false);
      }
      return;
    }

    const outbound: OptimisticDmMessage = {
      clientMutationId: createClientMutationId(),
      body: trimmed,
      replyToMessageId: replyTarget?.id ?? null,
      status: 'sending',
      createdAt: new Date().toISOString()
    };
    setDraft('');
    setReplyTarget(null);
    setPendingOutbound((prev) => [...prev, outbound]);
    scrollListToBottom(true);
    await deliverMessage(outbound);
  };

  const handleRetryOutbound = async (item: OptimisticDmMessage) => {
    const retrying: OptimisticDmMessage = { ...item, status: 'sending', error: undefined };
    setPendingOutbound((prev) =>
      prev.map((x) => (x.clientMutationId === item.clientMutationId ? retrying : x))
    );
    await deliverMessage(retrying);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deletingMessage) return;
    setDeletingMessage(true);
    try {
      const updated = await apiClient.deletePartnerDmMessage(threadId, deleteTarget.id);
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setDeleteTarget(null);
      onShowToastRef.current('Message deleted');
    } catch (err) {
      onShowToastRef.current(formatApiErrorForUi(err).error);
    } finally {
      setDeletingMessage(false);
    }
  };

  const handleStartEdit = (msg: PartnerDmMessageItem) => {
    setReplyTarget(null);
    setEditingMessage(msg);
    setDraft(msg.body ?? '');
    textareaRef.current?.focus({ preventScroll: true });
  };

  const handleStartReply = (msg: PartnerDmMessageItem) => {
    setEditingMessage(null);
    setReplyTarget(msg);
    textareaRef.current?.focus({ preventScroll: true });
  };

  const handleCopy = async (msg: PartnerDmMessageItem) => {
    if (!msg.body || msg.isDeleted) return;
    try {
      await navigator.clipboard.writeText(msg.body);
      setCopiedMessageId(msg.id);
      window.setTimeout(() => setCopiedMessageId(null), 1600);
    } catch {
      onShowToastRef.current('Unable to copy message');
    }
  };

  const groupedMessages = useMemo(() => {
    const entries: Array<
      | { kind: 'day'; key: string; label: string }
      | { kind: 'msg'; key: string; message: PartnerDmMessageItem }
    > = [];
    let lastDay = '';
    for (const msg of messages) {
      const dayLabel = formatDayDivider(msg.createdAt);
      if (dayLabel && dayLabel !== lastDay) {
        entries.push({ kind: 'day', key: `day:${dayLabel}:${msg.id}`, label: dayLabel });
        lastDay = dayLabel;
      }
      entries.push({ kind: 'msg', key: msg.id, message: msg });
    }
    return entries;
  }, [messages]);

  return (
    <div
      className={`card-float flex flex-col overflow-hidden ${heightClassName}`}
      style={visualViewportMaxHeight ? { maxHeight: `${visualViewportMaxHeight}px` } : undefined}
    >
      {/* Status banners */}
      {!isOnline ? (
        <div className="px-4 py-2 bg-oatSoft border-b border-divider/60 text-xs text-ink flex items-center gap-2 shrink-0">
          <WifiOff size={13} aria-hidden="true" />
          <span>You are offline. Reconnect to send or load new 1-to-1 messages.</span>
        </div>
      ) : null}

      {accessRevoked ? (
        <div
          role="alert"
          className="px-4 py-3 bg-wineSoft/75 border-b border-wine/25 text-xs text-ink flex items-center gap-2 shrink-0"
        >
          <ShieldAlert size={14} className="text-wine shrink-0" aria-hidden="true" />
          <span>
            This 1-to-1 partnership is no longer active. Messaging access has been revoked.
          </span>
        </div>
      ) : null}

      {/* Independent scrollable message list */}
      <div
        ref={listRef}
        onScroll={() => {
          if (!listRef.current) return;
          const nearBottom = isScrollContainerNearBottom({
            scrollHeight: listRef.current.scrollHeight,
            scrollTop: listRef.current.scrollTop,
            clientHeight: listRef.current.clientHeight
          });
          isNearBottomRef.current = nearBottom;
          if (nearBottom) setUnreadBelowCount(0);
        }}
        className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-4 space-y-3 bg-body/50"
      >
        {loading ? (
          <PodMessagesSkeleton />
        ) : error && messages.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <p className="text-sm font-semibold text-ink">{error}</p>
            {!accessRevoked ? (
              <button
                type="button"
                onClick={() => void loadLatestMessages()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-wine text-white text-xs font-semibold cursor-pointer"
              >
                <RefreshCw size={12} aria-hidden="true" />
                <span>Retry</span>
              </button>
            ) : null}
          </div>
        ) : messages.length === 0 && pendingOutbound.length === 0 ? (
          <div className="py-12 text-center space-y-2.5 max-w-sm mx-auto">
            <div className="w-11 h-11 rounded-full bg-oat text-wine inline-flex items-center justify-center mx-auto">
              <MessageSquare size={18} aria-hidden="true" />
            </div>
            <p className="font-serif text-lg font-semibold text-ink">
              Start your 1-to-1 study conversation with {partner.firstName}
            </p>
            <p className="text-xs text-slateWarm leading-relaxed">
              Coordinate study sessions, compare past questions, and stay accountable privately.
            </p>
          </div>
        ) : (
          <>
            {hasMoreOlder ? (
              <div className="text-center pb-2">
                <button
                  type="button"
                  disabled={loadingOlder}
                  onClick={() => void handleLoadOlder()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-divider/70 hover:bg-oatSoft text-xs font-semibold text-ink cursor-pointer disabled:opacity-50"
                >
                  {loadingOlder ? (
                    <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                  ) : null}
                  <span>{loadingOlder ? 'Loading older...' : 'Load older messages'}</span>
                </button>
              </div>
            ) : null}

            {groupedMessages.map((entry) => {
              if (entry.kind === 'day') {
                return (
                  <div key={entry.key} className="flex items-center justify-center py-1">
                    <span className="px-3 py-0.5 rounded-full bg-oat/80 text-[11px] font-semibold text-slateWarm">
                      {entry.label}
                    </span>
                  </div>
                );
              }

              const msg = entry.message;
              const isHighlighted = highlightedMessageId === msg.id;

              return (
                <div
                  key={entry.key}
                  ref={(node) => {
                    if (node) messageRefs.current.set(msg.id, node);
                    else messageRefs.current.delete(msg.id);
                  }}
                  className={`flex flex-col ${msg.isMine ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[86%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 transition-colors ${
                      msg.isMine
                        ? 'bg-wine text-white rounded-br-md'
                        : 'bg-white border border-divider/70 text-ink rounded-bl-md'
                    } ${isHighlighted ? 'ring-2 ring-wine ring-offset-2' : ''}`}
                  >
                    {/* Quoted reply block */}
                    {msg.replyTo ? (
                      <button
                        type="button"
                        disabled={jumpingQuoteId === msg.replyTo.id}
                        onClick={() => void handleJumpToQuotedMessage(msg.replyTo!.id)}
                        className={`w-full text-left mb-2 px-2.5 py-1.5 rounded-xl border-l-2 text-[11px] cursor-pointer ${
                          msg.isMine
                            ? 'bg-white/15 border-white/60 text-white/95 hover:bg-white/20'
                            : 'bg-oatSoft border-wine text-slateWarm hover:bg-oat'
                        }`}
                      >
                        <p className="font-semibold truncate">{msg.replyTo.senderFirstName}</p>
                        <p className="truncate opacity-90">{msg.replyTo.bodyPreview}</p>
                      </button>
                    ) : null}

                    {/* Message body or tombstone */}
                    {msg.isDeleted ? (
                      <p
                        className={`text-xs italic ${
                          msg.isMine ? 'text-white/80' : 'text-stoneWarm'
                        }`}
                      >
                        This message was deleted.
                      </p>
                    ) : (
                      <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                        {msg.body}
                      </p>
                    )}

                    {/* Timestamp + Edited indicator */}
                    <div
                      className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] ${
                        msg.isMine ? 'text-white/75' : 'text-stoneWarm'
                      }`}
                    >
                      {msg.editedAt && !msg.isDeleted ? <span>Edited</span> : null}
                      <span>{formatMessageTimestamp(msg.createdAt)}</span>
                    </div>
                  </div>

                  {/* Always-accessible inline touch & keyboard actions */}
                  {!msg.isDeleted && !accessRevoked ? (
                    <div
                      className={`mt-1 flex flex-wrap items-center gap-1 text-[11px] ${
                        msg.isMine ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleStartReply(msg)}
                        aria-label={`Reply to ${msg.senderFirstName}`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-slateWarm hover:text-ink hover:bg-oat/80 cursor-pointer"
                      >
                        <Reply size={11} aria-hidden="true" />
                        <span>Reply</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopy(msg)}
                        aria-label="Copy message"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-slateWarm hover:text-ink hover:bg-oat/80 cursor-pointer"
                      >
                        {copiedMessageId === msg.id ? (
                          <Check size={11} aria-hidden="true" />
                        ) : (
                          <Copy size={11} aria-hidden="true" />
                        )}
                        <span>{copiedMessageId === msg.id ? 'Copied' : 'Copy'}</span>
                      </button>
                      {msg.canEdit ? (
                        <button
                          type="button"
                          onClick={() => handleStartEdit(msg)}
                          aria-label="Edit message"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-slateWarm hover:text-ink hover:bg-oat/80 cursor-pointer"
                        >
                          <Pencil size={11} aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                      ) : null}
                      {msg.canDelete ? (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(msg)}
                          aria-label="Delete message"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-slateWarm hover:text-wine hover:bg-wineSoft/60 cursor-pointer"
                        >
                          <Trash2 size={11} aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}

            {/* Optimistic outbound / failed retry cards */}
            {pendingOutbound.map((item) => (
              <div key={item.clientMutationId} className="flex flex-col items-end">
                <div className="max-w-[84%] sm:max-w-[72%] rounded-2xl rounded-br-md px-3.5 py-2.5 bg-wine/75 text-white">
                  <p className="text-sm whitespace-pre-wrap break-words">{item.body}</p>
                  <div className="mt-1 flex items-center justify-end gap-2 text-[10px] text-white/85">
                    {item.status === 'sending' ? (
                      <span>Sending...</span>
                    ) : (
                      <>
                        <span>{item.error || 'Failed to send'}</span>
                        <button
                          type="button"
                          onClick={() => void handleRetryOutbound(item)}
                          className="underline font-semibold cursor-pointer"
                        >
                          Retry
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingOutbound((prev) =>
                              prev.filter((x) => x.clientMutationId !== item.clientMutationId)
                            )
                          }
                          className="underline cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </>
        )}
      </div>

      {/* Jump-to-latest pill when user scrolled up or viewing older window */}
      {(unreadBelowCount > 0 || hasMoreNewer) && !loading ? (
        <div className="px-4 py-1.5 bg-white/95 border-t border-divider/60 flex justify-center shrink-0">
          <button
            type="button"
            onClick={() => {
              if (hasMoreNewer) {
                void loadLatestMessages();
              } else {
                scrollListToBottom(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-wineSoft text-wineSoftInk text-xs font-semibold cursor-pointer"
          >
            <ArrowDown size={12} aria-hidden="true" />
            <span>
              {unreadBelowCount > 0
                ? `${unreadBelowCount} new ${unreadBelowCount === 1 ? 'message' : 'messages'}`
                : 'Jump to latest'}
            </span>
          </button>
        </div>
      ) : null}

      {/* Anchored bottom composer with safe-area padding */}
      {!accessRevoked ? (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="shrink-0 bg-white border-t border-divider/70 px-3 sm:px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2"
        >
          {editingMessage ? (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-oatSoft text-xs text-ink">
              <div className="min-w-0">
                <span className="font-semibold text-wine">Editing message</span>
                <p className="text-[11px] text-slateWarm truncate">
                  {formatPartnerReplySnippet(editingMessage)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Cancel editing"
                onClick={() => {
                  setEditingMessage(null);
                  setDraft('');
                }}
                className="p-1 rounded-full hover:bg-oat text-stoneWarm hover:text-ink cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
          ) : replyTarget ? (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-oatSoft border-l-2 border-wine text-xs text-ink">
              <div className="min-w-0">
                <span className="font-semibold">
                  Replying to {replyTarget.isMine ? 'yourself' : replyTarget.senderFirstName}
                </span>
                <p className="text-[11px] text-slateWarm truncate">
                  {formatPartnerReplySnippet(replyTarget)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Cancel reply"
                onClick={() => setReplyTarget(null)}
                className="p-1 rounded-full hover:bg-oat text-stoneWarm hover:text-ink cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
          ) : null}

          <div className="flex items-end gap-2">
            <textarea
              ref={textareaRef}
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              placeholder={
                editingMessage
                  ? 'Update your message...'
                  : `Message ${partner.firstName}...`
              }
              aria-label={`Message ${partner.firstName}`}
              maxLength={2000}
              disabled={!isOnline}
              className="flex-1 min-h-[42px] max-h-[112px] px-3.5 py-2.5 rounded-2xl bg-body border border-divider/80 text-sm text-ink placeholder:text-stoneWarm focus:outline-none focus:border-wine resize-none"
            />
            <button
              type="submit"
              disabled={!draft.trim() || sending || !isOnline}
              aria-label={editingMessage ? 'Save edited message' : 'Send message'}
              className="inline-flex items-center justify-center min-h-[42px] min-w-[42px] px-3.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-40 shrink-0"
            >
              {sending ? (
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
              ) : editingMessage ? (
                <Check size={15} aria-hidden="true" />
              ) : (
                <Send size={15} aria-hidden="true" />
              )}
            </button>
          </div>
        </form>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this message?"
        description="This removes the message content for both partners while keeping any quoted reply markers intact."
        confirmLabel="Delete message"
        submittingLabel="Deleting..."
        submitting={deletingMessage}
        tone="destructive"
        onCancel={() => {
          if (!deletingMessage) setDeleteTarget(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}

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
  ShieldAlert,
  Trash2,
  WifiOff
} from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { PodMessagesSkeleton } from '../../components/Skeletons';
import {
  ApiClientError,
  apiClient,
  isApiConfigured,
  type PodLatestMessagePreview,
  type PodMessageAttachmentItem,
  type PodMessageItem
} from '../../lib/apiClient';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import { PodAudioPlayer } from './PodAudioPlayer';
import { PodImageLightboxModal, PodImageThumbnail } from './PodImageAttachment';
import { PodMessageComposer } from './PodMessageComposer';
import {
  buildChatDisplayEntries,
  canCopyMessageText,
  canDeletePodMessage,
  canEditPodMessage,
  createClientMutationId,
  formatMessageTimestamp,
  formatReplyTargetSnippet,
  isScrollContainerNearBottom,
  MAX_POD_CHAT_IMAGE_BYTES,
  MAX_POD_CHAT_IMAGES,
  MAX_POD_CHAT_VOICE_BYTES,
  MAX_POD_CHAT_VOICE_DURATION_SEC,
  mergePolledMessages
} from './podMessagingController';

interface OptimisticFailedMessage {
  clientMutationId: string;
  body: string;
  attachmentIds: string[];
  replyToMessageId: string | null;
  status: 'sending' | 'failed';
  error?: string;
  createdAt: string;
}

export interface PodConversationPanelProps {
  podId: string;
  podName: string;
  podStatus: 'active' | 'inactive';
  isMember: boolean;
  currentUserId: string;
  onShowToast: (message: string) => void;
  onMembershipRevoked?: () => void;
  onMessageCountChange?: (count: number) => void;
  onLatestMessageChange?: (podId: string, latest: PodLatestMessagePreview | null) => void;
  /** Optional height class override (e.g. inside Messages inbox vs Pod Workspace tab) */
  heightClassName?: string;
}

function toLatestPreview(msg: PodMessageItem | undefined): PodLatestMessagePreview | null {
  if (!msg) return null;
  return {
    id: msg.id,
    kind: msg.kind,
    bodyPreview: msg.isDeleted ? 'Message deleted' : formatReplyTargetSnippet(msg),
    senderFirstName: msg.isMine ? 'You' : msg.sender.firstName,
    isMine: msg.isMine,
    isDeleted: msg.isDeleted,
    createdAt: msg.createdAt
  };
}

export function PodConversationPanel({
  podId,
  podName,
  podStatus,
  isMember,
  currentUserId,
  onShowToast,
  onMembershipRevoked,
  onMessageCountChange,
  onLatestMessageChange,
  heightClassName = 'h-[min(64dvh,560px)] min-h-[360px]'
}: PodConversationPanelProps) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const messageRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const highlightTimerRef = useRef<number | null>(null);
  const isNearBottomRef = useRef<boolean>(true);
  const loadSeqRef = useRef<number>(0);
  const lastReportedCountRef = useRef<number>(-1);
  const lastReportedLatestKeyRef = useRef<string>('');

  // Keep parent callbacks in refs so unstable inline props NEVER re-trigger fetches or blinking loops!
  const onShowToastRef = useRef(onShowToast);
  const onMembershipRevokedRef = useRef(onMembershipRevoked);
  const onMessageCountChangeRef = useRef(onMessageCountChange);
  const onLatestMessageChangeRef = useRef(onLatestMessageChange);
  onShowToastRef.current = onShowToast;
  onMembershipRevokedRef.current = onMembershipRevoked;
  onMessageCountChangeRef.current = onMessageCountChange;
  onLatestMessageChangeRef.current = onLatestMessageChange;

  const [messages, setMessages] = useState<PodMessageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [membershipLost, setMembershipLost] = useState(false);

  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [hasMoreNewer, setHasMoreNewer] = useState(false);
  const [nextBeforeCursor, setNextBeforeCursor] = useState<{
    createdAt: string;
    id: string;
  } | null>(null);

  const [mediaUploadConfigured, setMediaUploadConfigured] = useState(true);
  const [maxImageSizeBytes, setMaxImageSizeBytes] = useState(MAX_POD_CHAT_IMAGE_BYTES);
  const [maxVoiceSizeBytes, setMaxVoiceSizeBytes] = useState(MAX_POD_CHAT_VOICE_BYTES);
  const [maxImagesPerMessage, setMaxImagesPerMessage] = useState(MAX_POD_CHAT_IMAGES);
  const [maxVoiceDurationSec, setMaxVoiceDurationSec] = useState(MAX_POD_CHAT_VOICE_DURATION_SEC);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [unreadBelowCount, setUnreadBelowCount] = useState(0);
  const [visualViewportMaxHeight, setVisualViewportMaxHeight] = useState<number | null>(null);

  const [replyTarget, setReplyTarget] = useState<PodMessageItem | null>(null);
  const [editingMessage, setEditingMessage] = useState<PodMessageItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PodMessageItem | null>(null);
  const [deletingMessage, setDeletingMessage] = useState(false);

  const [sending, setSending] = useState(false);
  const [pendingOutbound, setPendingOutbound] = useState<OptimisticFailedMessage[]>([]);

  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [activeAudioId, setActiveAudioId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{
    attachment: PodMessageAttachmentItem;
    objectUrl: string;
    isMine: boolean;
    senderName?: string;
  } | null>(null);

  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [jumpingQuoteId, setJumpingQuoteId] = useState<string | null>(null);

  const canPostToPod = isMember && !membershipLost && podStatus === 'active';

  // Online / offline listener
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

  // Adapt panel max-height when mobile on-screen keyboard opens or window resizes
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const updateHeight = () => {
      // Only constrain tightly when viewport height shrinks (e.g. mobile keyboard or short viewport)
      const available = Math.floor(vv.height - 120);
      setVisualViewportMaxHeight(available > 260 ? available : 260);
    };
    updateHeight();
    vv.addEventListener('resize', updateHeight);
    return () => {
      vv.removeEventListener('resize', updateHeight);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  /**
   * Scrolls ONLY the internal message list container — NEVER calls scrollIntoView(),
   * which would jerk the outer browser window and push the composer behind the taskbar.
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

  const applyPageMetadata = useCallback(
    (page: {
      mediaUploadConfigured?: boolean;
      maxImageSizeBytes?: number;
      maxVoiceSizeBytes?: number;
      maxImagesPerMessage?: number;
      maxVoiceDurationSec?: number;
    }) => {
      if (typeof page.mediaUploadConfigured === 'boolean') {
        setMediaUploadConfigured(page.mediaUploadConfigured);
      }
      if (typeof page.maxImageSizeBytes === 'number') {
        setMaxImageSizeBytes(page.maxImageSizeBytes);
      }
      if (typeof page.maxVoiceSizeBytes === 'number') {
        setMaxVoiceSizeBytes(page.maxVoiceSizeBytes);
      }
      if (typeof page.maxImagesPerMessage === 'number') {
        setMaxImagesPerMessage(page.maxImagesPerMessage);
      }
      if (typeof page.maxVoiceDurationSec === 'number') {
        setMaxVoiceDurationSec(page.maxVoiceDurationSec);
      }
    },
    []
  );

  const loadLatestMessages = useCallback(
    async (options?: { signal?: AbortSignal; scrollAfter?: boolean; silent?: boolean }) => {
      if (!podId || !isMember || !isApiConfigured || !currentUserId) return;
      const seq = ++loadSeqRef.current;
      if (!options?.silent) {
        setLoading(true);
      }
      setError(null);
      setMembershipLost(false);
      try {
        const page = await apiClient.fetchPodMessages(podId, {
          limit: 30,
          signal: options?.signal
        });
        if (options?.signal?.aborted || loadSeqRef.current !== seq) return;
        setMessages(page.items);
        setHasMoreOlder(page.hasMoreOlder);
        setHasMoreNewer(false);
        setNextBeforeCursor(page.nextBeforeCursor);
        applyPageMetadata(page);
        setUnreadBelowCount(0);
        if (options?.scrollAfter !== false) {
          scrollListToBottom(false);
        }
      } catch (err) {
        if (options?.signal?.aborted || loadSeqRef.current !== seq) return;
        if (err instanceof ApiClientError && err.statusCode === 403) {
          setMembershipLost(true);
          setMessages([]);
          onMembershipRevokedRef.current?.();
          return;
        }
        setError(formatApiErrorForUi(err).error);
      } finally {
        if (!options?.signal?.aborted && loadSeqRef.current === seq) {
          setLoading(false);
        }
      }
    },
    [podId, isMember, currentUserId, applyPageMetadata, scrollListToBottom]
  );

  // Reset & load ONLY when podId, isMember, or currentUserId actually changes (prevents blinking!)
  useEffect(() => {
    setMessages([]);
    setReplyTarget(null);
    setEditingMessage(null);
    setDeleteTarget(null);
    setPendingOutbound([]);
    setActiveAudioId(null);
    setLightboxImage(null);
    setHasMoreNewer(false);
    setHasMoreOlder(false);
    setNextBeforeCursor(null);
    setUnreadBelowCount(0);
    lastReportedCountRef.current = -1;
    lastReportedLatestKeyRef.current = '';

    if (!isMember || !podId || !currentUserId) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    void loadLatestMessages({ signal: controller.signal, scrollAfter: true });
    return () => controller.abort();
  }, [podId, isMember, currentUserId, loadLatestMessages]);

  // Background polling for new messages, edits, and deletions (silent — never flickers skeleton!)
  useEffect(() => {
    if (!isMember || membershipLost || !podId || !isApiConfigured || !isOnline || hasMoreNewer) {
      return;
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void apiClient
        .fetchPodMessages(podId, { limit: 30 })
        .then((page) => {
          applyPageMetadata(page);
          setMessages((prev) => {
            const prevIds = new Set(prev.map((m) => m.id));
            const newlyArrived = page.items.filter((m) => !prevIds.has(m.id));
            const merged = mergePolledMessages(prev, page.items);
            if (newlyArrived.length > 0) {
              if (isNearBottomRef.current) {
                scrollListToBottom(true);
              } else {
                setUnreadBelowCount((c) => c + newlyArrived.length);
              }
            }
            return merged;
          });
        })
        .catch((err) => {
          if (err instanceof ApiClientError && err.statusCode === 403) {
            setMembershipLost(true);
            setMessages([]);
            onMembershipRevokedRef.current?.();
          }
        });
    }, 6000);

    return () => window.clearInterval(timer);
  }, [isMember, membershipLost, podId, isOnline, hasMoreNewer, applyPageMetadata, scrollListToBottom]);

  const handleLoadOlderMessages = useCallback(async () => {
    if (!podId || !hasMoreOlder || !nextBeforeCursor || loadingOlder) return;
    const container = listRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;
    const prevScrollTop = container?.scrollTop ?? 0;

    setLoadingOlder(true);
    setError(null);
    try {
      const older = await apiClient.fetchPodMessages(podId, {
        limit: 30,
        beforeCreatedAt: nextBeforeCursor.createdAt,
        beforeId: nextBeforeCursor.id
      });
      setMessages((prev) => mergePolledMessages(older.items, prev));
      setHasMoreOlder(older.hasMoreOlder);
      setNextBeforeCursor(older.nextBeforeCursor);

      window.requestAnimationFrame(() => {
        if (container) {
          const delta = container.scrollHeight - prevScrollHeight;
          container.scrollTop = prevScrollTop + delta;
        }
      });
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 403) {
        setMembershipLost(true);
        onMembershipRevokedRef.current?.();
        return;
      }
      setError(formatApiErrorForUi(err).error);
    } finally {
      setLoadingOlder(false);
    }
  }, [podId, hasMoreOlder, nextBeforeCursor, loadingOlder]);

  const handleScroll = () => {
    const container = listRef.current;
    if (!container) return;
    const nearBottom = isScrollContainerNearBottom({
      scrollTop: container.scrollTop,
      scrollHeight: container.scrollHeight,
      clientHeight: container.clientHeight
    });
    isNearBottomRef.current = nearBottom;
    if (nearBottom && !hasMoreNewer) {
      setUnreadBelowCount(0);
    }
    if (container.scrollTop <= 48 && hasMoreOlder && !loadingOlder) {
      void handleLoadOlderMessages();
    }
  };

  /**
   * Scrolls ONLY the internal message list to center the target message without
   * scrolling the outer browser window or shifting the composer.
   */
  const highlightTargetMessage = useCallback((targetId: string) => {
    const container = listRef.current;
    const el = messageRefs.current.get(targetId);
    if (!container || !el) return false;

    const containerRect = container.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const relativeTop = elRect.top - containerRect.top + container.scrollTop;
    const targetTop = Math.max(
      0,
      relativeTop - Math.max(0, (container.clientHeight - elRect.height) / 2)
    );
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (typeof container.scrollTo === 'function') {
      container.scrollTo({
        top: targetTop,
        behavior: prefersReducedMotion ? 'auto' : 'smooth'
      });
    } else {
      container.scrollTop = targetTop;
    }

    setHighlightedMessageId(targetId);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedMessageId((curr) => (curr === targetId ? null : curr));
    }, 2400);
    return true;
  }, []);

  const handleJumpToQuotedMessage = useCallback(
    async (reply: NonNullable<PodMessageItem['replyTo']>) => {
      if (!podId || jumpingQuoteId) return;
      if (reply.unavailable) {
        onShowToastRef.current('Original message is no longer available.');
        return;
      }

      if (highlightTargetMessage(reply.id)) {
        return;
      }

      setJumpingQuoteId(reply.id);
      try {
        const around = await apiClient.fetchPodMessages(podId, {
          limit: 30,
          aroundMessageId: reply.id
        });
        if (!around.items.some((m) => m.id === reply.id)) {
          onShowToastRef.current('Original message is no longer available.');
          return;
        }
        setMessages(around.items);
        setHasMoreOlder(around.hasMoreOlder);
        setHasMoreNewer(Boolean(around.hasMoreNewer));
        setNextBeforeCursor(around.nextBeforeCursor);
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            highlightTargetMessage(reply.id);
          });
        });
      } catch (err) {
        if (err instanceof ApiClientError && err.statusCode === 404) {
          onShowToastRef.current('Original message is no longer available.');
          return;
        }
        onShowToastRef.current(formatApiErrorForUi(err).error);
      } finally {
        setJumpingQuoteId(null);
      }
    },
    [podId, jumpingQuoteId, highlightTargetMessage]
  );

  const executeSend = async (params: {
    clientMutationId: string;
    body: string;
    attachmentIds: string[];
    replyToMessageId: string | null;
  }): Promise<boolean> => {
    if (!podId || !canPostToPod) return false;
    setSending(true);
    setPendingOutbound((prev) => {
      const exists = prev.some((p) => p.clientMutationId === params.clientMutationId);
      if (exists) {
        return prev.map((p) =>
          p.clientMutationId === params.clientMutationId
            ? { ...p, status: 'sending', error: undefined }
            : p
        );
      }
      return [
        ...prev,
        {
          ...params,
          status: 'sending',
          createdAt: new Date().toISOString()
        }
      ];
    });
    scrollListToBottom(true);

    try {
      const sent = await apiClient.sendPodMessage(podId, {
        body: params.body,
        attachmentIds: params.attachmentIds,
        replyToMessageId: params.replyToMessageId,
        clientMutationId: params.clientMutationId
      });
      setPendingOutbound((prev) =>
        prev.filter((p) => p.clientMutationId !== params.clientMutationId)
      );
      if (hasMoreNewer) {
        await loadLatestMessages({ scrollAfter: true, silent: true });
      } else {
        setMessages((prev) => mergePolledMessages(prev, [sent]));
        scrollListToBottom(true);
      }
      setReplyTarget(null);
      return true;
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 403) {
        setPendingOutbound((prev) =>
          prev.filter((p) => p.clientMutationId !== params.clientMutationId)
        );
        setMembershipLost(true);
        onMembershipRevokedRef.current?.();
        return false;
      }
      const msg = formatApiErrorForUi(err).error;
      setPendingOutbound((prev) =>
        prev.map((p) =>
          p.clientMutationId === params.clientMutationId
            ? { ...p, status: 'failed', error: msg }
            : p
        )
      );
      return false;
    } finally {
      setSending(false);
    }
  };

  const handleSendFromComposer = async (payload: {
    body: string;
    attachmentIds: string[];
    replyToMessageId: string | null;
  }): Promise<boolean> => {
    return executeSend({
      clientMutationId: createClientMutationId(),
      body: payload.body,
      attachmentIds: payload.attachmentIds,
      replyToMessageId: payload.replyToMessageId
    });
  };

  const handleSaveEdit = async (messageId: string, body: string): Promise<boolean> => {
    if (!podId || !canPostToPod) return false;
    setSending(true);
    try {
      const updated = await apiClient.editPodMessage(podId, messageId, { body });
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setEditingMessage(null);
      onShowToastRef.current('Message updated');
      return true;
    } catch (err) {
      onShowToastRef.current(formatApiErrorForUi(err).error);
      return false;
    } finally {
      setSending(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!podId || !deleteTarget || deletingMessage) return;
    setDeletingMessage(true);
    try {
      const deleted = await apiClient.deletePodMessage(podId, deleteTarget.id);
      setMessages((prev) => prev.map((m) => (m.id === deleted.id ? deleted : m)));
      if (editingMessage?.id === deleted.id) setEditingMessage(null);
      if (replyTarget?.id === deleted.id) setReplyTarget(null);
      setDeleteTarget(null);
      onShowToastRef.current('Message deleted');
    } catch (err) {
      onShowToastRef.current(formatApiErrorForUi(err).error);
    } finally {
      setDeletingMessage(false);
    }
  };

  const handleCopyMessage = async (msg: PodMessageItem) => {
    if (!canCopyMessageText(msg)) return;
    try {
      await navigator.clipboard.writeText(msg.body);
      setCopiedMessageId(msg.id);
      onShowToastRef.current('Message copied');
      window.setTimeout(() => {
        setCopiedMessageId((curr) => (curr === msg.id ? null : curr));
      }, 1500);
    } catch {
      onShowToastRef.current('Unable to copy text in this browser.');
    }
  };

  const displayEntries = useMemo(() => buildChatDisplayEntries(messages), [messages]);

  // Notify parent of message count & latest preview ONLY when values genuinely change
  useEffect(() => {
    if (loading) return;
    if (lastReportedCountRef.current !== messages.length) {
      lastReportedCountRef.current = messages.length;
      onMessageCountChangeRef.current?.(messages.length);
    }
    const latestMsg = messages.length > 0 ? messages[messages.length - 1] : undefined;
    const latestKey = latestMsg
      ? `${latestMsg.id}:${latestMsg.editedAt ?? ''}:${latestMsg.deletedAt ?? ''}`
      : 'empty';
    if (lastReportedLatestKeyRef.current !== latestKey) {
      lastReportedLatestKeyRef.current = latestKey;
      onLatestMessageChangeRef.current?.(podId, toLatestPreview(latestMsg));
    }
  }, [loading, messages, podId]);

  if (!isMember || membershipLost) {
    return (
      <div className="card-float p-8 text-center space-y-3">
        <div className="w-11 h-11 rounded-full bg-wineSoft text-wine inline-flex items-center justify-center mx-auto">
          <ShieldAlert size={20} aria-hidden="true" />
        </div>
        <h2 className="font-serif text-lg font-semibold text-ink">
          Conversation restricted to Pod members
        </h2>
        <p className="text-xs text-slateWarm max-w-md mx-auto leading-relaxed">
          {membershipLost
            ? `Your membership in ${podName} has ended, so messages and shared media are no longer accessible.`
            : `Join ${podName} to read and participate in this Course Pod conversation.`}
        </p>
      </div>
    );
  }

  return (
    <div
      style={
        visualViewportMaxHeight !== null ? { maxHeight: `${visualViewportMaxHeight}px` } : undefined
      }
      className={`card-float overflow-hidden flex flex-col min-w-0 max-w-full ${heightClassName}`}
    >
      {/* Header */}
      <div className="px-4 sm:px-5 py-3 border-b border-divider/60 bg-white flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-ink truncate">Pod Conversation</h2>
          <p className="text-2xs sm:text-xs text-slateWarm truncate">
            Private to current members of {podName}
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadLatestMessages({ scrollAfter: true, silent: true })}
          aria-label="Refresh pod conversation"
          className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
        >
          <RefreshCw
            size={12}
            className={loading ? 'animate-spin motion-reduce:animate-none' : ''}
            aria-hidden="true"
          />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>

      {/* Offline / Reconnecting Banner */}
      {!isOnline ? (
        <div
          role="status"
          className="px-4 py-2 bg-oatSoft border-b border-divider/60 text-xs text-ink flex items-center gap-2 shrink-0"
        >
          <WifiOff size={13} className="text-wine shrink-0" aria-hidden="true" />
          <span>You are offline. Reconnect to send new messages or load updates.</span>
        </div>
      ) : null}

      {/* Conversation Fetch Error */}
      {error ? (
        <div
          role="alert"
          className="mx-3 sm:mx-4 mt-3 px-4 py-3 rounded-2xl bg-wineSoft/75 border border-wine/20 text-xs text-ink flex items-center justify-between gap-3 shrink-0"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadLatestMessages({ scrollAfter: false })}
            className="font-semibold text-wine underline cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* Independently Scrollable Message List */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          ref={listRef}
          onScroll={handleScroll}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-3 sm:px-5 py-4 space-y-2 bg-body/55"
        >
          {hasMoreOlder ? (
            <div className="text-center pb-2">
              <button
                type="button"
                disabled={loadingOlder}
                onClick={() => void handleLoadOlderMessages()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white border border-divider/70 hover:bg-oatSoft text-xs font-semibold text-ink cursor-pointer disabled:opacity-50"
              >
                {loadingOlder ? (
                  <Loader2 size={12} className="animate-spin motion-reduce:animate-none" />
                ) : null}
                <span>{loadingOlder ? 'Loading earlier messages...' : 'Load earlier messages'}</span>
              </button>
            </div>
          ) : null}

          {loading ? (
            <PodMessagesSkeleton />
          ) : displayEntries.length > 0 || pendingOutbound.length > 0 ? (
            <>
              {displayEntries.map((entry) => {
                if (entry.type === 'date_separator') {
                  return (
                    <div
                      key={entry.key}
                      className="flex items-center justify-center py-3"
                      role="separator"
                      aria-label={entry.label}
                    >
                      <span className="px-3 py-1 rounded-full bg-oat/90 text-2xs font-semibold text-slateWarm">
                        {entry.label}
                      </span>
                    </div>
                  );
                }

                const { message: msg, showSenderHeader, isGroupedWithPrev } = entry;
                const isHighlighted = highlightedMessageId === msg.id;
                const imageAttachments = msg.attachments.filter((a) => a.kind === 'image');
                const voiceAttachment = msg.attachments.find((a) => a.kind === 'voice_note') ?? null;
                const allowCopy = canCopyMessageText(msg);
                const allowEdit = canEditPodMessage(msg, canPostToPod);
                const allowDelete = canDeletePodMessage(msg);
                const hasAnyActions = !msg.isDeleted && (canPostToPod || allowCopy || allowEdit || allowDelete);

                return (
                  <div
                    key={entry.key}
                    ref={(el) => {
                      if (el) messageRefs.current.set(msg.id, el);
                      else messageRefs.current.delete(msg.id);
                    }}
                    data-message-id={msg.id}
                    className={`flex flex-col min-w-0 ${msg.isMine ? 'items-end' : 'items-start'} ${
                      isGroupedWithPrev ? 'pt-0.5' : 'pt-2'
                    }`}
                  >
                    <div
                      className={`relative max-w-[92%] sm:max-w-[78%] min-w-0 rounded-2xl px-4 py-3 space-y-1.5 transition-all duration-300 motion-reduce:transition-none ${
                        msg.isDeleted
                          ? 'bg-oatSoft/90 border border-divider/60 text-stoneWarm italic'
                          : msg.isMine
                            ? 'bg-wine text-white rounded-br-md shadow-[0_2px_10px_-4px_rgba(68,2,15,0.22)]'
                            : 'bg-white border border-divider/70 text-ink rounded-bl-md shadow-[0_2px_10px_-4px_rgba(29,25,23,0.06)]'
                      } ${
                        isHighlighted
                          ? 'ring-2 ring-wine ring-offset-2 ring-offset-body shadow-md'
                          : ''
                      }`}
                    >
                      {/* Sender + Timestamp Header */}
                      {showSenderHeader || msg.isDeleted ? (
                        <div className="flex items-center justify-between gap-3 text-2xs">
                          <span
                            className={`font-bold truncate ${
                              msg.isDeleted
                                ? 'text-slateWarm not-italic'
                                : msg.isMine
                                  ? 'text-white/95'
                                  : 'text-wine'
                            }`}
                          >
                            {msg.isMine ? 'You' : msg.sender.fullName}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {msg.editedAt && !msg.isDeleted ? (
                              <span
                                className={`text-2xs ${
                                  msg.isMine ? 'text-white/75' : 'text-stoneWarm'
                                }`}
                              >
                                Edited
                              </span>
                            ) : null}
                            <span
                              className={
                                msg.isDeleted
                                  ? 'text-stoneWarm not-italic'
                                  : msg.isMine
                                    ? 'text-white/75'
                                    : 'text-stoneWarm'
                              }
                            >
                              {formatMessageTimestamp(msg.createdAt)}
                            </span>
                          </div>
                        </div>
                      ) : null}

                      {/* Quoted Reply Chip */}
                      {msg.replyTo && !msg.isDeleted ? (
                        <button
                          type="button"
                          disabled={jumpingQuoteId === msg.replyTo.id}
                          onClick={() => void handleJumpToQuotedMessage(msg.replyTo!)}
                          aria-label={
                            msg.replyTo.unavailable
                              ? 'Original message is no longer available'
                              : `Jump to quoted message from ${msg.replyTo.senderName}`
                          }
                          className={`w-full text-left px-3 py-1.5 rounded-xl text-2xs border-l-2 transition-colors cursor-pointer disabled:opacity-70 ${
                            msg.isMine
                              ? 'bg-white/14 hover:bg-white/22 border-white/65 text-white/95'
                              : 'bg-body hover:bg-oatSoft border-wine/55 text-slateWarm'
                          }`}
                        >
                          <p className="font-semibold flex items-center justify-between gap-2">
                            <span className="truncate">{msg.replyTo.senderName}</span>
                            {jumpingQuoteId === msg.replyTo.id ? (
                              <span className="text-2xs opacity-80 shrink-0">Locating...</span>
                            ) : null}
                          </p>
                          <p className="truncate opacity-90">{msg.replyTo.bodyPreview}</p>
                        </button>
                      ) : null}

                      {/* Message Content OR Deleted Placeholder */}
                      {msg.isDeleted ? (
                        <p className="text-xs leading-relaxed">This message was deleted.</p>
                      ) : (
                        <>
                          {/* Voice Note Attachment */}
                          {voiceAttachment ? (
                            <PodAudioPlayer
                              podId={podId}
                              attachment={voiceAttachment}
                              isMine={msg.isMine}
                              activeAudioId={activeAudioId}
                              onActivate={setActiveAudioId}
                            />
                          ) : null}

                          {/* Image Attachments */}
                          {imageAttachments.length > 0 ? (
                            <div
                              className={`grid gap-1.5 pt-0.5 ${
                                imageAttachments.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                              }`}
                            >
                              {imageAttachments.map((att) => (
                                <PodImageThumbnail
                                  key={att.id}
                                  podId={podId}
                                  attachment={att}
                                  isSingle={imageAttachments.length === 1}
                                  isMine={msg.isMine}
                                  onOpenLightbox={({ attachment, objectUrl }) =>
                                    setLightboxImage({
                                      attachment,
                                      objectUrl,
                                      isMine: msg.isMine,
                                      senderName: msg.isMine ? 'You' : msg.sender.fullName
                                    })
                                  }
                                />
                              ))}
                            </div>
                          ) : null}

                          {/* Text Body */}
                          {msg.body ? (
                            <p className="text-xs sm:text-sm whitespace-pre-wrap break-words leading-relaxed">
                              {msg.body}
                            </p>
                          ) : null}

                          {/* Always-Accessible Inline Touch & Keyboard Action Strip */}
                          {hasAnyActions || !showSenderHeader ? (
                            <div
                              role="group"
                              aria-label={`Actions for ${msg.isMine ? 'your message' : msg.sender.firstName}'s message`}
                              className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-1 text-2xs ${
                                msg.isMine ? 'text-white/80' : 'text-stoneWarm'
                              }`}
                            >
                              <div className="flex flex-wrap items-center gap-3">
                                {canPostToPod ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingMessage(null);
                                      setReplyTarget(msg);
                                    }}
                                    aria-label={`Reply to ${msg.isMine ? 'your message' : msg.sender.firstName}`}
                                    className={`inline-flex items-center gap-1 min-h-[26px] font-semibold transition-colors cursor-pointer ${
                                      msg.isMine ? 'hover:text-white' : 'hover:text-wine'
                                    }`}
                                  >
                                    <Reply size={11} aria-hidden="true" />
                                    <span>Reply</span>
                                  </button>
                                ) : null}
                                {allowCopy ? (
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyMessage(msg)}
                                    aria-label="Copy message text"
                                    className={`inline-flex items-center gap-1 min-h-[26px] font-medium transition-colors cursor-pointer ${
                                      msg.isMine ? 'hover:text-white' : 'hover:text-ink'
                                    }`}
                                  >
                                    {copiedMessageId === msg.id ? (
                                      <Check size={11} aria-hidden="true" />
                                    ) : (
                                      <Copy size={11} aria-hidden="true" />
                                    )}
                                    <span>{copiedMessageId === msg.id ? 'Copied' : 'Copy'}</span>
                                  </button>
                                ) : null}
                                {allowEdit ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplyTarget(null);
                                      setEditingMessage(msg);
                                    }}
                                    aria-label="Edit message"
                                    className="inline-flex items-center gap-1 min-h-[26px] font-semibold hover:text-white transition-colors cursor-pointer"
                                  >
                                    <Pencil size={11} aria-hidden="true" />
                                    <span>Edit</span>
                                  </button>
                                ) : null}
                                {allowDelete ? (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(msg)}
                                    aria-label="Delete message"
                                    className="inline-flex items-center gap-1 min-h-[26px] font-semibold hover:text-white transition-colors cursor-pointer"
                                  >
                                    <Trash2 size={11} aria-hidden="true" />
                                    <span>Delete</span>
                                  </button>
                                ) : null}
                              </div>

                              {!showSenderHeader ? (
                                <div className="flex items-center gap-1.5 text-2xs shrink-0">
                                  {msg.editedAt ? <span>Edited</span> : null}
                                  <span>{formatMessageTimestamp(msg.createdAt)}</span>
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Optimistic Sending / Failed Outbound Bubbles */}
              {pendingOutbound.map((item) => (
                <div key={item.clientMutationId} className="flex flex-col items-end pt-1">
                  <div className="max-w-[92%] sm:max-w-[78%] rounded-2xl rounded-br-md px-4 py-3 bg-wine/85 text-white space-y-1.5">
                    <p className="text-xs sm:text-sm whitespace-pre-wrap break-words leading-relaxed">
                      {item.body ||
                        (item.attachmentIds.length > 0 ? 'Sending attachment...' : 'Sending...')}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-2xs text-white/90">
                      {item.status === 'sending' ? (
                        <span className="inline-flex items-center gap-1">
                          <Loader2 size={11} className="animate-spin motion-reduce:animate-none" />
                          <span>Sending...</span>
                        </span>
                      ) : (
                        <>
                          <span>{item.error ?? 'Failed to send'}</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void executeSend(item)}
                              className="font-semibold underline cursor-pointer"
                            >
                              Retry
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingOutbound((prev) =>
                                  prev.filter((p) => p.clientMutationId !== item.clientMutationId)
                                )
                              }
                              className="opacity-80 hover:opacity-100 underline cursor-pointer"
                            >
                              Discard
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </>
          ) : (
            <div className="py-12 px-4 text-center space-y-2">
              <div className="w-11 h-11 rounded-full bg-oat text-wine inline-flex items-center justify-center mx-auto">
                <MessageSquare size={20} aria-hidden="true" />
              </div>
              <p className="text-sm font-bold text-ink">Start the pod conversation</p>
              <p className="text-xs text-slateWarm max-w-sm mx-auto leading-relaxed">
                Coordinate your next check-in, share a photo of a worked problem, or send a quick voice note below.
              </p>
            </div>
          )}
        </div>

        {/* Jump to Latest Pill (when reading older history or after jumping to an older quoted message) */}
        {hasMoreNewer || unreadBelowCount > 0 ? (
          <div className="absolute bottom-3 right-3 sm:right-4 z-20">
            <button
              type="button"
              onClick={() => {
                if (hasMoreNewer) {
                  void loadLatestMessages({ scrollAfter: true, silent: true });
                } else {
                  scrollListToBottom(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold shadow-md cursor-pointer"
            >
              <ArrowDown size={13} aria-hidden="true" />
              <span>
                {hasMoreNewer
                  ? 'Jump to latest'
                  : `${unreadBelowCount} new ${unreadBelowCount === 1 ? 'message' : 'messages'}`}
              </span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Redesigned AcadHub Composer */}
      <PodMessageComposer
        podId={podId}
        podName={podName}
        canPostToPod={canPostToPod}
        isOnline={isOnline}
        mediaUploadConfigured={mediaUploadConfigured}
        maxImageSizeBytes={maxImageSizeBytes}
        maxVoiceSizeBytes={maxVoiceSizeBytes}
        maxImagesPerMessage={maxImagesPerMessage}
        maxVoiceDurationSec={maxVoiceDurationSec}
        replyTarget={replyTarget}
        editingMessage={editingMessage}
        sending={sending}
        onCancelReply={() => setReplyTarget(null)}
        onCancelEdit={() => setEditingMessage(null)}
        onSendMessage={handleSendFromComposer}
        onSaveEdit={handleSaveEdit}
      />

      {/* Image Lightbox Viewer */}
      <PodImageLightboxModal image={lightboxImage} onClose={() => setLightboxImage(null)} />

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this message?"
        description="This removes the message content and any attached photo or voice note for everyone in the pod. Replies to this message will show that it was deleted."
        confirmLabel="Delete Message"
        cancelLabel="Keep Message"
        submitting={deletingMessage}
        onCancel={() => {
          if (!deletingMessage) setDeleteTarget(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}

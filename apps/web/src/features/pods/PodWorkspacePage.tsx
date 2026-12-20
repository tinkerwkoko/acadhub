import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Crown,
  ExternalLink,
  FileText,
  LayoutGrid,
  Link2,
  Lock,
  LogOut,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Reply,
  Send,
  Share2,
  StickyNote,
  Trash2,
  UserMinus,
  Users,
  X
} from 'lucide-react';
import { PodDetailSkeleton } from '../../components/Skeletons';
import { useSession } from '../../context/SessionContext';
import {
  ApiClientError,
  apiClient,
  isApiConfigured,
  type CoursePodDetail,
  type PodAvailableCourseMaterial,
  type PodMessageItem,
  type PodSharedLinkItem,
  type PodSharedMaterialItem,
  type PodSharedNoteItem,
  type PodStatus
} from '../../lib/apiClient';
import { formatBytesReadable, formatShortDate } from '../library/libraryController';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import {
  buildUpdatePodPayload,
  canJoinPod,
  canLeavePod,
  canRemoveMember,
  getDisplayInitials,
  getJoinPolicyLabel,
  type EditPodFormState
} from './podsController';

type WorkspaceTabKey = 'overview' | 'materials' | 'links' | 'notes' | 'messages' | 'members';

const WORKSPACE_TABS: ReadonlyArray<{
  key: WorkspaceTabKey;
  label: string;
  icon: typeof LayoutGrid;
}> = [
  { key: 'overview', label: 'Overview', icon: LayoutGrid },
  { key: 'materials', label: 'Materials', icon: FileText },
  { key: 'links', label: 'Links', icon: Link2 },
  { key: 'notes', label: 'Notes', icon: StickyNote },
  { key: 'messages', label: 'Messages', icon: MessageSquare },
  { key: 'members', label: 'Members', icon: Users }
];

const MAX_MEMBER_OPTIONS = [2, 3, 4, 5] as const;

export function validatePodLinkForm(input: {
  title: string;
  url: string;
  description?: string;
}):
  | { ok: true; title: string; url: string; description: string | null }
  | { ok: false; error: string } {
  const title = input.title.trim();
  const url = input.url.trim();
  const description = input.description?.trim() ?? '';

  if (!title) return { ok: false, error: 'Enter a clear title for the link.' };
  if (title.length > 140) return { ok: false, error: 'Link title must be 140 characters or fewer.' };

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, error: 'Enter a valid link starting with https:// or http://.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only http:// and https:// links are supported.' };
  }
  if (description.length > 400) {
    return { ok: false, error: 'Description must be 400 characters or fewer.' };
  }

  return { ok: true, title, url: parsed.toString(), description: description || null };
}

export function validatePodNoteForm(input: {
  title: string;
  content: string;
}): { ok: true; title: string; content: string } | { ok: false; error: string } {
  const title = input.title.trim();
  const content = input.content.trim();
  if (!title) return { ok: false, error: 'Enter a title for this shared note.' };
  if (title.length > 140) return { ok: false, error: 'Note title must be 140 characters or fewer.' };
  if (!content) return { ok: false, error: 'Write the note content before sharing.' };
  if (content.length > 8000) {
    return { ok: false, error: 'Note content must be 8,000 characters or fewer.' };
  }
  return { ok: true, title, content };
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

export function PodWorkspacePage() {
  const { podId } = useParams();
  const location = useLocation();
  const { isAuthenticated, authLoading, refreshPods, showToast } = useSession();

  const returnState = location.state as { fromTab?: 'mine' | 'discover' } | null;
  const backPath =
    returnState?.fromTab === 'discover' ? '/app/pods-partners?tab=discover' : '/app/pods-partners';

  const [activeTab, setActiveTab] = useState<WorkspaceTabKey>('overview');
  const [pod, setPod] = useState<CoursePodDetail | null>(null);
  const [loading, setLoading] = useState<boolean>(isApiConfigured);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Membership & pod edit actions
  const [membershipBusy, setMembershipBusy] = useState<'join' | 'leave' | 'edit' | 'remove' | null>(
    null
  );
  const [membershipError, setMembershipError] = useState<string | null>(null);
  const [editingPod, setEditingPod] = useState(false);
  const [editPodForm, setEditPodForm] = useState<EditPodFormState>({
    name: '',
    description: '',
    checkInSlot: '',
    maxMembers: 5,
    status: 'active'
  });

  // Workspace resources (members only)
  const [resourcesLoading, setResourcesLoading] = useState(false);
  const [resourcesError, setResourcesError] = useState<string | null>(null);
  const [sharedMaterials, setSharedMaterials] = useState<PodSharedMaterialItem[]>([]);
  const [availableMaterials, setAvailableMaterials] = useState<PodAvailableCourseMaterial[]>([]);
  const [links, setLinks] = useState<PodSharedLinkItem[]>([]);
  const [notes, setNotes] = useState<PodSharedNoteItem[]>([]);

  // Share material form
  const [selectedMaterialId, setSelectedMaterialId] = useState('');
  const [materialShareNote, setMaterialShareNote] = useState('');
  const [sharingMaterial, setSharingMaterial] = useState(false);

  // Links form state
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkDesc, setLinkDesc] = useState('');
  const [linkFormError, setLinkFormError] = useState<string | null>(null);
  const [savingLink, setSavingLink] = useState(false);
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [editLinkTitle, setEditLinkTitle] = useState('');
  const [editLinkUrl, setEditLinkUrl] = useState('');
  const [editLinkDesc, setEditLinkDesc] = useState('');

  // Shared notes form state
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteFormError, setNoteFormError] = useState<string | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editNoteTitle, setEditNoteTitle] = useState('');
  const [editNoteContent, setEditNoteContent] = useState('');
  const [busyResourceId, setBusyResourceId] = useState<string | null>(null);

  // Persistent paginated pod messages
  const [messages, setMessages] = useState<PodMessageItem[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [nextBeforeCursor, setNextBeforeCursor] = useState<{
    createdAt: string;
    id: string;
  } | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [messageInput, setMessageInput] = useState('');
  const [replyTarget, setReplyTarget] = useState<PodMessageItem | null>(null);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [sendMessageError, setSendMessageError] = useState<string | null>(null);
  const [lastFailedDraft, setLastFailedDraft] = useState<string | null>(null);

  const messagesListRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadPod = useCallback(
    async (signal?: AbortSignal) => {
      if (!podId || !isApiConfigured) return;
      setLoading(true);
      setNotFound(false);
      setLoadError(null);
      try {
        const detail = await apiClient.fetchPodDetail(podId, signal);
        if (signal?.aborted) return;
        setPod(detail);
      } catch (err) {
        if (signal?.aborted) return;
        if (err instanceof ApiClientError && err.statusCode === 404) {
          setPod(null);
          setNotFound(true);
          return;
        }
        setPod(null);
        setLoadError(formatApiErrorForUi(err).error);
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [podId]
  );

  useEffect(() => {
    if (authLoading || !isAuthenticated) return;
    if (!podId) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    void loadPod(controller.signal);
    return () => controller.abort();
  }, [authLoading, isAuthenticated, podId, reloadTick, loadPod]);

  const loadWorkspaceResources = useCallback(
    async (signal?: AbortSignal) => {
      if (!podId || !pod?.isMember || !isApiConfigured) return;
      setResourcesLoading(true);
      setResourcesError(null);
      try {
        const [materialsRes, linksRes, notesRes] = await Promise.all([
          apiClient.fetchPodMaterials(podId, signal),
          apiClient.fetchPodLinks(podId, signal),
          apiClient.fetchPodNotes(podId, signal)
        ]);
        if (signal?.aborted) return;
        setSharedMaterials(materialsRes.items);
        setAvailableMaterials(materialsRes.availableCourseMaterials);
        setLinks(linksRes);
        setNotes(notesRes);
      } catch (err) {
        if (signal?.aborted) return;
        setResourcesError(formatApiErrorForUi(err).error);
      } finally {
        if (!signal?.aborted) {
          setResourcesLoading(false);
        }
      }
    },
    [podId, pod?.isMember]
  );

  const loadInitialMessages = useCallback(
    async (signal?: AbortSignal) => {
      if (!podId || !pod?.isMember || !isApiConfigured) return;
      setMessagesLoading(true);
      setMessagesError(null);
      try {
        const page = await apiClient.fetchPodMessages(podId, { limit: 30, signal });
        if (signal?.aborted) return;
        setMessages(page.items);
        setHasMoreOlder(page.hasMoreOlder);
        setNextBeforeCursor(page.nextBeforeCursor);
      } catch (err) {
        if (signal?.aborted) return;
        setMessagesError(formatApiErrorForUi(err).error);
      } finally {
        if (!signal?.aborted) {
          setMessagesLoading(false);
        }
      }
    },
    [podId, pod?.isMember]
  );

  useEffect(() => {
    if (!pod?.isMember || !podId) {
      setSharedMaterials([]);
      setAvailableMaterials([]);
      setLinks([]);
      setNotes([]);
      setMessages([]);
      setHasMoreOlder(false);
      setNextBeforeCursor(null);
      return;
    }
    const controller = new AbortController();
    void loadWorkspaceResources(controller.signal);
    void loadInitialMessages(controller.signal);
    return () => controller.abort();
  }, [pod?.id, pod?.isMember, podId, loadWorkspaceResources, loadInitialMessages]);

  // Incremental polling for new messages while Messages tab is active (no full-page reload)
  const latestMessageTimestamp = useMemo(
    () => (messages.length > 0 ? messages[messages.length - 1]?.createdAt : undefined),
    [messages]
  );

  useEffect(() => {
    if (activeTab !== 'messages' || !pod?.isMember || !podId || !isApiConfigured) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void apiClient
        .fetchPodMessages(podId, {
          limit: 30,
          ...(latestMessageTimestamp ? { afterCreatedAt: latestMessageTimestamp } : {})
        })
        .then((page) => {
          if (page.items.length === 0) return;
          setMessages((prev) => {
            const seen = new Set(prev.map((m) => m.id));
            const fresh = page.items.filter((m) => !seen.has(m.id));
            if (fresh.length === 0) return prev;
            return [...prev, ...fresh];
          });
        })
        .catch(() => {
          // Silent background poll retry on next tick
        });
    }, 8000);
    return () => window.clearInterval(timer);
  }, [activeTab, pod?.isMember, podId, latestMessageTimestamp]);

  const handleLoadOlderMessages = useCallback(async () => {
    if (!podId || !hasMoreOlder || !nextBeforeCursor || loadingOlder) return;
    const container = messagesListRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;
    const prevScrollTop = container?.scrollTop ?? 0;

    setLoadingOlder(true);
    setMessagesError(null);
    try {
      const older = await apiClient.fetchPodMessages(podId, {
        limit: 30,
        beforeCreatedAt: nextBeforeCursor.createdAt,
        beforeId: nextBeforeCursor.id
      });
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const uniqueOlder = older.items.filter((m) => !seen.has(m.id));
        return [...uniqueOlder, ...prev];
      });
      setHasMoreOlder(older.hasMoreOlder);
      setNextBeforeCursor(older.nextBeforeCursor);

      window.requestAnimationFrame(() => {
        if (container) {
          const delta = container.scrollHeight - prevScrollHeight;
          container.scrollTop = prevScrollTop + delta;
        }
      });
    } catch (err) {
      setMessagesError(formatApiErrorForUi(err).error);
    } finally {
      setLoadingOlder(false);
    }
  }, [podId, hasMoreOlder, nextBeforeCursor, loadingOlder]);

  const handleMessagesScroll = () => {
    const container = messagesListRef.current;
    if (!container || !hasMoreOlder || loadingOlder) return;
    if (container.scrollTop <= 40) {
      void handleLoadOlderMessages();
    }
  };

  const handleJoinHere = async () => {
    if (!pod || membershipBusy) return;
    setMembershipBusy('join');
    setMembershipError(null);
    try {
      const joined = await apiClient.joinPod(pod.id);
      setPod(joined);
      void refreshPods();
      showToast(`Joined ${joined.name}`);
    } catch (err) {
      const msg = formatApiErrorForUi(err).error;
      setMembershipError(msg);
      showToast(msg);
    } finally {
      setMembershipBusy(null);
    }
  };

  const handleLeaveHere = async () => {
    if (!pod || membershipBusy) return;
    setMembershipBusy('leave');
    setMembershipError(null);
    try {
      await apiClient.leavePod(pod.id);
      void refreshPods();
      showToast(`Left ${pod.name}`);
      await loadPod();
    } catch (err) {
      const msg = formatApiErrorForUi(err).error;
      setMembershipError(msg);
      showToast(msg);
    } finally {
      setMembershipBusy(null);
    }
  };

  const handleStartEditPod = () => {
    if (!pod) return;
    setEditPodForm({
      name: pod.name,
      description: pod.description ?? '',
      checkInSlot: pod.checkInSlot,
      maxMembers: pod.maxMembers,
      status: pod.status
    });
    setMembershipError(null);
    setEditingPod(true);
  };

  const handleSavePodEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pod || membershipBusy) return;
    const built = buildUpdatePodPayload(pod, editPodForm);
    if (!built.ok) {
      setMembershipError(built.error);
      return;
    }

    setMembershipBusy('edit');
    setMembershipError(null);
    try {
      const updated = await apiClient.updatePod(pod.id, built.payload);
      setPod(updated);
      setEditingPod(false);
      void refreshPods();
      showToast('Course Pod updated');
    } catch (err) {
      setMembershipError(formatApiErrorForUi(err).error);
    } finally {
      setMembershipBusy(null);
    }
  };

  const handleRemoveMember = async (memberUserId: string, fullName: string) => {
    if (!pod || membershipBusy) return;
    setMembershipBusy('remove');
    setMembershipError(null);
    try {
      const updated = await apiClient.removePodMember(pod.id, memberUserId);
      setPod(updated);
      void refreshPods();
      showToast(`Removed ${fullName} from ${pod.name}`);
    } catch (err) {
      const msg = formatApiErrorForUi(err).error;
      setMembershipError(msg);
      showToast(msg);
    } finally {
      setMembershipBusy(null);
    }
  };

  // --- Shared Materials handlers ---

  const handleShareMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!podId || !selectedMaterialId || sharingMaterial) return;
    setSharingMaterial(true);
    try {
      const shared = await apiClient.sharePodMaterial(podId, {
        materialId: selectedMaterialId,
        note: materialShareNote.trim() || null
      });
      setSharedMaterials((prev) => [shared, ...prev]);
      setAvailableMaterials((prev) =>
        prev.map((m) => (m.id === selectedMaterialId ? { ...m, alreadyShared: true } : m))
      );
      setSelectedMaterialId('');
      setMaterialShareNote('');
      showToast(`Shared "${shared.title}" with the pod`);
    } catch (err) {
      showToast(formatApiErrorForUi(err).error);
    } finally {
      setSharingMaterial(false);
    }
  };

  const handleRemoveSharedMaterial = async (item: PodSharedMaterialItem) => {
    if (!podId || busyResourceId) return;
    setBusyResourceId(item.id);
    try {
      await apiClient.removePodSharedMaterial(podId, item.id);
      setSharedMaterials((prev) => prev.filter((m) => m.id !== item.id));
      setAvailableMaterials((prev) =>
        prev.map((m) => (m.id === item.materialId ? { ...m, alreadyShared: false } : m))
      );
      showToast(`Removed "${item.title}" from shared materials`);
    } catch (err) {
      showToast(formatApiErrorForUi(err).error);
    } finally {
      setBusyResourceId(null);
    }
  };

  // --- Shared Links handlers ---

  const handleCreateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!podId || savingLink) return;
    const validated = validatePodLinkForm({
      title: linkTitle,
      url: linkUrl,
      description: linkDesc
    });
    if (!validated.ok) {
      setLinkFormError(validated.error);
      return;
    }

    setSavingLink(true);
    setLinkFormError(null);
    try {
      const created = await apiClient.createPodLink(podId, {
        title: validated.title,
        url: validated.url,
        description: validated.description
      });
      setLinks((prev) => [created, ...prev]);
      setLinkTitle('');
      setLinkUrl('');
      setLinkDesc('');
      showToast('Shared link added to pod');
    } catch (err) {
      setLinkFormError(formatApiErrorForUi(err).error);
    } finally {
      setSavingLink(false);
    }
  };

  const handleStartEditLink = (item: PodSharedLinkItem) => {
    setEditingLinkId(item.id);
    setEditLinkTitle(item.title);
    setEditLinkUrl(item.url);
    setEditLinkDesc(item.description ?? '');
    setLinkFormError(null);
  };

  const handleSaveEditLink = async (e: React.FormEvent, linkId: string) => {
    e.preventDefault();
    if (!podId || savingLink) return;
    const validated = validatePodLinkForm({
      title: editLinkTitle,
      url: editLinkUrl,
      description: editLinkDesc
    });
    if (!validated.ok) {
      setLinkFormError(validated.error);
      return;
    }

    setSavingLink(true);
    setLinkFormError(null);
    try {
      const updated = await apiClient.updatePodLink(podId, linkId, {
        title: validated.title,
        url: validated.url,
        description: validated.description
      });
      setLinks((prev) => prev.map((item) => (item.id === linkId ? updated : item)));
      setEditingLinkId(null);
      showToast('Shared link updated');
    } catch (err) {
      setLinkFormError(formatApiErrorForUi(err).error);
    } finally {
      setSavingLink(false);
    }
  };

  const handleDeleteLink = async (item: PodSharedLinkItem) => {
    if (!podId || busyResourceId) return;
    setBusyResourceId(item.id);
    try {
      await apiClient.deletePodLink(podId, item.id);
      setLinks((prev) => prev.filter((l) => l.id !== item.id));
      if (editingLinkId === item.id) setEditingLinkId(null);
      showToast(`Removed link "${item.title}"`);
    } catch (err) {
      showToast(formatApiErrorForUi(err).error);
    } finally {
      setBusyResourceId(null);
    }
  };

  // --- Shared Notes handlers ---

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!podId || savingNote) return;
    const validated = validatePodNoteForm({ title: noteTitle, content: noteContent });
    if (!validated.ok) {
      setNoteFormError(validated.error);
      return;
    }

    setSavingNote(true);
    setNoteFormError(null);
    try {
      const created = await apiClient.createPodNote(podId, {
        title: validated.title,
        content: validated.content
      });
      setNotes((prev) => [created, ...prev]);
      setNoteTitle('');
      setNoteContent('');
      showToast('Shared note posted to pod');
    } catch (err) {
      setNoteFormError(formatApiErrorForUi(err).error);
    } finally {
      setSavingNote(false);
    }
  };

  const handleStartEditNote = (item: PodSharedNoteItem) => {
    setEditingNoteId(item.id);
    setEditNoteTitle(item.title);
    setEditNoteContent(item.content);
    setNoteFormError(null);
  };

  const handleSaveEditNote = async (e: React.FormEvent, noteId: string) => {
    e.preventDefault();
    if (!podId || savingNote) return;
    const validated = validatePodNoteForm({ title: editNoteTitle, content: editNoteContent });
    if (!validated.ok) {
      setNoteFormError(validated.error);
      return;
    }

    setSavingNote(true);
    setNoteFormError(null);
    try {
      const updated = await apiClient.updatePodNote(podId, noteId, {
        title: validated.title,
        content: validated.content
      });
      setNotes((prev) => prev.map((item) => (item.id === noteId ? updated : item)));
      setEditingNoteId(null);
      showToast('Shared note updated');
    } catch (err) {
      setNoteFormError(formatApiErrorForUi(err).error);
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async (item: PodSharedNoteItem) => {
    if (!podId || busyResourceId) return;
    setBusyResourceId(item.id);
    try {
      await apiClient.deletePodNote(podId, item.id);
      setNotes((prev) => prev.filter((n) => n.id !== item.id));
      if (editingNoteId === item.id) setEditingNoteId(null);
      showToast(`Deleted shared note "${item.title}"`);
    } catch (err) {
      showToast(formatApiErrorForUi(err).error);
    } finally {
      setBusyResourceId(null);
    }
  };

  // --- Messaging handlers ---

  const submitMessage = async (draftText: string) => {
    const clean = draftText.trim();
    if (!podId || !clean || sendingMessage) return;
    setSendingMessage(true);
    setSendMessageError(null);
    setLastFailedDraft(null);
    try {
      const sent = await apiClient.sendPodMessage(podId, {
        body: clean,
        replyToMessageId: replyTarget?.id ?? null
      });
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      setMessageInput('');
      setReplyTarget(null);
      window.requestAnimationFrame(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      });
    } catch (err) {
      setSendMessageError(formatApiErrorForUi(err).error);
      setLastFailedDraft(clean);
    } finally {
      setSendingMessage(false);
    }
  };

  const handleSendMessageForm = (e: React.FormEvent) => {
    e.preventDefault();
    void submitMessage(messageInput);
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Link
          to={backPath}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-wine hover:underline"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Back to Course Pods</span>
        </Link>
        <div className="card-float p-6">
          <PodDetailSkeleton />
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="space-y-6">
        <Link
          to={backPath}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-wine hover:underline"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Back to Course Pods</span>
        </Link>
        <div className="card-float p-10 text-center space-y-3">
          <h1 className="font-serif text-2xl font-semibold text-ink">Course Pod not found</h1>
          <p className="text-sm text-slateWarm max-w-md mx-auto">
            This Course Pod may have been removed or you may not have access to it.
          </p>
          <Link
            to={backPath}
            className="inline-flex px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
          >
            Return to Course Pods
          </Link>
        </div>
      </div>
    );
  }

  if (loadError || !pod) {
    return (
      <div className="space-y-6">
        <Link
          to={backPath}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-wine hover:underline"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Back to Course Pods</span>
        </Link>
        <div role="alert" className="card-float p-8 text-center space-y-3">
          <h1 className="font-serif text-xl font-semibold text-ink">Unable to open Course Pod</h1>
          <p className="text-xs text-slateWarm">{loadError ?? 'Please try again.'}</p>
          <button
            type="button"
            onClick={() => setReloadTick((v) => v + 1)}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-wine text-white text-xs font-semibold cursor-pointer"
          >
            <RefreshCw size={13} aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }

  const shareableMaterials = availableMaterials.filter((m) => !m.alreadyShared);
  const canPostToPod = pod.isMember && pod.status === 'active';

  return (
    <div className="space-y-7">
      {/* Back navigation & Header */}
      <div className="space-y-4">
        <Link
          to={backPath}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-wine hover:underline"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Back to Course Pods</span>
        </Link>

        <div className="card-float p-6 sm:p-7 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1 rounded-full bg-wineSoft text-wineSoftInk font-mono text-xs font-bold">
                  {pod.course.courseCode}
                </span>
                <span className="px-3 py-1 rounded-full bg-oat text-slateWarm text-xs font-semibold">
                  {pod.course.academicLevel} · {pod.course.semester === 'second' ? 'Second' : 'First'} Semester
                </span>
                <span className="px-3 py-1 rounded-full bg-white border border-divider text-ink text-xs font-semibold">
                  {pod.memberCount}/{pod.maxMembers} {pod.memberCount === 1 ? 'member' : 'members'}
                </span>
                {pod.status === 'inactive' ? (
                  <span className="px-3 py-1 rounded-full bg-oat text-stoneWarm text-xs font-semibold">
                    Archived
                  </span>
                ) : null}
                {pod.isMember ? (
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-wine text-white text-xs font-semibold">
                    {pod.myRole === 'leader' ? (
                      <Crown size={12} aria-hidden="true" />
                    ) : (
                      <CheckCircle2 size={12} aria-hidden="true" />
                    )}
                    <span>{pod.myRole === 'leader' ? 'Pod Leader' : 'Member'}</span>
                  </span>
                ) : null}
              </div>

              <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink tracking-tight">
                {pod.name}
              </h1>
              <p className="text-sm text-slateWarm leading-relaxed max-w-2xl">
                {pod.description || pod.course.title}
              </p>
              <div className="flex flex-wrap items-center gap-4 text-xs text-stoneWarm pt-0.5">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar size={13} aria-hidden="true" />
                  <span>Check-in: {pod.checkInSlot}</span>
                </span>
                <span>{getJoinPolicyLabel(pod.joinPolicy)}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {pod.isCreator ? (
                <button
                  type="button"
                  onClick={handleStartEditPod}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer"
                >
                  <Pencil size={13} aria-hidden="true" />
                  <span>Edit Pod</span>
                </button>
              ) : null}
              {canLeavePod(pod) ? (
                <button
                  type="button"
                  disabled={membershipBusy !== null}
                  onClick={() => void handleLeaveHere()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-oat hover:bg-wineSoft hover:text-wine text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <LogOut size={13} aria-hidden="true" />
                  <span>{membershipBusy === 'leave' ? 'Leaving...' : 'Leave Pod'}</span>
                </button>
              ) : null}
              {!pod.isMember && canJoinPod(pod) ? (
                <button
                  type="button"
                  disabled={membershipBusy !== null}
                  onClick={() => void handleJoinHere()}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>{membershipBusy === 'join' ? 'Joining...' : 'Join Pod'}</span>
                </button>
              ) : null}
              {!pod.isMember && pod.isFull ? (
                <span className="px-4 py-2 rounded-full bg-oat text-stoneWarm text-xs font-semibold">
                  Pod Full
                </span>
              ) : null}
              {!pod.isMember && !pod.isFull && pod.joinPolicy === 'approval_required' ? (
                <span className="px-4 py-2 rounded-full bg-oat text-stoneWarm text-xs font-semibold">
                  Approval Required
                </span>
              ) : null}
            </div>
          </div>

          {membershipError ? (
            <div role="alert" className="p-3 rounded-xl bg-wineSoft/80 border border-wine/30 text-xs text-ink">
              {membershipError}
            </div>
          ) : null}
        </div>
      </div>

      {/* Workspace Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Course Pod workspace sections"
        className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-divider"
      >
        {WORKSPACE_TABS.map(({ key, label, icon: Icon }) => {
          const badge =
            key === 'materials' && pod.isMember
              ? sharedMaterials.length
              : key === 'links' && pod.isMember
                ? links.length
                : key === 'notes' && pod.isMember
                  ? notes.length
                  : key === 'members'
                    ? pod.memberCount
                    : null;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeTab === key}
              onClick={() => setActiveTab(key)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                activeTab === key
                  ? 'bg-wine text-white'
                  : 'bg-oat text-slateWarm hover:text-ink'
              }`}
            >
              <Icon size={14} aria-hidden="true" />
              <span>{label}</span>
              {badge !== null ? (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    activeTab === key ? 'bg-white/20 text-white' : 'bg-white text-ink'
                  }`}
                >
                  {badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Member-Only Gate Banner on private workspace tabs for non-members */}
      {!pod.isMember && activeTab !== 'overview' && activeTab !== 'members' ? (
        <div className="card-float p-8 text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-full bg-wineSoft text-wine flex items-center justify-center">
            <Lock size={18} aria-hidden="true" />
          </div>
          <h2 className="font-serif text-xl font-semibold text-ink">Members-Only Workspace</h2>
          <p className="text-xs text-slateWarm max-w-md mx-auto leading-relaxed">
            Shared materials, links, pod notes, and conversations are private to current members of {pod.name}.
          </p>
          {canJoinPod(pod) ? (
            <button
              type="button"
              disabled={membershipBusy !== null}
              onClick={() => void handleJoinHere()}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Plus size={14} aria-hidden="true" />
              <span>{membershipBusy === 'join' ? 'Joining...' : 'Join Pod to Unlock'}</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-6">
            {editingPod ? (
              <form onSubmit={(e) => void handleSavePodEdit(e)} className="card-float p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-ink">Edit Course Pod</h2>
                  <button
                    type="button"
                    onClick={() => setEditingPod(false)}
                    aria-label="Cancel pod edit"
                    className="p-1.5 rounded-full hover:bg-oat text-stoneWarm cursor-pointer"
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                </div>

                <div>
                  <label htmlFor="ws-edit-name" className="block text-xs font-semibold text-ink mb-1">
                    Pod Name
                  </label>
                  <input
                    id="ws-edit-name"
                    name="name"
                    type="text"
                    value={editPodForm.name}
                    onChange={(e) => setEditPodForm((p) => ({ ...p, name: e.target.value }))}
                    maxLength={80}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
                  />
                </div>

                <div>
                  <label htmlFor="ws-edit-desc" className="block text-xs font-semibold text-ink mb-1">
                    Description / Study Focus
                  </label>
                  <textarea
                    id="ws-edit-desc"
                    name="description"
                    rows={3}
                    value={editPodForm.description}
                    onChange={(e) => setEditPodForm((p) => ({ ...p, description: e.target.value }))}
                    maxLength={280}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="ws-edit-slot" className="block text-xs font-semibold text-ink mb-1">
                      Check-in Slot
                    </label>
                    <input
                      id="ws-edit-slot"
                      name="checkInSlot"
                      type="text"
                      value={editPodForm.checkInSlot}
                      onChange={(e) =>
                        setEditPodForm((p) => ({ ...p, checkInSlot: e.target.value }))
                      }
                      maxLength={80}
                      className="w-full px-3 py-2 rounded-xl bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
                    />
                  </div>
                  <div>
                    <label htmlFor="ws-edit-cap" className="block text-xs font-semibold text-ink mb-1">
                      Capacity
                    </label>
                    <select
                      id="ws-edit-cap"
                      name="maxMembers"
                      value={editPodForm.maxMembers}
                      onChange={(e) =>
                        setEditPodForm((p) => ({ ...p, maxMembers: Number(e.target.value) }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-body border border-divider text-xs text-ink"
                    >
                      {MAX_MEMBER_OPTIONS.map((cap) => (
                        <option key={cap} value={cap} disabled={cap < pod.memberCount}>
                          {cap} members
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ws-edit-status" className="block text-xs font-semibold text-ink mb-1">
                      Status
                    </label>
                    <select
                      id="ws-edit-status"
                      name="status"
                      value={editPodForm.status}
                      onChange={(e) =>
                        setEditPodForm((p) => ({ ...p, status: e.target.value as PodStatus }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-body border border-divider text-xs text-ink"
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Archived</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingPod(false)}
                    className="px-4 py-2 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={membershipBusy === 'edit'}
                    className="px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {membershipBusy === 'edit' ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="card-float p-6 space-y-4">
                <h2 className="text-base font-bold text-ink">Pod Overview</h2>
                <p className="text-sm text-slateWarm leading-relaxed">
                  {pod.description ||
                    `Collaborative study pod for ${pod.course.courseCode} (${pod.course.title}).`}
                </p>

                {pod.isMember ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('materials')}
                      className="p-4 rounded-xl bg-body hover:bg-oatSoft text-left space-y-1 cursor-pointer transition-colors"
                    >
                      <FileText size={15} className="text-wine" aria-hidden="true" />
                      <p className="font-serif text-2xl font-semibold text-ink">
                        {sharedMaterials.length}
                      </p>
                      <p className="text-xs text-slateWarm">Shared Materials</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('links')}
                      className="p-4 rounded-xl bg-body hover:bg-oatSoft text-left space-y-1 cursor-pointer transition-colors"
                    >
                      <Link2 size={15} className="text-wine" aria-hidden="true" />
                      <p className="font-serif text-2xl font-semibold text-ink">{links.length}</p>
                      <p className="text-xs text-slateWarm">Shared Links</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('notes')}
                      className="p-4 rounded-xl bg-body hover:bg-oatSoft text-left space-y-1 cursor-pointer transition-colors"
                    >
                      <StickyNote size={15} className="text-wine" aria-hidden="true" />
                      <p className="font-serif text-2xl font-semibold text-ink">{notes.length}</p>
                      <p className="text-xs text-slateWarm">Shared Notes</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('messages')}
                      className="p-4 rounded-xl bg-body hover:bg-oatSoft text-left space-y-1 cursor-pointer transition-colors"
                    >
                      <MessageSquare size={15} className="text-wine" aria-hidden="true" />
                      <p className="font-serif text-2xl font-semibold text-ink">
                        {messages.length}
                      </p>
                      <p className="text-xs text-slateWarm">Recent Messages</p>
                    </button>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          <div className="lg:col-span-4 space-y-6">
            <div className="card-float p-6 space-y-3">
              <h2 className="text-sm font-bold text-ink">Course &amp; Schedule</h2>
              <dl className="space-y-2.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-slateWarm">Course</dt>
                  <dd className="font-mono font-bold text-ink">{pod.course.courseCode}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slateWarm">Level</dt>
                  <dd className="font-semibold text-ink">{pod.course.academicLevel}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slateWarm">Check-in Slot</dt>
                  <dd className="font-semibold text-ink">{pod.checkInSlot}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slateWarm">Pod Leader</dt>
                  <dd className="font-semibold text-ink">{pod.creator.fullName}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slateWarm">Capacity</dt>
                  <dd className="font-semibold text-wine">
                    {pod.memberCount}/{pod.maxMembers} members
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB 2: MATERIALS (Authorized Course Materials Only — Zero Device PDF Uploads) */}
      {activeTab === 'materials' && pod.isMember ? (
        <div className="space-y-6">
          {resourcesError ? (
            <div
              role="alert"
              className="p-4 rounded-xl bg-wineSoft/70 border border-wine/30 text-xs text-ink flex items-center justify-between gap-3"
            >
              <span>{resourcesError}</span>
              <button
                type="button"
                onClick={() => void loadWorkspaceResources()}
                className="font-semibold text-wine underline cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : null}

          {canPostToPod && shareableMaterials.length > 0 ? (
            <form onSubmit={(e) => void handleShareMaterial(e)} className="card-float p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Share2 size={15} className="text-wine" aria-hidden="true" />
                <h2 className="text-sm font-bold text-ink">Share an Authorized Course Material</h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pod-share-material" className="block text-xs font-semibold text-ink mb-1">
                    Course Material
                  </label>
                  <select
                    id="pod-share-material"
                    name="materialId"
                    value={selectedMaterialId}
                    onChange={(e) => setSelectedMaterialId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-xs text-ink"
                  >
                    <option value="">Select a verified {pod.course.courseCode} material...</option>
                    {shareableMaterials.map((mat) => (
                      <option key={mat.id} value={mat.id}>
                        {mat.title} ({formatBytesReadable(mat.fileSizeBytes)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="pod-share-material-note" className="block text-xs font-semibold text-ink mb-1">
                    Context Note (Optional)
                  </label>
                  <input
                    id="pod-share-material-note"
                    name="materialNote"
                    type="text"
                    value={materialShareNote}
                    onChange={(e) => setMaterialShareNote(e.target.value)}
                    placeholder="e.g. Focus on Section B questions 3 and 4"
                    maxLength={400}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!selectedMaterialId || sharingMaterial}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Share2 size={13} aria-hidden="true" />
                  <span>{sharingMaterial ? 'Sharing...' : 'Share to Pod'}</span>
                </button>
              </div>
            </form>
          ) : null}

          <div className="card-float p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-ink">Shared Pod Materials</h2>
              <p className="text-xs text-slateWarm mt-0.5 leading-relaxed">
                Verified {pod.course.courseCode} past papers and handouts shared by pod members.
              </p>
            </div>

            {resourcesLoading ? (
              <div role="status" className="space-y-2.5">
                {[1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-16 rounded-xl bg-body animate-pulse motion-reduce:animate-none"
                  />
                ))}
              </div>
            ) : sharedMaterials.length > 0 ? (
              <div className="space-y-3">
                {sharedMaterials.map((mat) => (
                  <div
                    key={mat.id}
                    className="p-4 rounded-xl bg-body flex flex-wrap items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-white border border-divider text-[11px] font-semibold text-slateWarm">
                          {mat.kind === 'past_question'
                            ? 'Past Paper'
                            : mat.kind === 'lecture_note'
                              ? 'Lecture Note'
                              : 'Handout'}
                        </span>
                        {mat.academicSession ? (
                          <span className="text-[11px] text-stoneWarm">{mat.academicSession}</span>
                        ) : null}
                        {mat.topicTitle ? (
                          <span className="text-[11px] font-semibold text-wine">
                            Topic: {mat.topicTitle}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-sm font-bold text-ink">{mat.title}</p>
                      {mat.note ? (
                        <p className="text-xs text-slateWarm leading-relaxed">{mat.note}</p>
                      ) : null}
                      <p className="text-[11px] text-stoneWarm">
                        {formatBytesReadable(mat.fileSizeBytes)} · Shared by {mat.sharedBy.fullName} on{' '}
                        {formatShortDate(mat.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Link
                        to={`/app/courses/${pod.course.courseCode.toLowerCase().replace(/[^a-z0-9]+/g, '-')}?tab=materials`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold"
                      >
                        <span>Course Materials</span>
                        <ArrowUpRight size={12} aria-hidden="true" />
                      </Link>
                      {mat.canRemove ? (
                        <button
                          type="button"
                          disabled={busyResourceId === mat.id}
                          onClick={() => void handleRemoveSharedMaterial(mat)}
                          aria-label={`Remove shared material ${mat.title}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-divider hover:bg-wineSoft hover:text-wine text-slateWarm text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 size={12} aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-7 rounded-2xl bg-body text-center space-y-2">
                <p className="text-sm font-bold text-ink">No shared materials yet</p>
                <p className="text-xs text-slateWarm max-w-md mx-auto leading-relaxed">
                  {availableMaterials.length > 0
                    ? 'Choose an authorized course material above to pin it for your pod.'
                    : `No verified PDF materials have been published for ${pod.course.courseCode} yet. Once published, pod members can share them directly here.`}
                </p>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* TAB 3: SHARED LINKS */}
      {activeTab === 'links' && pod.isMember ? (
        <div className="space-y-6">
          {canPostToPod ? (
            <form onSubmit={(e) => void handleCreateLink(e)} className="card-float p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Link2 size={15} className="text-wine" aria-hidden="true" />
                <h2 className="text-sm font-bold text-ink">Share a Study Link</h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pod-link-title" className="block text-xs font-semibold text-ink mb-1">
                    Title
                  </label>
                  <input
                    id="pod-link-title"
                    name="linkTitle"
                    type="text"
                    value={linkTitle}
                    onChange={(e) => setLinkTitle(e.target.value)}
                    placeholder="e.g. Visualgo Tree Rotation Walkthrough"
                    maxLength={140}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
                  />
                </div>
                <div>
                  <label htmlFor="pod-link-url" className="block text-xs font-semibold text-ink mb-1">
                    URL (https:// or http://)
                  </label>
                  <input
                    id="pod-link-url"
                    name="linkUrl"
                    type="url"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://visualgo.net/en/bst"
                    maxLength={2048}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="pod-link-desc" className="block text-xs font-semibold text-ink mb-1">
                  Short Note (Optional)
                </label>
                <input
                  id="pod-link-desc"
                  name="linkDescription"
                  type="text"
                  value={linkDesc}
                  onChange={(e) => setLinkDesc(e.target.value)}
                  placeholder="Why this link helps for this week's topic..."
                  maxLength={400}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
                />
              </div>
              {linkFormError ? (
                <p role="alert" className="text-xs font-semibold text-wine">
                  {linkFormError}
                </p>
              ) : null}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingLink}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>{savingLink ? 'Adding...' : 'Add Link'}</span>
                </button>
              </div>
            </form>
          ) : null}

          <div className="card-float p-6 space-y-4">
            <h2 className="text-base font-bold text-ink">Shared Links ({links.length})</h2>
            {resourcesLoading ? (
              <div role="status" className="space-y-2.5">
                {[1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-16 rounded-xl bg-body animate-pulse motion-reduce:animate-none"
                  />
                ))}
              </div>
            ) : links.length > 0 ? (
              <div className="space-y-3">
                {links.map((item) => {
                  const isEditing = editingLinkId === item.id;
                  return (
                    <div key={item.id} className="p-4 rounded-xl bg-body space-y-2.5">
                      {isEditing ? (
                        <form
                          onSubmit={(e) => void handleSaveEditLink(e, item.id)}
                          className="space-y-3"
                        >
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <input
                              id={`edit-pod-link-title-${item.id}`}
                              name="editLinkTitle"
                              type="text"
                              value={editLinkTitle}
                              onChange={(e) => setEditLinkTitle(e.target.value)}
                              maxLength={140}
                              className="w-full px-3 py-2 rounded-lg bg-white border border-divider text-xs text-ink"
                            />
                            <input
                              id={`edit-pod-link-url-${item.id}`}
                              name="editLinkUrl"
                              type="url"
                              value={editLinkUrl}
                              onChange={(e) => setEditLinkUrl(e.target.value)}
                              maxLength={2048}
                              className="w-full px-3 py-2 rounded-lg bg-white border border-divider text-xs text-ink"
                            />
                          </div>
                          <input
                            id={`edit-pod-link-desc-${item.id}`}
                            name="editLinkDesc"
                            type="text"
                            value={editLinkDesc}
                            onChange={(e) => setEditLinkDesc(e.target.value)}
                            maxLength={400}
                            placeholder="Optional note"
                            className="w-full px-3 py-2 rounded-lg bg-white border border-divider text-xs text-ink"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingLinkId(null)}
                              className="px-3.5 py-1.5 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={savingLink}
                              className="px-4 py-1.5 rounded-full bg-wine text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              {savingLink ? 'Saving...' : 'Save'}
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-sm font-bold text-ink hover:text-wine transition-colors"
                            >
                              <span>{item.title}</span>
                              <ExternalLink size={13} aria-hidden="true" />
                            </a>
                            <p className="text-xs font-mono text-wine truncate">{formatHostname(item.url)}</p>
                            {item.description ? (
                              <p className="text-xs text-slateWarm leading-relaxed">
                                {item.description}
                              </p>
                            ) : null}
                            <p className="text-[11px] text-stoneWarm">
                              Shared by {item.sharedBy.fullName} · {formatShortDate(item.createdAt)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-divider hover:bg-oatSoft text-ink text-xs font-semibold"
                            >
                              <span>Open</span>
                              <ExternalLink size={12} aria-hidden="true" />
                            </a>
                            {item.canEdit ? (
                              <button
                                type="button"
                                onClick={() => handleStartEditLink(item)}
                                aria-label={`Edit link ${item.title}`}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-divider hover:bg-oatSoft text-ink text-xs font-semibold cursor-pointer"
                              >
                                <Pencil size={12} aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                            ) : null}
                            {item.canDelete ? (
                              <button
                                type="button"
                                disabled={busyResourceId === item.id}
                                onClick={() => void handleDeleteLink(item)}
                                aria-label={`Delete link ${item.title}`}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-divider hover:bg-wineSoft hover:text-wine text-slateWarm text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 size={12} aria-hidden="true" />
                                <span>Delete</span>
                              </button>
                            ) : null}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-7 rounded-2xl bg-body text-center space-y-1.5">
                <p className="text-sm font-bold text-ink">No links shared yet</p>
                <p className="text-xs text-slateWarm max-w-md mx-auto">
                  Share lecture recordings, visualizers, or reference articles above so everyone in the pod can revisit them.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* TAB 4: SHARED POD NOTES (Separate from Private Library Notes) */}
      {activeTab === 'notes' && pod.isMember ? (
        <div className="space-y-6">
          {canPostToPod ? (
            <form onSubmit={(e) => void handleCreateNote(e)} className="card-float p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <StickyNote size={15} className="text-wine" aria-hidden="true" />
                  <h2 className="text-sm font-bold text-ink">Write a Shared Pod Note</h2>
                </div>
                <span className="text-[11px] text-stoneWarm">
                  Visible to members of {pod.name} (separate from your private Library notes)
                </span>
              </div>
              <div>
                <label htmlFor="pod-note-title" className="block text-xs font-semibold text-ink mb-1">
                  Title
                </label>
                <input
                  id="pod-note-title"
                  name="noteTitle"
                  type="text"
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder="e.g. Week 4 Check-in Summary & Worked Examples"
                  maxLength={140}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
                />
              </div>
              <div>
                <label htmlFor="pod-note-content" className="block text-xs font-semibold text-ink mb-1">
                  Content
                </label>
                <textarea
                  id="pod-note-content"
                  name="noteContent"
                  rows={4}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Share study summaries, check-in takeaways, or problem breakdowns..."
                  maxLength={8000}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-xs text-ink leading-relaxed focus:outline-none focus:border-wine"
                />
              </div>
              {noteFormError ? (
                <p role="alert" className="text-xs font-semibold text-wine">
                  {noteFormError}
                </p>
              ) : null}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingNote}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>{savingNote ? 'Posting...' : 'Post Shared Note'}</span>
                </button>
              </div>
            </form>
          ) : null}

          <div className="card-float p-6 space-y-4">
            <h2 className="text-base font-bold text-ink">Pod Notes ({notes.length})</h2>
            {resourcesLoading ? (
              <div role="status" className="space-y-2.5">
                {[1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-20 rounded-xl bg-body animate-pulse motion-reduce:animate-none"
                  />
                ))}
              </div>
            ) : notes.length > 0 ? (
              <div className="space-y-3">
                {notes.map((item) => {
                  const isEditing = editingNoteId === item.id;
                  return (
                    <div key={item.id} className="p-4 rounded-xl bg-body space-y-3">
                      {isEditing ? (
                        <form
                          onSubmit={(e) => void handleSaveEditNote(e, item.id)}
                          className="space-y-3"
                        >
                          <input
                            id={`edit-pod-note-title-${item.id}`}
                            name="editNoteTitle"
                            type="text"
                            value={editNoteTitle}
                            onChange={(e) => setEditNoteTitle(e.target.value)}
                            maxLength={140}
                            className="w-full px-3 py-2 rounded-lg bg-white border border-divider text-xs text-ink"
                          />
                          <textarea
                            id={`edit-pod-note-content-${item.id}`}
                            name="editNoteContent"
                            rows={4}
                            value={editNoteContent}
                            onChange={(e) => setEditNoteContent(e.target.value)}
                            maxLength={8000}
                            className="w-full px-3 py-2 rounded-lg bg-white border border-divider text-xs text-ink leading-relaxed"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingNoteId(null)}
                              className="px-3.5 py-1.5 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={savingNote}
                              className="px-4 py-1.5 rounded-full bg-wine text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              {savingNote ? 'Saving...' : 'Save Changes'}
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <h3 className="text-sm font-bold text-ink">{item.title}</h3>
                              <p className="text-[11px] text-stoneWarm">
                                By {item.author.fullName} · Updated {formatShortDate(item.updatedAt)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {item.canEdit ? (
                                <button
                                  type="button"
                                  onClick={() => handleStartEditNote(item)}
                                  aria-label={`Edit shared note ${item.title}`}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-divider hover:bg-oatSoft text-ink text-xs font-semibold cursor-pointer"
                                >
                                  <Pencil size={12} aria-hidden="true" />
                                  <span>Edit</span>
                                </button>
                              ) : null}
                              {item.canDelete ? (
                                <button
                                  type="button"
                                  disabled={busyResourceId === item.id}
                                  onClick={() => void handleDeleteNote(item)}
                                  aria-label={`Delete shared note ${item.title}`}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-divider hover:bg-wineSoft hover:text-wine text-slateWarm text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 size={12} aria-hidden="true" />
                                  <span>Delete</span>
                                </button>
                              ) : null}
                            </div>
                          </div>
                          <p className="text-xs text-slateWarm whitespace-pre-wrap leading-relaxed">
                            {item.content}
                          </p>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-7 rounded-2xl bg-body text-center space-y-1.5">
                <p className="text-sm font-bold text-ink">No shared pod notes yet</p>
                <p className="text-xs text-slateWarm max-w-md mx-auto">
                  Post a summary or worked solution above to build a shared revision shelf for your pod.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* TAB 5: PERSISTENT PAGINATED POD CONVERSATION */}
      {activeTab === 'messages' && pod.isMember ? (
        <div className="card-float overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-divider/70 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-ink">Pod Conversation</h2>
              <p className="text-xs text-slateWarm">
                Private to current members of {pod.name}. Scroll up to load earlier messages.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadInitialMessages()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer"
            >
              <RefreshCw size={12} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>

          {messagesError ? (
            <div
              role="alert"
              className="mx-6 mt-4 p-3 rounded-xl bg-wineSoft/70 border border-wine/30 text-xs text-ink flex items-center justify-between gap-3"
            >
              <span>{messagesError}</span>
              <button
                type="button"
                onClick={() => void loadInitialMessages()}
                className="font-semibold text-wine underline cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : null}

          <div
            ref={messagesListRef}
            onScroll={handleMessagesScroll}
            className="p-6 space-y-4 max-h-[520px] min-h-[320px] overflow-y-auto bg-body/50"
          >
            {hasMoreOlder ? (
              <div className="text-center">
                <button
                  type="button"
                  disabled={loadingOlder}
                  onClick={() => void handleLoadOlderMessages()}
                  className="px-4 py-1.5 rounded-full bg-white border border-divider hover:bg-oatSoft text-xs font-semibold text-ink cursor-pointer disabled:opacity-50"
                >
                  {loadingOlder ? 'Loading older messages...' : 'Load older messages'}
                </button>
              </div>
            ) : null}

            {messagesLoading ? (
              <div role="status" className="space-y-3">
                <span className="sr-only">Loading conversation...</span>
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className={`h-14 rounded-2xl bg-oat/70 animate-pulse motion-reduce:animate-none ${
                      i % 2 === 0 ? 'ml-auto w-2/3' : 'w-2/3'
                    }`}
                  />
                ))}
              </div>
            ) : messages.length > 0 ? (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.isMine ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] sm:max-w-[72%] rounded-2xl px-4 py-3 space-y-1.5 ${
                      msg.isMine
                        ? 'bg-wine text-white rounded-br-md'
                        : 'bg-white border border-divider/70 text-ink rounded-bl-md'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 text-[11px]">
                      <span className={`font-bold ${msg.isMine ? 'text-white/95' : 'text-wine'}`}>
                        {msg.isMine ? 'You' : msg.sender.fullName}
                      </span>
                      <span className={msg.isMine ? 'text-white/75' : 'text-stoneWarm'}>
                        {formatMessageTime(msg.createdAt)}
                      </span>
                    </div>

                    {msg.replyTo ? (
                      <div
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] border-l-2 ${
                          msg.isMine
                            ? 'bg-white/15 border-white/60 text-white/90'
                            : 'bg-body border-wine/50 text-slateWarm'
                        }`}
                      >
                        <p className="font-semibold">{msg.replyTo.senderName}</p>
                        <p className="truncate">{msg.replyTo.bodyPreview}</p>
                      </div>
                    ) : null}

                    <p className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed">
                      {msg.body}
                    </p>

                    {canPostToPod ? (
                      <div className="flex justify-end pt-0.5">
                        <button
                          type="button"
                          onClick={() => setReplyTarget(msg)}
                          aria-label={`Reply to ${msg.sender.firstName}`}
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer ${
                            msg.isMine
                              ? 'text-white/80 hover:text-white'
                              : 'text-stoneWarm hover:text-wine'
                          }`}
                        >
                          <Reply size={11} aria-hidden="true" />
                          <span>Reply</span>
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              ))
            ) : (
              <div className="py-12 text-center space-y-2">
                <MessageSquare size={22} className="mx-auto text-stoneWarm" aria-hidden="true" />
                <p className="text-sm font-bold text-ink">Start the pod conversation</p>
                <p className="text-xs text-slateWarm max-w-sm mx-auto">
                  Coordinate your next check-in, ask a syllabus question, or discuss a past paper below.
                </p>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="p-4 sm:p-5 border-t border-divider/70 bg-white space-y-2.5">
            {replyTarget ? (
              <div className="px-3 py-2 rounded-xl bg-body flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold text-wine">
                    Replying to {replyTarget.sender.firstName}:{' '}
                  </span>
                  <span className="text-slateWarm truncate">{replyTarget.body.slice(0, 90)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyTarget(null)}
                  aria-label="Cancel reply"
                  className="p-1 rounded-full hover:bg-oat text-stoneWarm cursor-pointer"
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </div>
            ) : null}

            {sendMessageError ? (
              <div
                role="alert"
                className="px-3 py-2 rounded-xl bg-wineSoft/80 text-xs text-ink flex items-center justify-between gap-2"
              >
                <span>{sendMessageError}</span>
                {lastFailedDraft ? (
                  <button
                    type="button"
                    onClick={() => void submitMessage(lastFailedDraft)}
                    className="font-semibold text-wine underline cursor-pointer shrink-0"
                  >
                    Retry
                  </button>
                ) : null}
              </div>
            ) : null}

            {canPostToPod ? (
              <form onSubmit={handleSendMessageForm} className="flex items-end gap-2.5">
                <div className="flex-1">
                  <label htmlFor="pod-message-input" className="sr-only">
                    Message {pod.name}
                  </label>
                  <textarea
                    id="pod-message-input"
                    name="messageBody"
                    rows={2}
                    value={messageInput}
                    onChange={(e) => setMessageInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void submitMessage(messageInput);
                      }
                    }}
                    placeholder={`Message ${pod.name}... (Press Enter to send)`}
                    maxLength={2000}
                    className="w-full px-4 py-2.5 rounded-2xl bg-body border border-divider text-xs sm:text-sm text-ink focus:outline-none focus:border-wine resize-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!messageInput.trim() || sendingMessage}
                  className="inline-flex items-center gap-1.5 px-5 py-3 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Send size={14} aria-hidden="true" />
                  <span>{sendingMessage ? 'Sending...' : 'Send'}</span>
                </button>
              </form>
            ) : (
              <p className="text-xs text-stoneWarm text-center py-2">
                This pod is archived. Reopen it to send new messages.
              </p>
            )}
          </div>
        </div>
      ) : null}

      {/* TAB 6: MEMBERS */}
      {activeTab === 'members' ? (
        <div className="card-float p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-ink">
                Pod Members ({pod.memberCount}/{pod.maxMembers})
              </h2>
              <p className="text-xs text-slateWarm mt-0.5">
                Only display names and study tiers are visible inside pods.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {pod.members.map((member) => (
              <div
                key={member.userId}
                className="p-4 rounded-xl bg-body flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-wineSoft text-wineSoftInk flex items-center justify-center text-xs font-bold shrink-0">
                    {getDisplayInitials(member.fullName)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-ink truncate">{member.fullName}</p>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          member.role === 'leader'
                            ? 'bg-wineSoft text-wineSoftInk'
                            : 'bg-white border border-divider text-slateWarm'
                        }`}
                      >
                        {member.role === 'leader' ? (
                          <Crown size={11} aria-hidden="true" />
                        ) : null}
                        <span>{member.role === 'leader' ? 'Pod Leader' : 'Member'}</span>
                      </span>
                    </div>
                    <p className="text-xs text-stoneWarm mt-0.5">
                      {member.studyTier} Tier · Joined {formatShortDate(member.joinedAt)}
                    </p>
                  </div>
                </div>

                {canRemoveMember(pod, member) ? (
                  <button
                    type="button"
                    disabled={membershipBusy !== null}
                    onClick={() => void handleRemoveMember(member.userId, member.fullName)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-divider hover:bg-wineSoft hover:text-wine text-slateWarm text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <UserMinus size={12} aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}


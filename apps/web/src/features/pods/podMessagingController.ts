import type { PodMessageItem } from '../../lib/apiClient';

export const MAX_POD_CHAT_IMAGES = 4;
export const MAX_POD_CHAT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_POD_CHAT_VOICE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_POD_CHAT_VOICE_DURATION_SEC = 300; // 5 minutes
export const MAX_POD_MESSAGE_LENGTH = 2000;

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const ALLOWED_IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp']);

export interface ChatDateSeparatorEntry {
  type: 'date_separator';
  key: string;
  label: string;
}

export interface ChatMessageDisplayEntry {
  type: 'message';
  key: string;
  message: PodMessageItem;
  showSenderHeader: boolean;
  isGroupedWithPrev: boolean;
  isGroupedWithNext: boolean;
}

export type ChatDisplayEntry = ChatDateSeparatorEntry | ChatMessageDisplayEntry;

export function createClientMutationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `msg_${crypto.randomUUID()}`;
  }
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export function formatVoiceDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return '0:00';
  }
  const rounded = Math.max(0, Math.round(seconds));
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatMessageTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-GB', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });
}

function toLocalDayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function formatMessageDateLabel(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const targetKey = toLocalDayKey(date);
  const todayKey = toLocalDayKey(now);
  if (targetKey === todayKey) return 'Today';

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (targetKey === toLocalDayKey(yesterday)) return 'Yesterday';

  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' })
  });
}

export function formatInboxTimestamp(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const targetKey = toLocalDayKey(date);
  if (targetKey === toLocalDayKey(now)) {
    return formatMessageTimestamp(iso);
  }
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (targetKey === toLocalDayKey(yesterday)) {
    return 'Yesterday';
  }
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function sortPodsForInbox<
  T extends {
    status: 'active' | 'inactive';
    lastActivityAt: string;
    latestMessage?: { createdAt: string } | null;
  }
>(pods: T[]): T[] {
  return [...pods].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    const aTime = Date.parse(a.latestMessage?.createdAt ?? a.lastActivityAt) || 0;
    const bTime = Date.parse(b.latestMessage?.createdAt ?? b.lastActivityAt) || 0;
    return bTime - aTime;
  });
}

/**
 * Builds chronological chat entries with date separators and consecutive-sender
 * grouping (within 5 minutes on the same calendar day).
 */
export function buildChatDisplayEntries(
  messages: PodMessageItem[],
  now: Date = new Date()
): ChatDisplayEntry[] {
  const entries: ChatDisplayEntry[] = [];
  let prevDayKey: string | null = null;

  const GROUP_WINDOW_MS = 5 * 60 * 1000;

  for (let i = 0; i < messages.length; i += 1) {
    const msg = messages[i]!;
    const date = new Date(msg.createdAt);
    const dayKey = Number.isNaN(date.getTime()) ? 'unknown' : toLocalDayKey(date);

    if (dayKey !== prevDayKey) {
      entries.push({
        type: 'date_separator',
        key: `date:${dayKey}`,
        label: formatMessageDateLabel(msg.createdAt, now)
      });
      prevDayKey = dayKey;
    }

    const prev = i > 0 ? messages[i - 1] : null;
    const next = i + 1 < messages.length ? messages[i + 1] : null;

    const sameSenderAsPrev =
      Boolean(prev) &&
      !prev!.isDeleted &&
      !msg.isDeleted &&
      prev!.sender.id === msg.sender.id &&
      toLocalDayKey(new Date(prev!.createdAt)) === dayKey &&
      Math.abs(new Date(msg.createdAt).getTime() - new Date(prev!.createdAt).getTime()) <=
        GROUP_WINDOW_MS;

    const sameSenderAsNext =
      Boolean(next) &&
      !next!.isDeleted &&
      !msg.isDeleted &&
      next!.sender.id === msg.sender.id &&
      toLocalDayKey(new Date(next!.createdAt)) === dayKey &&
      Math.abs(new Date(next!.createdAt).getTime() - new Date(msg.createdAt).getTime()) <=
        GROUP_WINDOW_MS;

    entries.push({
      type: 'message',
      key: msg.id,
      message: msg,
      showSenderHeader: !sameSenderAsPrev,
      isGroupedWithPrev: sameSenderAsPrev,
      isGroupedWithNext: sameSenderAsNext
    });
  }

  return entries;
}

/**
 * Merges incoming messages (newly polled, edited, or soft-deleted) into the
 * current chronological list without creating duplicate IDs.
 */
export function mergePolledMessages(
  existing: PodMessageItem[],
  incoming: PodMessageItem[]
): PodMessageItem[] {
  if (incoming.length === 0) return existing;
  const byId = new Map<string, PodMessageItem>();
  for (const m of existing) {
    byId.set(m.id, m);
  }
  for (const m of incoming) {
    byId.set(m.id, m);
  }
  return Array.from(byId.values()).sort((a, b) => {
    const timeDiff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (timeDiff !== 0) return timeDiff;
    return a.id.localeCompare(b.id);
  });
}

export function validateChatImageFile(
  file: { name: string; size: number; type?: string },
  maxBytes: number = MAX_POD_CHAT_IMAGE_BYTES
): { ok: true } | { ok: false; error: string } {
  if (!file || file.size <= 0) {
    return { ok: false, error: 'Selected image is empty. Choose another photo.' };
  }
  if (file.size > maxBytes) {
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(0);
    return {
      ok: false,
      error: `"${file.name}" exceeds the ${maxMb} MB image limit. Choose a smaller image.`
    };
  }
  const dot = file.name.lastIndexOf('.');
  const ext = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : '';
  const mime = (file.type ?? '').trim().toLowerCase();
  const extAllowed = ALLOWED_IMAGE_EXTS.has(ext);
  const mimeAllowed = !mime || ALLOWED_IMAGE_MIMES.has(mime);

  if (!extAllowed || !mimeAllowed) {
    return {
      ok: false,
      error: `"${file.name}" is not a supported image format. Use PNG, JPEG, or WebP.`
    };
  }
  return { ok: true };
}

export function validateChatVoiceRecording(params: {
  sizeBytes: number;
  durationSec: number;
  maxBytes?: number;
  maxDurationSec?: number;
}): { ok: true; durationSec: number } | { ok: false; error: string } {
  const maxBytes = params.maxBytes ?? MAX_POD_CHAT_VOICE_BYTES;
  const maxDurationSec = params.maxDurationSec ?? MAX_POD_CHAT_VOICE_DURATION_SEC;

  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return { ok: false, error: 'Recording was empty. Hold or tap Record and speak clearly.' };
  }
  if (params.sizeBytes > maxBytes) {
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(0);
    return {
      ok: false,
      error: `Voice note exceeds the ${maxMb} MB limit. Try a shorter recording.`
    };
  }
  const normalizedDuration = Math.max(1, Math.round(params.durationSec));
  if (normalizedDuration > maxDurationSec) {
    return {
      ok: false,
      error: `Voice notes are limited to ${Math.floor(maxDurationSec / 60)} minutes.`
    };
  }
  return { ok: true, durationSec: normalizedDuration };
}

export function selectSupportedAudioRecordingMimeType(
  isTypeSupported?: (mimeType: string) => boolean
): { mimeType: string; extension: 'webm' | 'ogg' | 'm4a' } {
  const candidates: Array<{ mimeType: string; extension: 'webm' | 'ogg' | 'm4a' }> = [
    { mimeType: 'audio/webm;codecs=opus', extension: 'webm' },
    { mimeType: 'audio/webm', extension: 'webm' },
    { mimeType: 'audio/ogg;codecs=opus', extension: 'ogg' },
    { mimeType: 'audio/mp4', extension: 'm4a' }
  ];
  if (typeof isTypeSupported === 'function') {
    for (const candidate of candidates) {
      try {
        if (isTypeSupported(candidate.mimeType)) {
          return candidate;
        }
      } catch {
        // Continue checking fallback codecs
      }
    }
  }
  return { mimeType: '', extension: 'webm' };
}

export function classifyMicrophoneError(err: unknown): string {
  const name =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name)
      : '';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'Microphone access was blocked. Allow microphone permission in your browser settings to record a voice note.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone was found on this device. Connect a microphone and try again.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Your microphone is currently in use by another app. Close it and try again.';
  }
  return 'Unable to start voice recording in this browser. You can still send text and images.';
}

export function formatReplyTargetSnippet(message: PodMessageItem): string {
  if (message.isDeleted) return 'Original message was deleted.';
  const body = message.body.trim();
  if (message.kind === 'voice_note') {
    const voiceAtt = message.attachments.find((a) => a.kind === 'voice_note');
    const dur = formatVoiceDuration(voiceAtt?.durationSec ?? 1);
    return body ? `Voice note (${dur}) · ${body.slice(0, 72)}` : `Voice note (${dur})`;
  }
  if (message.kind === 'image') {
    const count = message.attachments.filter((a) => a.kind === 'image').length;
    if (body) return body.slice(0, 90);
    return count > 1 ? `${count} photo attachments` : 'Photo attachment';
  }
  return body.slice(0, 90);
}

export function isScrollContainerNearBottom(
  metrics: { scrollTop: number; scrollHeight: number; clientHeight: number },
  thresholdPx: number = 120
): boolean {
  const distanceFromBottom = metrics.scrollHeight - (metrics.scrollTop + metrics.clientHeight);
  return distanceFromBottom <= thresholdPx;
}

export function canCopyMessageText(message: PodMessageItem): boolean {
  return !message.isDeleted && message.body.trim().length > 0;
}

export function canEditPodMessage(message: PodMessageItem, canPostToPod: boolean): boolean {
  return Boolean(
    canPostToPod &&
      message.isMine &&
      message.canEdit &&
      !message.isDeleted &&
      message.kind !== 'voice_note'
  );
}

export function canDeletePodMessage(message: PodMessageItem): boolean {
  return Boolean(message.isMine && message.canDelete && !message.isDeleted);
}

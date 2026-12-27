import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PodMessageItem } from '../../lib/apiClient';
import {
  buildChatDisplayEntries,
  canCopyMessageText,
  canDeletePodMessage,
  canEditPodMessage,
  classifyMicrophoneError,
  createClientMutationId,
  formatInboxTimestamp,
  formatMessageDateLabel,
  formatReplyTargetSnippet,
  formatVoiceDuration,
  isScrollContainerNearBottom,
  MAX_POD_CHAT_IMAGE_BYTES,
  MAX_POD_CHAT_VOICE_BYTES,
  MAX_POD_CHAT_VOICE_DURATION_SEC,
  mergePolledMessages,
  selectSupportedAudioRecordingMimeType,
  sortPodsForInbox,
  validateChatImageFile,
  validateChatVoiceRecording
} from './podMessagingController';

function makeMessage(overrides: Partial<PodMessageItem> = {}): PodMessageItem {
  return {
    id: 'msg-1',
    podId: 'pod-1',
    threadId: 'thread-1',
    kind: 'text',
    body: 'Let us solve CSC 301 past questions tonight.',
    attachments: [],
    sender: {
      id: 'user-a',
      fullName: 'Adaeze Okafor',
      firstName: 'Adaeze',
      studyTier: 'Silver'
    },
    isMine: true,
    canEdit: true,
    canDelete: true,
    editedAt: null,
    deletedAt: null,
    isDeleted: false,
    replyTo: null,
    createdAt: '2026-12-21T14:00:00.000Z',
    ...overrides
  };
}

describe('Module 4: Course Pod Group Messaging Controller, Media Validation & Responsive UI', () => {
  it('builds chronological date separators and groups consecutive same-sender messages within 5 minutes', () => {
    const now = new Date('2026-12-21T16:00:00.000Z');
    const msgs: PodMessageItem[] = [
      makeMessage({
        id: 'm1',
        createdAt: '2026-12-20T12:00:00.000Z'
      }),
      makeMessage({
        id: 'm2',
        createdAt: '2026-12-21T14:00:00.000Z'
      }),
      makeMessage({
        id: 'm3',
        createdAt: '2026-12-21T14:02:00.000Z'
      }),
      makeMessage({
        id: 'm4',
        sender: { id: 'user-b', fullName: 'Tunde Bello', firstName: 'Tunde', studyTier: 'Bronze' },
        isMine: false,
        canEdit: false,
        canDelete: false,
        createdAt: '2026-12-21T14:03:00.000Z'
      })
    ];

    const entries = buildChatDisplayEntries(msgs, now);
    expect(entries.map((e) => e.type)).toEqual([
      'date_separator',
      'message',
      'date_separator',
      'message',
      'message',
      'message'
    ]);
    expect(entries[0]?.type === 'date_separator' && entries[0].label).toBe('Yesterday');
    expect(entries[2]?.type === 'date_separator' && entries[2].label).toBe('Today');

    // m2 starts group, m3 is grouped with m2 (2 mins apart, same sender), m4 starts a new sender group
    expect(entries[3]?.type === 'message' && entries[3].showSenderHeader).toBe(true);
    expect(entries[4]?.type === 'message' && entries[4].showSenderHeader).toBe(false);
    expect(entries[4]?.type === 'message' && entries[4].isGroupedWithPrev).toBe(true);
    expect(entries[5]?.type === 'message' && entries[5].showSenderHeader).toBe(true);

    expect(formatMessageDateLabel('2026-12-10T10:00:00.000Z', now)).toContain('Dec');
  });

  it('merges polled updates without duplicates and reflects edits and soft-deletes live', () => {
    const existing = [
      makeMessage({ id: 'm1', body: 'Initial', createdAt: '2026-12-21T14:00:00.000Z' }),
      makeMessage({ id: 'm2', body: 'Second', createdAt: '2026-12-21T14:01:00.000Z' })
    ];
    const incoming = [
      makeMessage({
        id: 'm1',
        body: 'Initial (edited)',
        editedAt: '2026-12-21T14:02:00.000Z',
        createdAt: '2026-12-21T14:00:00.000Z'
      }),
      makeMessage({
        id: 'm2',
        body: '',
        isDeleted: true,
        deletedAt: '2026-12-21T14:03:00.000Z',
        createdAt: '2026-12-21T14:01:00.000Z'
      }),
      makeMessage({ id: 'm3', body: 'Third', createdAt: '2026-12-21T14:04:00.000Z' })
    ];

    const merged = mergePolledMessages(existing, incoming);
    expect(merged.map((m) => m.id)).toEqual(['m1', 'm2', 'm3']);
    expect(merged[0]?.body).toBe('Initial (edited)');
    expect(merged[0]?.editedAt).toBe('2026-12-21T14:02:00.000Z');
    expect(merged[1]?.isDeleted).toBe(true);

    const id1 = createClientMutationId();
    const id2 = createClientMutationId();
    expect(id1).not.toBe(id2);
    expect(id1.length).toBeGreaterThanOrEqual(8);
  });

  it('validates chat images, voice recordings, codec fallbacks, and microphone permission errors', () => {
    expect(validateChatImageFile({ name: 'board.png', size: 120_000, type: 'image/png' }).ok).toBe(
      true
    );
    expect(validateChatImageFile({ name: 'photo.JPG', size: 120_000, type: 'image/jpeg' }).ok).toBe(
      true
    );
    expect(validateChatImageFile({ name: 'shot.webp', size: 120_000, type: 'image/webp' }).ok).toBe(
      true
    );
    expect(validateChatImageFile({ name: 'empty.png', size: 0, type: 'image/png' }).ok).toBe(false);
    expect(
      validateChatImageFile({
        name: 'huge.jpg',
        size: MAX_POD_CHAT_IMAGE_BYTES + 1,
        type: 'image/jpeg'
      }).ok
    ).toBe(false);
    expect(
      validateChatImageFile({ name: 'vector.svg', size: 1024, type: 'image/svg+xml' }).ok
    ).toBe(false);

    expect(
      validateChatVoiceRecording({ sizeBytes: 42_000, durationSec: 18 })
    ).toEqual({ ok: true, durationSec: 18 });
    expect(validateChatVoiceRecording({ sizeBytes: 0, durationSec: 5 }).ok).toBe(false);
    expect(
      validateChatVoiceRecording({ sizeBytes: MAX_POD_CHAT_VOICE_BYTES + 1, durationSec: 10 }).ok
    ).toBe(false);
    expect(
      validateChatVoiceRecording({
        sizeBytes: 10_000,
        durationSec: MAX_POD_CHAT_VOICE_DURATION_SEC + 1
      }).ok
    ).toBe(false);

    expect(formatVoiceDuration(0)).toBe('0:00');
    expect(formatVoiceDuration(65)).toBe('1:05');

    expect(
      selectSupportedAudioRecordingMimeType((m) => m === 'audio/mp4')
    ).toEqual({ mimeType: 'audio/mp4', extension: 'm4a' });
    expect(
      selectSupportedAudioRecordingMimeType((m) => m === 'audio/webm;codecs=opus')
    ).toEqual({ mimeType: 'audio/webm;codecs=opus', extension: 'webm' });

    expect(classifyMicrophoneError({ name: 'NotAllowedError' }).toLowerCase()).toContain(
      'permission'
    );
    expect(classifyMicrophoneError({ name: 'NotFoundError' }).toLowerCase()).toContain(
      'no microphone'
    );
  });

  it('enforces edit/delete/copy permissions, reply snippet formatting, and near-bottom auto-scroll checks', () => {
    const ownText = makeMessage({ isMine: true, canEdit: true, canDelete: true });
    const otherText = makeMessage({ isMine: false, canEdit: false, canDelete: false });
    const ownVoice = makeMessage({
      kind: 'voice_note',
      body: '',
      canEdit: false,
      canDelete: true,
      attachments: [
        {
          id: 'v1',
          kind: 'voice_note',
          mimeType: 'audio/webm',
          originalFilename: 'voice.webm',
          fileSizeBytes: 10_000,
          durationSec: 23,
          width: null,
          height: null,
          sortOrder: 0
        }
      ]
    });
    const ownImages = makeMessage({
      kind: 'image',
      body: '',
      attachments: [
        {
          id: 'i1',
          kind: 'image',
          mimeType: 'image/png',
          originalFilename: 'a.png',
          fileSizeBytes: 10_000,
          durationSec: null,
          width: 400,
          height: 300,
          sortOrder: 0
        },
        {
          id: 'i2',
          kind: 'image',
          mimeType: 'image/png',
          originalFilename: 'b.png',
          fileSizeBytes: 10_000,
          durationSec: null,
          width: 400,
          height: 300,
          sortOrder: 1
        }
      ]
    });
    const deletedMsg = makeMessage({ isDeleted: true, deletedAt: '2026-12-21T15:00:00.000Z', body: '' });

    expect(canEditPodMessage(ownText, true)).toBe(true);
    expect(canEditPodMessage(ownText, false)).toBe(false); // archived pod
    expect(canEditPodMessage(otherText, true)).toBe(false);
    expect(canEditPodMessage(ownVoice, true)).toBe(false);
    expect(canEditPodMessage(deletedMsg, true)).toBe(false);

    expect(canDeletePodMessage(ownText)).toBe(true);
    expect(canDeletePodMessage(otherText)).toBe(false);
    expect(canDeletePodMessage(deletedMsg)).toBe(false);

    expect(canCopyMessageText(ownText)).toBe(true);
    expect(canCopyMessageText(ownVoice)).toBe(false);
    expect(canCopyMessageText(deletedMsg)).toBe(false);

    expect(formatReplyTargetSnippet(ownVoice)).toBe('Voice note (0:23)');
    expect(formatReplyTargetSnippet(ownImages)).toBe('2 photo attachments');
    expect(formatReplyTargetSnippet(deletedMsg)).toBe('Original message was deleted.');

    expect(isScrollContainerNearBottom({ scrollTop: 900, scrollHeight: 1500, clientHeight: 550 })).toBe(
      true
    );
    expect(isScrollContainerNearBottom({ scrollTop: 100, scrollHeight: 1500, clientHeight: 550 })).toBe(
      false
    );
  });

  it('wires responsive AcadHub messaging components, touch actions, quote navigation, and removes fake seed chats from MessagesPage', () => {
    const panelSource = readFileSync(
      resolve(process.cwd(), 'src/features/pods/PodConversationPanel.tsx'),
      'utf8'
    );
    const composerSource = readFileSync(
      resolve(process.cwd(), 'src/features/pods/PodMessageComposer.tsx'),
      'utf8'
    );
    const audioSource = readFileSync(
      resolve(process.cwd(), 'src/features/pods/PodAudioPlayer.tsx'),
      'utf8'
    );
    const imageSource = readFileSync(
      resolve(process.cwd(), 'src/features/pods/PodImageAttachment.tsx'),
      'utf8'
    );
    const messagesPageSource = readFileSync(
      resolve(process.cwd(), 'src/features/messages/MessagesPage.tsx'),
      'utf8'
    );
    const podsPartnersSource = readFileSync(
      resolve(process.cwd(), 'src/features/pods/PodsPartnersPage.tsx'),
      'utf8'
    );

    // Responsive, overflow-safe, safe-area-aware composer with always-visible Image & Voice controls
    expect(composerSource).toContain('env(safe-area-inset-bottom)');
    expect(composerSource).toContain('max-h-[112px]');
    expect(composerSource).toContain('accept="image/png,image/jpeg,image/webp"');
    expect(composerSource).toContain('aria-label="Attach image"');
    expect(composerSource).toContain('aria-label="Record voice note"');
    // Mic button must stay visible even while typing (never gated on empty draft)
    expect(composerSource).not.toContain('draft.trim().length === 0');
    expect(composerSource).toContain('navigator.mediaDevices?.getUserMedia');
    expect(composerSource).toContain('discardPodMessageMedia');
    expect(composerSource).toContain('uploadPodMessageMedia');

    // Conversation panel prevents blinking loops (stable callback refs), never calls scrollIntoView()
    // (preventing composer from being pushed behind bottom taskbar), adapts to visualViewport, and
    // exposes inline touch-friendly Reply, Copy, Edit, and Delete actions without clipped dropdowns
    expect(panelSource).toContain('onMembershipRevokedRef');
    expect(panelSource).toContain('onMessageCountChangeRef');
    expect(panelSource).not.toContain('.scrollIntoView(');
    expect(panelSource).toContain('window.visualViewport');
    expect(panelSource).toContain('overflow-x-hidden');
    expect(panelSource).toContain('break-words');
    expect(panelSource).toContain('overscroll-contain');
    expect(panelSource).toContain('aroundMessageId');
    expect(panelSource).toContain('highlightedMessageId');
    expect(panelSource).toContain('ConfirmDialog');
    expect(panelSource).toContain('aria-label="Edit message"');
    expect(panelSource).toContain('aria-label="Delete message"');
    expect(panelSource).toContain('This message was deleted.');
    expect(panelSource).toContain('PodAudioPlayer');
    expect(panelSource).toContain('PodImageThumbnail');
    expect(panelSource).toContain('PodImageLightboxModal');

    // Audio player never auto-plays and revokes Blob URLs; lightbox supports Escape & zoom
    expect(audioSource).toContain('preload="none"');
    expect(audioSource).not.toContain('autoPlay');
    expect(audioSource).toContain('URL.revokeObjectURL');
    expect(imageSource).toContain('URL.revokeObjectURL');
    expect(imageSource).toContain("e.key === 'Escape'");

    // MessagesPage fetches My Pods directly with latest-message previews, timestamps & unread dot
    expect(messagesPageSource).toContain('PodConversationPanel');
    expect(messagesPageSource).toContain(".fetchPods({ scope: 'mine'");
    expect(messagesPageSource).toContain('pod.latestMessage');
    expect(messagesPageSource).toContain('hasUnread');
    expect(messagesPageSource).not.toContain('seedData');
    expect(messagesPageSource).not.toContain('Voice note recorded in chat');

    // PodsPartnersPage syncs SessionContext pods on join/create/leave and exposes Active/Archived filter
    expect(podsPartnersSource).toContain('refreshSessionPods');
    expect(podsPartnersSource).toContain('myPodStatusFilter');
    expect(podsPartnersSource).toContain('?tab=messages');

    // Inbox sorting and timestamp formatting helpers
    const now = new Date('2026-12-21T16:00:00.000Z');
    expect(formatInboxTimestamp('2026-12-20T12:00:00.000Z', now)).toBe('Yesterday');
    const sorted = sortPodsForInbox([
      {
        id: 'archived',
        status: 'inactive' as const,
        lastActivityAt: '2026-12-21T15:59:00.000Z',
        latestMessage: { createdAt: '2026-12-21T15:59:00.000Z' }
      },
      {
        id: 'older-active',
        status: 'active' as const,
        lastActivityAt: '2026-12-21T10:00:00.000Z',
        latestMessage: { createdAt: '2026-12-21T11:00:00.000Z' }
      },
      {
        id: 'newest-active',
        status: 'active' as const,
        lastActivityAt: '2026-12-21T09:00:00.000Z',
        latestMessage: { createdAt: '2026-12-21T15:00:00.000Z' }
      }
    ]);
    expect(sorted.map((p) => p.id)).toEqual(['newest-active', 'older-active', 'archived']);
  });
});

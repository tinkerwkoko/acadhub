import { useEffect, useRef, useState } from 'react';
import {
  ImagePlus,
  Loader2,
  Mic,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Reply,
  Send,
  Square,
  Trash2,
  X
} from 'lucide-react';
import {
  apiClient,
  type PodMessageItem,
  type UploadedPodMessageMediaResponse
} from '../../lib/apiClient';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import {
  classifyMicrophoneError,
  formatReplyTargetSnippet,
  formatVoiceDuration,
  MAX_POD_CHAT_IMAGE_BYTES,
  MAX_POD_CHAT_IMAGES,
  MAX_POD_CHAT_VOICE_BYTES,
  MAX_POD_CHAT_VOICE_DURATION_SEC,
  MAX_POD_MESSAGE_LENGTH,
  selectSupportedAudioRecordingMimeType,
  validateChatImageFile,
  validateChatVoiceRecording
} from './podMessagingController';

interface PendingImageItem {
  localId: string;
  file: File;
  previewUrl: string;
  status: 'uploading' | 'uploaded' | 'failed';
  progress: number;
  error?: string;
  uploaded?: UploadedPodMessageMediaResponse;
}

interface RecordedVoiceDraft {
  blob: Blob;
  filename: string;
  previewUrl: string;
  durationSec: number;
  status: 'ready' | 'uploading' | 'uploaded' | 'failed';
  progress: number;
  error?: string;
  uploaded?: UploadedPodMessageMediaResponse;
}

interface PodMessageComposerProps {
  podId: string;
  podName: string;
  canPostToPod: boolean;
  isOnline: boolean;
  mediaUploadConfigured: boolean;
  maxImageSizeBytes?: number;
  maxVoiceSizeBytes?: number;
  maxImagesPerMessage?: number;
  maxVoiceDurationSec?: number;
  replyTarget: PodMessageItem | null;
  editingMessage: PodMessageItem | null;
  sending: boolean;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  onSendMessage: (payload: {
    body: string;
    attachmentIds: string[];
    replyToMessageId: string | null;
  }) => Promise<boolean>;
  onSaveEdit: (messageId: string, body: string) => Promise<boolean>;
}

async function readImageDimensions(file: File): Promise<{ width: number; height: number } | null> {
  if (typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const dims =
        img.naturalWidth > 0 && img.naturalHeight > 0
          ? { width: img.naturalWidth, height: img.naturalHeight }
          : null;
      URL.revokeObjectURL(url);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

export function PodMessageComposer({
  podId,
  podName,
  canPostToPod,
  isOnline,
  mediaUploadConfigured,
  maxImageSizeBytes = MAX_POD_CHAT_IMAGE_BYTES,
  maxVoiceSizeBytes = MAX_POD_CHAT_VOICE_BYTES,
  maxImagesPerMessage = MAX_POD_CHAT_IMAGES,
  maxVoiceDurationSec = MAX_POD_CHAT_VOICE_DURATION_SEC,
  replyTarget,
  editingMessage,
  sending,
  onCancelReply,
  onCancelEdit,
  onSendMessage,
  onSaveEdit
}: PodMessageComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingIntervalRef = useRef<number | null>(null);
  const recordingStartMsRef = useRef<number>(0);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const [draft, setDraft] = useState('');
  const [composerError, setComposerError] = useState<string | null>(null);
  const [pendingImages, setPendingImages] = useState<PendingImageItem[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [voiceDraft, setVoiceDraft] = useState<RecordedVoiceDraft | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);

  // Sync draft when entering edit mode or focus textarea when replying
  useEffect(() => {
    if (editingMessage) {
      setDraft(editingMessage.body);
      setComposerError(null);
      window.requestAnimationFrame(() => {
        textareaRef.current?.focus({ preventScroll: true });
      });
    }
  }, [editingMessage]);

  useEffect(() => {
    if (replyTarget && !isRecording && !voiceDraft) {
      window.requestAnimationFrame(() => {
        textareaRef.current?.focus({ preventScroll: true });
      });
    }
  }, [replyTarget, isRecording, voiceDraft]);

  // Auto-resize textarea naturally between 1 line (36px) and 112px without pushing composer off-screen
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(112, Math.max(36, el.scrollHeight));
    el.style.height = `${nextHeight}px`;
  }, [draft]);

  // Cleanup active mic streams and intervals on unmount or pod change
  useEffect(() => {
    return () => {
      if (recordingIntervalRef.current !== null) {
        window.clearInterval(recordingIntervalRef.current);
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore teardown errors
        }
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [podId]);

  const stopRecordingHardware = () => {
    if (recordingIntervalRef.current !== null) {
      window.clearInterval(recordingIntervalRef.current);
      recordingIntervalRef.current = null;
    }
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
  };

  const uploadSingleImage = async (item: PendingImageItem) => {
    setPendingImages((prev) =>
      prev.map((img) =>
        img.localId === item.localId
          ? { ...img, status: 'uploading', progress: 5, error: undefined }
          : img
      )
    );
    try {
      const dims = await readImageDimensions(item.file);
      const uploaded = await apiClient.uploadPodMessageMedia(podId, {
        file: item.file,
        filename: item.file.name,
        mediaKind: 'image',
        width: dims?.width ?? null,
        height: dims?.height ?? null,
        onProgress: (pct) => {
          setPendingImages((prev) =>
            prev.map((img) => (img.localId === item.localId ? { ...img, progress: pct } : img))
          );
        }
      });
      setPendingImages((prev) =>
        prev.map((img) =>
          img.localId === item.localId
            ? { ...img, status: 'uploaded', progress: 100, uploaded, error: undefined }
            : img
        )
      );
    } catch (err) {
      const message = formatApiErrorForUi(err).error;
      setPendingImages((prev) =>
        prev.map((img) =>
          img.localId === item.localId
            ? { ...img, status: 'failed', progress: 0, error: message }
            : img
        )
      );
    }
  };

  const handleOpenImagePicker = () => {
    setComposerError(null);
    if (!mediaUploadConfigured) {
      setComposerError('Image uploads are temporarily unavailable right now. Please try again shortly.');
      return;
    }
    if (voiceDraft || isRecording) {
      setComposerError('Send or discard your voice note before attaching images.');
      return;
    }
    imageInputRef.current?.click();
  };

  const handleSelectImages = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (selected.length === 0) return;
    setComposerError(null);

    if (voiceDraft || isRecording) {
      setComposerError('Send or discard your voice note before attaching images.');
      return;
    }

    const remainingSlots = Math.max(0, maxImagesPerMessage - pendingImages.length);
    if (remainingSlots === 0) {
      setComposerError(`You can attach up to ${maxImagesPerMessage} images per message.`);
      return;
    }

    const accepted: PendingImageItem[] = [];
    for (const file of selected.slice(0, remainingSlots)) {
      const check = validateChatImageFile(file, maxImageSizeBytes);
      if (!check.ok) {
        setComposerError(check.error);
        continue;
      }
      accepted.push({
        localId: `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        status: 'uploading',
        progress: 5
      });
    }

    if (selected.length > remainingSlots) {
      setComposerError(`Only up to ${maxImagesPerMessage} images can be attached per message.`);
    }

    if (accepted.length > 0) {
      setPendingImages((prev) => [...prev, ...accepted]);
      for (const item of accepted) {
        void uploadSingleImage(item);
      }
    }
  };

  const handleRemovePendingImage = (item: PendingImageItem) => {
    URL.revokeObjectURL(item.previewUrl);
    setPendingImages((prev) => prev.filter((img) => img.localId !== item.localId));
    if (item.uploaded) {
      void apiClient.discardPodMessageMedia(podId, item.uploaded.id).catch(() => {});
    }
  };

  const handleStartRecording = async () => {
    setComposerError(null);
    if (!mediaUploadConfigured) {
      setComposerError('Voice notes are temporarily unavailable right now. Please try again shortly.');
      return;
    }
    if (pendingImages.length > 0) {
      setComposerError('Send or remove selected images before recording a voice note.');
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setComposerError(
        'Voice recording is not supported in this browser. You can still send text and images.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const selectedFormat = selectSupportedAudioRecordingMimeType((mime) =>
        MediaRecorder.isTypeSupported(mime)
      );
      const recorder = selectedFormat.mimeType
        ? new MediaRecorder(stream, { mimeType: selectedFormat.mimeType })
        : new MediaRecorder(stream);

      recordedChunksRef.current = [];
      recordingStartMsRef.current = Date.now();
      setRecordingSec(0);
      setIsRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stopRecordingHardware();
        setIsRecording(false);
        const elapsedSec = Math.max(
          1,
          Math.round((Date.now() - recordingStartMsRef.current) / 1000)
        );
        const chunks = recordedChunksRef.current;
        recordedChunksRef.current = [];
        if (chunks.length === 0) return;

        const blobType = selectedFormat.mimeType || chunks[0]?.type || 'audio/webm';
        const blob = new Blob(chunks, { type: blobType });
        const validated = validateChatVoiceRecording({
          sizeBytes: blob.size,
          durationSec: elapsedSec,
          maxBytes: maxVoiceSizeBytes,
          maxDurationSec: maxVoiceDurationSec
        });
        if (!validated.ok) {
          setComposerError(validated.error);
          return;
        }

        const previewUrl = URL.createObjectURL(blob);
        setVoiceDraft({
          blob,
          filename: `voice-note-${Date.now()}.${selectedFormat.extension}`,
          previewUrl,
          durationSec: validated.durationSec,
          status: 'ready',
          progress: 0
        });
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);

      recordingIntervalRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - recordingStartMsRef.current) / 1000);
        setRecordingSec(secs);
        if (secs >= maxVoiceDurationSec) {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.stop();
          }
        }
      }, 300);
    } catch (err) {
      stopRecordingHardware();
      setIsRecording(false);
      setComposerError(classifyMicrophoneError(err));
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopRecordingHardware();
      setIsRecording(false);
    }
  };

  const handleCancelRecording = () => {
    recordedChunksRef.current = [];
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.onstop = null;
      if (mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore stop errors
        }
      }
      mediaRecorderRef.current = null;
    }
    stopRecordingHardware();
    setIsRecording(false);
    setRecordingSec(0);
  };

  const handleDiscardVoiceDraft = () => {
    if (!voiceDraft) return;
    previewAudioRef.current?.pause();
    setPreviewPlaying(false);
    URL.revokeObjectURL(voiceDraft.previewUrl);
    if (voiceDraft.uploaded) {
      void apiClient.discardPodMessageMedia(podId, voiceDraft.uploaded.id).catch(() => {});
    }
    setVoiceDraft(null);
    setComposerError(null);
  };

  const handleSendVoiceDraft = async () => {
    if (!voiceDraft || sending || voiceDraft.status === 'uploading') return;
    setComposerError(null);

    let uploaded = voiceDraft.uploaded;
    if (!uploaded) {
      setVoiceDraft((prev) =>
        prev ? { ...prev, status: 'uploading', progress: 10, error: undefined } : prev
      );
      try {
        uploaded = await apiClient.uploadPodMessageMedia(podId, {
          file: voiceDraft.blob,
          filename: voiceDraft.filename,
          mediaKind: 'voice_note',
          durationSec: voiceDraft.durationSec,
          onProgress: (pct) => {
            setVoiceDraft((prev) => (prev ? { ...prev, progress: pct } : prev));
          }
        });
        setVoiceDraft((prev) =>
          prev ? { ...prev, status: 'uploaded', progress: 100, uploaded } : prev
        );
      } catch (err) {
        const message = formatApiErrorForUi(err).error;
        setVoiceDraft((prev) =>
          prev ? { ...prev, status: 'failed', progress: 0, error: message } : prev
        );
        return;
      }
    }

    const ok = await onSendMessage({
      body: draft.trim(),
      attachmentIds: [uploaded.id],
      replyToMessageId: replyTarget?.id ?? null
    });
    if (ok) {
      previewAudioRef.current?.pause();
      setPreviewPlaying(false);
      URL.revokeObjectURL(voiceDraft.previewUrl);
      setVoiceDraft(null);
      setDraft('');
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canPostToPod || !isOnline || sending) return;
    setComposerError(null);

    if (editingMessage) {
      const clean = draft.trim();
      if (!clean) {
        setComposerError('Edited message cannot be empty.');
        return;
      }
      const ok = await onSaveEdit(editingMessage.id, clean);
      if (ok) {
        setDraft('');
      }
      return;
    }

    if (voiceDraft) {
      await handleSendVoiceDraft();
      return;
    }

    const hasUploading = pendingImages.some((i) => i.status === 'uploading');
    if (hasUploading) {
      setComposerError('Please wait for your images to finish uploading.');
      return;
    }
    const hasFailed = pendingImages.some((i) => i.status === 'failed');
    if (hasFailed) {
      setComposerError('Retry or remove failed image attachments before sending.');
      return;
    }

    const attachmentIds = pendingImages
      .map((i) => i.uploaded?.id)
      .filter((id): id is string => Boolean(id));
    const clean = draft.trim();
    if (!clean && attachmentIds.length === 0) return;

    const ok = await onSendMessage({
      body: clean,
      attachmentIds,
      replyToMessageId: replyTarget?.id ?? null
    });

    if (ok) {
      for (const img of pendingImages) {
        URL.revokeObjectURL(img.previewUrl);
      }
      setPendingImages([]);
      setDraft('');
    }
  };

  const hasUploadingImages = pendingImages.some((i) => i.status === 'uploading');
  const hasFailedImages = pendingImages.some((i) => i.status === 'failed');
  const canSubmit =
    canPostToPod &&
    isOnline &&
    !sending &&
    !isRecording &&
    !hasUploadingImages &&
    !hasFailedImages &&
    (editingMessage
      ? draft.trim().length > 0
      : Boolean(voiceDraft) ||
        draft.trim().length > 0 ||
        pendingImages.some((i) => i.status === 'uploaded'));

  if (!canPostToPod) {
    return (
      <div className="px-4 py-3 border-t border-divider/60 bg-body/60 text-xs text-stoneWarm text-center pb-[max(0.75rem,env(safe-area-inset-bottom))] shrink-0">
        This Course Pod is archived. Reopen it to send new messages.
      </div>
    );
  }

  return (
    <div className="px-2.5 sm:px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-divider/60 bg-white space-y-2 shrink-0 min-w-0">
      {/* Edit Mode Banner */}
      {editingMessage ? (
        <div className="px-3 py-2 rounded-2xl bg-oatSoft border border-divider/60 flex items-center justify-between gap-2 text-xs min-w-0">
          <div className="min-w-0 flex items-center gap-2">
            <Pencil size={12} className="text-wine shrink-0" aria-hidden="true" />
            <span className="font-semibold text-ink shrink-0">Editing message</span>
            <span className="text-slateWarm truncate">{editingMessage.body.slice(0, 70)}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setDraft('');
              onCancelEdit();
            }}
            aria-label="Cancel editing message"
            className="p-1 rounded-full hover:bg-oat text-stoneWarm cursor-pointer shrink-0"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : replyTarget ? (
        <div className="px-3 py-2 rounded-2xl bg-body border border-divider/60 flex items-center justify-between gap-2 text-xs min-w-0">
          <div className="min-w-0 flex items-center gap-2">
            <Reply size={12} className="text-wine shrink-0" aria-hidden="true" />
            <div className="min-w-0 truncate">
              <span className="font-semibold text-wine">
                Replying to {replyTarget.sender.firstName}:{' '}
              </span>
              <span className="text-slateWarm">{formatReplyTargetSnippet(replyTarget)}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            aria-label="Cancel reply"
            className="p-1 rounded-full hover:bg-oat text-stoneWarm cursor-pointer shrink-0"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Composer Validation / Permission Feedback */}
      {composerError ? (
        <div
          role="alert"
          className="px-3 py-2 rounded-2xl bg-wineSoft/80 text-xs text-ink flex items-center justify-between gap-2"
        >
          <span className="leading-snug min-w-0 break-words">{composerError}</span>
          <button
            type="button"
            onClick={() => setComposerError(null)}
            aria-label="Dismiss composer alert"
            className="p-1 rounded-full hover:bg-white/60 text-wine cursor-pointer shrink-0"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Pending Image Previews */}
      {pendingImages.length > 0 ? (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {pendingImages.map((img) => (
            <div
              key={img.localId}
              className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border border-divider/70 bg-body shrink-0"
            >
              <img
                src={img.previewUrl}
                alt={img.file.name}
                className={`w-full h-full object-cover ${
                  img.status === 'uploading' ? 'opacity-65' : ''
                }`}
              />
              {img.status === 'uploading' ? (
                <div className="absolute inset-0 bg-ink/35 flex flex-col items-center justify-center text-white text-[10px] font-mono">
                  <Loader2 size={14} className="animate-spin motion-reduce:animate-none" />
                  <span>{img.progress}%</span>
                </div>
              ) : img.status === 'failed' ? (
                <button
                  type="button"
                  onClick={() => void uploadSingleImage(img)}
                  title={img.error ?? 'Upload failed. Tap to retry.'}
                  className="absolute inset-0 bg-ink/60 text-white flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer"
                >
                  <RefreshCw size={12} aria-hidden="true" />
                  <span>Retry</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => handleRemovePendingImage(img)}
                aria-label={`Remove ${img.file.name}`}
                className="absolute top-1 right-1 w-5 h-5 rounded-full bg-ink/75 hover:bg-ink text-white inline-flex items-center justify-center cursor-pointer"
              >
                <X size={11} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {/* Active Voice Recording Bar OR Recorded Voice Preview */}
      {isRecording ? (
        <div
          role="status"
          aria-live="polite"
          className="px-3 py-2 rounded-[22px] bg-wineSoft/75 border border-wine/20 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-wine animate-pulse motion-reduce:animate-none shrink-0" />
            <span className="text-xs font-semibold text-ink">Recording</span>
            <span className="font-mono text-xs font-bold text-wine">
              {formatVoiceDuration(recordingSec)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCancelRecording}
              className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1.5 rounded-full bg-white hover:bg-oat text-slateWarm text-xs font-semibold cursor-pointer"
            >
              <Trash2 size={13} aria-hidden="true" />
              <span>Discard</span>
            </button>
            <button
              type="button"
              onClick={handleStopRecording}
              className="inline-flex items-center gap-1 min-h-[36px] px-3.5 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
            >
              <Square size={12} aria-hidden="true" />
              <span>Stop</span>
            </button>
          </div>
        </div>
      ) : voiceDraft ? (
        <div className="px-3 py-2.5 rounded-[22px] bg-oatSoft border border-divider/70 space-y-2">
          <audio
            ref={previewAudioRef}
            src={voiceDraft.previewUrl}
            onEnded={() => setPreviewPlaying(false)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => {
                  const audio = previewAudioRef.current;
                  if (!audio) return;
                  if (previewPlaying) {
                    audio.pause();
                    setPreviewPlaying(false);
                  } else {
                    void audio.play().then(() => setPreviewPlaying(true)).catch(() => {});
                  }
                }}
                aria-label={previewPlaying ? 'Pause voice preview' : 'Play voice preview'}
                className="w-9 h-9 rounded-full bg-wine hover:bg-wineHover text-white inline-flex items-center justify-center cursor-pointer shrink-0"
              >
                {previewPlaying ? (
                  <Pause size={14} aria-hidden="true" />
                ) : (
                  <Play size={14} className="translate-x-[1px]" aria-hidden="true" />
                )}
              </button>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink">Voice note ready</p>
                <p className="text-[11px] font-mono text-stoneWarm">
                  {voiceDraft.status === 'uploading'
                    ? `Uploading ${voiceDraft.progress}%...`
                    : formatVoiceDuration(voiceDraft.durationSec)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={voiceDraft.status === 'uploading' || sending}
                onClick={handleDiscardVoiceDraft}
                className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1.5 rounded-full bg-white hover:bg-oat text-slateWarm text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Trash2 size={13} aria-hidden="true" />
                <span>Discard</span>
              </button>
              <button
                type="button"
                disabled={!isOnline || voiceDraft.status === 'uploading' || sending}
                onClick={() => void handleSendVoiceDraft()}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-4 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {voiceDraft.status === 'uploading' || sending ? (
                  <Loader2 size={13} className="animate-spin motion-reduce:animate-none" />
                ) : (
                  <Send size={13} aria-hidden="true" />
                )}
                <span>{voiceDraft.status === 'failed' ? 'Retry Send' : 'Send'}</span>
              </button>
            </div>
          </div>
          {voiceDraft.error ? (
            <p role="alert" className="text-[11px] font-medium text-wine">
              {voiceDraft.error}
            </p>
          ) : null}
        </div>
      ) : (
        /* Main Compact AcadHub Message Composer — Image & Voice Controls Always Accessible */
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex items-end gap-1 sm:gap-1.5 rounded-[24px] bg-body border border-divider/80 focus-within:border-wine/50 focus-within:bg-white px-1.5 sm:px-2 py-1.5 transition-colors min-w-0"
        >
          {!editingMessage ? (
            <>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                onChange={handleSelectImages}
                className="sr-only"
                aria-label="Attach images to message"
              />
              <button
                type="button"
                disabled={!isOnline || sending || pendingImages.length >= maxImagesPerMessage}
                onClick={handleOpenImagePicker}
                aria-label="Attach image"
                title="Attach images (PNG, JPEG, WebP up to 5 MB)"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center text-slateWarm hover:text-wine hover:bg-oat/80 transition-colors cursor-pointer disabled:opacity-45 shrink-0"
              >
                <ImagePlus size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={!isOnline || sending || pendingImages.length > 0}
                onClick={() => void handleStartRecording()}
                aria-label="Record voice note"
                title="Record a voice note"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center text-slateWarm hover:text-wine hover:bg-oat/80 transition-colors cursor-pointer disabled:opacity-45 shrink-0"
              >
                <Mic size={18} aria-hidden="true" />
              </button>
            </>
          ) : null}

          <div className="flex-1 min-w-0">
            <label htmlFor={`pod-message-input-${podId}`} className="sr-only">
              {editingMessage ? 'Edit message' : `Message ${podName}`}
            </label>
            <textarea
              id={`pod-message-input-${podId}`}
              ref={textareaRef}
              name="messageBody"
              rows={1}
              value={draft}
              disabled={!isOnline}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit();
                } else if (e.key === 'Escape' && editingMessage) {
                  setDraft('');
                  onCancelEdit();
                }
              }}
              placeholder={
                !isOnline
                  ? 'Reconnecting to send messages...'
                  : editingMessage
                    ? 'Edit your message...'
                    : `Message ${podName}...`
              }
              maxLength={MAX_POD_MESSAGE_LENGTH}
              className="w-full py-2 px-1.5 bg-transparent text-xs sm:text-sm text-ink placeholder:text-stoneWarm focus:outline-none resize-none leading-snug max-h-[112px] overflow-y-auto"
            />
          </div>

          <button
            type="submit"
            disabled={!canSubmit}
            aria-label={editingMessage ? 'Save edited message' : 'Send message'}
            className="min-h-[36px] min-w-[36px] px-3 sm:px-4 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 shrink-0"
          >
            {sending ? (
              <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Send size={14} aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {editingMessage ? 'Save' : sending ? 'Sending' : 'Send'}
            </span>
          </button>
        </form>
      )}
    </div>
  );
}

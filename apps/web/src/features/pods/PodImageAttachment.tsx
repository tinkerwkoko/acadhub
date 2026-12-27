import { useEffect, useState } from 'react';
import { ImageOff, RefreshCw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { apiClient, type PodMessageAttachmentItem } from '../../lib/apiClient';
import { formatBytesReadable } from '../library/libraryController';

interface PodImageThumbnailProps {
  podId: string;
  attachment: PodMessageAttachmentItem;
  isSingle: boolean;
  isMine: boolean;
  onOpenLightbox: (payload: {
    attachment: PodMessageAttachmentItem;
    objectUrl: string;
  }) => void;
}

/**
 * Authenticated private image thumbnail for Course Pod messages.
 * Loads bytes via `/api/v1/pods/:podId/messages/media/:attachmentId/stream`,
 * preserves aspect ratio, revokes Blob URLs on unmount, and handles loading/error states.
 */
export function PodImageThumbnail({
  podId,
  attachment,
  isSingle,
  isMine,
  onOpenLightbox
}: PodImageThumbnailProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let createdUrl: string | null = null;
    setLoading(true);
    setFailed(false);

    void apiClient
      .fetchPodMessageMediaResponse(podId, attachment.id, controller.signal)
      .then((res) => res.blob())
      .then((blob) => {
        if (controller.signal.aborted) return;
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [podId, attachment.id, reloadNonce]);

  if (loading) {
    return (
      <div
        role="status"
        aria-label={`Loading image ${attachment.originalFilename}`}
        className={`w-full rounded-xl skeleton-shimmer motion-reduce:animate-none ${
          isSingle ? 'h-44 sm:h-52' : 'h-32 sm:h-36'
        }`}
      />
    );
  }

  if (failed || !objectUrl) {
    return (
      <div
        className={`w-full rounded-xl p-3 flex flex-col items-center justify-center text-center gap-1.5 ${
          isSingle ? 'min-h-[120px]' : 'min-h-[96px]'
        } ${isMine ? 'bg-white/14 text-white' : 'bg-body border border-divider/70 text-slateWarm'}`}
      >
        <ImageOff size={18} aria-hidden="true" />
        <p className="text-2xs font-medium">Unable to load image</p>
        <button
          type="button"
          onClick={() => setReloadNonce((n) => n + 1)}
          className={`inline-flex items-center gap-1 text-2xs font-semibold underline cursor-pointer ${
            isMine ? 'text-white' : 'text-wine'
          }`}
        >
          <RefreshCw size={10} aria-hidden="true" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpenLightbox({ attachment, objectUrl })}
      aria-label={`View image ${attachment.originalFilename}`}
      className="group relative block w-full overflow-hidden rounded-xl bg-body/40 focus:outline-none focus:ring-2 focus:ring-wine cursor-pointer"
    >
      <img
        src={objectUrl}
        alt={attachment.originalFilename}
        loading="lazy"
        draggable={isMine}
        onContextMenu={isMine ? undefined : (e) => e.preventDefault()}
        className={`${isMine ? '' : 'no-save '}w-full object-cover transition-transform duration-200 group-hover:scale-[1.01] motion-reduce:transition-none ${
          isSingle ? 'max-h-72 aspect-auto' : 'h-32 sm:h-40'
        }`}
      />
    </button>
  );
}

interface PodImageLightboxModalProps {
  image: {
    attachment: PodMessageAttachmentItem;
    objectUrl: string;
    isMine: boolean;
    senderName?: string;
  } | null;
  onClose: () => void;
}

export function PodImageLightboxModal({ image, onClose }: PodImageLightboxModalProps) {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    setZoom(1);
  }, [image?.attachment.id]);

  useEffect(() => {
    if (!image) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [image, onClose]);

  if (!image) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 backdrop-blur-[2px] p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Image preview: ${image.attachment.originalFilename}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[90dvh] rounded-2xl bg-white border border-divider/60 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-divider/60 bg-body/60 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold text-ink truncate">
              {image.attachment.originalFilename}
            </p>
            <p className="text-2xs text-stoneWarm">
              {formatBytesReadable(image.attachment.fileSizeBytes)}
              {image.senderName ? ` · Shared by ${image.senderName}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="inline-flex items-center gap-0.5 bg-oat px-2 py-1 rounded-full text-xs font-semibold text-ink">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}
                aria-label="Zoom out image"
                className="p-1 hover:text-wine cursor-pointer"
              >
                <ZoomOut size={14} aria-hidden="true" />
              </button>
              <span className="font-mono text-2xs px-1">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))}
                aria-label="Zoom in image"
                className="p-1 hover:text-wine cursor-pointer"
              >
                <ZoomIn size={14} aria-hidden="true" />
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close image preview"
              className="p-2 rounded-full bg-oat hover:bg-divider text-ink cursor-pointer"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto p-4 sm:p-6 bg-body/50 flex items-center justify-center">
          <img
            src={image.objectUrl}
            alt={image.attachment.originalFilename}
            draggable={image.isMine}
            onContextMenu={image.isMine ? undefined : (e) => e.preventDefault()}
            style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
            className={`${image.isMine ? '' : 'no-save '}max-w-full max-h-[72dvh] object-contain rounded-2xl shadow-sm transition-transform duration-150 motion-reduce:transition-none`}
          />
        </div>
      </div>
    </div>
  );
}

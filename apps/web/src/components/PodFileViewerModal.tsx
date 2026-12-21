import { useEffect, useState } from 'react';
import {
  Download,
  FileText,
  HardDrive,
  Lock,
  RefreshCw,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { apiClient, type PodSharedFileItem } from '../lib/apiClient';
import { formatBytesReadable } from '../features/library/libraryController';
import {
  fetchAuthenticatedPodFileContent,
  formatPodFileTypeLabel,
  PodFileAccessError,
  type LoadedPodFileContent
} from '../features/pods/podFilesController';
import { WatermarkedPdfReader } from './WatermarkedPdfReader';

interface PodFileViewerModalProps {
  open: boolean;
  podId: string;
  podName: string;
  courseCode: string;
  file: PodSharedFileItem | null;
  watermarkOwner: string;
  watermarkEmail: string;
  isSavedOffline: boolean;
  isSavingOffline: boolean;
  savingOfflineProgress: number;
  onSaveOffline?: (file: PodSharedFileItem) => void;
  onDownload?: (file: PodSharedFileItem) => void;
  onAccessRevoked?: () => void;
  onClose: () => void;
}

export function PodFileViewerModal({
  open,
  podId,
  podName,
  courseCode,
  file,
  watermarkOwner,
  watermarkEmail,
  isSavedOffline,
  isSavingOffline,
  savingOfflineProgress,
  onSaveOffline,
  onDownload,
  onAccessRevoked,
  onClose
}: PodFileViewerModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [content, setContent] = useState<LoadedPodFileContent | null>(null);
  const [imageObjectUrl, setImageObjectUrl] = useState<string | null>(null);
  const [imageZoom, setImageZoom] = useState(1);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Escape key closes the viewer cleanly
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Fetch file via authenticated short-lived access URL into memory
  useEffect(() => {
    if (!open || !file) {
      setContent(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setContent(null);
    setImageZoom(1);

    void fetchAuthenticatedPodFileContent({
      requestAccessUrl: () => apiClient.getPodFileAccessUrl(podId, file.id, false)
    })
      .then((loaded) => {
        if (cancelled) return;
        setContent(loaded);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof PodFileAccessError && err.code === 'ACCESS_REVOKED') {
          onAccessRevoked?.();
        }
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to open this file right now. Please try again.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, podId, file?.id, reloadNonce]);

  // Manage temporary object URL lifecycle for image previews and always revoke on close/change
  useEffect(() => {
    if (!content || content.kind !== 'image') {
      setImageObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(content.blob);
    setImageObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [content]);

  if (!open || !file) return null;

  const isPdf = file.mimeType === 'application/pdf';
  const typeLabel = formatPodFileTypeLabel(file.mimeType);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-ink/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pod-file-viewer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[90vh] rounded-3xl bg-white shadow-2xl border border-divider/60 flex flex-col overflow-hidden">
        {/* Viewer Header */}
        <div className="px-5 py-4 border-b border-divider/60 bg-body/60 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[11px] font-bold">
                {typeLabel}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-stoneWarm">
                <Lock size={11} aria-hidden="true" />
                <span>Private to {podName}</span>
              </span>
              <span className="text-[11px] text-stoneWarm">
                · {formatBytesReadable(file.fileSizeBytes)}
              </span>
            </div>
            <h2
              id="pod-file-viewer-title"
              className="font-serif text-lg font-semibold text-ink truncate"
            >
              {file.title}
            </h2>
            <p className="text-[11px] font-mono text-stoneWarm truncate">
              {file.originalFilename} · Shared by {file.uploadedBy.fullName}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isPdf && onSaveOffline ? (
              <button
                type="button"
                disabled={isSavingOffline || isSavedOffline}
                onClick={() => onSaveOffline(file)}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <HardDrive size={12} aria-hidden="true" />
                <span>
                  {isSavingOffline
                    ? `Saving (${savingOfflineProgress}%)`
                    : isSavedOffline
                      ? 'Saved Offline'
                      : 'Save Offline'}
                </span>
              </button>
            ) : null}

            {onDownload ? (
              <button
                type="button"
                onClick={() => onDownload(file)}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
              >
                <Download size={12} aria-hidden="true" />
                <span>Download</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close document viewer"
              className="p-2 rounded-full bg-oat hover:bg-divider text-ink cursor-pointer"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Viewer Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-body/40">
          {loading ? (
            <div role="status" aria-label="Loading pod file" className="space-y-4 p-4">
              <div className="h-5 w-48 rounded-lg skeleton-shimmer motion-reduce:animate-none" />
              <div className="h-80 w-full rounded-2xl skeleton-shimmer motion-reduce:animate-none" />
              <div className="flex justify-between">
                <div className="h-8 w-32 rounded-full skeleton-shimmer motion-reduce:animate-none" />
                <div className="h-4 w-44 rounded-lg skeleton-shimmer motion-reduce:animate-none" />
              </div>
            </div>
          ) : error ? (
            <div
              role="alert"
              className="p-6 rounded-2xl bg-white border border-wine/25 text-center space-y-3 max-w-md mx-auto my-8"
            >
              <FileText size={24} className="mx-auto text-wine" aria-hidden="true" />
              <p className="text-sm font-bold text-ink">Unable to open file</p>
              <p className="text-xs text-slateWarm leading-relaxed">{error}</p>
              <div className="flex justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
                >
                  <RefreshCw size={12} aria-hidden="true" />
                  <span>Try Again</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          ) : content?.kind === 'pdf' ? (
            <WatermarkedPdfReader
              courseCode={courseCode}
              documentTitle={file.title}
              pdfBlob={content.blob}
              watermarkOwner={watermarkOwner}
              watermarkEmail={watermarkEmail}
            />
          ) : content?.kind === 'image' && imageObjectUrl ? (
            <div className="space-y-3" onContextMenu={(e) => e.preventDefault()}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slateWarm">
                  Authenticated private image preview · Short-lived session access
                </span>
                <div className="inline-flex items-center gap-1 bg-oat px-2 py-1 rounded-full text-xs font-semibold text-ink">
                  <button
                    type="button"
                    onClick={() => setImageZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}
                    aria-label="Zoom out image"
                    className="p-1 hover:text-wine cursor-pointer"
                  >
                    <ZoomOut size={14} aria-hidden="true" />
                  </button>
                  <span className="font-mono px-1">{Math.round(imageZoom * 100)}%</span>
                  <button
                    type="button"
                    onClick={() => setImageZoom((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))}
                    aria-label="Zoom in image"
                    className="p-1 hover:text-wine cursor-pointer"
                  >
                    <ZoomIn size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="rounded-2xl bg-white border border-divider/60 p-4 overflow-auto flex justify-center items-center min-h-[320px]">
                <img
                  src={imageObjectUrl}
                  alt={file.title}
                  style={{
                    transform: `scale(${imageZoom})`,
                    transformOrigin: 'top center'
                  }}
                  className="max-w-full max-h-[65vh] rounded-xl object-contain transition-transform motion-reduce:transition-none"
                />
              </div>
            </div>
          ) : content?.kind === 'text' ? (
            <div className="rounded-2xl bg-white border border-divider/60 p-5 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-stoneWarm pb-2 border-b border-divider/50">
                <span>Plain text preview (read-only)</span>
                <span className="font-mono">{file.originalFilename}</span>
              </div>
              <pre className="whitespace-pre-wrap break-words font-mono text-xs text-ink leading-relaxed max-h-[62vh] overflow-y-auto">
                {content.textContent ?? ''}
              </pre>
            </div>
          ) : content ? (
            <div className="p-6 rounded-2xl bg-white border border-divider/60 text-center space-y-2 max-w-md mx-auto">
              <p className="text-sm font-bold text-ink">In-app preview unavailable for this file type</p>
              <p className="text-xs text-slateWarm">
                Use the Download button above to open it with your device viewer.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

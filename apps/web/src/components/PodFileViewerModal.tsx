import { useEffect, useState } from 'react';
import {
  Download,
  FileText,
  HardDrive,
  Lock,
  Maximize2,
  Minimize2,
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
  resolvePodViewerEscapeAction,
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
  canDownloadOriginal?: boolean;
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
  canDownloadOriginal: canDownloadOriginalProp = false,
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
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Restore normal layout whenever viewer closes or switches file
  useEffect(() => {
    if (!open) {
      setIsFullScreen(false);
    }
  }, [open]);

  // Escape exits full screen first (preserving the open document), then closes the viewer
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const action = resolvePodViewerEscapeAction(isFullScreen);
        if (action === 'exit_fullscreen') {
          setIsFullScreen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isFullScreen, onClose]);

  // Fetch file via authenticated short-lived access URL into memory
  useEffect(() => {
    if (!open || !file) {
      setContent(null);
      setError(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setContent(null);
    setImageZoom(1);

    void fetchAuthenticatedPodFileContent({
      fetchViewResponse: () => apiClient.fetchPodFileViewResponse(podId, file.id, controller.signal),
      expectedFilename: file.originalFilename,
      expectedMimeType: file.mimeType,
      expectedSizeBytes: file.fileSizeBytes
    })
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setContent(loaded);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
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
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => {
      controller.abort();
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
  // Fail closed: require explicit caller gate AND backend isOwner + canDownloadOriginal.
  const allowOriginalDownload =
    canDownloadOriginalProp === true &&
    file.isOwner === true &&
    file.canDownloadOriginal === true &&
    Boolean(onDownload);

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-ink/55 backdrop-blur-[2px] ${
        isFullScreen ? 'p-0' : 'p-3 sm:p-6'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pod-file-viewer-title"
      onClick={(e) => {
        if (!isFullScreen && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`bg-white shadow-2xl flex flex-col overflow-hidden motion-reduce:transition-none ${
          isFullScreen
            ? 'w-screen h-[100dvh] max-w-none max-h-none rounded-none border-0'
            : 'w-full max-w-4xl max-h-[90vh] rounded-2xl border border-divider/60'
        }`}
      >
        {/* Viewer Header */}
        <div className="px-4 sm:px-5 py-4 sm:py-4 border-b border-divider/60 bg-body/60 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-2xs font-bold">
                {typeLabel}
              </span>
              <span className="inline-flex items-center gap-1 text-2xs font-semibold text-stoneWarm">
                <Lock size={11} aria-hidden="true" />
                <span>Private to {podName}</span>
              </span>
              <span className="text-2xs text-stoneWarm">
                · {formatBytesReadable(file.fileSizeBytes)}
              </span>
            </div>
            <h2
              id="pod-file-viewer-title"
              className="font-serif text-base sm:text-lg font-semibold text-ink truncate"
            >
              {file.title}
            </h2>
            <p className="text-2xs font-mono text-stoneWarm truncate">
              {file.originalFilename} · Shared by {file.uploadedBy.fullName}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              aria-pressed={isFullScreen}
              aria-label={isFullScreen ? 'Exit full screen' : 'Enter full screen'}
              onClick={() => setIsFullScreen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 min-h-9 px-4 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer"
            >
              {isFullScreen ? (
                <>
                  <Minimize2 size={13} aria-hidden="true" />
                  <span>Exit Full Screen</span>
                </>
              ) : (
                <>
                  <Maximize2 size={13} aria-hidden="true" />
                  <span>Full Screen</span>
                </>
              )}
            </button>

            {isPdf && onSaveOffline ? (
              <button
                type="button"
                disabled={isSavingOffline || isSavedOffline}
                onClick={() => onSaveOffline(file)}
                className="inline-flex items-center gap-1.5 min-h-9 px-4 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer disabled:opacity-60"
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

            {allowOriginalDownload && onDownload ? (
              <button
                type="button"
                onClick={() => onDownload(file)}
                className="inline-flex items-center gap-1.5 min-h-9 px-4 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
              >
                <Download size={12} aria-hidden="true" />
                <span>Download Original</span>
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
        <div
          className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden bg-body/40 ${
            isFullScreen ? 'p-3 sm:p-5' : 'p-4 sm:p-6'
          }`}
        >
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
            <div className={isFullScreen ? 'w-full max-w-6xl mx-auto' : undefined}>
              <WatermarkedPdfReader
                courseCode={courseCode}
                documentTitle={file.title}
                pdfBlob={content.blob}
                watermarkOwner={watermarkOwner}
                watermarkEmail={watermarkEmail}
                fullScreen={isFullScreen}
              />
            </div>
          ) : content?.kind === 'image' && imageObjectUrl ? (
            <div className="space-y-3" onContextMenu={(e) => e.preventDefault()}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-2xs text-slateWarm">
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
              <div
                className={`rounded-2xl bg-white border border-divider/60 p-4 overflow-auto flex justify-center items-center ${
                  isFullScreen ? 'min-h-[calc(100dvh-185px)]' : 'min-h-[320px]'
                }`}
              >
                <img
                  src={imageObjectUrl}
                  alt={file.title}
                  style={{
                    transform: `scale(${imageZoom})`,
                    transformOrigin: 'top center'
                  }}
                  draggable={false}
                  className={`no-save max-w-full rounded-xl object-contain transition-transform motion-reduce:transition-none ${
                    isFullScreen ? 'max-h-[calc(100dvh-215px)]' : 'max-h-[65vh]'
                  }`}
                />
              </div>
            </div>
          ) : content?.kind === 'text' ? (
            <div
              className={`rounded-2xl bg-white border border-divider/60 space-y-2 ${
                isFullScreen ? 'max-w-4xl mx-auto p-5 sm:p-8' : 'p-5'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-2xs text-stoneWarm pb-2 border-b border-divider/50">
                <span>Plain text preview (read-only)</span>
                <span className="font-mono truncate">{file.originalFilename}</span>
              </div>
              <pre
                className={`whitespace-pre-wrap break-words font-mono text-xs sm:text-xs text-ink leading-relaxed overflow-y-auto ${
                  isFullScreen ? 'max-h-[calc(100dvh-195px)]' : 'max-h-[62vh]'
                }`}
              >
                {content.textContent ?? ''}
              </pre>
            </div>
          ) : content ? (
            <div className="p-6 rounded-2xl bg-white border border-divider/60 text-center space-y-2 max-w-md mx-auto">
              <p className="text-sm font-bold text-ink">In-app preview unavailable for this file type</p>
              <p className="text-xs text-slateWarm">
                {allowOriginalDownload
                  ? 'Use the Download button above to open it on your device.'
                  : 'Only the person who uploaded this file can download it.'}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

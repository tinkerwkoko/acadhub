import { useEffect, useState } from 'react';
import {
  Download,
  FileText,
  HardDrive,
  Lock,
  Maximize2,
  Minimize2,
  RefreshCw,
  X
} from 'lucide-react';
import { apiClient, type LibraryMaterialItem } from '../lib/apiClient';
import { formatBytesReadable } from '../features/library/libraryController';
import { resolvePodViewerEscapeAction } from '../features/pods/podFilesController';
import { formatApiErrorForUi } from '../features/onboarding/onboardingController';
import { WatermarkedPdfReader } from './WatermarkedPdfReader';

interface LibraryMaterialViewerModalProps {
  open: boolean;
  material: LibraryMaterialItem | null;
  userId?: string | null;
  watermarkOwner: string;
  watermarkEmail: string;
  isSavedOffline: boolean;
  isSavingOffline: boolean;
  savingOfflineProgress: number;
  canDownloadOriginal?: boolean;
  downloadingOriginal?: boolean;
  onSaveOffline?: (material: LibraryMaterialItem) => void;
  onDownloadOriginal?: (material: LibraryMaterialItem) => void;
  onProgressChange?: () => void;
  onClose: () => void;
}

/**
 * Protected in-app Course Material reader backed strictly by the authenticated
 * `GET /api/v1/library/materials/:materialId/view` stream (never exposes a
 * reusable signed R2 URL).
 *
 * - Enrolled owners & non-owners can read in-app (with live watermark + full screen)
 *   and save a controlled offline copy into user-scoped IndexedDB.
 * - Only the verified uploader (`material.isOwner === true && material.canDownloadOriginal === true`)
 *   sees the original PDF download control; backend `/download` enforces this strictly.
 */
export function LibraryMaterialViewerModal({
  open,
  material,
  userId,
  watermarkOwner,
  watermarkEmail,
  isSavedOffline,
  isSavingOffline,
  savingOfflineProgress,
  canDownloadOriginal: canDownloadOriginalProp = false,
  downloadingOriginal = false,
  onSaveOffline,
  onDownloadOriginal,
  onProgressChange,
  onClose
}: LibraryMaterialViewerModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  // Open in dedicated full-screen book-reading workspace by default for comfortable studying
  const [isFullScreen, setIsFullScreen] = useState(true);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (open) {
      setIsFullScreen(true);
    }
  }, [open]);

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

  useEffect(() => {
    if (!open || !material) {
      setPdfBlob(null);
      setError(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setPdfBlob(null);

    void apiClient
      .fetchLibraryMaterialViewResponse(material.id, controller.signal)
      .then((res) => res.blob())
      .then((blob) => {
        if (controller.signal.aborted) return;
        setPdfBlob(blob);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(formatApiErrorForUi(err).error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [open, material?.id, reloadNonce]);

  if (!open || !material) return null;

  // Fail closed: never render Download Original unless caller gate AND backend
  // ownership + download capability flags are all explicitly true.
  const canDownloadOriginal =
    canDownloadOriginalProp === true &&
    material.isOwner === true &&
    material.canDownloadOriginal === true &&
    Boolean(onDownloadOriginal);
  const canSaveOffline = material.canSaveOffline ?? true;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-ink/55 backdrop-blur-[2px] ${
        isFullScreen ? 'p-0' : 'p-3 sm:p-6'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="library-material-viewer-title"
      onClick={(e) => {
        if (!isFullScreen && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`bg-white shadow-2xl flex flex-col overflow-hidden motion-reduce:transition-none ${
          isFullScreen
            ? 'w-screen h-[100dvh] max-w-none max-h-none rounded-none border-0'
            : 'w-full max-w-4xl max-h-[90vh] rounded-3xl border border-divider/60'
        }`}
      >
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-divider/60 bg-body/60 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono px-2 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[11px] font-bold">
                {material.courseCode}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-stoneWarm">
                <Lock size={11} aria-hidden="true" />
                <span>Protected In-App Reader</span>
              </span>
              <span className="text-[11px] text-stoneWarm">
                · {formatBytesReadable(material.fileSizeBytes)}
              </span>
            </div>
            <h2
              id="library-material-viewer-title"
              className="font-serif text-base sm:text-lg font-semibold text-ink truncate"
            >
              {material.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              aria-pressed={isFullScreen}
              aria-label={isFullScreen ? 'Exit full screen' : 'Enter full screen'}
              onClick={() => setIsFullScreen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer"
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

            {canSaveOffline && onSaveOffline ? (
              <button
                type="button"
                disabled={isSavingOffline || isSavedOffline}
                onClick={() => onSaveOffline(material)}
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

            {canDownloadOriginal && onDownloadOriginal ? (
              <button
                type="button"
                disabled={downloadingOriginal}
                onClick={() => onDownloadOriginal(material)}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Download size={12} aria-hidden="true" />
                <span>{downloadingOriginal ? 'Downloading...' : 'Download Original'}</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close material reader"
              className="p-2 rounded-full bg-oat hover:bg-divider text-ink cursor-pointer"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div
          className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden bg-body/40 ${
            isFullScreen ? 'p-3 sm:p-5' : 'p-4 sm:p-6'
          }`}
        >
          {loading ? (
            <div role="status" aria-label="Loading protected material" className="space-y-4 p-4">
              <div className="h-5 w-48 rounded-lg skeleton-shimmer motion-reduce:animate-none" />
              <div className="h-80 w-full rounded-2xl skeleton-shimmer motion-reduce:animate-none" />
            </div>
          ) : error ? (
            <div
              role="alert"
              className="p-6 rounded-2xl bg-white border border-wine/25 text-center space-y-3 max-w-md mx-auto my-8"
            >
              <FileText size={24} className="mx-auto text-wine" aria-hidden="true" />
              <p className="text-sm font-bold text-ink">Unable to open course material</p>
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
          ) : pdfBlob ? (
            <div className={isFullScreen ? 'w-full max-w-6xl mx-auto' : undefined}>
              <WatermarkedPdfReader
                courseCode={material.courseCode}
                documentTitle={material.title}
                materialId={material.id}
                userId={userId}
                pdfBlob={pdfBlob}
                watermarkOwner={watermarkOwner}
                watermarkEmail={watermarkEmail}
                offlineDaysLeft={material.offlineTtlDays}
                fullScreen={isFullScreen}
                onProgressChange={() => onProgressChange?.()}
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

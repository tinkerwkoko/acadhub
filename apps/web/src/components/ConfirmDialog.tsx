import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: React.ReactNode;
  secondaryNote?: string;
  confirmLabel: string;
  submittingLabel?: string;
  cancelLabel?: string;
  submitting?: boolean;
  error?: string | null;
  tone?: 'primary' | 'destructive';
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Shared accessible confirmation dialog used across AcadHub (Leave Course Pod,
 * Drop Course, Sign Out, etc.) for calm, consistent destructive and irreversible confirmations.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  secondaryNote,
  confirmLabel,
  submittingLabel,
  cancelLabel = 'Cancel',
  submitting = false,
  error = null,
  tone = 'primary',
  onCancel,
  onConfirm
}: ConfirmDialogProps) {
  const titleId = useId();
  const descId = useId();
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevActive = document.activeElement as HTMLElement | null;
    cancelBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onCancel();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      prevActive?.focus?.();
    };
  }, [open, submitting, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onCancel();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="card-float max-w-md w-full p-6 sm:p-7 space-y-4 step-enter max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="font-serif text-xl font-semibold text-ink leading-snug">
            {title}
          </h2>
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            aria-label="Close dialog"
            className="p-1.5 rounded-full text-stoneWarm hover:bg-oat hover:text-ink transition-colors cursor-pointer disabled:opacity-40"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div id={descId} className="space-y-2.5 text-sm text-slateWarm leading-relaxed">
          <div>{description}</div>
          {secondaryNote ? (
            <p className="text-xs text-stoneWarm leading-relaxed">{secondaryNote}</p>
          ) : null}
        </div>

        {error ? (
          <div
            role="alert"
            className="p-3 rounded-xl bg-oatSoft border border-wine/25 text-xs text-ink leading-relaxed"
          >
            {error}
          </div>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2.5 pt-2">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="min-h-[40px] px-4 py-2 rounded-full bg-oat hover:bg-divider/80 disabled:opacity-50 text-ink text-xs font-semibold cursor-pointer transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onConfirm}
            className={`min-h-[40px] px-5 py-2 rounded-full text-white text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50 ${
              tone === 'destructive'
                ? 'bg-wine hover:bg-wineHover'
                : 'bg-wine hover:bg-wineHover'
            }`}
          >
            {submitting ? (submittingLabel ?? `${confirmLabel}...`) : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export interface LeavePodTarget {
  id: string;
  name: string;
  courseCode?: string;
}

export function LeavePodConfirmDialog({
  pod,
  submitting,
  error,
  onCancel,
  onConfirm
}: {
  pod: LeavePodTarget | null;
  submitting: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (pod: LeavePodTarget) => void;
}) {
  return (
    <ConfirmDialog
      open={Boolean(pod)}
      title="Leave this Course Pod?"
      description={
        pod ? (
          <p>
            Are you sure you want to leave{' '}
            <strong className="text-ink font-semibold">{pod.name}</strong>
            {pod.courseCode ? ` (${pod.courseCode})` : ''}?
          </p>
        ) : null
      }
      secondaryNote="Leaving removes your membership immediately and revokes your access to member-only pod files, shared links, pod notes, and conversations. You can rejoin later if the pod is open and has space."
      confirmLabel="Leave Pod"
      submittingLabel="Leaving..."
      cancelLabel="Cancel"
      tone="destructive"
      submitting={submitting}
      error={error}
      onCancel={onCancel}
      onConfirm={() => {
        if (pod) onConfirm(pod);
      }}
    />
  );
}

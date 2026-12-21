import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

export interface MobileDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  header?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

/**
 * Accessible slide-in side drawer for mobile navigation.
 * Locks background scroll, closes on Escape / backdrop click / nav selection,
 * and restores focus cleanly when dismissed.
 */
export function MobileDrawer({
  open,
  onClose,
  title,
  header,
  children,
  footer
}: MobileDrawerProps) {
  const titleId = useId();
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const prevActive = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Focus the close button for immediate keyboard accessibility
    window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
      prevActive?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="presentation"
    >
      {/* Backdrop overlay */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-ink/40 backdrop-blur-[1px] transition-opacity motion-reduce:transition-none"
      />

      {/* Slide-in side panel */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 flex flex-col w-[288px] max-w-[85vw] h-full bg-body shadow-xl border-r border-divider/60 step-enter"
      >
        <div className="px-5 py-4 border-b border-divider/60 flex items-center justify-between gap-3">
          <div id={titleId} className="min-w-0 flex-1">
            {header ?? <span className="font-serif text-lg font-semibold text-ink">{title}</span>}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full text-slateWarm hover:bg-oat hover:text-ink transition-colors cursor-pointer"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4">{children}</div>

        {footer ? (
          <div className="px-4 py-4 border-t border-divider/60 bg-oatSoft/60">{footer}</div>
        ) : null}
      </aside>
    </div>
  );
}

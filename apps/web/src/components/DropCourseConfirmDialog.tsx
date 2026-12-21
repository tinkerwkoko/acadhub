import { useEffect } from 'react';
import { X } from 'lucide-react';

export interface DropCourseTarget {
  courseOfferingId: string;
  courseCode: string;
  title: string;
}

interface DropCourseConfirmDialogProps {
  course: DropCourseTarget | null;
  submitting: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (course: DropCourseTarget) => void;
}

export function DropCourseConfirmDialog({
  course,
  submitting,
  error,
  onCancel,
  onConfirm
}: DropCourseConfirmDialogProps) {
  useEffect(() => {
    if (!course) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onCancel();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [course, submitting, onCancel]);

  if (!course) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="drop-course-dialog-title"
      aria-describedby="drop-course-dialog-description"
      className="fixed inset-0 z-50 bg-ink/45 flex items-center justify-center p-4"
    >
      <div className="card-float max-w-md w-full p-6 sm:p-7 space-y-5 step-enter">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="drop-course-dialog-title"
              className="font-serif text-xl font-semibold text-ink"
            >
              Drop this course?
            </h2>
            <p
              id="drop-course-dialog-description"
              className="text-sm text-ink font-medium mt-2"
            >
              Are you sure you want to drop{' '}
              <span className="font-mono font-bold text-wine">{course.courseCode}</span> -{' '}
              {course.title}?
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            aria-label="Close drop course confirmation"
            className="text-stoneWarm hover:text-ink p-1 cursor-pointer disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        <p className="text-xs text-slateWarm leading-relaxed">
          You will be removed from this course&apos;s enrolment. Your existing course progress,
          exam timetable entries, and unrelated records will remain handled according to
          AcadHub&apos;s data-retention behaviour.
        </p>

        {error ? (
          <div
            role="alert"
            className="p-3 rounded-xl bg-wineSoft/80 border border-wine/30 text-xs text-ink"
          >
            {error}
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="px-4 py-2 rounded-full bg-oat hover:bg-divider disabled:opacity-50 text-ink text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => onConfirm(course)}
            className="px-5 py-2 rounded-full bg-oxblood hover:bg-wine disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition-colors"
          >
            {submitting ? 'Dropping...' : 'Drop Course'}
          </button>
        </div>
      </div>
    </div>
  );
}

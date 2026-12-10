import { useState } from 'react';
import { X } from 'lucide-react';
import { prioritizeCoursesByExam } from '@acadhub/shared';
import { useSession } from '../context/SessionContext';

interface ExamTimetableModalProps {
  open: boolean;
  onClose: () => void;
}

export function ExamTimetableModal({ open, onClose }: ExamTimetableModalProps) {
  const { exams, addExam } = useSession();
  const [courseCode, setCourseCode] = useState('');
  const [examDate, setExamDate] = useState('2026-12-26');

  if (!open) return null;

  const sorted = prioritizeCoursesByExam(exams, '2026-12-10');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = courseCode.trim().toUpperCase();
    if (!cleaned) return;
    addExam({
      courseCode: cleaned,
      courseTitle: `${cleaned} Examination`,
      examDate,
      examTime: '09:00 AM'
    });
    setCourseCode('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4">
      <div className="card-float max-w-lg w-full p-6 sm:p-8 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="font-serif text-xl font-semibold text-ink">Your Exam Timetable</h3>
            <p className="text-xs text-slateWarm mt-0.5">
              Add your exam dates whenever released so AcadHub prioritizes courses and detects Exam Week automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-stoneWarm hover:text-ink p-1 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-2.5 max-h-60 overflow-y-auto">
          {sorted.map((ex, idx) => (
            <div
              key={ex.id}
              className="p-3.5 rounded-xl bg-body flex items-center justify-between gap-3 text-xs"
            >
              <div>
                <span className="px-2 py-0.5 rounded-full bg-wineSoft text-wineSoftInk font-bold mr-2">
                  Priority {idx + 1}
                </span>
                <strong className="text-ink">{ex.courseCode}</strong> · {ex.examDate} ({ex.examTime})
              </div>
              <span className="font-mono font-bold text-wine">In {ex.daysUntilExam}d</span>
            </div>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="pt-3 border-t border-divider/60 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            type="text"
            required
            value={courseCode}
            onChange={(e) => setCourseCode(e.target.value)}
            placeholder="Course (e.g. CSC 309)"
            className="px-3 py-2 rounded-xl bg-body border border-divider text-xs focus:outline-none focus:border-wine"
          />
          <input
            type="date"
            required
            value={examDate}
            onChange={(e) => setExamDate(e.target.value)}
            className="px-3 py-2 rounded-xl bg-body border border-divider text-xs focus:outline-none focus:border-wine"
          />
          <button
            type="submit"
            className="py-2 rounded-xl bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
          >
            + Add Exam
          </button>
        </form>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { BookOpenCheck } from 'lucide-react';
import { adminApi } from '../lib/adminApi';

export function LearningAdminPage() {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    adminApi.getLearningOverview()
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : 'Unable to load learning intelligence.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-sm text-[#57534E]">Loading learning intelligence...</p>;
  if (error || !data) return <div className="admin-card p-6 text-sm text-[#7A1E2C]">{error ?? 'Unavailable.'}</div>;

  const study = (data.studySummary ?? {}) as Record<string, unknown>;
  const mats = (data.materialsSummary ?? {}) as Record<string, unknown>;
  const notes = (data.notesSummary ?? {}) as Record<string, unknown>;
  const quizzesSum = (data.quizzesSummary ?? {}) as Record<string, unknown>;
  const quizzes = (data.quizzes ?? []) as Array<Record<string, unknown>>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-[#1C1917] flex items-center gap-2">
          <BookOpenCheck className="w-6 h-6 text-[#7A1E2C]" />
          Learning &amp; Quiz Question Bank
        </h1>
        <p className="text-sm text-[#57534E]">{String(data.privacyNotice ?? '')}</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="admin-card p-4">
          <p className="text-xs uppercase text-[#78716C] font-semibold">Study Sessions</p>
          <p className="text-2xl font-bold mt-1">{Number(study.total_sessions ?? 0)}</p>
          <p className="text-xs text-[#57534E]">{Math.round(Number(study.total_seconds ?? 0) / 3600 * 10) / 10} hrs · {Number(study.active_learners ?? 0)} learners</p>
        </div>
        <div className="admin-card p-4">
          <p className="text-xs uppercase text-[#78716C] font-semibold">Course Materials</p>
          <p className="text-2xl font-bold mt-1">{Number(mats.published_materials ?? 0)} / {Number(mats.total_materials ?? 0)}</p>
          <p className="text-xs text-[#57534E]">{Math.round(Number(mats.total_bytes ?? 0) / 1048576 * 10) / 10} MB stored</p>
        </div>
        <div className="admin-card p-4">
          <p className="text-xs uppercase text-[#78716C] font-semibold">Personal Notes (Meta)</p>
          <p className="text-2xl font-bold mt-1">{Number(notes.total_notes ?? 0)}</p>
          <p className="text-xs text-[#57534E]">{Number(notes.users_with_notes ?? 0)} students writing</p>
        </div>
        <div className="admin-card p-4">
          <p className="text-xs uppercase text-[#78716C] font-semibold">Practice Quizzes</p>
          <p className="text-2xl font-bold mt-1">{Number(quizzesSum.published_quizzes ?? 0)} / {Number(quizzesSum.total_quizzes ?? 0)}</p>
          <p className="text-xs text-[#57534E]">Published / Total</p>
        </div>
      </div>

      <div className="admin-card overflow-x-auto">
        <div className="p-4 border-b border-[#E4DDD2]">
          <h2 className="font-serif text-lg font-bold text-[#1C1917]">Question Banks</h2>
        </div>
        {quizzes.length === 0 ? <p className="p-6 text-sm text-[#57534E]">No practice quizzes created yet.</p> : (
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5F1EA] text-[#57534E] uppercase">
              <tr>
                <th className="px-4 py-3">Quiz</th>
                <th className="px-4 py-3">Course</th>
                <th className="px-4 py-3">Difficulty</th>
                <th className="px-4 py-3">Questions / Attempts</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4DDD2]">
              {quizzes.map((q) => (
                <tr key={String(q.id)}>
                  <td className="px-4 py-3 font-semibold">{String(q.title)}</td>
                  <td className="px-4 py-3">{String(q.course_code ?? '—')}</td>
                  <td className="px-4 py-3">{String(q.difficulty ?? '—')}</td>
                  <td className="px-4 py-3 font-mono">{Number(q.question_count ?? 0)} / {Number(q.attempt_count ?? 0)}</td>
                  <td className="px-4 py-3">{q.is_published ? 'Published' : 'Draft'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

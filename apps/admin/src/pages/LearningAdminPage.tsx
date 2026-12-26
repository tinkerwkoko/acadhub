import { useCallback, useEffect, useState } from 'react';
import { BookOpenCheck } from 'lucide-react';
import { adminApi } from '../lib/adminApi';
import { useAdminAuth } from '../context/AdminAuthContext';

export function LearningAdminPage() {
  const { can } = useAdminAuth();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedQuizId, setSelectedQuizId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Array<Record<string, unknown>>>([]);
  const [qLoading, setQLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await adminApi.getLearningOverview());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load learning intelligence.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openQuestions = async (quizId: string) => {
    setSelectedQuizId(quizId);
    setQLoading(true);
    try {
      const res = await adminApi.listQuizQuestions(quizId);
      setQuestions(res.questions);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load quiz questions.');
    } finally {
      setQLoading(false);
    }
  };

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
          <p className="text-xs text-[#57534E]">{Math.round((Number(study.total_seconds ?? 0) / 3600) * 10) / 10} hrs · {Number(study.active_learners ?? 0)} learners</p>
        </div>
        <div className="admin-card p-4">
          <p className="text-xs uppercase text-[#78716C] font-semibold">Course Materials</p>
          <p className="text-2xl font-bold mt-1">{Number(mats.published_materials ?? 0)} / {Number(mats.total_materials ?? 0)}</p>
          <p className="text-xs text-[#57534E]">{Math.round((Number(mats.total_bytes ?? 0) / 1048576) * 10) / 10} MB stored</p>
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
          <h2 className="font-serif text-lg font-bold text-[#1C1917]">Question Banks ({quizzes.length})</h2>
        </div>
        {quizzes.length === 0 ? <p className="p-6 text-sm text-[#57534E]">No practice quizzes created yet.</p> : (
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5F1EA] text-[#57534E] uppercase">
              <tr>
                <th className="px-4 py-3">Quiz</th>
                <th className="px-4 py-3">Course / Session</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Questions / Attempts</th>
                <th className="px-4 py-3">Status</th>
                {can('quizzes.manage') ? <th className="px-4 py-3 text-right">Actions</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4DDD2]">
              {quizzes.map((q) => {
                const qid = String(q.id);
                const published = Boolean(q.is_published);
                return (
                  <tr key={qid}>
                    <td className="px-4 py-3 font-semibold">{String(q.title)}</td>
                    <td className="px-4 py-3">{String(q.course_code ?? '—')} · {String(q.academic_session ?? '—')}</td>
                    <td className="px-4 py-3">{String(q.source_tag ?? 'curated')}</td>
                    <td className="px-4 py-3 font-mono">{Number(q.question_count ?? 0)} / {Number(q.attempt_count ?? 0)}</td>
                    <td className="px-4 py-3">{published ? 'Published' : 'Draft'}</td>
                    {can('quizzes.manage') ? (
                      <td className="px-4 py-3 text-right space-x-2">
                        <button type="button" onClick={() => void openQuestions(qid)} className="text-[#7A1E2C] font-semibold cursor-pointer">
                          Questions
                        </button>
                        <button type="button" onClick={() => void adminApi.setQuizPublished(qid, !published).then(load)} className="text-[#57534E] font-semibold cursor-pointer">
                          {published ? 'Unpublish' : 'Publish'}
                        </button>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {selectedQuizId ? (
        <div className="admin-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-lg font-bold">Question Bank Items ({questions.length})</h2>
            <button type="button" onClick={() => setSelectedQuizId(null)} className="text-xs font-semibold text-[#57534E] cursor-pointer">Close</button>
          </div>
          {qLoading ? <p className="text-xs text-[#57534E]">Loading questions...</p> : questions.length === 0 ? (
            <p className="text-xs text-[#78716C]">No questions attached to this quiz.</p>
          ) : (
            <ul className="divide-y divide-[#E4DDD2] text-xs">
              {questions.map((item) => (
                <li key={String(item.id)} className="py-2 flex flex-wrap justify-between gap-2 items-center">
                  <div className="max-w-2xl">
                    <span className="font-mono text-[10px] uppercase text-[#78716C] mr-2">{String(item.question_type)}</span>
                    <span className={item.is_hidden ? 'line-through text-[#78716C]' : 'text-[#1C1917]'}>{String(item.prompt)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void adminApi.setQuizQuestionHidden(String(item.id), !item.is_hidden).then(() => openQuestions(selectedQuizId))}
                    className="text-[#7A1E2C] font-semibold cursor-pointer"
                  >
                    {item.is_hidden ? 'Restore' : 'Retire'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

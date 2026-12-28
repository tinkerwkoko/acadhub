import { useCallback, useEffect, useState } from 'react';
import { UsersRound } from 'lucide-react';
import { adminApi } from '../lib/adminApi';
import { useAdminAuth } from '../context/AdminAuthContext';

export function PodsAdminPage() {
  const { can } = useAdminAuth();
  const [pods, setPods] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setPods((await adminApi.listPods()).pods);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load Course Pods.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-[#1C1917] flex items-center gap-2">
          <UsersRound className="w-6 h-6 text-[#7A1E2C]" />
          Course Pods Management
        </h1>
        <p className="text-sm text-[#57534E]">
          Metadata-only directory and transparent pod health bands. Private chat message bodies are never exposed.
        </p>
      </div>
      {error ? <div className="admin-card p-3 text-xs text-[#7A1E2C]">{error}</div> : null}
      <div className="admin-card overflow-x-auto">
        {loading ? <p className="p-6 text-sm text-[#57534E]">Loading pods...</p> : pods.length === 0 ? (
          <p className="p-6 text-sm text-[#57534E]">No Course Pods found.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5F1EA] text-[#57534E] uppercase">
              <tr>
                <th className="px-4 py-3">Pod</th>
                <th className="px-4 py-3">Course</th>
                <th className="px-4 py-3">Members</th>
                <th className="px-4 py-3">Activity (msgs / files)</th>
                <th className="px-4 py-3">Health</th>
                <th className="px-4 py-3">Status</th>
                {can('pods.manage') ? <th className="px-4 py-3 text-right">Action</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4DDD2]">
              {pods.map((p) => (
                <tr key={String(p.id)}>
                  <td className="px-4 py-3 font-semibold text-[#1C1917]">{String(p.name)}</td>
                  <td className="px-4 py-3 text-[#57534E]">{String(p.course_code ?? '—')}</td>
                  <td className="px-4 py-3 font-mono">{Number(p.active_members ?? 0)} / {Number(p.max_members ?? 0)}</td>
                  <td className="px-4 py-3 font-mono">{Number(p.message_count ?? 0)} / {Number(p.file_count ?? 0)}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full font-semibold ${
                      p.health_band === 'healthy' ? 'bg-emerald-100 text-emerald-800'
                        : p.health_band === 'quiet' ? 'bg-amber-100 text-amber-800'
                        : 'bg-stone-200 text-stone-700'
                    }`}>
                      {String(p.health_band)}
                    </span>
                  </td>
                  <td className="px-4 py-3">{String(p.status)}</td>
                  {can('pods.manage') ? (
                    <td className="px-4 py-3 text-right">
                      {p.status === 'active' ? (
                        <button type="button" onClick={() => void adminApi.setPodStatus(String(p.id), 'archived', 'Archived via admin console').then(load)} className="text-[#7A1E2C] font-semibold cursor-pointer">Archive</button>
                      ) : (
                        <button type="button" onClick={() => void adminApi.setPodStatus(String(p.id), 'active', 'Reactivated via admin console').then(load)} className="text-emerald-700 font-semibold cursor-pointer">Restore</button>
                      )}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

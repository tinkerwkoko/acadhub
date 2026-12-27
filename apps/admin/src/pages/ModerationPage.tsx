import { useEffect, useState } from 'react';
import { useAdminAuth } from '../context/AdminAuthContext';
import { adminApi } from '../lib/adminApi';

type QueueData = Awaited<ReturnType<typeof adminApi.getModerationQueue>>;

export function ModerationPage() {
  const { can } = useAdminAuth();
  const [data, setData] = useState<QueueData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    adminApi
      .getModerationQueue()
      .then((res) => setData(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load moderation queue.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleReviewContribution = async (
    id: string,
    decision: 'approved_published' | 'rejected' | 'correction_requested'
  ) => {
    try {
      await adminApi.reviewContribution(id, {
        decision,
        feedback: `Reviewed via Moderation Queue (${decision})`
      });
      setToast(`Contribution marked ${decision} (audited).`);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to review contribution.');
    }
  };

  const handleModerateReport = async (
    id: string,
    status: 'resolved' | 'dismissed',
    enforcementAction: 'none' | 'content_hidden'
  ) => {
    try {
      await adminApi.moderateReport(id, {
        status,
        enforcementAction,
        notes: `Moderated via queue (${status})`
      });
      setToast(`Report marked ${status} (audited).`);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to moderate report.');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-3xl font-bold text-[#1C1917]">
          Material Contributions &amp; Moderation Queue
        </h1>
        <p className="text-sm text-[#57534E] mt-1">
          Review quarantined student material submissions and reported content with minimal scope.
          Approved materials publish into the protected Course Bank preserving uploader ownership.
        </p>
      </div>

      {toast ? (
        <div role="status" className="admin-card p-3.5 bg-emerald-50 border-emerald-200 text-xs text-emerald-900 font-semibold">
          {toast}
        </div>
      ) : null}
      {error ? (
        <div role="alert" className="admin-card p-3.5 bg-[#F5E6E8] border-[#7A1E2C]/30 text-xs text-[#6D1B28] font-semibold">
          {error}
        </div>
      ) : null}

      {loading && !data ? (
        <div className="admin-card h-56 animate-pulse" />
      ) : data ? (
        <>
          <section className="admin-card p-5 space-y-3 overflow-x-auto">
            <h2 className="text-sm font-bold text-[#1C1917]">
              Student Material Contributions ({data.contributions.length})
            </h2>
            {data.contributions.length === 0 ? (
              <p className="text-xs text-[#78716C] py-4">No student contributions queued right now.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E4DDD2] text-[#78716C]">
                    <th className="py-2 pr-3 font-semibold">Title / Course</th>
                    <th className="py-2 pr-3 font-semibold">SHA-256</th>
                    <th className="py-2 pr-3 font-semibold">Status</th>
                    <th className="py-2 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE9DF]">
                  {data.contributions.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-[#1C1917]">{c.title}</p>
                        <p className="font-mono text-[11px] text-[#78716C]">
                          {c.courseCode} · {c.kind} · {Math.round(c.fileSizeBytes / 1024)} KB
                        </p>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[10px] text-[#57534E]">
                        {c.fileSha256.slice(0, 12)}…
                      </td>
                      <td className="py-2.5 pr-3 font-mono">{c.status}</td>
                      <td className="py-2.5 text-right space-x-1.5">
                        {can('contributions.review') && c.status === 'pending_review' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleReviewContribution(c.id, 'approved_published')}
                              className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 text-[11px] font-semibold cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleReviewContribution(c.id, 'correction_requested')}
                              className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 text-[11px] font-semibold cursor-pointer"
                            >
                              Revise
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleReviewContribution(c.id, 'rejected')}
                              className="px-2.5 py-1 rounded-full bg-[#F5E6E8] text-[#7A1E2C] text-[11px] font-semibold cursor-pointer"
                            >
                              Reject
                            </button>
                          </>
                        ) : (
                          <span className="text-[#78716C]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="admin-card p-5 space-y-3 overflow-x-auto">
            <h2 className="text-sm font-bold text-[#1C1917]">
              Content Reports ({data.contentReports.length})
            </h2>
            {data.contentReports.length === 0 ? (
              <p className="text-xs text-[#78716C] py-4">No content reports in queue.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E4DDD2] text-[#78716C]">
                    <th className="py-2 pr-3 font-semibold">Target</th>
                    <th className="py-2 pr-3 font-semibold">Reason</th>
                    <th className="py-2 pr-3 font-semibold">Status</th>
                    <th className="py-2 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE9DF]">
                  {data.contentReports.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 pr-3 font-mono text-[11px]">
                        {r.targetType} · {r.targetId.slice(0, 8)}
                      </td>
                      <td className="py-2.5 pr-3">{r.reason}</td>
                      <td className="py-2.5 pr-3 font-mono">{r.status}</td>
                      <td className="py-2.5 text-right space-x-1.5">
                        {can('moderation.act') && ['received', 'in_review', 'appealed'].includes(r.status) ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleModerateReport(r.id, 'resolved', 'content_hidden')}
                              className="px-2.5 py-1 rounded-full bg-[#7A1E2C] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Hide &amp; Resolve
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleModerateReport(r.id, 'dismissed', 'none')}
                              className="px-2.5 py-1 rounded-full bg-[#EFE9DF] text-[#57534E] text-[11px] font-semibold cursor-pointer"
                            >
                              Dismiss
                            </button>
                          </>
                        ) : (
                          <span className="text-[#78716C]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="admin-card p-5 space-y-3 overflow-x-auto">
            <h2 className="text-sm font-bold text-[#1C1917]">
              Material Reports ({data.materialReports.length})
            </h2>
            {data.materialReports.length === 0 ? (
              <p className="text-xs text-[#78716C] py-4">No material reports recorded.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E4DDD2] text-[#78716C]">
                    <th className="py-2 pr-3 font-semibold">Material ID</th>
                    <th className="py-2 pr-3 font-semibold">Reason</th>
                    <th className="py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE9DF] font-mono">
                  {data.materialReports.map((mr) => (
                    <tr key={mr.id}>
                      <td className="py-2 pr-3">{mr.materialId.slice(0, 12)}…</td>
                      <td className="py-2 pr-3">{mr.reason}</td>
                      <td className="py-2">{mr.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

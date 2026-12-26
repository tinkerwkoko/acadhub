import { useEffect, useState } from 'react';
import { HeartHandshake } from 'lucide-react';
import { adminApi } from '../lib/adminApi';

export function MatchingAdminPage() {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    adminApi.getMatchingOverview()
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : 'Unable to load matching overview.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-sm text-[#57534E]">Loading partner matching...</p>;
  if (error || !data) return <div className="admin-card p-6 text-sm text-[#7A1E2C]">{error ?? 'Unavailable.'}</div>;

  const summary = (data.summary ?? {}) as Record<string, unknown>;
  const rels = (data.recentRelationships ?? []) as Array<Record<string, unknown>>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-[#1C1917] flex items-center gap-2">
          <HeartHandshake className="w-6 h-6 text-[#7A1E2C]" />
          Partner Matching Intelligence
        </h1>
        <p className="text-sm text-[#57534E]">{String(data.privacyNotice ?? '')}</p>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[
          ['Total', summary.total_requests],
          ['Pending', summary.pending_requests],
          ['Accepted', summary.accepted_requests],
          ['Declined', summary.declined_requests],
          ['Cancelled', summary.cancelled_requests]
        ].map(([label, val]) => (
          <div key={String(label)} className="admin-card p-4">
            <p className="text-xs uppercase text-[#78716C] font-semibold">{String(label)}</p>
            <p className="text-2xl font-bold mt-1">{Number(val ?? 0)}</p>
          </div>
        ))}
      </div>
      <div className="admin-card overflow-x-auto">
        {rels.length === 0 ? <p className="p-6 text-sm text-[#57534E]">No partner requests recorded yet.</p> : (
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5F1EA] text-[#57534E] uppercase">
              <tr>
                <th className="px-4 py-3">Sender</th>
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4DDD2]">
              {rels.map((r) => (
                <tr key={String(r.id)}>
                  <td className="px-4 py-3 font-semibold">{String(r.sender_name ?? '—')}</td>
                  <td className="px-4 py-3">{String(r.recipient_name ?? '—')}</td>
                  <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full bg-[#EFE9DF] font-semibold">{String(r.status)}</span></td>
                  <td className="px-4 py-3 text-[#78716C]">{new Date(String(r.created_at)).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

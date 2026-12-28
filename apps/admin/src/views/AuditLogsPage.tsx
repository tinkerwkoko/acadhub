import { useEffect, useState } from 'react';
import { adminApi, type AdminAuditLogEntry } from '../lib/adminApi';

export function AuditLogsPage() {
  const [actionFilter, setActionFilter] = useState('');
  const [tableFilter, setTableFilter] = useState('');
  const [items, setItems] = useState<AdminAuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    adminApi
      .listAuditLogs({
        action: actionFilter.trim() || undefined,
        targetTable: tableFilter.trim() || undefined,
        limit: 50
      })
      .then((res) => {
        if (!cancelled) setItems(res.items);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load audit logs.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [actionFilter, tableFilter]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold text-[#1C1917]">
          Immutable Administrative Audit Log
        </h1>
        <p className="text-sm text-[#57534E] mt-1">
          Append-only record of privileged administrative actions protected by a PostgreSQL
          immutability trigger.
        </p>
      </div>

      <div className="admin-card p-4 flex flex-wrap gap-3">
        <input
          type="text"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          placeholder="Filter by action (e.g. admin_role_granted)"
          aria-label="Filter audit logs by action"
          className="px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-xs font-mono text-[#1C1917] flex-1 min-w-[200px]"
        />
        <input
          type="text"
          value={tableFilter}
          onChange={(e) => setTableFilter(e.target.value)}
          placeholder="Filter by target table (e.g. admin_role_assignments)"
          aria-label="Filter audit logs by target table"
          className="px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-xs font-mono text-[#1C1917] flex-1 min-w-[200px]"
        />
      </div>

      {error ? (
        <div role="alert" className="admin-card p-4 text-xs text-[#6D1B28] bg-[#F5E6E8]/60">
          {error}
        </div>
      ) : null}

      <div className="admin-card p-5 overflow-x-auto">
        {loading && items.length === 0 ? (
          <div className="h-40 animate-pulse" />
        ) : items.length === 0 ? (
          <p className="text-xs text-[#78716C] py-8 text-center">No audit entries match these filters.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E4DDD2] text-[#78716C]">
                <th className="py-2 pr-3 font-semibold">Timestamp</th>
                <th className="py-2 pr-3 font-semibold">Action</th>
                <th className="py-2 pr-3 font-semibold">Target</th>
                <th className="py-2 pr-3 font-semibold">Actor Role</th>
                <th className="py-2 pr-3 font-semibold">Reason</th>
                <th className="py-2 font-semibold">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE9DF]">
              {items.map((row) => (
                <tr key={row.id}>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-[#57534E] whitespace-nowrap">
                    {new Date(row.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2.5 pr-3 font-mono font-bold text-[#1C1917]">{row.action}</td>
                  <td className="py-2.5 pr-3 font-mono text-[#57534E]">
                    {row.targetTable}
                    {row.targetId ? ` · ${row.targetId.slice(0, 8)}` : ''}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[#1C1917]">{row.actorRole ?? '—'}</td>
                  <td className="py-2.5 pr-3 text-[#57534E] max-w-xs truncate">
                    {row.reason ?? '—'}
                  </td>
                  <td className="py-2.5 font-mono">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        row.outcome === 'success'
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'bg-[#F5E6E8] text-[#7A1E2C]'
                      }`}
                    >
                      {row.outcome}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

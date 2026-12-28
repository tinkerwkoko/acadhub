import { useEffect, useState } from 'react';
import { OPERATIONAL_TELEMETRY_KINDS } from '@acadhub/shared';
import { Search } from 'lucide-react';
import { useAdminAuth } from '../context/AdminAuthContext';
import { adminApi, type AdminOperationsResponse } from '../lib/adminApi';

export function OperationsPage() {
  const { windowDays } = useAdminAuth();
  const [eventKind, setEventKind] = useState('');
  const [correlationId, setCorrelationId] = useState('');
  const [data, setData] = useState<AdminOperationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    adminApi
      .getOperations({
        days: Math.min(windowDays, 90),
        eventKind: eventKind || undefined,
        correlationId: correlationId.trim() || undefined,
        limit: 50
      })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load operations.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [windowDays, eventKind, correlationId]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold text-[#1C1917]">
          Operational Telemetry &amp; Application Health
        </h1>
        <p className="text-sm text-[#57534E] mt-1">
          Strictly separated from product analytics. Tracks API latency, endpoint failure rates,
          rate limits, and sanitized runtime errors by correlation ID (zero tokens or user content).
        </p>
      </div>

      <div className="admin-card p-4 flex flex-wrap items-center gap-3">
        <select
          aria-label="Filter telemetry by event kind"
          value={eventKind}
          onChange={(e) => setEventKind(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-xs font-semibold text-[#1C1917]"
        >
          <option value="">All Telemetry Kinds</option>
          {OPERATIONAL_TELEMETRY_KINDS.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>

        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#78716C]" />
          <input
            type="search"
            value={correlationId}
            onChange={(e) => setCorrelationId(e.target.value)}
            placeholder="Lookup exact X-Request-Id / correlation ID..."
            aria-label="Search by correlation ID"
            className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-xs font-mono text-[#1C1917]"
          />
        </div>
      </div>

      {error ? (
        <div role="alert" className="admin-card p-4 text-xs text-[#6D1B28] bg-[#F5E6E8]/60">
          {error}
        </div>
      ) : null}

      {loading && !data ? (
        <div className="admin-card h-56 animate-pulse" />
      ) : data ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {data.byKind.map((k) => (
              <div key={k.eventKind} className="admin-card p-4 space-y-1">
                <p className="text-[11px] font-mono font-semibold text-[#78716C]">{k.eventKind}</p>
                <p className="font-serif text-2xl font-bold text-[#1C1917]">{k.count}</p>
                {k.p95DurationMs !== null ? (
                  <p className="text-[11px] font-mono text-[#57534E]">
                    avg {k.avgDurationMs}ms · p95 {k.p95DurationMs}ms
                  </p>
                ) : null}
              </div>
            ))}
          </div>

          <section className="admin-card p-5 space-y-3 overflow-x-auto">
            <h2 className="text-sm font-bold text-[#1C1917]">Endpoint Latency &amp; Error Rates</h2>
            {data.endpoints.length === 0 ? (
              <p className="text-xs text-[#78716C] py-6 text-center">
                No endpoint telemetry recorded in this window yet.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E4DDD2] text-[#78716C]">
                    <th className="py-2 pr-3 font-semibold">Route</th>
                    <th className="py-2 pr-3 font-semibold text-right">Requests</th>
                    <th className="py-2 pr-3 font-semibold text-right">Errors</th>
                    <th className="py-2 pr-3 font-semibold text-right">Error %</th>
                    <th className="py-2 font-semibold text-right">Avg / P95</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE9DF] font-mono">
                  {data.endpoints.map((ep, i) => (
                    <tr key={`${ep.httpMethod}-${ep.routePattern}-${i}`}>
                      <td className="py-2 pr-3 text-[#1C1917]">
                        <span className="font-bold text-[#7A1E2C] mr-2">{ep.httpMethod}</span>
                        {ep.routePattern}
                      </td>
                      <td className="py-2 pr-3 text-right">{ep.totalRequests}</td>
                      <td className="py-2 pr-3 text-right font-bold">{ep.errorCount}</td>
                      <td className="py-2 pr-3 text-right">{ep.errorRatePct}%</td>
                      <td className="py-2 text-right text-[#57534E]">
                        {ep.avgMs ?? '—'}ms / {ep.p95Ms ?? '—'}ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="admin-card p-5 space-y-3 overflow-x-auto">
            <h2 className="text-sm font-bold text-[#1C1917]">Recent Operational Events</h2>
            {data.recentEvents.length === 0 ? (
              <p className="text-xs text-[#78716C] py-6 text-center">No operational events found.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E4DDD2] text-[#78716C]">
                    <th className="py-2 pr-3 font-semibold">Time</th>
                    <th className="py-2 pr-3 font-semibold">Kind</th>
                    <th className="py-2 pr-3 font-semibold">Route / Status</th>
                    <th className="py-2 font-semibold">Correlation ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE9DF] font-mono">
                  {data.recentEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-2 pr-3 text-[#57534E] whitespace-nowrap">
                        {new Date(ev.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2 pr-3 font-bold text-[#1C1917]">{ev.eventKind}</td>
                      <td className="py-2 pr-3 text-[#1C1917]">
                        {ev.httpMethod ? `${ev.httpMethod} ` : ''}
                        {ev.routePattern ?? ev.featureArea ?? '—'}
                        {ev.statusCode ? ` (${ev.statusCode})` : ''}
                      </td>
                      <td className="py-2 text-[#57534E]">{ev.correlationId ?? '—'}</td>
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

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ServerCrash } from 'lucide-react';
import { adminApi } from '../lib/adminApi';

export function InfrastructurePage() {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [collecting, setCollecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await adminApi.getInfrastructure());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load infrastructure metrics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCollect = async () => {
    setCollecting(true);
    try {
      await adminApi.collectInfrastructure();
      await load();
    } finally {
      setCollecting(false);
    }
  };

  if (loading) return <p className="text-sm text-[#57534E]">Loading infrastructure metrics...</p>;
  if (error || !data) return <div className="admin-card p-6 text-sm text-[#7A1E2C]">{error ?? 'Unavailable.'}</div>;

  const configured = (data.providerTokensConfigured ?? {}) as Record<string, boolean>;
  const snapshots = (data.snapshots ?? []) as Array<Record<string, unknown>>;
  const alerts = (data.alerts ?? []) as Array<Record<string, unknown>>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#1C1917] flex items-center gap-2">
            <ServerCrash className="w-6 h-6 text-[#7A1E2C]" />
            Infrastructure &amp; Alerts
          </h1>
          <p className="text-sm text-[#57534E]">
            Explicit measured vs unavailable provider snapshots. Zero is never substituted for missing telemetry.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleCollect()}
          disabled={collecting}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#7A1E2C] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${collecting ? 'animate-spin' : ''}`} />
          Collect Live Snapshot
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {Object.entries(configured).map(([k, ok]) => (
          <div key={k} className="admin-card p-4">
            <p className="text-xs uppercase text-[#78716C] font-semibold">{k}</p>
            <p className={`text-sm font-bold mt-1 ${ok ? 'text-emerald-700' : 'text-amber-700'}`}>
              {ok ? 'Configured' : 'Token not configured'}
            </p>
          </div>
        ))}
      </div>

      <div className="admin-card overflow-x-auto">
        <div className="p-4 border-b border-[#E4DDD2]">
          <h2 className="font-serif text-lg font-bold">Recent Provider Snapshots ({snapshots.length})</h2>
        </div>
        {snapshots.length === 0 ? (
          <p className="p-6 text-sm text-[#57534E]">No snapshots collected yet. Click “Collect Live Snapshot”.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5F1EA] text-[#57534E] uppercase">
              <tr>
                <th className="px-4 py-3">Provider / Resource</th>
                <th className="px-4 py-3">Metric</th>
                <th className="px-4 py-3">Value</th>
                <th className="px-4 py-3">Kind / Status</th>
                <th className="px-4 py-3">Captured</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4DDD2]">
              {snapshots.slice(0, 25).map((s) => (
                <tr key={String(s.id)}>
                  <td className="px-4 py-3 font-semibold">{String(s.provider)} / {String(s.resource_name)}</td>
                  <td className="px-4 py-3 font-mono">{String(s.metric_name)}</td>
                  <td className="px-4 py-3 font-mono">{s.metric_value === null ? 'Unavailable' : `${String(s.metric_value)} ${String(s.unit)}`}</td>
                  <td className="px-4 py-3">{String(s.value_kind)} · {String(s.status)}</td>
                  <td className="px-4 py-3 text-[#78716C]">{new Date(String(s.captured_at)).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="admin-card p-5 space-y-2">
        <h2 className="font-serif text-lg font-bold">Operational Alerts ({alerts.length})</h2>
        {alerts.length === 0 ? <p className="text-xs text-[#78716C]">No operational alerts recorded.</p> : (
          <ul className="divide-y divide-[#E4DDD2] text-xs">
            {alerts.map((a) => (
              <li key={String(a.id)} className="py-2 flex items-center justify-between">
                <span><strong>[{String(a.severity)}]</strong> {String(a.title)} — {String(a.status)}</span>
                {a.status === 'open' ? (
                  <button type="button" onClick={() => void adminApi.updateAlertStatus(String(a.id), 'acknowledged').then(load)} className="text-[#7A1E2C] font-semibold cursor-pointer">Acknowledge</button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

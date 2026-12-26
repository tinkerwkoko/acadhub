import { useCallback, useEffect, useState } from 'react';
import { Download, Sliders } from 'lucide-react';
import { adminApi } from '../lib/adminApi';
import { useAdminAuth } from '../context/AdminAuthContext';

export function GovernancePage() {
  const { can } = useAdminAuth();
  const [settings, setSettings] = useState<Array<Record<string, unknown>>>([]);
  const [privacy, setPrivacy] = useState<Array<Record<string, unknown>>>([]);
  const [metrics, setMetrics] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, pRes, mRes] = await Promise.all([
        adminApi.listSettings().catch(() => ({ settings: [] })),
        adminApi.listPrivacyRequests().catch(() => ({ requests: [] })),
        adminApi.getMetricDictionary().catch(() => ({ metrics: [] }))
      ]);
      setSettings(sRes.settings);
      setPrivacy(pRes.requests);
      setMetrics(mRes.metrics);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <p className="text-sm text-[#57534E]">Loading governance, settings &amp; metric dictionary...</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#1C1917] flex items-center gap-2">
            <Sliders className="w-6 h-6 text-[#7A1E2C]" />
            Settings, Privacy &amp; Metric Dictionary
          </h1>
          <p className="text-sm text-[#57534E]">Environment-scoped configuration, NDPA requests, and canonical metric definitions.</p>
        </div>
        {can('exports.create') ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void adminApi.downloadCsvExport('metrics-dictionary')} className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#EFE9DF] text-xs font-semibold cursor-pointer">
              <Download className="w-3.5 h-3.5" /> Metrics CSV
            </button>
            <button type="button" onClick={() => void adminApi.downloadCsvExport('audit-logs')} className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#EFE9DF] text-xs font-semibold cursor-pointer">
              <Download className="w-3.5 h-3.5" /> Audit CSV
            </button>
          </div>
        ) : null}
      </div>

      <div className="admin-card p-5 space-y-2">
        <h2 className="font-serif text-lg font-bold">Platform Settings ({settings.length})</h2>
        <ul className="divide-y divide-[#E4DDD2] text-xs">
          {settings.map((s) => (
            <li key={String(s.setting_key)} className="py-2 flex flex-wrap justify-between gap-2">
              <div>
                <p className="font-mono font-semibold">{String(s.setting_key)} <span className="text-[#78716C]">v{String(s.version)}</span></p>
                <p className="text-[#57534E]">{String(s.description ?? '')}</p>
              </div>
              <span className="font-mono bg-[#F5F1EA] px-2 py-1 rounded-lg">{JSON.stringify(s.value_json)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="admin-card p-5 space-y-2">
        <h2 className="font-serif text-lg font-bold">Privacy &amp; Compliance Requests ({privacy.length})</h2>
        {privacy.length === 0 ? <p className="text-xs text-[#78716C]">No open NDPA access/export/deletion requests.</p> : (
          <ul className="divide-y divide-[#E4DDD2] text-xs">
            {privacy.map((r) => (
              <li key={String(r.id)} className="py-2 flex justify-between">
                <span><strong>{String(r.request_type)}</strong> · {String(r.student_name ?? r.user_id)}</span>
                <span>{String(r.status)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="admin-card overflow-x-auto">
        <div className="p-4 border-b border-[#E4DDD2]">
          <h2 className="font-serif text-lg font-bold">Canonical Metric Dictionary ({metrics.length})</h2>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-[#F5F1EA] text-[#57534E] uppercase">
            <tr>
              <th className="px-4 py-3">Metric</th>
              <th className="px-4 py-3">Formula</th>
              <th className="px-4 py-3">Source</th>
              <th className="px-4 py-3">Kind</th>
              <th className="px-4 py-3">Exclusions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4DDD2]">
            {metrics.map((m) => (
              <tr key={String(m.key)}>
                <td className="px-4 py-3 font-semibold">{String(m.name)}<div className="font-mono text-[10px] text-[#78716C]">{String(m.key)}</div></td>
                <td className="px-4 py-3 text-[#57534E]">{String(m.formula)}</td>
                <td className="px-4 py-3 font-mono text-[11px]">{String(m.dataSource)}</td>
                <td className="px-4 py-3">{String(m.valueKind)}</td>
                <td className="px-4 py-3 text-[#57534E]">{String(m.exclusions)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

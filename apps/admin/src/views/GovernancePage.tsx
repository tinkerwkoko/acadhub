import { useCallback, useEffect, useState } from 'react';
import { Download, Sliders } from 'lucide-react';
import { adminApi } from '../lib/adminApi';
import { useAdminAuth } from '../context/AdminAuthContext';

export function GovernancePage() {
  const { can } = useAdminAuth();
  const [settings, setSettings] = useState<Array<Record<string, unknown>>>([]);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [privacy, setPrivacy] = useState<Array<Record<string, unknown>>>([]);
  const [metrics, setMetrics] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [editReason, setEditReason] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, pRes, mRes] = await Promise.all([
        adminApi.listSettings().catch(() => ({ settings: [], history: [] })),
        adminApi.listPrivacyRequests().catch(() => ({ requests: [] })),
        adminApi.getMetricDictionary().catch(() => ({ metrics: [] }))
      ]);
      setSettings(sRes.settings);
      setHistory(sRes.history ?? []);
      setPrivacy(pRes.requests);
      setMetrics(mRes.metrics);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveSetting = async (settingKey: string) => {
    setError(null);
    setFeedback(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(editValue);
    } catch {
      setError('Enter valid JSON value (e.g. true, false, 8, "text").');
      return;
    }
    if (editReason.trim().length < 5) {
      setError('Provide an audit reason of at least 5 characters.');
      return;
    }
    try {
      await adminApi.updateSetting(settingKey, parsed, editReason.trim());
      setEditingKey(null);
      setEditValue('');
      setEditReason('');
      setFeedback(`Updated setting ${settingKey} and recorded immutable audit entry.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save setting.');
    }
  };

  const handlePrivacyAction = async (
    requestId: string,
    status: 'in_progress' | 'completed' | 'rejected'
  ) => {
    setError(null);
    setFeedback(null);
    try {
      await adminApi.updatePrivacyRequest(
        requestId,
        status,
        `Status updated to ${status} via Admin Portal`
      );
      setFeedback(`Privacy request updated to ${status}.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update privacy request.');
    }
  };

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

      {feedback ? <div className="admin-card p-3 text-xs text-emerald-800 bg-emerald-50">{feedback}</div> : null}
      {error ? <div className="admin-card p-3 text-xs text-[#7A1E2C] bg-[#FDF2F4]">{error}</div> : null}

      <div className="admin-card p-5 space-y-3">
        <h2 className="font-serif text-lg font-bold">Platform Settings ({settings.length})</h2>
        <ul className="divide-y divide-[#E4DDD2] text-xs">
          {settings.map((s) => {
            const key = String(s.setting_key);
            const isEditing = editingKey === key;
            return (
              <li key={key} className="py-3 space-y-2">
                <div className="flex flex-wrap justify-between gap-2 items-center">
                  <div>
                    <p className="font-mono font-semibold">{key} <span className="text-[#78716C]">v{String(s.version)}</span></p>
                    <p className="text-[#57534E]">{String(s.description ?? '')}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono bg-[#F5F1EA] px-2 py-1 rounded-lg">{JSON.stringify(s.value_json)}</span>
                    {can('system.config') && !isEditing ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingKey(key);
                          setEditValue(JSON.stringify(s.value_json));
                          setEditReason('');
                        }}
                        className="text-[#7A1E2C] font-semibold cursor-pointer"
                      >
                        Edit
                      </button>
                    ) : null}
                  </div>
                </div>
                {isEditing ? (
                  <div className="flex flex-wrap gap-2 items-center pt-1">
                    <input value={editValue} onChange={(e) => setEditValue(e.target.value)} placeholder="JSON value" className="px-3 py-1.5 font-mono text-xs border border-[#E4DDD2] rounded-lg" />
                    <input value={editReason} onChange={(e) => setEditReason(e.target.value)} placeholder="Audit reason (min 5 chars)" className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-[#E4DDD2] rounded-lg" />
                    <button type="button" onClick={() => void handleSaveSetting(key)} className="px-3 py-1.5 rounded-lg bg-[#7A1E2C] text-white font-semibold cursor-pointer">Save</button>
                    <button type="button" onClick={() => setEditingKey(null)} className="px-3 py-1.5 rounded-lg bg-[#EFE9DF] font-semibold cursor-pointer">Cancel</button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>

      {history.length > 0 ? (
        <div className="admin-card p-5 space-y-2">
          <h2 className="font-serif text-lg font-bold">Recent Setting Changes ({history.length})</h2>
          <ul className="divide-y divide-[#E4DDD2] text-xs">
            {history.slice(0, 10).map((h) => (
              <li key={String(h.id)} className="py-1.5 flex flex-wrap justify-between gap-2">
                <span className="font-mono">{String(h.setting_key)} v{String(h.version)}</span>
                <span className="text-[#57534E]">{String(h.reason)}</span>
                <span className="text-[#78716C]">{new Date(String(h.changed_at)).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="admin-card p-5 space-y-2">
        <h2 className="font-serif text-lg font-bold">Privacy &amp; Compliance Requests ({privacy.length})</h2>
        {privacy.length === 0 ? <p className="text-xs text-[#78716C]">No open NDPA access/export/deletion requests.</p> : (
          <ul className="divide-y divide-[#E4DDD2] text-xs">
            {privacy.map((r) => (
              <li key={String(r.id)} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <span><strong>{String(r.request_type)}</strong> · {String(r.student_name ?? r.user_id)} · <em>{String(r.status)}</em></span>
                {can('privacy.manage') && r.status !== 'completed' && r.status !== 'rejected' ? (
                  <div className="space-x-2">
                    <button type="button" onClick={() => void handlePrivacyAction(String(r.id), 'in_progress')} className="text-amber-700 font-semibold cursor-pointer">In Progress</button>
                    <button type="button" onClick={() => void handlePrivacyAction(String(r.id), 'completed')} className="text-emerald-700 font-semibold cursor-pointer">Complete</button>
                    <button type="button" onClick={() => void handlePrivacyAction(String(r.id), 'rejected')} className="text-[#7A1E2C] font-semibold cursor-pointer">Reject</button>
                  </div>
                ) : null}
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

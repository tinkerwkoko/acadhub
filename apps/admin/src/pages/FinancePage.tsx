import { useCallback, useEffect, useState } from 'react';
import { Download, Landmark } from 'lucide-react';
import { adminApi } from '../lib/adminApi';
import { useAdminAuth } from '../context/AdminAuthContext';

export function FinancePage() {
  const { can } = useAdminAuth();
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof adminApi.getFinanceOverview>> | null>(null);
  const [txs, setTxs] = useState<Array<Record<string, unknown>>>([]);
  const [dr, setDr] = useState<{ refunds: Array<Record<string, unknown>>; disputes: Array<Record<string, unknown>>; webhooks: Array<Record<string, unknown>> }>({ refunds: [], disputes: [], webhooks: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refundTxId, setRefundTxId] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundFeedback, setRefundFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, txRes, drRes] = await Promise.all([
        adminApi.getFinanceOverview(),
        adminApi.listFinanceTransactions(),
        adminApi.listDisputesAndRefunds()
      ]);
      setOverview(ov);
      setTxs(txRes.transactions);
      setDr(drRes);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load finance dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <p className="text-sm text-[#57534E]">Loading payments &amp; finance...</p>;
  if (error || !overview) return <div className="admin-card p-6 text-sm text-[#7A1E2C]">{error ?? 'Unavailable.'}</div>;

  const s = overview.summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#1C1917] flex items-center gap-2">
            <Landmark className="w-6 h-6 text-[#7A1E2C]" />
            Payments &amp; Finance
          </h1>
          <p className="text-sm text-[#57534E]">
            Genuine verified transactions only. MRR/ARR remain unavailable while live collection is disabled.
          </p>
        </div>
        {can('exports.create') ? (
          <button
            type="button"
            onClick={() => void adminApi.downloadCsvExport('payments')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#EFE9DF] hover:bg-[#E4DDD2] text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export Payments CSV
          </button>
        ) : null}
      </div>

      <div className="admin-card p-4 bg-[#FAF7F2] text-xs text-[#57534E] flex flex-wrap gap-4">
        <span>Live collection: <strong>{overview.liveCollectionEnabled ? 'Enabled' : 'Disabled (Pilot Safe)'}</strong></span>
        <span>Sandbox adapter: <strong>{overview.providerStatus.sandboxAdapterReady ? 'Ready' : 'Missing'}</strong></span>
        <span>Live provider key: <strong>{overview.providerStatus.liveProviderConfigured ? 'Configured' : 'Not configured'}</strong></span>
        <span>Webhook secret: <strong>{overview.providerStatus.webhookSecretConfigured ? 'Configured' : 'Not configured'}</strong></span>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="admin-card p-4">
          <p className="text-xs uppercase text-[#78716C] font-semibold">Live Gross / Net (NGN)</p>
          <p className="text-2xl font-bold mt-1">₦{(Number(s.netLiveMinor ?? 0) / 100).toLocaleString()}</p>
          <p className="text-xs text-[#57534E]">Gross ₦{(Number(s.grossLiveMinor ?? 0) / 100).toLocaleString()}</p>
        </div>
        <div className="admin-card p-4">
          <p className="text-xs uppercase text-[#78716C] font-semibold">MRR / ARR</p>
          <p className="text-2xl font-bold mt-1">{s.mrrMinor === null ? 'Unavailable' : `₦${(Number(s.mrrMinor) / 100).toLocaleString()}`}</p>
          <p className="text-xs text-[#57534E]">{overview.liveCollectionEnabled ? 'Active run rate' : 'Inactive during pilot'}</p>
        </div>
        <div className="admin-card p-4">
          <p className="text-xs uppercase text-[#78716C] font-semibold">Transactions (Live / Sandbox)</p>
          <p className="text-2xl font-bold mt-1">{Number(s.liveSucceededTransactions ?? 0)} / {Number(s.sandboxTransactions ?? 0)}</p>
          <p className="text-xs text-[#57534E]">{Number(s.totalWebhooks ?? 0)} webhooks received</p>
        </div>
        <div className="admin-card p-4">
          <p className="text-xs uppercase text-[#78716C] font-semibold">Refunds / Open Disputes</p>
          <p className="text-2xl font-bold mt-1">{Number(s.totalRefunds ?? 0)} / {Number(s.openDisputes ?? 0)}</p>
          <p className="text-xs text-[#57534E]">{Number(s.failedWebhooks ?? 0)} failed webhooks</p>
        </div>
      </div>

      <div className="admin-card overflow-x-auto">
        <div className="p-4 border-b border-[#E4DDD2]">
          <h2 className="font-serif text-lg font-bold">Recent Transactions ({txs.length})</h2>
        </div>
        {txs.length === 0 ? <p className="p-6 text-sm text-[#57534E]">No payment transactions recorded yet.</p> : (
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5F1EA] text-[#57534E] uppercase">
              <tr>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Provider / Mode</th>
                <th className="px-4 py-3">Amount / Net</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4DDD2]">
              {txs.map((t) => (
                <tr key={String(t.id)}>
                  <td className="px-4 py-3 font-mono">{String(t.provider_reference)}</td>
                  <td className="px-4 py-3">{String(t.provider)} · {t.is_sandbox ? 'Sandbox' : 'LIVE'}</td>
                  <td className="px-4 py-3 font-mono">{String(t.currency)} {(Number(t.amount_minor ?? 0) / 100).toFixed(2)} / {(Number(t.net_minor ?? 0) / 100).toFixed(2)}</td>
                  <td className="px-4 py-3">{String(t.status)}</td>
                  <td className="px-4 py-3 text-[#78716C]">{new Date(String(t.created_at)).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="admin-card p-5 space-y-3">
          <h2 className="font-serif text-lg font-bold">Refunds ({dr.refunds.length}) &amp; Disputes ({dr.disputes.length})</h2>
          {refundFeedback ? <p className="text-xs text-emerald-700">{refundFeedback}</p> : null}
          {can('refunds.manage') && txs.length > 0 ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const minor = Math.round(Number(refundAmount) * 100);
                if (!refundTxId || !Number.isFinite(minor) || minor <= 0 || refundReason.trim().length < 5) return;
                void adminApi
                  .createRefund({ transactionId: refundTxId, amountMinor: minor, reason: refundReason.trim() })
                  .then(() => {
                    setRefundFeedback('Refund request recorded and audited.');
                    setRefundAmount('');
                    setRefundReason('');
                    return load();
                  })
                  .catch((err) => setError(err instanceof Error ? err.message : 'Refund request failed.'));
              }}
              className="space-y-2 border-t border-[#E4DDD2] pt-2 text-xs"
            >
              <select value={refundTxId} onChange={(e) => setRefundTxId(e.target.value)} className="w-full px-3 py-1.5 border border-[#E4DDD2] rounded-lg bg-white">
                <option value="">Select transaction...</option>
                {txs.map((t) => (
                  <option key={String(t.id)} value={String(t.id)}>{String(t.provider_reference)} ({String(t.currency)} {(Number(t.amount_minor ?? 0) / 100).toFixed(2)})</option>
                ))}
              </select>
              <div className="flex gap-2">
                <input value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} placeholder="Amount" type="number" step="0.01" className="w-32 px-3 py-1.5 border border-[#E4DDD2] rounded-lg" />
                <input value={refundReason} onChange={(e) => setRefundReason(e.target.value)} placeholder="Audit reason (min 5 chars)" className="flex-1 px-3 py-1.5 border border-[#E4DDD2] rounded-lg" />
              </div>
              <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#7A1E2C] text-white font-semibold cursor-pointer">Request Refund</button>
            </form>
          ) : null}
          {dr.refunds.length === 0 && dr.disputes.length === 0 ? (
            <p className="text-xs text-[#78716C]">No refunds or disputes recorded.</p>
          ) : (
            <p className="text-xs text-[#57534E]">{dr.refunds.length} refund request(s), {dr.disputes.length} dispute(s).</p>
          )}
        </div>
        <div className="admin-card p-5">
          <h2 className="font-serif text-lg font-bold mb-2">Recent Webhook Events ({dr.webhooks.length})</h2>
          {dr.webhooks.length === 0 ? (
            <p className="text-xs text-[#78716C]">No payment webhook events received yet.</p>
          ) : (
            <ul className="divide-y divide-[#E4DDD2] text-xs">
              {dr.webhooks.slice(0, 8).map((w) => (
                <li key={String(w.id)} className="py-1.5 flex justify-between">
                  <span className="font-mono">{String(w.provider_event_id)}</span>
                  <span>{String(w.processing_status)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

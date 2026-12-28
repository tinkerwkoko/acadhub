import { useEffect, useState } from 'react';
import { adminApi } from '../lib/adminApi';

type BillingData = Awaited<ReturnType<typeof adminApi.getBillingFoundation>>;

export function BillingPage() {
  const [data, setData] = useState<BillingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    adminApi
      .getBillingFoundation()
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load billing foundation.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold text-[#1C1917]">
          Subscriptions &amp; Rewards Foundation
        </h1>
        <p className="text-sm text-[#57534E] mt-1">
          Provider-neutral post-pilot architecture. Live payment collection is{' '}
          <strong>NOT activated</strong> and zero revenue/transaction records are fabricated.
        </p>
      </div>

      {error ? (
        <div role="alert" className="admin-card p-4 text-xs text-[#6D1B28] bg-[#F5E6E8]/60">
          {error}
        </div>
      ) : null}

      {loading && !data ? (
        <div className="admin-card h-48 animate-pulse" />
      ) : data ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="admin-card p-4">
              <p className="text-[11px] font-semibold text-[#78716C]">Payments Status</p>
              <p className="font-serif text-xl font-bold text-[#1C1917]">
                {data.paymentsActivated ? 'Active' : 'Inactive (Pilot)'}
              </p>
            </div>
            <div className="admin-card p-4">
              <p className="text-[11px] font-semibold text-[#78716C]">Provider Mode</p>
              <p className="font-mono text-sm font-bold text-[#7A1E2C] mt-1">{data.provider}</p>
            </div>
            <div className="admin-card p-4">
              <p className="text-[11px] font-semibold text-[#78716C]">Active Subscriptions</p>
              <p className="font-serif text-2xl font-bold text-[#1C1917]">
                {data.subscriptionCounts.active}
              </p>
            </div>
            <div className="admin-card p-4">
              <p className="text-[11px] font-semibold text-[#78716C]">Reward Ledger Entries</p>
              <p className="font-serif text-2xl font-bold text-[#1C1917]">
                {data.recentLedger.length}
              </p>
            </div>
          </div>

          <section className="admin-card p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#1C1917]">Subscription Plan Definitions</h2>
            {data.plans.map((p) => (
              <div key={p.id} className="p-3.5 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] flex flex-wrap justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold text-[#1C1917]">{p.display_name}</p>
                  <p className="text-[#57534E]">{p.description}</p>
                </div>
                <span className="font-mono font-bold text-[#7A1E2C]">
                  {p.currency} {(p.amount_minor / 100).toFixed(2)} / {p.billing_interval} ·{' '}
                  {p.is_active ? 'ACTIVE' : 'INACTIVE'}
                </span>
              </div>
            ))}
          </section>

          <section className="admin-card p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#1C1917]">Contribution Reward Rules</h2>
            {data.rewardDefinitions.map((r) => (
              <div key={r.id} className="p-3.5 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] flex flex-wrap justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold text-[#1C1917]">{r.display_name}</p>
                  <p className="text-[#57534E] font-mono">
                    {r.reward_type}: {r.reward_value} · cap {r.monthly_cap_per_user}/month
                  </p>
                </div>
                <span className="font-mono font-bold text-[#78716C]">
                  {r.is_active ? 'ACTIVE' : 'INACTIVE'}
                </span>
              </div>
            ))}
          </section>
        </>
      ) : null}
    </div>
  );
}

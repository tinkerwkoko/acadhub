import { useCallback, useEffect, useState } from 'react';
import { Globe, Plus } from 'lucide-react';
import { adminApi } from '../lib/adminApi';
import { useAdminAuth } from '../context/AdminAuthContext';

export function GrowthPage() {
  const { can } = useAdminAuth();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [campaignCode, setCampaignCode] = useState('');
  const [name, setName] = useState('');
  const [channel, setChannel] = useState('whatsapp');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await adminApi.getGrowthOverview());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load growth analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAddCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campaignCode || !name) return;
    await adminApi.createCampaign({ campaignCode, name, channel, utmSource: channel });
    setCampaignCode('');
    setName('');
    await load();
  };

  if (loading) return <p className="text-sm text-[#57534E]">Loading growth &amp; visitor analytics...</p>;
  if (error || !data) return <div className="admin-card p-6 text-sm text-[#7A1E2C]">{error ?? 'Unavailable.'}</div>;

  const vs = (data.visitorSummary ?? {}) as Record<string, unknown>;
  const utm = (data.utmBreakdown ?? []) as Array<Record<string, unknown>>;
  const campaigns = (data.campaigns ?? []) as Array<Record<string, unknown>>;
  const referrals = (data.referrals ?? []) as Array<Record<string, unknown>>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-[#1C1917] flex items-center gap-2">
          <Globe className="w-6 h-6 text-[#7A1E2C]" />
          Growth &amp; Visitor Analytics
        </h1>
        <p className="text-sm text-[#57534E]">
          Separate from authenticated student analytics. Zero IP addresses or cross-site fingerprinting stored.
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[
          ['Total Events', vs.total_events],
          ['Unique Visitors', vs.unique_visitors],
          ['Landing Views', vs.landing_views],
          ['Signup Views', vs.signup_views],
          ['CTA Clicks', vs.cta_clicks]
        ].map(([label, val]) => (
          <div key={String(label)} className="admin-card p-4">
            <p className="text-xs uppercase text-[#78716C] font-semibold">{String(label)}</p>
            <p className="text-2xl font-bold mt-1">{Number(val ?? 0)}</p>
          </div>
        ))}
      </div>

      {can('system.config') ? (
        <form onSubmit={handleAddCampaign} className="admin-card p-4 flex flex-wrap gap-3 items-end">
          <div>
            <label className="text-xs font-semibold text-[#57534E]">Code</label>
            <input required value={campaignCode} onChange={(e) => setCampaignCode(e.target.value)} placeholder="lasu-fresher-2026" className="block mt-1 px-3 py-2 text-xs border border-[#E4DDD2] rounded-xl" />
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="text-xs font-semibold text-[#57534E]">Campaign Name</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="LASU CS Orientation" className="w-full mt-1 px-3 py-2 text-xs border border-[#E4DDD2] rounded-xl" />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#57534E]">Channel</label>
            <select value={channel} onChange={(e) => setChannel(e.target.value)} className="block mt-1 px-3 py-2 text-xs border border-[#E4DDD2] rounded-xl bg-white">
              <option value="whatsapp">WhatsApp</option>
              <option value="instagram">Instagram</option>
              <option value="campus_rep">Campus Rep</option>
              <option value="organic">Organic</option>
            </select>
          </div>
          <button type="submit" className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-[#7A1E2C] text-white text-xs font-semibold cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Add Campaign
          </button>
        </form>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="admin-card p-5">
          <h2 className="font-serif text-lg font-bold mb-3">UTM Source Breakdown</h2>
          {utm.length === 0 ? <p className="text-xs text-[#78716C]">No visitor events captured yet.</p> : (
            <ul className="divide-y divide-[#E4DDD2] text-xs">
              {utm.map((u, i) => (
                <li key={i} className="py-2 flex justify-between">
                  <span>{String(u.utm_source)} / {String(u.utm_medium)}</span>
                  <span className="font-mono font-semibold">{Number(u.visitors ?? 0)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="admin-card p-5">
          <h2 className="font-serif text-lg font-bold mb-3">Campaigns ({campaigns.length}) &amp; Referrals ({referrals.length})</h2>
          {campaigns.length === 0 ? <p className="text-xs text-[#78716C]">No campaigns configured yet.</p> : (
            <ul className="divide-y divide-[#E4DDD2] text-xs">
              {campaigns.map((c) => (
                <li key={String(c.id)} className="py-2 flex justify-between">
                  <span className="font-semibold">{String(c.name)} ({String(c.campaign_code)})</span>
                  <span className="text-[#78716C]">{String(c.channel)} · {String(c.status)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

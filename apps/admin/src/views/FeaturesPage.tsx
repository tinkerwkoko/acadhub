import { useEffect, useState } from 'react';
import { ANALYTICS_FEATURE_AREAS } from '@acadhub/shared';
import { useAdminAuth } from '../context/AdminAuthContext';
import { adminApi, type AdminFeaturesResponse } from '../lib/adminApi';

export function FeaturesPage() {
  const { windowDays, includeFixtures } = useAdminAuth();
  const [data, setData] = useState<AdminFeaturesResponse | null>(null);
  const [selectedArea, setSelectedArea] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    adminApi
      .getFeatures({ days: windowDays, includeFixtures })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load feature analytics.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [windowDays, includeFixtures]);

  const areas = selectedArea === 'all'
    ? Object.keys(data?.byFeatureArea ?? {})
    : [selectedArea].filter((a) => Boolean(data?.byFeatureArea?.[a]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold text-[#1C1917]">Feature Analytics Deep-Dive</h1>
        <p className="text-sm text-[#57534E] mt-1">
          Event counts and unique active actors across Onboarding, Catalogue, Course Bank, Notes
          (metadata only), Quizzes, Study Timer, Course Pods, and Matching.
        </p>
      </div>

      {/* Catalogue Provenance Breakdown */}
      {data?.catalogueProvenance && data.catalogueProvenance.length > 0 ? (
        <section className="admin-card p-5 space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#78716C]">
            Academic Catalogue Provenance (Distinct from Student Confirmations)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {data.catalogueProvenance.map((row) => (
              <div key={row.status} className="p-3.5 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2]">
                <p className="text-xs font-semibold text-[#57534E] capitalize">
                  {row.status.replace(/_/g, ' ')}
                </p>
                <p className="font-serif text-2xl font-bold text-[#1C1917] mt-0.5">{row.count}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setSelectedArea('all')}
          className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
            selectedArea === 'all' ? 'bg-[#7A1E2C] text-white' : 'bg-[#EFE9DF] text-[#57534E]'
          }`}
        >
          All Feature Areas
        </button>
        {ANALYTICS_FEATURE_AREAS.map((area) => (
          <button
            key={area}
            type="button"
            onClick={() => setSelectedArea(area)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold capitalize cursor-pointer ${
              selectedArea === area ? 'bg-[#7A1E2C] text-white' : 'bg-[#EFE9DF] text-[#57534E]'
            }`}
          >
            {area.replace(/_/g, ' ')}
          </button>
        ))}
      </div>

      {error ? (
        <div role="alert" className="admin-card p-4 text-xs text-[#6D1B28] bg-[#F5E6E8]/60">
          {error}
        </div>
      ) : null}

      {loading && !data ? (
        <div className="admin-card h-56 animate-pulse" />
      ) : areas.length === 0 ? (
        <div className="admin-card p-8 text-center text-xs text-[#78716C]">
          No tracked feature events recorded for this selection yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {areas.map((area) => {
            const items = data?.byFeatureArea[area] ?? [];
            return (
              <section key={area} className="admin-card p-5 space-y-3">
                <h2 className="text-sm font-bold text-[#1C1917] capitalize">
                  {area.replace(/_/g, ' ')}
                </h2>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E4DDD2] text-[#78716C]">
                      <th className="py-1.5 pr-3 font-semibold">Event Name</th>
                      <th className="py-1.5 pr-3 font-semibold text-right">Events</th>
                      <th className="py-1.5 font-semibold text-right">Unique Actors</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE9DF] font-mono">
                    {items.map((ev) => (
                      <tr key={ev.eventName}>
                        <td className="py-2 pr-3 text-[#1C1917]">{ev.eventName}</td>
                        <td className="py-2 pr-3 text-right font-bold">{ev.eventCount}</td>
                        <td className="py-2 text-right text-[#57534E]">{ev.uniqueActors}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

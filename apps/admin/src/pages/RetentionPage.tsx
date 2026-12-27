import { useEffect, useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { useAdminAuth } from '../context/AdminAuthContext';
import { adminApi, type AdminRetentionResponse } from '../lib/adminApi';

export function RetentionPage() {
  const { windowDays, includeFixtures } = useAdminAuth();
  const [data, setData] = useState<AdminRetentionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    adminApi
      .getRetention({ days: windowDays, includeFixtures })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load retention.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [windowDays, includeFixtures]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-3xl font-bold text-[#1C1917]">
          Retention, Adoption &amp; Product Intelligence
        </h1>
        <p className="text-sm text-[#57534E] mt-1">
          Cohort retention (D1/D7/D30), feature adoption, and evidence-backed product insights.
          Associations are observational correlations — never fabricated causal claims.
        </p>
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
          {/* Evidence-backed Insights */}
          <section className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#78716C] flex items-center gap-1.5">
              <Lightbulb className="w-3.5 h-3.5 text-[#7A1E2C]" />
              <span>Evidence-Backed Product Insights</span>
            </h2>
            {data.insights.length === 0 ? (
              <div className="admin-card p-5 text-xs text-[#78716C]">
                Insufficient event volume in the current window to surface directional insights yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.insights.map((ins, idx) => (
                  <div key={idx} className="admin-card p-5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#EFE9DF] text-[10px] font-mono font-bold uppercase text-[#1C1917]">
                        {ins.category.replace(/_/g, ' ')}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          ins.severity === 'high'
                            ? 'bg-[#F5E6E8] text-[#7A1E2C]'
                            : 'bg-emerald-50 text-emerald-800'
                        }`}
                      >
                        {ins.severity}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#1C1917]">{ins.title}</h3>
                    <p className="text-xs text-[#57534E] leading-relaxed">{ins.summary}</p>
                    <div className="pt-1 flex flex-wrap gap-2">
                      {Object.entries(ins.evidence).map(([k, v]) => (
                        <span
                          key={k}
                          className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E4DDD2] font-mono text-[10px] text-[#57534E]"
                        >
                          {k}: {String(v)}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Weekly Cohort Retention Table */}
          <section className="admin-card p-5 space-y-3 overflow-x-auto">
            <div>
              <h2 className="text-sm font-bold text-[#1C1917]">
                Weekly Cohort Retention (D1 / D7 / D30)
              </h2>
              <p className="text-xs text-[#57534E]">
                Cohorts with fewer than {data.minCohortSize} students are masked for privacy.
              </p>
            </div>
            {data.cohorts.length === 0 ? (
              <p className="text-xs text-[#78716C] py-6 text-center">No cohort records yet.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E4DDD2] text-[#78716C]">
                    <th className="py-2 pr-4 font-semibold">Cohort Week</th>
                    <th className="py-2 pr-4 font-semibold">Students</th>
                    <th className="py-2 pr-4 font-semibold">Day 1</th>
                    <th className="py-2 pr-4 font-semibold">Day 7</th>
                    <th className="py-2 font-semibold">Day 30</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE9DF] font-mono">
                  {data.cohorts.map((c) => (
                    <tr key={c.cohortLabel}>
                      <td className="py-2.5 pr-4 font-semibold text-[#1C1917]">{c.cohortLabel}</td>
                      <td className="py-2.5 pr-4">{c.cohortSize}</td>
                      {c.suppressed ? (
                        <td colSpan={3} className="py-2.5 text-[#78716C] font-sans italic">
                          Suppressed (&lt; {data.minCohortSize} students)
                        </td>
                      ) : (
                        <>
                          <td className="py-2.5 pr-4">{c.day1Pct}% ({c.day1Retained})</td>
                          <td className="py-2.5 pr-4">{c.day7Pct}% ({c.day7Retained})</td>
                          <td className="py-2.5">{c.day30Pct}% ({c.day30Retained})</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {/* Feature Adoption & Returning-User Association */}
          <section className="admin-card p-5 space-y-3 overflow-x-auto">
            <div>
              <h2 className="text-sm font-bold text-[#1C1917]">
                Feature Adoption &amp; Returning-User Association
              </h2>
              <p className="text-xs text-[#57534E]">
                Active users in window: {data.activeUsersInWindow}. Returning share measures
                observational overlap, not causation.
              </p>
            </div>
            {data.featureAdoption.length === 0 ? (
              <p className="text-xs text-[#78716C] py-6 text-center">No feature usage recorded yet.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E4DDD2] text-[#78716C]">
                    <th className="py-2 pr-4 font-semibold">Feature Area</th>
                    <th className="py-2 pr-4 font-semibold">Active Users</th>
                    <th className="py-2 pr-4 font-semibold">Adoption Rate</th>
                    <th className="py-2 font-semibold">Returning Share (Correlation)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE9DF] font-mono">
                  {data.featureAdoption.map((row) => (
                    <tr key={row.featureArea}>
                      <td className="py-2.5 pr-4 font-sans font-semibold text-[#1C1917] capitalize">
                        {row.featureArea.replace(/_/g, ' ')}
                      </td>
                      <td className="py-2.5 pr-4">{row.activeUsers}</td>
                      <td className="py-2.5 pr-4">{row.adoptionRatePct}%</td>
                      <td className="py-2.5">{row.returningSharePct}%</td>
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

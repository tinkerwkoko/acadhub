import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, ArrowRight, CheckCircle2, RefreshCw } from 'lucide-react';
import { useAdminAuth } from '../context/AdminAuthContext';
import { adminApi, type AdminOverviewResponse } from '../lib/adminApi';

export function DashboardPage() {
  const { windowDays, includeFixtures, can } = useAdminAuth();
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    adminApi
      .getOverview({ days: windowDays, includeFixtures })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load overview.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [windowDays, includeFixtures, tick]);

  const maxTrendEvents = Math.max(1, ...(data?.dailyTrend.map((d) => d.totalEvents) ?? [1]));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold text-[#1C1917]">Platform Control Centre</h1>
          <p className="text-sm text-[#57534E] mt-1">
            Live student activation, academic activity, and operational health ({windowDays}-day
            window · {includeFixtures ? 'including staging fixtures' : 'real students only'}).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setTick((v) => v + 1)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#EFE9DF] hover:bg-[#E4DDD2] text-xs font-semibold text-[#1C1917] cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error ? (
        <div role="alert" className="admin-card p-4 border-[#7A1E2C]/40 bg-[#F5E6E8]/50 text-xs text-[#6D1B28]">
          {error}
        </div>
      ) : null}

      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="admin-card h-28 animate-pulse bg-white/60" />
          ))}
        </div>
      ) : data ? (
        <>
          {/* Platform Overview */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#78716C]">
                Platform &amp; Onboarding Overview
              </h2>
              <Link
                to="/analytics/funnels"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#7A1E2C] hover:underline"
              >
                <span>Inspect onboarding funnels</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard
                label="Total Student Accounts"
                value={data.platform.totalAccounts}
                sub={`+${data.platform.newRegistrations} in last ${windowDays}d`}
              />
              <MetricCard
                label="Active Students (DAU / WAU / MAU)"
                value={`${data.platform.dau} / ${data.platform.wau} / ${data.platform.mau}`}
                sub={`${data.platform.returningUsers} returning active`}
              />
              <MetricCard
                label="Onboarding Completed"
                value={data.platform.completedOnboarding}
                sub={`${data.platform.incompleteOnboarding} still incomplete`}
              />
              <MetricCard
                label="Course Selection Status"
                value={`${data.platform.confirmedCourseSelection} confirmed`}
                sub={`${data.platform.skippedCourseSelection} skipped for now`}
              />
            </div>
          </section>

          {/* Activity Overview */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#78716C]">
                Academic &amp; Community Activity ({windowDays}d · Privacy-Safe Counts Only)
              </h2>
              <Link
                to="/analytics/features"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#7A1E2C] hover:underline"
              >
                <span>Feature deep-dives</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              <MetricCard label="Course Confirmations" value={data.activity.courseConfirmations} />
              <MetricCard
                label="Study Sessions"
                value={data.activity.studySessions}
                sub={`${data.activity.studyHours} verified hrs`}
              />
              <MetricCard label="Quiz Attempts" value={data.activity.quizAttempts} />
              <MetricCard label="Material Reading Events" value={data.activity.materialViews} />
              <MetricCard
                label="Course Pods"
                value={data.activity.activePods}
                sub={`${data.activity.podMemberships} memberships`}
              />
              <MetricCard
                label="Partner Matches"
                value={data.activity.partnerMatches}
                sub={`of ${data.activity.partnerRequests} requests`}
              />
              <MetricCard
                label="Messages Sent (Count)"
                value={data.activity.messagesSentCount}
                sub="Zero content captured"
              />
            </div>
          </section>

          {/* Daily Trend & Operational Health */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 admin-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-[#1C1917]">Daily Tracked Activity Trend</h2>
                  <p className="text-xs text-[#57534E]">
                    Pre-aggregated from <code>analytics_daily_rollups</code> (Africa/Lagos WAT)
                  </p>
                </div>
                <Link
                  to="/analytics/retention"
                  className="text-xs font-semibold text-[#7A1E2C] hover:underline"
                >
                  Retention &amp; Cohorts →
                </Link>
              </div>

              {data.dailyTrend.length === 0 ? (
                <p className="text-xs text-[#78716C] py-10 text-center">
                  No analytics events recorded yet in this window. Events appear automatically as
                  students use the platform.
                </p>
              ) : (
                <div className="flex items-end gap-1.5 h-40 pt-4">
                  {data.dailyTrend.map((point) => {
                    const heightPct = Math.max(
                      6,
                      Math.round((point.totalEvents / maxTrendEvents) * 100)
                    );
                    return (
                      <div
                        key={point.date}
                        className="flex-1 flex flex-col items-center justify-end gap-1 h-full group"
                        title={`${point.date}: ${point.totalEvents} events (${point.activeActors} peak actors)`}
                      >
                        <div
                          className="w-full max-w-[26px] rounded-t-md bg-[#7A1E2C]/85 group-hover:bg-[#7A1E2C] transition-all"
                          style={{ height: `${heightPct}%` }}
                        />
                        <span className="text-[9px] font-mono text-[#78716C] hidden sm:block">
                          {point.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="lg:col-span-5 admin-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#1C1917]">Operational &amp; Attention Queue</h2>
                {can('operations.read') ? (
                  <Link
                    to="/operations"
                    className="text-xs font-semibold text-[#7A1E2C] hover:underline"
                  >
                    Operations →
                  </Link>
                ) : null}
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-xs">
                <span className="inline-flex items-center gap-2 font-semibold text-[#1C1917]">
                  {data.health.databaseStatus === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-700" />
                  )}
                  API &amp; PostgreSQL Readiness
                </span>
                <span className="font-mono text-[#57534E]">
                  {data.health.databaseStatus.toUpperCase()} · {data.health.databaseLatencyMs} ms
                </span>
              </div>

              <dl className="divide-y divide-[#EFE9DF] text-xs">
                <QueueRow label="Pending Student Course Proposals" value={data.operations.pendingCourseProposals} />
                <QueueRow label="Open Catalogue Discrepancy Flags" value={data.operations.openCourseDiscrepancies} />
                <QueueRow label="Open Material Reports" value={data.operations.openMaterialReports} />
                <QueueRow label="Flagged Quiz Questions" value={data.operations.flaggedQuizQuestions} />
                <QueueRow label="Failed API Requests (24h)" value={data.operations.failedRequests24h} warn={data.operations.failedRequests24h > 0} />
                <QueueRow label="Rate-Limit Events (24h)" value={data.operations.rateLimitEvents24h} />
                <QueueRow label="Frontend Runtime Errors (24h)" value={data.operations.frontendErrors24h} warn={data.operations.frontendErrors24h > 0} />
                <QueueRow label="Suspended Accounts" value={data.operations.suspendedAccounts} />
              </dl>
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}

function MetricCard({
  label,
  value,
  sub
}: {
  label: string;
  value: string | number;
  sub?: string;
}) {
  return (
    <div className="admin-card p-4 space-y-1">
      <p className="text-[11px] font-semibold text-[#78716C]">{label}</p>
      <p className="font-serif text-2xl font-bold text-[#1C1917]">{value}</p>
      {sub ? <p className="text-[11px] text-[#57534E]">{sub}</p> : null}
    </div>
  );
}

function QueueRow({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className="py-2 flex items-center justify-between gap-2">
      <dt className="text-[#57534E]">{label}</dt>
      <dd
        className={`font-mono font-bold ${
          warn ? 'text-[#7A1E2C]' : 'text-[#1C1917]'
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

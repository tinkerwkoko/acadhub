import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  CreditCard,
  Filter,
  Globe,
  RefreshCw,
  ServerCrash,
  TrendingUp,
  Users,
  UsersRound
} from 'lucide-react';
import { useAdminAuth } from '../context/AdminAuthContext';
import {
  adminApi,
  type AdminFunnelResponse,
  type AdminOverviewResponse,
  type AdminRetentionResponse
} from '../lib/adminApi';

interface ContinuousDayPoint {
  date: string;
  label: string;
  totalEvents: number;
  activeActors: number;
}

function buildContinuousSeries(
  rawPoints: Array<{ date: string; totalEvents: number; activeActors: number }>,
  windowDays: number
): ContinuousDayPoint[] {
  const byDate = new Map(rawPoints.map((p) => [p.date, p]));
  const out: ContinuousDayPoint[] = [];
  const count = Math.max(7, Math.min(windowDays, 90));
  const now = new Date();
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const iso = d.toISOString().slice(0, 10);
    const match = byDate.get(iso);
    out.push({
      date: iso,
      label: iso.slice(5),
      totalEvents: match?.totalEvents ?? 0,
      activeActors: match?.activeActors ?? 0
    });
  }
  return out;
}

function AreaTrendChart({
  points,
  metricKey,
  color
}: {
  points: ContinuousDayPoint[];
  metricKey: 'totalEvents' | 'activeActors';
  color: string;
}) {
  const width = 640;
  const height = 180;
  const padX = 28;
  const padY = 18;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const maxVal = Math.max(1, ...points.map((p) => p[metricKey]));
  const coords = points.map((p, idx) => {
    const x = padX + (points.length === 1 ? innerW / 2 : (idx / (points.length - 1)) * innerW);
    const y = padY + innerH - (p[metricKey] / maxVal) * innerH;
    return { x, y, point: p };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1]!.x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${coords[0]!.x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`
      : '';

  const nonZeroDays = points.filter((p) => p[metricKey] > 0).length;

  return (
    <div className="space-y-2">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-44 overflow-visible" role="img" aria-label="Daily activity trend chart">
        {/* Horizontal guide lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const y = padY + innerH * (1 - frac);
          return (
            <g key={frac}>
              <line x1={padX} y1={y} x2={width - padX} y2={y} stroke="#EFE9DF" strokeWidth="1" />
              <text x={padX - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#78716C" fontFamily="monospace">
                {Math.round(maxVal * frac)}
              </text>
            </g>
          );
        })}

        {areaPath ? <path d={areaPath} fill={color} fillOpacity="0.14" /> : null}
        {linePath ? <path d={linePath} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" /> : null}

        {coords.map((c) =>
          c.point[metricKey] > 0 ? (
            <circle key={c.point.date} cx={c.x} cy={c.y} r="3.4" fill={color} stroke="#FFFFFF" strokeWidth="1.5">
              <title>
                {c.point.date}: {c.point.totalEvents} events · {c.point.activeActors} peak actors
              </title>
            </circle>
          ) : null
        )}

        {/* Start / mid / end axis labels */}
        {[0, Math.floor((coords.length - 1) / 2), coords.length - 1]
          .filter((v, i, arr) => v >= 0 && arr.indexOf(v) === i)
          .map((idx) => (
            <text
              key={idx}
              x={coords[idx]!.x}
              y={height - 2}
              textAnchor={idx === 0 ? 'start' : idx === coords.length - 1 ? 'end' : 'middle'}
              fontSize="9"
              fill="#78716C"
              fontFamily="monospace"
            >
              {coords[idx]!.point.label}
            </text>
          ))}
      </svg>

      <div className="flex flex-wrap items-center justify-between text-[11px] text-[#78716C]">
        <span>
          {nonZeroDays} active day{nonZeroDays === 1 ? '' : 's'} of {points.length} in window
          (zero-activity days shown honestly at 0).
        </span>
        <span className="font-mono">Peak: {maxVal}</span>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { windowDays, includeFixtures, can } = useAdminAuth();
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [growth, setGrowth] = useState<Record<string, unknown> | null>(null);
  const [funnel, setFunnel] = useState<AdminFunnelResponse | null>(null);
  const [retention, setRetention] = useState<AdminRetentionResponse | null>(null);
  const [learning, setLearning] = useState<Record<string, unknown> | null>(null);
  const [pods, setPods] = useState<Array<Record<string, unknown>>>([]);
  const [finance, setFinance] = useState<Awaited<ReturnType<typeof adminApi.getFinanceOverview>> | null>(null);
  const [recentTxs, setRecentTxs] = useState<Array<Record<string, unknown>>>([]);
  const [infra, setInfra] = useState<Record<string, unknown> | null>(null);
  const [trendMode, setTrendMode] = useState<'totalEvents' | 'activeActors'>('totalEvents');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [tick, setTick] = useState(0);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, gr, fn, rt, lr, pd, fi, tx, inf] = await Promise.all([
        adminApi.getOverview({ days: windowDays, includeFixtures }),
        adminApi.getGrowthOverview().catch(() => null),
        adminApi.getFunnels({ funnelId: 'onboarding', days: windowDays, includeFixtures }).catch(() => null),
        adminApi.getRetention({ days: windowDays, includeFixtures }).catch(() => null),
        adminApi.getLearningOverview().catch(() => null),
        can('pods.read') ? adminApi.listPods().catch(() => ({ pods: [] })) : Promise.resolve({ pods: [] }),
        can('finance.read') ? adminApi.getFinanceOverview().catch(() => null) : Promise.resolve(null),
        can('finance.read')
          ? adminApi.listFinanceTransactions().catch(() => ({ transactions: [] }))
          : Promise.resolve({ transactions: [] }),
        can('infrastructure.read') ? adminApi.getInfrastructure().catch(() => null) : Promise.resolve(null)
      ]);
      setOverview(ov);
      setGrowth(gr);
      setFunnel(fn);
      setRetention(rt);
      setLearning(lr);
      setPods(pd.pods);
      setFinance(fi);
      setRecentTxs(tx.transactions.slice(0, 6));
      setInfra(inf);
      setLastUpdated(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [windowDays, includeFixtures, can]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, tick]);

  const series = useMemo(
    () => buildContinuousSeries(overview?.dailyTrend ?? [], windowDays),
    [overview?.dailyTrend, windowDays]
  );

  const podHealthCounts = useMemo(() => {
    const counts = { healthy: 0, quiet: 0, stalled: 0, empty: 0 };
    for (const p of pods) {
      const b = String(p.health_band ?? 'empty') as keyof typeof counts;
      if (b in counts) counts[b] += 1;
    }
    return counts;
  }, [pods]);

  const vs = (growth?.visitorSummary ?? {}) as Record<string, unknown>;
  const utm = (growth?.utmBreakdown ?? []) as Array<Record<string, unknown>>;
  const study = (learning?.studySummary ?? {}) as Record<string, unknown>;
  const mats = (learning?.materialsSummary ?? {}) as Record<string, unknown>;
  const notes = (learning?.notesSummary ?? {}) as Record<string, unknown>;
  const quizzesSum = (learning?.quizzesSummary ?? {}) as Record<string, unknown>;
  const quizzes = (learning?.quizzes ?? []) as Array<Record<string, unknown>>;
  const alerts = (infra?.alerts ?? []) as Array<Record<string, unknown>>;
  const openAlerts = alerts.filter((a) => a.status === 'open').length;

  const onboardingRate =
    overview && overview.platform.totalAccounts > 0
      ? Math.round((overview.platform.completedOnboarding / overview.platform.totalAccounts) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold text-[#1C1917]">Dashboard</h1>
          <p className="text-sm text-[#57534E] mt-1">
            Unified product intelligence across growth, academics, Course Pods, payments, and operations (
            {windowDays}d · {includeFixtures ? 'including staging fixtures' : 'real students only'}
            {lastUpdated ? ` · updated ${lastUpdated.toLocaleTimeString()}` : ''}).
          </p>
        </div>
        <div className="flex items-center gap-2">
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
      </div>

      {error ? (
        <div role="alert" className="admin-card p-4 border-[#7A1E2C]/40 bg-[#F5E6E8]/50 text-xs text-[#6D1B28]">
          {error}
        </div>
      ) : null}

      {loading && !overview ? (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="admin-card h-28 animate-pulse bg-white/60" />
          ))}
        </div>
      ) : overview ? (
        <>
          {/* Compact Top KPI Ribbon */}
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <Link to="/growth" className="admin-card p-4 hover:border-[#7A1E2C]/50 transition-colors">
              <p className="text-[11px] font-semibold text-[#78716C] flex items-center gap-1">
                <Globe className="w-3.5 h-3.5 text-[#7A1E2C]" /> Visitors
              </p>
              <p className="font-serif text-2xl font-bold text-[#1C1917] mt-1">{Number(vs.unique_visitors ?? 0)}</p>
              <p className="text-[11px] text-[#57534E]">{Number(vs.total_events ?? 0)} page events</p>
            </Link>

            <Link to="/users" className="admin-card p-4 hover:border-[#7A1E2C]/50 transition-colors">
              <p className="text-[11px] font-semibold text-[#78716C] flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-[#7A1E2C]" /> Students
              </p>
              <p className="font-serif text-2xl font-bold text-[#1C1917] mt-1">{overview.platform.totalAccounts}</p>
              <p className="text-[11px] text-[#57534E]">+{overview.platform.newRegistrations} in {windowDays}d</p>
            </Link>

            <Link to="/analytics/retention" className="admin-card p-4 hover:border-[#7A1E2C]/50 transition-colors">
              <p className="text-[11px] font-semibold text-[#78716C] flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5 text-[#7A1E2C]" /> Active (D/W/M)
              </p>
              <p className="font-serif text-2xl font-bold text-[#1C1917] mt-1">
                {overview.platform.dau}/{overview.platform.wau}/{overview.platform.mau}
              </p>
              <p className="text-[11px] text-[#57534E]">{overview.platform.returningUsers} returning</p>
            </Link>

            <Link to="/analytics/funnels" className="admin-card p-4 hover:border-[#7A1E2C]/50 transition-colors">
              <p className="text-[11px] font-semibold text-[#78716C] flex items-center gap-1">
                <Filter className="w-3.5 h-3.5 text-[#7A1E2C]" /> Onboarded
              </p>
              <p className="font-serif text-2xl font-bold text-[#1C1917] mt-1">{onboardingRate}%</p>
              <p className="text-[11px] text-[#57534E]">
                {overview.platform.completedOnboarding} done · {overview.platform.incompleteOnboarding} open
              </p>
            </Link>

            <Link to="/pods" className="admin-card p-4 hover:border-[#7A1E2C]/50 transition-colors">
              <p className="text-[11px] font-semibold text-[#78716C] flex items-center gap-1">
                <UsersRound className="w-3.5 h-3.5 text-[#7A1E2C]" /> Course Pods
              </p>
              <p className="font-serif text-2xl font-bold text-[#1C1917] mt-1">{overview.activity.activePods}</p>
              <p className="text-[11px] text-[#57534E]">{overview.activity.podMemberships} memberships</p>
            </Link>

            <Link to="/finance" className="admin-card p-4 hover:border-[#7A1E2C]/50 transition-colors">
              <p className="text-[11px] font-semibold text-[#78716C] flex items-center gap-1">
                <CreditCard className="w-3.5 h-3.5 text-[#7A1E2C]" /> Net Revenue
              </p>
              <p className="font-serif text-2xl font-bold text-[#1C1917] mt-1">
                {finance ? `₦${(Number(finance.summary.netLiveMinor ?? 0) / 100).toLocaleString()}` : '—'}
              </p>
              <p className="text-[11px] text-[#57534E]">
                {finance?.liveCollectionEnabled ? 'Live verified' : 'Payments inactive'}
              </p>
            </Link>
          </div>

          {/* Primary Trend Chart + Attention & Readiness */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-8 admin-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-lg font-bold text-[#1C1917]">Platform Activity Timeline ({windowDays}d)</h2>
                  <p className="text-xs text-[#57534E]">
                    Continuous series from <code>analytics_daily_rollups</code> (Africa/Lagos WAT)
                  </p>
                </div>
                <div className="inline-flex bg-[#EFE9DF] p-0.5 rounded-full text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setTrendMode('totalEvents')}
                    className={`px-3 py-1 rounded-full cursor-pointer ${trendMode === 'totalEvents' ? 'bg-[#7A1E2C] text-white' : 'text-[#57534E]'}`}
                  >
                    Events
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrendMode('activeActors')}
                    className={`px-3 py-1 rounded-full cursor-pointer ${trendMode === 'activeActors' ? 'bg-[#7A1E2C] text-white' : 'text-[#57534E]'}`}
                  >
                    Active Actors
                  </button>
                </div>
              </div>
              <AreaTrendChart points={series} metricKey={trendMode} color="#7A1E2C" />
            </section>

            <section className="lg:col-span-4 admin-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-lg font-bold text-[#1C1917]">Attention &amp; Health</h2>
                <Link to="/operations" className="text-xs font-semibold text-[#7A1E2C] hover:underline">
                  Operations →
                </Link>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-xs">
                <span className="inline-flex items-center gap-2 font-semibold text-[#1C1917]">
                  {overview.health.databaseStatus === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-700" />
                  )}
                  API &amp; PostgreSQL
                </span>
                <span className="font-mono text-[#57534E]">
                  {overview.health.databaseStatus.toUpperCase()} · {overview.health.databaseLatencyMs} ms
                </span>
              </div>
              <dl className="divide-y divide-[#EFE9DF] text-xs">
                <QueueLinkRow to="/catalogue" label="Pending Course Proposals" value={overview.operations.pendingCourseProposals} />
                <QueueLinkRow to="/catalogue" label="Discrepancy Signals" value={overview.operations.openCourseDiscrepancies} />
                <QueueLinkRow to="/moderation" label="Open Material Reports" value={overview.operations.openMaterialReports} warn={overview.operations.openMaterialReports > 0} />
                <QueueLinkRow to="/moderation" label="Flagged Quiz Questions" value={overview.operations.flaggedQuizQuestions} />
                <QueueLinkRow to="/infrastructure" label="Open Infra Alerts" value={openAlerts} warn={openAlerts > 0} />
                <QueueLinkRow to="/operations" label="API Failures (24h)" value={overview.operations.failedRequests24h} warn={overview.operations.failedRequests24h > 0} />
                <QueueLinkRow to="/operations" label="Frontend Errors (24h)" value={overview.operations.frontendErrors24h} warn={overview.operations.frontendErrors24h > 0} />
                <QueueLinkRow to="/accounts" label="Suspended Accounts" value={overview.operations.suspendedAccounts} />
              </dl>
            </section>
          </div>

          {/* Growth, Visitor Attribution & Onboarding Funnel */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-6 admin-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-lg font-bold text-[#1C1917]">Onboarding Conversion Funnel</h2>
                <Link to="/analytics/funnels" className="text-xs font-semibold text-[#7A1E2C] hover:underline">
                  Full Funnel Builder →
                </Link>
              </div>
              {funnel && !funnel.suppressed && funnel.steps.length > 0 ? (
                <div className="space-y-2.5">
                  {funnel.steps.map((step) => (
                    <div key={step.eventName} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-mono text-[#1C1917]">{step.eventName}</span>
                        <span className="font-semibold text-[#57534E]">
                          {step.completed} ({step.overallConversionPct}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-[#EFE9DF] overflow-hidden">
                        <div className="h-full rounded-full bg-[#7A1E2C]" style={{ width: `${Math.max(2, step.overallConversionPct)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#78716C] py-6">
                  {funnel?.suppressionReason ?? 'Not enough cohort events yet (k < 5 suppression active).'}
                </p>
              )}
            </section>

            <section className="lg:col-span-6 admin-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-lg font-bold text-[#1C1917]">Visitor Acquisition &amp; Sources</h2>
                <Link to="/growth" className="text-xs font-semibold text-[#7A1E2C] hover:underline">
                  Growth &amp; UTM →
                </Link>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-[#FAF7F2]">
                  <p className="text-[#78716C]">Landing</p>
                  <p className="font-bold text-base text-[#1C1917]">{Number(vs.landing_views ?? 0)}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-[#FAF7F2]">
                  <p className="text-[#78716C]">Signup Views</p>
                  <p className="font-bold text-base text-[#1C1917]">{Number(vs.signup_views ?? 0)}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-[#FAF7F2]">
                  <p className="text-[#78716C]">CTA Clicks</p>
                  <p className="font-bold text-base text-[#1C1917]">{Number(vs.cta_clicks ?? 0)}</p>
                </div>
              </div>
              {utm.length === 0 ? (
                <p className="text-xs text-[#78716C]">
                  Visitor tracking is wired on Landing, Login, and Signup. Source breakdown populates as visits arrive.
                </p>
              ) : (
                <ul className="divide-y divide-[#EFE9DF] text-xs">
                  {utm.slice(0, 5).map((u, i) => (
                    <li key={i} className="py-1.5 flex justify-between">
                      <span>{String(u.utm_source)} / {String(u.utm_medium)}</span>
                      <span className="font-mono font-bold">{Number(u.visitors ?? 0)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Payments & Business Intelligence + Feature Adoption */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-6 admin-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-lg font-bold text-[#1C1917]">Payments &amp; Subscription Activity</h2>
                <Link to="/finance" className="text-xs font-semibold text-[#7A1E2C] hover:underline">
                  Payments &amp; Finance →
                </Link>
              </div>
              {!can('finance.read') ? (
                <p className="text-xs text-[#78716C]">Finance access requires <code>finance.read</code> permission.</p>
              ) : !finance ? (
                <p className="text-xs text-[#78716C]">Payment telemetry unavailable right now.</p>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-[#FAF7F2]">
                      <p className="text-[#78716C]">Live / Sandbox</p>
                      <p className="font-bold text-[#1C1917]">
                        {Number(finance.summary.liveSucceededTransactions ?? 0)} / {Number(finance.summary.sandboxTransactions ?? 0)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#FAF7F2]">
                      <p className="text-[#78716C]">MRR / ARR</p>
                      <p className="font-bold text-[#1C1917]">
                        {finance.summary.mrrMinor === null ? 'Unavailable' : `₦${(Number(finance.summary.mrrMinor) / 100).toLocaleString()}`}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#FAF7F2]">
                      <p className="text-[#78716C]">Refunds / Disputes</p>
                      <p className="font-bold text-[#1C1917]">
                        {Number(finance.summary.totalRefunds ?? 0)} / {Number(finance.summary.openDisputes ?? 0)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#FAF7F2]">
                      <p className="text-[#78716C]">Webhooks Failed</p>
                      <p className="font-bold text-[#1C1917]">{Number(finance.summary.failedWebhooks ?? 0)}</p>
                    </div>
                  </div>
                  {recentTxs.length === 0 ? (
                    <p className="text-xs text-[#78716C]">
                      {finance.liveCollectionEnabled
                        ? 'No transactions recorded in this environment yet.'
                        : 'Live payment collection is disabled during pilot. Sandbox webhooks & transactions appear here when tested.'}
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#EFE9DF] text-xs">
                      {recentTxs.map((tx) => (
                        <li key={String(tx.id)} className="py-1.5 flex items-center justify-between gap-2">
                          <span className="font-mono truncate">{String(tx.provider_reference)}</span>
                          <span className="text-[#57534E]">{tx.is_sandbox ? 'Sandbox' : 'LIVE'} · {String(tx.status)}</span>
                          <span className="font-mono font-bold">
                            {String(tx.currency)} {(Number(tx.amount_minor ?? 0) / 100).toFixed(2)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </section>

            <section className="lg:col-span-6 admin-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-lg font-bold text-[#1C1917]">Feature Adoption Breakdown</h2>
                <Link to="/analytics/features" className="text-xs font-semibold text-[#7A1E2C] hover:underline">
                  Feature Analytics →
                </Link>
              </div>
              {retention && retention.featureAdoption.length > 0 ? (
                <div className="space-y-2.5">
                  {retention.featureAdoption.slice(0, 6).map((f) => (
                    <div key={f.featureArea} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-semibold capitalize text-[#1C1917]">{f.featureArea.replace(/_/g, ' ')}</span>
                        <span className="text-[#57534E]">
                          {f.activeUsers} users · {f.adoptionRatePct}% ({f.returningSharePct}% returning)
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-[#EFE9DF] overflow-hidden">
                        <div className="h-full rounded-full bg-[#1C1917]/80" style={{ width: `${Math.max(2, f.adoptionRatePct)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#78716C] py-6">Feature adoption populates as students interact with modules.</p>
              )}
            </section>
          </div>

          {/* Academic Intelligence + Course Pod Health + Infrastructure Status */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <section className="admin-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-base font-bold text-[#1C1917] flex items-center gap-1.5">
                  <BookOpenCheck className="w-4 h-4 text-[#7A1E2C]" /> Academic Pulse
                </h2>
                <Link to="/learning" className="text-xs font-semibold text-[#7A1E2C] hover:underline">Details →</Link>
              </div>
              <dl className="divide-y divide-[#EFE9DF] text-xs">
                <QueueLinkRow to="/learning" label="Study Sessions Logged" value={Number(study.total_sessions ?? 0)} />
                <QueueLinkRow to="/learning" label="Active Study Learners" value={Number(study.active_learners ?? 0)} />
                <QueueLinkRow to="/learning" label="Published Course Materials" value={Number(mats.published_materials ?? 0)} />
                <QueueLinkRow to="/learning" label="Personal Notes (Meta Only)" value={Number(notes.total_notes ?? 0)} />
                <QueueLinkRow to="/learning" label="Published Practice Quizzes" value={Number(quizzesSum.published_quizzes ?? 0)} />
                <QueueLinkRow to="/catalogue" label="Course Confirmations" value={overview.activity.courseConfirmations} />
              </dl>
              {quizzes.length > 0 ? (
                <p className="text-[11px] text-[#78716C] pt-1">
                  Latest quiz: <strong>{String(quizzes[0]!.title)}</strong>
                </p>
              ) : null}
            </section>

            <section className="admin-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-base font-bold text-[#1C1917] flex items-center gap-1.5">
                  <UsersRound className="w-4 h-4 text-[#7A1E2C]" /> Course Pod Health
                </h2>
                <Link to="/pods" className="text-xs font-semibold text-[#7A1E2C] hover:underline">Directory →</Link>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-900">Healthy: <strong>{podHealthCounts.healthy}</strong></div>
                <div className="p-2.5 rounded-xl bg-amber-50 text-amber-900">Quiet: <strong>{podHealthCounts.quiet}</strong></div>
                <div className="p-2.5 rounded-xl bg-stone-100 text-stone-700">Stalled: <strong>{podHealthCounts.stalled}</strong></div>
                <div className="p-2.5 rounded-xl bg-stone-100 text-stone-700">Empty: <strong>{podHealthCounts.empty}</strong></div>
              </div>
              <dl className="divide-y divide-[#EFE9DF] text-xs">
                <QueueLinkRow to="/matching" label="Partner Requests" value={overview.activity.partnerRequests} />
                <QueueLinkRow to="/matching" label="Accepted Matches" value={overview.activity.partnerMatches} />
                <QueueLinkRow to="/pods" label="Messages Sent (Count)" value={overview.activity.messagesSentCount} />
              </dl>
            </section>

            <section className="admin-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-base font-bold text-[#1C1917] flex items-center gap-1.5">
                  <ServerCrash className="w-4 h-4 text-[#7A1E2C]" /> Infrastructure &amp; Providers
                </h2>
                <Link to="/infrastructure" className="text-xs font-semibold text-[#7A1E2C] hover:underline">Inspect →</Link>
              </div>
              <div className="space-y-2 text-xs">
                {Object.entries((infra?.providerTokensConfigured ?? {}) as Record<string, boolean>).map(([k, ok]) => (
                  <div key={k} className="flex items-center justify-between py-1 border-b border-[#EFE9DF]">
                    <span className="capitalize text-[#57534E]">{k.replace(/([A-Z])/g, ' $1')}</span>
                    <span className={`font-semibold ${ok ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {ok ? 'Connected' : 'Not configured'}
                    </span>
                  </div>
                ))}
                {!infra ? (
                  <p className="text-[#78716C] flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5" /> Infrastructure metrics require <code>infrastructure.read</code>.
                  </p>
                ) : null}
              </div>
              <div className="pt-1 flex justify-end">
                <Link to="/governance" className="inline-flex items-center gap-1 text-xs font-semibold text-[#7A1E2C] hover:underline">
                  Metric Dictionary <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}

function QueueLinkRow({
  to,
  label,
  value,
  warn
}: {
  to: string;
  label: string;
  value: number;
  warn?: boolean;
}) {
  return (
    <div className="py-2 flex items-center justify-between gap-2">
      <dt>
        <Link to={to} className="text-[#57534E] hover:text-[#7A1E2C] hover:underline">
          {label}
        </Link>
      </dt>
      <dd className={`font-mono font-bold ${warn ? 'text-[#7A1E2C]' : 'text-[#1C1917]'}`}>{value}</dd>
    </div>
  );
}

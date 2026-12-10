import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Calendar } from 'lucide-react';
import { useSession } from '../../context/SessionContext';

type RangePreset = 'yesterday' | '7d' | '30d' | 'custom';

interface ChartPoint {
  label: string;
  hours: number;
}

function isoDateOffset(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

export function AnalyticsPage() {
  const { profile, studyLogs, showToast } = useSession();
  const [preset, setPreset] = useState<RangePreset>('7d');
  const [fromDate, setFromDate] = useState(isoDateOffset(7));
  const [toDate, setToDate] = useState(isoDateOffset(0));
  const [appliedFrom, setAppliedFrom] = useState(isoDateOffset(7));
  const [appliedTo, setAppliedTo] = useState(isoDateOffset(0));

  const filteredLogs = useMemo(() => {
    const yesterdayStr = isoDateOffset(1);
    const sevenAgoStr = isoDateOffset(6);
    const thirtyAgoStr = isoDateOffset(29);

    return studyLogs.filter((log) => {
      const day = log.recordedAtIso.slice(0, 10);
      if (preset === 'yesterday') return day === yesterdayStr;
      if (preset === '7d') return day >= sevenAgoStr;
      if (preset === '30d') return day >= thirtyAgoStr;
      return day >= appliedFrom && day <= appliedTo;
    });
  }, [studyLogs, preset, appliedFrom, appliedTo]);

  const points: ChartPoint[] = useMemo(() => {
    if (preset === 'yesterday') {
      const buckets = ['08:00', '11:00', '14:00', '17:00', '20:00'];
      const sums = [0, 0, 0, 0, 0];
      for (const log of filteredLogs) {
        const hr = new Date(log.recordedAtIso).getHours();
        const idx = hr < 10 ? 0 : hr < 13 ? 1 : hr < 16 ? 2 : hr < 19 ? 3 : 4;
        sums[idx]! += log.durationSeconds / 3600;
      }
      return buckets.map((label, i) => ({ label, hours: +sums[i]!.toFixed(2) }));
    }

    if (preset === '7d') {
      const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const out: ChartPoint[] = [];
      for (let i = 6; i >= 0; i--) {
        const iso = isoDateOffset(i);
        const dt = new Date(`${iso}T12:00:00`);
        const secs = filteredLogs
          .filter((l) => l.recordedAtIso.slice(0, 10) === iso)
          .reduce((a, b) => a + b.durationSeconds, 0);
        out.push({ label: dayNames[dt.getDay()] ?? iso.slice(5), hours: +(secs / 3600).toFixed(2) });
      }
      return out;
    }

    if (preset === '30d') {
      const buckets = ['Wk 1', 'Wk 2', 'Wk 3', 'Wk 4'];
      const sums = [0, 0, 0, 0];
      const now = Date.now();
      for (const log of filteredLogs) {
        const diffDays = Math.floor((now - new Date(log.recordedAtIso).getTime()) / 86_400_000);
        const bucketIdx = Math.max(0, Math.min(3, 3 - Math.floor(diffDays / 7)));
        sums[bucketIdx]! += log.durationSeconds / 3600;
      }
      return buckets.map((label, i) => ({ label, hours: +sums[i]!.toFixed(2) }));
    }

    // Custom calendar range grouped by unique dates (at least start & end ticks)
    const map = new Map<string, number>();
    map.set(appliedFrom, 0);
    map.set(appliedTo, 0);
    for (const log of filteredLogs) {
      const d = log.recordedAtIso.slice(0, 10);
      map.set(d, (map.get(d) ?? 0) + log.durationSeconds / 3600);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([d, hrs]) => ({ label: d.slice(5), hours: +hrs.toFixed(2) }));
  }, [filteredLogs, preset, appliedFrom, appliedTo]);

  const totalHours = useMemo(
    () => +(filteredLogs.reduce((sum, l) => sum + l.durationSeconds, 0) / 3600).toFixed(1),
    [filteredLogs]
  );

  const activeDaysCount = useMemo(
    () => new Set(filteredLogs.map((l) => l.recordedAtIso.slice(0, 10))).size,
    [filteredLogs]
  );

  const windowDaysLabel = preset === 'yesterday' ? 1 : preset === '30d' ? 30 : 7;

  const maxVal = useMemo(() => {
    const peak = Math.max(...points.map((p) => p.hours), 1);
    return Math.ceil(peak * 1.15);
  }, [points]);

  // SVG Geometry (viewBox 640 x 260)
  const chartGeom = useMemo(() => {
    const padL = 44;
    const padR = 24;
    const padT = 20;
    const padB = 34;
    const w = 640 - padL - padR;
    const h = 260 - padT - padB;

    const coords = points.map((p, idx) => {
      const x = points.length === 1 ? padL + w / 2 : padL + (idx / (points.length - 1)) * w;
      const y = padT + h - (p.hours / maxVal) * h;
      return { ...p, x, y };
    });

    const linePath = coords
      .map((pt, i) => {
        if (i === 0) return `M ${pt.x} ${pt.y}`;
        const prev = coords[i - 1]!;
        const cx = (prev.x + pt.x) / 2;
        return `C ${cx} ${prev.y}, ${cx} ${pt.y}, ${pt.x} ${pt.y}`;
      })
      .join(' ');

    const areaPath =
      coords.length > 0
        ? `${linePath} L ${coords[coords.length - 1]!.x} ${padT + h} L ${coords[0]!.x} ${padT + h} Z`
        : '';

    const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
      y: padT + h - ratio * h,
      label: `${(ratio * maxVal).toFixed(1)}h`
    }));

    return { coords, linePath, areaPath, gridTicks, baselineY: padT + h };
  }, [points, maxVal]);

  const courseBreakdown = useMemo(() => {
    const byCourse = new Map<string, number>();
    for (const log of filteredLogs) {
      byCourse.set(log.courseCode, (byCourse.get(log.courseCode) ?? 0) + log.durationSeconds / 3600);
    }
    return Array.from(byCourse.entries())
      .map(([code, hrs]) => ({ code, hours: +hrs.toFixed(2) }))
      .sort((a, b) => b.hours - a.hours);
  }, [filteredLogs]);

  const maxCourseHours = Math.max(...courseBreakdown.map((c) => c.hours), 0.1);

  const applyCustomRange = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromDate || !toDate || fromDate > toDate) {
      showToast('Pick a valid From and To date range');
      return;
    }
    setAppliedFrom(fromDate);
    setAppliedTo(toDate);
    setPreset('custom');
    showToast(`Showing study activity from ${fromDate} to ${toDate}`);
  };

  return (
    <div className="space-y-8">
      {/* Clean Header + Range Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink tracking-tight">
          Study Analytics
        </h1>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-oat text-xs font-semibold">
          {(
            [
              { key: 'yesterday', label: 'Yesterday' },
              { key: '7d', label: '7 Days' },
              { key: '30d', label: '30 Days' },
              { key: 'custom', label: 'Custom Calendar' }
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setPreset(item.key)}
              className={`px-3.5 py-1.5 rounded-full cursor-pointer transition-colors ${
                preset === item.key ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Custom Self-Select Date Range Bar */}
      {preset === 'custom' ? (
        <form onSubmit={applyCustomRange} className="card-float p-4 flex flex-wrap items-end gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-wine mr-2 pb-2">
            <Calendar size={15} />
            Select Date Range
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slateWarm mb-1">From</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-3 py-2 rounded-xl bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slateWarm mb-1">To</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-3 py-2 rounded-xl bg-body border border-divider text-xs text-ink focus:outline-none focus:border-wine"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2 rounded-xl bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
          >
            Apply Range
          </button>
        </form>
      ) : null}

      {/* 3 Real KPI Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="card-float p-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-stoneWarm">
            Total Study Time
          </p>
          <p className="font-serif text-3xl font-semibold text-ink mt-2">
            {totalHours.toFixed(1)} hrs
          </p>
          <p className="text-xs text-slateWarm mt-1">
            {filteredLogs.length === 0
              ? 'No timer sessions logged in this range yet'
              : `From ${filteredLogs.length} logged ${filteredLogs.length === 1 ? 'session' : 'sessions'}`}
          </p>
        </div>

        <div className="card-float p-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-stoneWarm">
            Active Study Days
          </p>
          <p className="font-serif text-3xl font-semibold text-ink mt-2">
            {activeDaysCount} / {windowDaysLabel}
          </p>
          <p className="text-xs text-slateWarm mt-1">
            Minimum 20 mins per active day counts toward rhythm
          </p>
        </div>

        <div className="rounded-2xl bg-wineSoft p-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-wine">
            Study Tier
          </p>
          <p className="font-serif text-3xl font-semibold text-wineSoftInk mt-2">
            {profile.tier} Tier
          </p>
          <p className="text-xs text-slateWarm mt-1">
            Private to you. Zero public rankings or pressure.
          </p>
        </div>
      </section>

      {/* Rich 12-Col Chart + Course Breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 card-float p-6 sm:p-7 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-serif text-xl font-semibold text-ink">Study Hours Over Time</h2>
              <p className="text-xs text-slateWarm mt-0.5">
                {preset === 'yesterday'
                  ? 'Hourly breakdown from yesterday'
                  : preset === '7d'
                  ? 'Daily focus rhythm across the last 7 days'
                  : preset === '30d'
                  ? 'Weekly totals across the last 30 days'
                  : `Custom window: ${appliedFrom} to ${appliedTo}`}
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-wineSoft text-wineSoftInk text-xs font-bold">
              {totalHours.toFixed(1)} hrs total
            </span>
          </div>

          <div className="w-full overflow-x-auto">
            <svg viewBox="0 0 640 260" className="w-full h-auto min-w-[440px]">
              <defs>
                <linearGradient id="wineAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#8E2D3E" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#8E2D3E" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {chartGeom.gridTicks.map((tick, idx) => (
                <g key={idx}>
                  <line
                    x1="44"
                    y1={tick.y}
                    x2="616"
                    y2={tick.y}
                    stroke="#E5DFD3"
                    strokeDasharray="3 4"
                    strokeWidth="1"
                  />
                  <text
                    x="36"
                    y={tick.y + 4}
                    textAnchor="end"
                    className="fill-stoneWarm text-[10px] font-mono"
                  >
                    {tick.label}
                  </text>
                </g>
              ))}

              <path d={chartGeom.areaPath} fill="url(#wineAreaGrad)" />
              <path
                d={chartGeom.linePath}
                fill="none"
                stroke="#8E2D3E"
                strokeWidth="3"
                strokeLinecap="round"
              />

              {chartGeom.coords.map((pt) => (
                <g key={pt.label}>
                  <circle cx={pt.x} cy={pt.y} r="5" fill="#FCF9EF" stroke="#8E2D3E" strokeWidth="2.5" />
                  {pt.hours > 0 ? (
                    <text
                      x={pt.x}
                      y={pt.y - 11}
                      textAnchor="middle"
                      className="fill-ink text-[10px] font-semibold font-mono"
                    >
                      {pt.hours}h
                    </text>
                  ) : null}
                  <text
                    x={pt.x}
                    y={chartGeom.baselineY + 20}
                    textAnchor="middle"
                    className="fill-slateWarm text-[11px] font-medium"
                  >
                    {pt.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </div>

        <div className="lg:col-span-4 card-float p-6 sm:p-7 flex flex-col justify-between space-y-5">
          <div>
            <h2 className="font-serif text-xl font-semibold text-ink">Time by Course</h2>
            <p className="text-xs text-slateWarm mt-0.5">
              Distribution from your real Study Timer sessions
            </p>
          </div>

          {courseBreakdown.length > 0 ? (
            <div className="space-y-4">
              {courseBreakdown.map((course) => {
                const pct = Math.max(8, Math.round((course.hours / maxCourseHours) * 100));
                return (
                  <div key={course.code} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-ink">
                        {course.code === 'OPEN' ? 'Open Stopwatch' : course.code}
                      </span>
                      <span className="font-mono font-bold text-wine shrink-0 ml-2">
                        {course.hours}h
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-oat overflow-hidden">
                      <div
                        className="h-full rounded-full bg-wine transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-5 rounded-2xl bg-body text-center space-y-2.5">
              <p className="text-xs text-slateWarm leading-relaxed">
                Complete your first study block in the Study Timer to see your real time breakdown by course here.
              </p>
              <Link
                to="/app/timer"
                className="inline-flex px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
              >
                Open Study Timer
              </Link>
            </div>
          )}

          <div className="p-4 rounded-xl bg-body text-xs text-slateWarm leading-relaxed">
            Your consistency tier updates automatically from active study days, not marathons. Steady 30-minute blocks keep your rhythm healthy.
          </div>
        </div>
      </section>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { ANALYTICS_EVENT_NAMES, PREDEFINED_FUNNELS } from '@acadhub/shared';
import { AlertCircle, Plus, Trash2 } from 'lucide-react';
import { useAdminAuth } from '../context/AdminAuthContext';
import { adminApi, type AdminFunnelResponse } from '../lib/adminApi';

function formatDuration(sec: number | null): string {
  if (sec === null) return '—';
  if (sec < 60) return `${Math.round(sec)}s`;
  if (sec < 3600) return `${Math.round(sec / 60)}m`;
  return `${(sec / 3600).toFixed(1)}h`;
}

export function FunnelsPage() {
  const { windowDays, includeFixtures } = useAdminAuth();
  const [selectedFunnelId, setSelectedFunnelId] = useState<string>('onboarding');
  const [customMode, setCustomMode] = useState(false);
  const [customSteps, setCustomSteps] = useState<string[]>([
    'onboarding_started',
    'profile_completed',
    'course_confirmed'
  ]);
  const [academicLevel, setAcademicLevel] = useState('');
  const [semester, setSemester] = useState('');

  const [report, setReport] = useState<AdminFunnelResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    adminApi
      .getFunnels({
        funnelId: customMode ? undefined : selectedFunnelId,
        steps: customMode ? customSteps.join(',') : undefined,
        days: windowDays,
        includeFixtures,
        academicLevel: academicLevel || undefined,
        semester: semester || undefined
      })
      .then((res) => {
        if (!cancelled) setReport(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to compute funnel.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedFunnelId, customMode, customSteps, windowDays, includeFixtures, academicLevel, semester]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold text-[#1C1917]">
            Funnels &amp; Drop-Off Analysis
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Strictly ordered step-to-step conversion, drop-off rates, and median inter-step times.
            Small cohorts (&lt; 5 unique students) are suppressed automatically for privacy.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCustomMode((v) => !v)}
          className={`px-4 py-2 rounded-full text-xs font-semibold cursor-pointer ${
            customMode
              ? 'bg-[#7A1E2C] text-white'
              : 'bg-[#EFE9DF] hover:bg-[#E4DDD2] text-[#1C1917]'
          }`}
        >
          {customMode ? 'Using Custom Funnel Builder' : 'Open Custom Funnel Builder'}
        </button>
      </div>

      {/* Predefined Funnel Selector & Cohort Filters */}
      <div className="admin-card p-4 space-y-4">
        {!customMode ? (
          <div className="flex flex-wrap gap-2">
            {PREDEFINED_FUNNELS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedFunnelId(f.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                  selectedFunnelId === f.id
                    ? 'bg-[#7A1E2C] text-white'
                    : 'bg-[#FAF7F2] border border-[#E4DDD2] text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                {f.name}
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#1C1917]">
                Custom Ordered Event Sequence (2–8 steps)
              </p>
              {customSteps.length < 8 ? (
                <button
                  type="button"
                  onClick={() =>
                    setCustomSteps((prev) => [...prev, 'course_detail_viewed'])
                  }
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#EFE9DF] text-xs font-semibold text-[#1C1917] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Step</span>
                </button>
              ) : null}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {customSteps.map((stepVal, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <span className="text-[11px] font-mono text-[#78716C] w-5">{idx + 1}.</span>
                  <select
                    aria-label={`Funnel step ${idx + 1}`}
                    value={stepVal}
                    onChange={(e) =>
                      setCustomSteps((prev) =>
                        prev.map((s, i) => (i === idx ? e.target.value : s))
                      )
                    }
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#FAF7F2] border border-[#E4DDD2] text-xs font-mono text-[#1C1917]"
                  >
                    {ANALYTICS_EVENT_NAMES.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                  {customSteps.length > 2 ? (
                    <button
                      type="button"
                      aria-label={`Remove step ${idx + 1}`}
                      onClick={() =>
                        setCustomSteps((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1.5 rounded-lg hover:bg-[#F5E6E8] text-[#78716C] hover:text-[#7A1E2C] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#EFE9DF]">
          <span className="text-xs font-semibold text-[#78716C]">Cohort filters:</span>
          <select
            aria-label="Filter funnel by academic level"
            value={academicLevel}
            onChange={(e) => setAcademicLevel(e.target.value)}
            className="px-3 py-1.5 rounded-full bg-[#FAF7F2] border border-[#E4DDD2] text-xs font-semibold text-[#1C1917]"
          >
            <option value="">All Levels</option>
            {['100L', '200L', '300L', '400L', '500L'].map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter funnel by semester"
            value={semester}
            onChange={(e) => setSemester(e.target.value)}
            className="px-3 py-1.5 rounded-full bg-[#FAF7F2] border border-[#E4DDD2] text-xs font-semibold text-[#1C1917]"
          >
            <option value="">All Semesters</option>
            <option value="first">First Semester</option>
            <option value="second">Second Semester</option>
          </select>
        </div>
      </div>

      {error ? (
        <div role="alert" className="admin-card p-4 text-xs text-[#6D1B28] bg-[#F5E6E8]/60">
          {error}
        </div>
      ) : null}

      {loading && !report ? (
        <div className="admin-card h-64 animate-pulse" />
      ) : report ? (
        <div className="admin-card p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="font-serif text-xl font-bold text-[#1C1917]">{report.name}</h2>
              <p className="text-xs text-[#57534E] mt-0.5">{report.description}</p>
            </div>
            <div className="text-right">
              <p className="text-[11px] font-semibold text-[#78716C]">Overall Conversion</p>
              <p className="font-serif text-2xl font-bold text-[#7A1E2C]">
                {report.suppressed ? 'Suppressed' : `${report.overallConversionPct}%`}
              </p>
              {!report.suppressed ? (
                <p className="text-[11px] text-[#57534E]">
                  {report.totalCompleted} of {report.totalEntered} actors completed all steps
                </p>
              ) : null}
            </div>
          </div>

          {report.suppressed ? (
            <div
              role="status"
              className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{report.suppressionReason}</span>
            </div>
          ) : (
            <div className="space-y-4">
              {report.steps.map((s) => (
                <div key={s.eventName} className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-[#EFE9DF] text-[#1C1917] font-mono text-[11px] font-bold inline-flex items-center justify-center">
                        {s.stepIndex + 1}
                      </span>
                      <span className="font-mono font-semibold text-[#1C1917]">{s.eventName}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono">
                      <span className="text-[#1C1917] font-bold">{s.completed} actors</span>
                      <span className="text-emerald-800">Conv: {s.stepConversionPct}%</span>
                      {s.stepIndex > 0 ? (
                        <>
                          <span className="text-[#7A1E2C]">
                            Drop-off: {s.droppedOff} ({s.dropOffPct}%)
                          </span>
                          <span className="text-[#78716C]">
                            Median: {formatDuration(s.medianSecondsFromPrev)}
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <div className="h-3 rounded-full bg-[#EFE9DF] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#7A1E2C] transition-all"
                      style={{ width: `${Math.max(s.completed > 0 ? 2 : 0, s.overallConversionPct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

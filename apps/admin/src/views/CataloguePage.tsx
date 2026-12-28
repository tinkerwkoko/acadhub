import { useEffect, useState } from 'react';
import { CheckCircle2, Flag } from 'lucide-react';
import { useAdminAuth } from '../context/AdminAuthContext';
import { adminApi } from '../lib/adminApi';

type CatalogueData = Awaited<ReturnType<typeof adminApi.getCatalogue>>;

export function CataloguePage() {
  const { can } = useAdminAuth();
  const [data, setData] = useState<CatalogueData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [verifyingOffering, setVerifyingOffering] = useState<CatalogueData['offerings'][number] | null>(null);
  const [nextStatus, setNextStatus] = useState<'official' | 'curated' | 'student_proposed'>('official');
  const [sourceName, setSourceName] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = () => {
    setLoading(true);
    setError(null);
    adminApi
      .getCatalogue()
      .then((res) => setData(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load catalogue.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyingOffering) return;
    setSubmitting(true);
    setError(null);
    try {
      await adminApi.verifyOffering(verifyingOffering.id, {
        verificationStatus: nextStatus,
        sourceName: sourceName.trim() || undefined,
        reason: reason.trim()
      });
      setToast(`Updated ${verifyingOffering.course_code} provenance to ${nextStatus} (audited).`);
      setVerifyingOffering(null);
      setReason('');
      setSourceName('');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolveSignal = async (signalId: string, status: 'resolved' | 'dismissed') => {
    try {
      await adminApi.resolveCourseSignal(signalId, {
        status,
        reason: `Marked ${status} from Catalogue Quality console`
      });
      setToast(`Course discrepancy signal marked ${status} (audited).`);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update signal.');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-3xl font-bold text-[#1C1917]">
          Academic Catalogue Quality
        </h1>
        <p className="text-sm text-[#57534E] mt-1">
          Inspect institutions, course offerings, student confirmation counts, and discrepancy
          signals. Official, curated, and student-proposed provenance stay strictly distinct.
        </p>
      </div>

      {toast ? (
        <div role="status" className="admin-card p-3.5 bg-emerald-50 border-emerald-200 text-xs text-emerald-900 font-semibold">
          {toast}
        </div>
      ) : null}
      {error ? (
        <div role="alert" className="admin-card p-3.5 bg-[#F5E6E8] border-[#7A1E2C]/30 text-xs text-[#6D1B28] font-semibold">
          {error}
        </div>
      ) : null}

      {loading && !data ? (
        <div className="admin-card h-56 animate-pulse" />
      ) : data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {data.institutions.map((inst) => (
              <div key={inst.id} className="admin-card p-4 space-y-1">
                <p className="text-xs font-mono font-bold text-[#7A1E2C]">{inst.short_name}</p>
                <p className="text-sm font-bold text-[#1C1917]">{inst.name}</p>
                <p className="text-xs text-[#57534E]">
                  {inst.department_count} depts · {inst.programme_count} programmes
                </p>
              </div>
            ))}
          </div>

          <section className="admin-card p-5 space-y-3 overflow-x-auto">
            <h2 className="text-sm font-bold text-[#1C1917] inline-flex items-center gap-2">
              <Flag className="w-4 h-4 text-[#7A1E2C]" />
              <span>Course Discrepancy Signals ({data.signals.length})</span>
            </h2>
            {data.signals.length === 0 ? (
              <p className="text-xs text-[#78716C] py-4">No discrepancy signals reported.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E4DDD2] text-[#78716C]">
                    <th className="py-2 pr-3 font-semibold">Course</th>
                    <th className="py-2 pr-3 font-semibold">Type</th>
                    <th className="py-2 pr-3 font-semibold">Status</th>
                    <th className="py-2 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE9DF]">
                  {data.signals.map((sig) => (
                    <tr key={sig.id}>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-[#1C1917]">
                        {sig.course_code ?? 'N/A'} · {sig.academic_session}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">{sig.signal_type}</td>
                      <td className="py-2.5 pr-3 font-mono">{sig.status}</td>
                      <td className="py-2.5 text-right space-x-2">
                        {sig.status === 'open' && (can('catalogue.propose_review') || can('catalogue.verify')) ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleResolveSignal(sig.id, 'resolved')}
                              className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 text-[11px] font-semibold cursor-pointer"
                            >
                              Resolve
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleResolveSignal(sig.id, 'dismissed')}
                              className="px-2.5 py-1 rounded-full bg-[#EFE9DF] text-[#57534E] text-[11px] font-semibold cursor-pointer"
                            >
                              Dismiss
                            </button>
                          </>
                        ) : (
                          <span className="text-[#78716C]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="admin-card p-5 space-y-3 overflow-x-auto">
            <h2 className="text-sm font-bold text-[#1C1917] inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#7A1E2C]" />
              <span>Course Offerings &amp; Provenance ({data.offerings.length})</span>
            </h2>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E4DDD2] text-[#78716C]">
                  <th className="py-2 pr-3 font-semibold">Code</th>
                  <th className="py-2 pr-3 font-semibold">Title</th>
                  <th className="py-2 pr-3 font-semibold">Track</th>
                  <th className="py-2 pr-3 font-semibold">Provenance</th>
                  <th className="py-2 pr-3 font-semibold text-right">Confirmations</th>
                  <th className="py-2 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE9DF]">
                {data.offerings.map((off) => (
                  <tr key={off.id}>
                    <td className="py-2 pr-3 font-mono font-bold text-[#1C1917]">{off.course_code}</td>
                    <td className="py-2 pr-3">{off.title}</td>
                    <td className="py-2 pr-3 text-[#57534E] font-mono text-[11px]">
                      {off.academic_level} · {off.semester} · {off.programme_type}
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          off.verification_status === 'official'
                            ? 'bg-emerald-50 text-emerald-800'
                            : off.verification_status === 'student_proposed'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-[#EFE9DF] text-[#1C1917]'
                        }`}
                      >
                        {off.verification_status}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-right font-mono">{off.confirmation_count}</td>
                    <td className="py-2 text-right">
                      {can('catalogue.verify') ? (
                        <button
                          type="button"
                          onClick={() => {
                            setVerifyingOffering(off);
                            setNextStatus(off.verification_status === 'student_proposed' ? 'official' : off.verification_status);
                            setSourceName(off.source_name ?? '');
                            setReason('');
                          }}
                          className="px-3 py-1 rounded-full bg-[#EFE9DF] hover:bg-[#7A1E2C] hover:text-white text-[11px] font-semibold cursor-pointer transition-colors"
                        >
                          Verify
                        </button>
                      ) : (
                        <span className="text-[#78716C]">Read-only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      ) : null}

      {verifyingOffering ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleVerify(e)} className="admin-card max-w-md w-full p-6 space-y-4">
            <h3 className="font-serif text-lg font-bold text-[#1C1917]">
              Verify {verifyingOffering.course_code}
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Provenance Status</label>
                <select
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as 'official' | 'curated' | 'student_proposed')}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-xs font-semibold"
                >
                  <option value="official">official</option>
                  <option value="curated">curated</option>
                  <option value="student_proposed">student_proposed</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Authoritative Source Name</label>
                <input
                  type="text"
                  value={sourceName}
                  onChange={(e) => setSourceName(e.target.value)}
                  placeholder="e.g. LASU CS Handbook 2025/2026"
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Audit Reason (min 5 chars)</label>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Confirmed against department course list"
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVerifyingOffering(null)}
                className="px-4 py-1.5 rounded-full bg-[#EFE9DF] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 rounded-full bg-[#7A1E2C] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Saving...' : 'Confirm & Audit'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}

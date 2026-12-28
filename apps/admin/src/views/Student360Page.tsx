import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { adminApi } from '../lib/adminApi';
import { useAdminAuth } from '../context/AdminAuthContext';

export function Student360Page() {
  const { userId } = useParams<{ userId: string }>();
  const { can } = useAdminAuth();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    try {
      setData(await adminApi.getStudent360(userId));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load student profile.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleToggleTestFlag = async () => {
    if (!userId || !data) return;
    const profile = (data.profile ?? {}) as Record<string, unknown>;
    const next = !profile.is_test_account;
    try {
      await adminApi.setUserTestFlag(userId, next, 'Admin Student 360 classification update');
      setMessage(`Account test flag updated to ${next ? 'test' : 'real student'}.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update test flag.');
    }
  };

  if (loading) return <p className="text-sm text-[#57534E]">Loading Student 360 profile...</p>;
  if (error || !data) return <div className="admin-card p-6 text-sm text-[#7A1E2C]">{error ?? 'Not found.'}</div>;

  const profile = (data.profile ?? {}) as Record<string, unknown>;
  const courses = (data.courses ?? []) as Array<Record<string, unknown>>;
  const pods = (data.pods ?? []) as Array<Record<string, unknown>>;
  const study = (data.studySummary ?? {}) as Record<string, unknown>;
  const matching = (data.matchingSummary ?? {}) as Record<string, unknown>;
  const contributions = (data.contributions ?? []) as Array<Record<string, unknown>>;
  const payments = (data.payments ?? []) as Array<Record<string, unknown>>;
  const tickets = (data.supportTickets ?? []) as Array<Record<string, unknown>>;
  const timeline = (data.activityTimeline ?? []) as Array<Record<string, unknown>>;

  return (
    <div className="space-y-6">
      <Link to="/users" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7A1E2C] hover:underline">
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Users Directory
      </Link>

      <div className="admin-card p-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#1C1917]">{String(profile.full_name ?? 'Student')}</h1>
          <p className="text-sm text-[#57534E]">{String(profile.email ?? '—')} · {String(profile.institution_short_name ?? '—')} · {String(profile.programme_name ?? '—')}</p>
          <p className="text-xs text-[#78716C] mt-1">
            Level: {String(profile.academic_level ?? '—')} · Semester: {String(profile.active_semester ?? '—')} · Status: <strong>{String(profile.account_status)}</strong>
          </p>
        </div>
        {can('accounts.manage') ? (
          <button
            type="button"
            onClick={() => void handleToggleTestFlag()}
            className="px-3 py-2 rounded-xl bg-[#EFE9DF] hover:bg-[#E4DDD2] text-xs font-semibold text-[#1C1917] cursor-pointer"
          >
            {profile.is_test_account ? 'Unmark as Test Account' : 'Mark as Test Account'}
          </button>
        ) : null}
      </div>

      {message ? <div className="admin-card p-3 text-xs text-emerald-800 bg-emerald-50">{message}</div> : null}

      <div className="flex items-center gap-2 text-xs text-[#57534E] bg-[#F5F1EA] border border-[#E4DDD2] rounded-xl px-4 py-2.5">
        <ShieldCheck className="w-4 h-4 text-[#7A1E2C] shrink-0" />
        <span>{String(data.privacyNotice ?? '')}</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="admin-card p-4">
          <p className="text-xs font-semibold text-[#78716C] uppercase">Study Activity</p>
          <p className="text-2xl font-bold text-[#1C1917] mt-1">{Number(study.session_count ?? 0)} sessions</p>
          <p className="text-xs text-[#57534E]">{Math.round(Number(study.total_seconds ?? 0) / 3600 * 10) / 10} total hours</p>
        </div>
        <div className="admin-card p-4">
          <p className="text-xs font-semibold text-[#78716C] uppercase">Partner Matching</p>
          <p className="text-2xl font-bold text-[#1C1917] mt-1">{Number(matching.accepted_partnerships ?? 0)} matches</p>
          <p className="text-xs text-[#57534E]">{Number(matching.sent_requests ?? 0)} sent · {Number(matching.received_requests ?? 0)} received</p>
        </div>
        <div className="admin-card p-4">
          <p className="text-xs font-semibold text-[#78716C] uppercase">Contributions &amp; Support</p>
          <p className="text-2xl font-bold text-[#1C1917] mt-1">{contributions.length} / {tickets.length}</p>
          <p className="text-xs text-[#57534E]">{payments.length} payment records</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="admin-card p-5 space-y-3">
          <h2 className="font-serif text-lg font-bold text-[#1C1917]">Enrolled Courses ({courses.length})</h2>
          {courses.length === 0 ? <p className="text-xs text-[#78716C]">No enrolled courses.</p> : (
            <ul className="divide-y divide-[#E4DDD2] text-xs">
              {courses.map((c) => (
                <li key={String(c.id)} className="py-2 flex justify-between">
                  <span className="font-semibold text-[#1C1917]">{String(c.code)} — {String(c.title)}</span>
                  <span className="text-[#78716C]">{String(c.semester)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="admin-card p-5 space-y-3">
          <h2 className="font-serif text-lg font-bold text-[#1C1917]">Course Pods ({pods.length})</h2>
          {pods.length === 0 ? <p className="text-xs text-[#78716C]">Not a member of any pod.</p> : (
            <ul className="divide-y divide-[#E4DDD2] text-xs">
              {pods.map((p) => (
                <li key={String(p.id)} className="py-2 flex justify-between">
                  <span className="font-semibold text-[#1C1917]">{String(p.name)}</span>
                  <span className="text-[#78716C]">{String(p.member_role)} · {String(p.status)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="admin-card p-5 space-y-3">
        <h2 className="font-serif text-lg font-bold text-[#1C1917]">Recent Activity Timeline</h2>
        {timeline.length === 0 ? <p className="text-xs text-[#78716C]">No recorded analytics events yet.</p> : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
            {timeline.map((ev, i) => (
              <div key={`${String(ev.created_at)}-${i}`} className="flex justify-between bg-[#FAF7F2] px-3 py-2 rounded-lg">
                <span className="font-mono text-[#1C1917]">{String(ev.event_name)}</span>
                <span className="text-[#78716C]">{new Date(String(ev.created_at)).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

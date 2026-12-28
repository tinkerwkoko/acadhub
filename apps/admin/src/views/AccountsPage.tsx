import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { useAdminAuth } from '../context/AdminAuthContext';
import { adminApi } from '../lib/adminApi';

type AccountRow = Awaited<ReturnType<typeof adminApi.searchAccounts>>['items'][number];

export function AccountsPage() {
  const { can } = useAdminAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [items, setItems] = useState<AccountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [actionTarget, setActionTarget] = useState<{
    account: AccountRow;
    nextStatus: 'active' | 'suspended';
  } | null>(null);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = () => {
    setLoading(true);
    setError(null);
    adminApi
      .searchAccounts({
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        limit: 40
      })
      .then((res) => setItems(res.items))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load accounts.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [statusFilter]);

  const handleConfirmStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionTarget) return;
    setSubmitting(true);
    setError(null);
    try {
      await adminApi.setAccountStatus(actionTarget.account.id, {
        status: actionTarget.nextStatus,
        reason: reason.trim()
      });
      setToast(
        `Updated ${actionTarget.account.fullName} to ${actionTarget.nextStatus} (audited).`
      );
      setActionTarget(null);
      setReason('');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold text-[#1C1917]">
          Account Lifecycle Management
        </h1>
        <p className="text-sm text-[#57534E] mt-1">
          Requires <code>accounts.read</code> (strictly separated from aggregate analytics).
          Suspensions and reinstatements require confirmation, a reason, and immutable audit logging.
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

      <form
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
        className="admin-card p-4 flex flex-wrap items-center gap-3"
      >
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#78716C]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student name or email..."
            className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-xs font-semibold"
        >
          <option value="">All Statuses</option>
          <option value="active">active</option>
          <option value="suspended">suspended</option>
          <option value="pending_deletion">pending_deletion</option>
        </select>
        <button
          type="submit"
          className="px-4 py-2 rounded-full bg-[#7A1E2C] text-white text-xs font-semibold cursor-pointer"
        >
          Search
        </button>
      </form>

      <div className="admin-card p-5 overflow-x-auto">
        {loading && items.length === 0 ? (
          <div className="h-40 animate-pulse" />
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E4DDD2] text-[#78716C]">
                <th className="py-2 pr-3 font-semibold">Student</th>
                <th className="py-2 pr-3 font-semibold">Onboarding</th>
                <th className="py-2 pr-3 font-semibold">Courses</th>
                <th className="py-2 pr-3 font-semibold">Status</th>
                <th className="py-2 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE9DF]">
              {items.map((acc) => (
                <tr key={acc.id}>
                  <td className="py-2.5 pr-3">
                    <p className="font-semibold text-[#1C1917]">
                      {acc.fullName}{' '}
                      {acc.isTestAccount ? (
                        <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px] font-mono">
                          fixture
                        </span>
                      ) : null}
                    </p>
                    <p className="font-mono text-[11px] text-[#78716C]">{acc.email ?? acc.id}</p>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[11px]">
                    {acc.onboardingCompletedSteps}/{acc.onboardingTotalSteps} · {acc.courseSelectionStatus}
                  </td>
                  <td className="py-2.5 pr-3 font-mono">{acc.enrolledCourseCount}</td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        acc.accountStatus === 'active'
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'bg-[#F5E6E8] text-[#7A1E2C]'
                      }`}
                    >
                      {acc.accountStatus}
                    </span>
                  </td>
                  <td className="py-2.5 text-right">
                    {can('accounts.manage') && acc.role !== 'owner' ? (
                      acc.accountStatus === 'suspended' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setActionTarget({ account: acc, nextStatus: 'active' });
                            setReason('');
                          }}
                          className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-[11px] font-semibold cursor-pointer"
                        >
                          Reinstate
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setActionTarget({ account: acc, nextStatus: 'suspended' });
                            setReason('');
                          }}
                          className="px-3 py-1 rounded-full bg-[#F5E6E8] text-[#7A1E2C] text-[11px] font-semibold cursor-pointer"
                        >
                          Suspend
                        </button>
                      )
                    ) : (
                      <span className="text-[#78716C]">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {actionTarget ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleConfirmStatus(e)} className="admin-card max-w-md w-full p-6 space-y-4">
            <h3 className="font-serif text-lg font-bold text-[#1C1917]">
              {actionTarget.nextStatus === 'suspended' ? 'Suspend' : 'Reinstate'}{' '}
              {actionTarget.account.fullName}?
            </h3>
            <input
              type="text"
              required
              minLength={5}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Mandatory audit reason (min 5 chars)"
              className="w-full px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActionTarget(null)}
                className="px-4 py-1.5 rounded-full bg-[#EFE9DF] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 rounded-full bg-[#7A1E2C] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Updating...' : 'Confirm & Audit'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}

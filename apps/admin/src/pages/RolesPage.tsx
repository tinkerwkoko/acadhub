import { useEffect, useState } from 'react';
import {
  ADMIN_PERMISSIONS,
  ADMIN_PERMISSION_METADATA,
  ADMIN_ROLE_KEYS,
  DEFAULT_ROLE_PERMISSIONS,
  type AdminPermission,
  type AdminRoleKey
} from '@acadhub/shared';
import { ShieldPlus, Trash2 } from 'lucide-react';
import { adminApi, type AdminRoleAssignmentEntry } from '../lib/adminApi';

export function RolesPage() {
  const [items, setItems] = useState<AdminRoleAssignmentEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [roleKey, setRoleKey] = useState<AdminRoleKey>('moderator');
  const [selectedPerms, setSelectedPerms] = useState<AdminPermission[]>([
    ...DEFAULT_ROLE_PERMISSIONS.moderator
  ]);
  const [reason, setReason] = useState('');
  const [reauthConfirmed, setReauthConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [revokeTarget, setRevokeTarget] = useState<AdminRoleAssignmentEntry | null>(null);
  const [revokeReason, setRevokeReason] = useState('');

  const loadRoles = () => {
    setLoading(true);
    setError(null);
    adminApi
      .listRoles()
      .then((res) => setItems(res.items))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load roles.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadRoles();
  }, []);

  const handleRoleKeyChange = (nextRole: AdminRoleKey) => {
    setRoleKey(nextRole);
    setSelectedPerms([...DEFAULT_ROLE_PERMISSIONS[nextRole]]);
  };

  const togglePerm = (perm: AdminPermission) => {
    setSelectedPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reauthConfirmed) {
      setError('Please confirm this privileged role grant before submitting.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await adminApi.grantRole({
        email: email.trim(),
        roleKey,
        permissions: selectedPerms,
        reason: reason.trim()
      });
      setToast(`Granted ${roleKey} access to ${email.trim()} (audited).`);
      setEmail('');
      setReason('');
      setReauthConfirmed(false);
      loadRoles();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to grant role.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revokeTarget) return;
    setSubmitting(true);
    setError(null);
    try {
      await adminApi.revokeRole(revokeTarget.id, revokeReason.trim());
      setToast(`Revoked ${revokeTarget.roleKey} access from ${revokeTarget.fullName} (audited).`);
      setRevokeTarget(null);
      setRevokeReason('');
      loadRoles();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to revoke role.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-3xl font-bold text-[#1C1917]">
          Administrative Roles &amp; Permissions
        </h1>
        <p className="text-sm text-[#57534E] mt-1">
          Assign or revoke least-privilege administrative permissions. Every change requires
          explicit confirmation, a written reason, and is recorded immutably in Audit Logs.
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

      {/* Grant Role Form */}
      <form onSubmit={(e) => void handleGrant(e)} className="admin-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldPlus className="w-4 h-4 text-[#7A1E2C]" />
          <h2 className="text-sm font-bold text-[#1C1917]">Grant or Update Administrative Access</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="grant-email" className="block text-xs font-semibold text-[#1C1917] mb-1">
              Target User Email
            </label>
            <input
              id="grant-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="moderator@acadhub.study"
              className="w-full px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-xs text-[#1C1917]"
            />
          </div>

          <div>
            <label htmlFor="grant-role" className="block text-xs font-semibold text-[#1C1917] mb-1">
              Role Template
            </label>
            <select
              id="grant-role"
              value={roleKey}
              onChange={(e) => handleRoleKeyChange(e.target.value as AdminRoleKey)}
              className="w-full px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-xs font-semibold text-[#1C1917]"
            >
              {ADMIN_ROLE_KEYS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="grant-reason" className="block text-xs font-semibold text-[#1C1917] mb-1">
              Audit Reason (min 5 chars)
            </label>
            <input
              id="grant-reason"
              type="text"
              required
              minLength={5}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Onboarding CSC department moderator"
              className="w-full px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-xs text-[#1C1917]"
            />
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#57534E]">Granular Permissions:</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {ADMIN_PERMISSIONS.map((perm) => (
              <label
                key={perm}
                className="flex items-start gap-2 p-2 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-xs cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={selectedPerms.includes(perm)}
                  onChange={() => togglePerm(perm)}
                  className="mt-0.5 accent-[#7A1E2C]"
                />
                <span className="min-w-0">
                  <span className="block font-semibold text-[#1C1917]">
                    {ADMIN_PERMISSION_METADATA[perm].label}
                  </span>
                  <span className="block font-mono text-[10px] text-[#78716C]">{perm}</span>
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFE9DF]">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#6D1B28] cursor-pointer">
            <input
              type="checkbox"
              checked={reauthConfirmed}
              onChange={(e) => setReauthConfirmed(e.target.checked)}
              className="accent-[#7A1E2C]"
            />
            <span>I confirm this high-risk administrative role grant will be audited.</span>
          </label>
          <button
            type="submit"
            disabled={submitting || !reauthConfirmed}
            className="px-5 py-2 rounded-full bg-[#7A1E2C] hover:bg-[#631723] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {submitting ? 'Saving...' : 'Grant Role'}
          </button>
        </div>
      </form>

      {/* Active & Historical Assignments */}
      <section className="admin-card p-5 space-y-3 overflow-x-auto">
        <h2 className="text-sm font-bold text-[#1C1917]">Role Assignments</h2>
        {loading ? (
          <div className="h-32 animate-pulse" />
        ) : items.length === 0 ? (
          <p className="text-xs text-[#78716C] py-6 text-center">
            No explicit role assignments recorded yet (platform owner holds implicit super_admin).
          </p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E4DDD2] text-[#78716C]">
                <th className="py-2 pr-3 font-semibold">User</th>
                <th className="py-2 pr-3 font-semibold">Role</th>
                <th className="py-2 pr-3 font-semibold">Permissions</th>
                <th className="py-2 pr-3 font-semibold">Status</th>
                <th className="py-2 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE9DF]">
              {items.map((row) => (
                <tr key={row.id}>
                  <td className="py-2.5 pr-3">
                    <p className="font-semibold text-[#1C1917]">{row.fullName}</p>
                    <p className="font-mono text-[11px] text-[#78716C]">{row.email ?? row.userId}</p>
                  </td>
                  <td className="py-2.5 pr-3 font-mono font-bold text-[#7A1E2C]">{row.roleKey}</td>
                  <td className="py-2.5 pr-3 font-mono text-[10px] text-[#57534E] max-w-xs">
                    {row.permissions.join(', ')}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        row.isActive
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'bg-[#EFE9DF] text-[#78716C]'
                      }`}
                    >
                      {row.isActive ? 'Active' : 'Revoked'}
                    </span>
                  </td>
                  <td className="py-2.5 text-right">
                    {row.isActive ? (
                      <button
                        type="button"
                        onClick={() => {
                          setRevokeTarget(row);
                          setRevokeReason('');
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#F5E6E8] hover:bg-[#7A1E2C] text-[#6D1B28] hover:text-white text-[11px] font-semibold cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Revoke</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-[#78716C]">{row.revokeReason ?? '—'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {revokeTarget ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleRevoke(e)} className="admin-card max-w-md w-full p-6 space-y-4">
            <h3 className="font-serif text-lg font-bold text-[#1C1917]">
              Revoke {revokeTarget.roleKey} from {revokeTarget.fullName}?
            </h3>
            <p className="text-xs text-[#57534E]">
              Access will be revoked immediately on their next API request and recorded in the
              immutable audit log.
            </p>
            <div>
              <label htmlFor="revoke-reason" className="block text-xs font-semibold text-[#1C1917] mb-1">
                Mandatory Audit Reason (min 5 chars)
              </label>
              <input
                id="revoke-reason"
                type="text"
                required
                minLength={5}
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder="e.g. Role rotation completed"
                className="w-full px-3 py-2 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-xs text-[#1C1917]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                className="px-4 py-1.5 rounded-full bg-[#EFE9DF] text-xs font-semibold text-[#1C1917] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 rounded-full bg-[#7A1E2C] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Revoking...' : 'Confirm Revocation'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}

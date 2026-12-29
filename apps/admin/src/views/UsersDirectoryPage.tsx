import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Search, Users } from 'lucide-react';
import { adminApi } from '../lib/adminApi';

export function UsersDirectoryPage() {
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [isTest, setIsTest] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listUsers({
        search: search || undefined,
        status: status || undefined,
        isTest: isTest || undefined,
        limit: 50
      });
      setUsers(res.users);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load users directory.');
    } finally {
      setLoading(false);
    }
  }, [search, status, isTest]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#1C1917] flex items-center gap-2">
            <Users className="w-6 h-6 text-[#7A1E2C]" />
            Users Directory
          </h1>
          <p className="text-sm text-[#57534E]">
            Search students, filter by status or test classification, and open the Student 360 profile.
          </p>
        </div>
      </div>

      <div className="admin-card p-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or email..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#E4DDD2] rounded-xl bg-white"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-2 text-sm border border-[#E4DDD2] rounded-xl bg-white"
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="pending_deletion">Pending deletion</option>
        </select>
        <select
          value={isTest}
          onChange={(e) => setIsTest(e.target.value)}
          className="px-3 py-2 text-sm border border-[#E4DDD2] rounded-xl bg-white"
        >
          <option value="">All accounts</option>
          <option value="false">Real students only</option>
          <option value="true">Test / fixture accounts</option>
        </select>
      </div>

      {error ? <div className="admin-card p-4 text-sm text-[#7A1E2C] bg-[#FDF2F4]">{error}</div> : null}

      <div className="admin-card overflow-x-auto">
        {loading ? (
          <p className="p-6 text-sm text-[#57534E]">Loading students...</p>
        ) : users.length === 0 ? (
          <p className="p-6 text-sm text-[#57534E]">No matching accounts found.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5F1EA] text-[#57534E] uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Academic Track</th>
                <th className="px-4 py-3">Courses / Pods / Sessions</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4DDD2]">
              {users.map((u) => (
                <tr key={String(u.id)} className="hover:bg-[#FAF7F2]">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#1C1917]">{String(u.full_name ?? '—')}</div>
                    <div className="text-[#78716C]">{String(u.email ?? '—')}</div>
                    {u.is_test_account ? (
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
                        Fixture / Test
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-[#57534E]">
                    <div>{String(u.institution_short_name ?? '—')} · {String(u.academic_level ?? '—')}</div>
                    <div>{String(u.programme_name ?? '—')}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[#1C1917]">
                    {Number(u.enrolled_courses ?? 0)} / {Number(u.active_pods ?? 0)} / {Number(u.study_sessions ?? 0)}
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full bg-[#EFE9DF] text-[#1C1917] font-semibold">
                      {String(u.account_status ?? 'active')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      to={`/users/${String(u.id)}`}
                      className="text-[#7A1E2C] font-semibold hover:underline"
                    >
                      Open 360 →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { LifeBuoy } from 'lucide-react';
import { adminApi } from '../lib/adminApi';

export function SupportPage() {
  const [tab, setTab] = useState<'tickets' | 'announcements' | 'notifications'>('tickets');
  const [tickets, setTickets] = useState<Array<Record<string, unknown>>>([]);
  const [announcements, setAnnouncements] = useState<Array<Record<string, unknown>>>([]);
  const [notifs, setNotifs] = useState<{ templates: Array<Record<string, unknown>>; logs: Array<Record<string, unknown>> }>({ templates: [], logs: [] });
  const [loading, setLoading] = useState(true);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [tRes, aRes, nRes] = await Promise.all([
        adminApi.listSupportTickets().catch(() => ({ tickets: [] })),
        adminApi.listAnnouncements().catch(() => ({ announcements: [] })),
        adminApi.listNotifications().catch(() => ({ templates: [], logs: [] }))
      ]);
      setTickets(tRes.tickets);
      setAnnouncements(aRes.announcements);
      setNotifs(nRes);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject || !body) return;
    await adminApi.createAnnouncement({ title: subject, body, targetScope: 'platform', severity: 'info', status: 'draft' });
    setSubject('');
    setBody('');
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-[#1C1917] flex items-center gap-2">
          <LifeBuoy className="w-6 h-6 text-[#7A1E2C]" />
          Support, Announcements &amp; Notifications
        </h1>
      </div>

      <div className="flex gap-2">
        {(['tickets', 'announcements', 'notifications'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-full text-xs font-semibold capitalize cursor-pointer ${
              tab === t ? 'bg-[#7A1E2C] text-white' : 'bg-[#EFE9DF] text-[#57534E]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {loading ? <p className="text-sm text-[#57534E]">Loading...</p> : tab === 'tickets' ? (
        <div className="admin-card p-5">
          <h2 className="font-serif text-lg font-bold mb-3">Support Tickets ({tickets.length})</h2>
          {tickets.length === 0 ? <p className="text-xs text-[#78716C]">No support tickets open.</p> : (
            <ul className="divide-y divide-[#E4DDD2] text-xs">
              {tickets.map((t) => (
                <li key={String(t.id)} className="py-2 flex justify-between">
                  <span><strong>{String(t.ticket_number)}</strong> — {String(t.subject)}</span>
                  <span className="text-[#78716C]">{String(t.priority)} · {String(t.status)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : tab === 'announcements' ? (
        <div className="space-y-4">
          <form onSubmit={handleCreateAnnouncement} className="admin-card p-5 space-y-3">
            <h2 className="font-serif text-lg font-bold">Draft Announcement</h2>
            <input required value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Title" className="w-full px-3 py-2 text-xs border border-[#E4DDD2] rounded-xl" />
            <textarea required value={body} onChange={(e) => setBody(e.target.value)} placeholder="Announcement message..." className="w-full px-3 py-2 text-xs border border-[#E4DDD2] rounded-xl" rows={3} />
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#7A1E2C] text-white text-xs font-semibold cursor-pointer">Save Draft</button>
          </form>
          <div className="admin-card p-5">
            {announcements.length === 0 ? <p className="text-xs text-[#78716C]">No announcements yet.</p> : (
              <ul className="divide-y divide-[#E4DDD2] text-xs">
                {announcements.map((a) => (
                  <li key={String(a.id)} className="py-2 flex justify-between">
                    <span className="font-semibold">{String(a.title)}</span>
                    <span className="text-[#78716C]">{String(a.target_scope)} · {String(a.status)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <div className="admin-card p-5 space-y-4">
          <h2 className="font-serif text-lg font-bold">Templates ({notifs.templates.length}) &amp; Delivery Logs ({notifs.logs.length})</h2>
          <ul className="divide-y divide-[#E4DDD2] text-xs">
            {notifs.templates.map((t) => (
              <li key={String(t.id)} className="py-2 flex justify-between">
                <span className="font-mono font-semibold">{String(t.template_key)}</span>
                <span className="text-[#78716C]">{String(t.channel)} · {t.is_active ? 'Active' : 'Disabled'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { LifeBuoy, Plus } from 'lucide-react';
import { adminApi } from '../lib/adminApi';
import { useAdminAuth } from '../context/AdminAuthContext';

function contactReplyHref(ticket: Record<string, unknown>): string {
  const subject = encodeURIComponent(`Re: your message to AcadHub (${String(ticket.ticket_number)})`);
  return `mailto:${encodeURIComponent(String(ticket.contact_email))}?subject=${subject}`;
}

export function SupportPage() {
  const { can } = useAdminAuth();
  const [tab, setTab] = useState<'tickets' | 'announcements' | 'notifications'>('tickets');
  const [tickets, setTickets] = useState<Array<Record<string, unknown>>>([]);
  const [announcements, setAnnouncements] = useState<Array<Record<string, unknown>>>([]);
  const [notifs, setNotifs] = useState<{ templates: Array<Record<string, unknown>>; logs: Array<Record<string, unknown>> }>({ templates: [], logs: [] });
  const [loading, setLoading] = useState(true);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState('account');
  const [priority, setPriority] = useState('normal');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<{ ticket: Record<string, unknown>; messages: Array<Record<string, unknown>> } | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [replyInternal, setReplyInternal] = useState(false);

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

  const openTicket = async (ticketId: string) => {
    const detail = await adminApi.getTicketDetail(ticketId);
    setSelectedTicket(detail);
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyBody.trim()) return;
    const tid = String(selectedTicket.ticket.id);
    await adminApi.addTicketMessage(tid, replyBody.trim(), replyInternal || Boolean(selectedTicket.ticket.contact_email));
    setReplyBody('');
    setReplyInternal(false);
    await openTicket(tid);
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject || !body) return;
    await adminApi.createSupportTicket({ category, subject, priority, body });
    setSubject('');
    setBody('');
    setFeedback('Support ticket created.');
    await load();
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject || !body) return;
    await adminApi.createAnnouncement({ title: subject, body, targetScope: 'platform', severity: 'info', status: 'draft' });
    setSubject('');
    setBody('');
    setFeedback('Announcement draft saved.');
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

      {feedback ? <div className="admin-card p-3 text-xs text-emerald-800 bg-emerald-50">{feedback}</div> : null}

      <div className="flex gap-2">
        {(['tickets', 'announcements', 'notifications'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setTab(t);
              setFeedback(null);
            }}
            className={`px-4 py-2 rounded-full text-xs font-semibold capitalize cursor-pointer ${
              tab === t ? 'bg-[#7A1E2C] text-white' : 'bg-[#EFE9DF] text-[#57534E]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {loading ? <p className="text-sm text-[#57534E]">Loading...</p> : tab === 'tickets' ? (
        <div className="space-y-4">
          {can('support.manage') ? (
            <form onSubmit={handleCreateTicket} className="admin-card p-5 space-y-3">
              <h2 className="font-serif text-lg font-bold">Open Support Ticket</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="px-3 py-2 text-xs border border-[#E4DDD2] rounded-xl bg-white">
                  <option value="account">Account</option>
                  <option value="catalogue">Catalogue</option>
                  <option value="materials">Materials</option>
                  <option value="pods">Course Pods</option>
                  <option value="matching">Matching</option>
                  <option value="billing">Billing</option>
                  <option value="bug">Bug</option>
                  <option value="privacy">Privacy</option>
                </select>
                <select value={priority} onChange={(e) => setPriority(e.target.value)} className="px-3 py-2 text-xs border border-[#E4DDD2] rounded-xl bg-white">
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
                <input required value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" className="px-3 py-2 text-xs border border-[#E4DDD2] rounded-xl" />
              </div>
              <textarea required value={body} onChange={(e) => setBody(e.target.value)} placeholder="Ticket details..." rows={2} className="w-full px-3 py-2 text-xs border border-[#E4DDD2] rounded-xl" />
              <button type="submit" className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-[#7A1E2C] text-white text-xs font-semibold cursor-pointer">
                <Plus className="w-3.5 h-3.5" /> Create Ticket
              </button>
            </form>
          ) : null}

          <div className="admin-card p-5">
            <h2 className="font-serif text-lg font-bold mb-3">Support Tickets ({tickets.length})</h2>
            {tickets.length === 0 ? <p className="text-xs text-[#78716C]">No support tickets open.</p> : (
              <ul className="divide-y divide-[#E4DDD2] text-xs">
                {tickets.map((t) => (
                  <li key={String(t.id)} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <button type="button" onClick={() => void openTicket(String(t.id))} className="text-left hover:underline cursor-pointer">
                      <strong>{String(t.ticket_number)}</strong> — {String(t.subject)}
                    </button>
                    <span className="text-[#78716C]">{String(t.priority)} · {String(t.status)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {selectedTicket ? (
            <div className="admin-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-serif text-base font-bold">
                  {String(selectedTicket.ticket.ticket_number)}: {String(selectedTicket.ticket.subject)}
                </h3>
                <div className="space-x-2 text-xs">
                  {(['in_progress', 'resolved', 'closed'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => void adminApi.updateTicketStatus(String(selectedTicket.ticket.id), st).then(() => { void openTicket(String(selectedTicket.ticket.id)); void load(); })}
                      className="text-[#7A1E2C] font-semibold cursor-pointer"
                    >
                      Mark {st}
                    </button>
                  ))}
                  <button type="button" onClick={() => setSelectedTicket(null)} className="text-[#57534E] font-semibold cursor-pointer">Close</button>
                </div>
              </div>
              {selectedTicket.ticket.contact_email ? (
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#FAF7F2] text-xs">
                  <span className="break-all">
                    From {String(selectedTicket.ticket.contact_name)} ({String(selectedTicket.ticket.contact_email)}). Address not verified.
                  </span>
                  <a
                    href={contactReplyHref(selectedTicket.ticket)}
                    className="px-4 py-1.5 rounded-xl bg-[#7A1E2C] text-white font-semibold"
                  >
                    Reply by email
                  </a>
                </div>
              ) : null}
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {selectedTicket.messages.map((m) => (
                  <div key={String(m.id)} className={`p-3 rounded-xl text-xs ${m.is_internal ? 'bg-amber-50 border border-amber-200' : 'bg-[#FAF7F2]'}`}>
                    <p className="font-semibold text-[10px] uppercase text-[#78716C]">
                      {String(m.author_role)} {m.is_internal ? '· Internal Note' : ''} · {new Date(String(m.created_at)).toLocaleString()}
                    </p>
                    <p className="mt-1 text-[#1C1917] whitespace-pre-wrap break-words">{String(m.body)}</p>
                  </div>
                ))}
              </div>
              {can('support.manage') ? (
                <form onSubmit={handleSendReply} className="space-y-2 pt-2 border-t border-[#E4DDD2]">
                  <textarea value={replyBody} onChange={(e) => setReplyBody(e.target.value)} rows={2} placeholder={selectedTicket.ticket.contact_email ? 'Write an internal note...' : 'Write a reply or internal note...'} className="w-full px-3 py-2 text-xs border border-[#E4DDD2] rounded-xl" />
                  <div className="flex items-center justify-between">
                    {selectedTicket.ticket.contact_email ? (
                      <span className="text-xs text-[#57534E]">Notes stay internal. Use Reply by email to answer.</span>
                    ) : (
                      <label className="inline-flex items-center gap-1.5 text-xs text-[#57534E]">
                        <input type="checkbox" checked={replyInternal} onChange={(e) => setReplyInternal(e.target.checked)} className="accent-[#7A1E2C]" />
                        Internal note (hidden from student)
                      </label>
                    )}
                    <button type="submit" className="px-4 py-1.5 rounded-xl bg-[#7A1E2C] text-white text-xs font-semibold cursor-pointer">{selectedTicket.ticket.contact_email ? 'Save note' : 'Send'}</button>
                  </div>
                </form>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : tab === 'announcements' ? (
        <div className="space-y-4">
          {can('announcements.manage') ? (
            <form onSubmit={handleCreateAnnouncement} className="admin-card p-5 space-y-3">
              <h2 className="font-serif text-lg font-bold">Draft Announcement</h2>
              <input required value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Title" className="w-full px-3 py-2 text-xs border border-[#E4DDD2] rounded-xl" />
              <textarea required value={body} onChange={(e) => setBody(e.target.value)} placeholder="Announcement message..." className="w-full px-3 py-2 text-xs border border-[#E4DDD2] rounded-xl" rows={3} />
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#7A1E2C] text-white text-xs font-semibold cursor-pointer">Save Draft</button>
            </form>
          ) : null}
          <div className="admin-card p-5">
            {announcements.length === 0 ? <p className="text-xs text-[#78716C]">No announcements yet.</p> : (
              <ul className="divide-y divide-[#E4DDD2] text-xs">
                {announcements.map((a) => (
                  <li key={String(a.id)} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{String(a.title)} <span className="font-normal text-[#78716C]">· {String(a.target_scope)} · {String(a.status)}</span></span>
                    {can('announcements.manage') ? (
                      <div className="space-x-2">
                        {a.status !== 'published' ? (
                          <button type="button" onClick={() => void adminApi.updateAnnouncementStatus(String(a.id), 'published').then(load)} className="text-emerald-700 font-semibold cursor-pointer">Publish</button>
                        ) : (
                          <button type="button" onClick={() => void adminApi.updateAnnouncementStatus(String(a.id), 'archived').then(load)} className="text-[#57534E] font-semibold cursor-pointer">Archive</button>
                        )}
                      </div>
                    ) : null}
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

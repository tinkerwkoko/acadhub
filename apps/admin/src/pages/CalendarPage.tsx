import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Plus } from 'lucide-react';
import { adminApi } from '../lib/adminApi';
import { useAdminAuth } from '../context/AdminAuthContext';

export function CalendarPage() {
  const { can } = useAdminAuth();
  const [events, setEvents] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [academicSession, setAcademicSession] = useState('2025/2026');
  const [eventType, setEventType] = useState('exam_period');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.listCalendar();
      setEvents(res.events);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load academic calendar.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !startsOn) return;
    try {
      await adminApi.createCalendarEvent({
        academicSession,
        eventType,
        title,
        startsOn,
        endsOn: endsOn || null,
        status: 'draft'
      });
      setTitle('');
      setStartsOn('');
      setEndsOn('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create event.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-[#1C1917] flex items-center gap-2">
          <CalendarDays className="w-6 h-6 text-[#7A1E2C]" />
          Academic Calendar &amp; Exam Periods
        </h1>
        <p className="text-sm text-[#57534E]">
          Manage draft and published semester milestones. Dates are never invented automatically.
        </p>
      </div>

      {error ? <div className="admin-card p-3 text-xs text-[#7A1E2C] bg-[#FDF2F4]">{error}</div> : null}

      {can('calendar.manage') ? (
        <form onSubmit={handleCreate} className="admin-card p-5 grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
          <div className="md:col-span-2">
            <label className="text-xs font-semibold text-[#57534E]">Title</label>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. First Semester Exams" className="w-full mt-1 px-3 py-2 text-sm border border-[#E4DDD2] rounded-xl" />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#57534E]">Session</label>
            <input value={academicSession} onChange={(e) => setAcademicSession(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm border border-[#E4DDD2] rounded-xl" />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#57534E]">Type</label>
            <select value={eventType} onChange={(e) => setEventType(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm border border-[#E4DDD2] rounded-xl bg-white">
              <option value="semester_start">Semester Start</option>
              <option value="lecture_period">Lecture Period</option>
              <option value="exam_period">Exam Period</option>
              <option value="registration_deadline">Registration Deadline</option>
              <option value="semester_end">Semester End</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-[#57534E]">Start Date</label>
            <input required type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm border border-[#E4DDD2] rounded-xl" />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#57534E]">End Date (optional)</label>
            <input type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm border border-[#E4DDD2] rounded-xl" />
          </div>
          <button type="submit" className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#7A1E2C] text-white text-xs font-semibold cursor-pointer">
            <Plus className="w-4 h-4" /> Add Draft Event
          </button>
        </form>
      ) : null}

      <div className="admin-card overflow-x-auto">
        {loading ? <p className="p-6 text-sm text-[#57534E]">Loading calendar...</p> : events.length === 0 ? (
          <p className="p-6 text-sm text-[#57534E]">No academic calendar events recorded yet.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F5F1EA] text-[#57534E] uppercase">
              <tr>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Session / Type</th>
                <th className="px-4 py-3">Dates</th>
                <th className="px-4 py-3">Status</th>
                {can('calendar.manage') ? <th className="px-4 py-3 text-right">Actions</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4DDD2]">
              {events.map((ev) => (
                <tr key={String(ev.id)}>
                  <td className="px-4 py-3 font-semibold text-[#1C1917]">{String(ev.title)}</td>
                  <td className="px-4 py-3 text-[#57534E]">{String(ev.academic_session)} · {String(ev.event_type)}</td>
                  <td className="px-4 py-3 font-mono">{String(ev.starts_on)}{ev.ends_on ? ` → ${String(ev.ends_on)}` : ''}</td>
                  <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full bg-[#EFE9DF] font-semibold">{String(ev.status)}</span></td>
                  {can('calendar.manage') ? (
                    <td className="px-4 py-3 text-right space-x-2">
                      {ev.status !== 'published' ? (
                        <button type="button" onClick={() => void adminApi.updateCalendarStatus(String(ev.id), 'published').then(load)} className="text-emerald-700 font-semibold cursor-pointer">Publish</button>
                      ) : (
                        <button type="button" onClick={() => void adminApi.updateCalendarStatus(String(ev.id), 'archived').then(load)} className="text-[#57534E] font-semibold cursor-pointer">Archive</button>
                      )}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

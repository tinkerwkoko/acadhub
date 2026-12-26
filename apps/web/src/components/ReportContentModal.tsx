import { useState } from 'react';
import { Flag, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { trackAnalyticsEvent } from '../lib/analyticsClient';

export type ReportTargetType =
  | 'pod_message'
  | 'partner_message'
  | 'pod_material'
  | 'course_material'
  | 'student_contribution'
  | 'quiz_question'
  | 'other';

interface ReportContentModalProps {
  open: boolean;
  onClose: () => void;
  targetType: ReportTargetType;
  targetId: string;
  targetLabel?: string;
}

const apiBaseUrl = (
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_API_BASE_URL ?? ''
)
  .trim()
  .replace(/\/+$/, '');

export function ReportContentModal({
  open,
  onClose,
  targetType,
  targetId,
  targetLabel
}: ReportContentModalProps) {
  const [reason, setReason] = useState('Inaccurate or misleading content');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiBaseUrl || !supabase) {
      setError('Reporting service is temporarily unavailable.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        setError('Sign in to submit a report.');
        return;
      }
      const res = await fetch(`${apiBaseUrl}/api/v1/reports`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          targetType,
          targetId,
          reason: reason.trim(),
          details: details.trim() || null,
          severity: 'medium'
        })
      });
      if (!res.ok) {
        throw new Error(`Report failed (${res.status})`);
      }
      trackAnalyticsEvent('content_reported', { targetType });
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Report content">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-stone-200 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-wine" />
            <h2 className="font-serif text-lg font-bold text-ink">Report Content</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close report dialog" className="p-1 text-stone-500 hover:text-ink cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {submitted ? (
          <div className="space-y-4 text-sm text-slateWarm">
            <p>Thank you. Your report has been received for moderator review.</p>
            <button type="button" onClick={onClose} className="w-full py-2.5 rounded-full bg-wine text-white text-xs font-semibold cursor-pointer">
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            {targetLabel ? <p className="text-xs text-stoneWarm">Reporting: <strong>{targetLabel}</strong></p> : null}
            <div>
              <label className="text-xs font-semibold text-ink">Reason</label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full mt-1 px-3 py-2 text-xs rounded-xl border border-stone-200 bg-white"
              >
                <option value="Inaccurate or misleading content">Inaccurate or misleading content</option>
                <option value="Spam or irrelevant material">Spam or irrelevant material</option>
                <option value="Harassment or abusive conduct">Harassment or abusive conduct</option>
                <option value="Copyright or ownership concern">Copyright or ownership concern</option>
                <option value="Other safety concern">Other safety concern</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-ink">Additional details (optional)</label>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                rows={3}
                maxLength={1000}
                placeholder="Share concise context for moderators..."
                className="w-full mt-1 px-3 py-2 text-xs rounded-xl border border-stone-200"
              />
            </div>
            {error ? <p className="text-xs text-wine">{error}</p> : null}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={onClose} className="px-4 py-2 rounded-full bg-oat text-xs font-semibold text-ink cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-full bg-wine text-white text-xs font-semibold cursor-pointer disabled:opacity-60">
                {submitting ? 'Submitting...' : 'Submit Report'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

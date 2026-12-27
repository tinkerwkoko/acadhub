import { useRef, useState } from 'react';
import { ACADHUB_CONFIG } from '@acadhub/shared';
import { Check } from 'lucide-react';
import { ApiClientError, apiClient } from '../../../lib/apiClient';

const FIELD = 'mt-2 w-full rounded-2xl border-0 bg-white px-4 py-3.5 text-base';

/** Sends a message to the AcadHub inbox. On success the form gives way to the reference number. */
export function MessageForm() {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ reference: string; email: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Kept while the same text is being retried, so a dropped response cannot save it twice.
  const lastAttempt = useRef({ content: '', requestId: '' });

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const fields = {
      name: String(data.get('name') ?? '').trim(),
      email: String(data.get('email') ?? '').trim(),
      message: String(data.get('message') ?? '').trim()
    };
    const content = JSON.stringify(fields);
    if (lastAttempt.current.content !== content) {
      lastAttempt.current = { content, requestId: crypto.randomUUID() };
    }

    setSending(true);
    setSent(null);
    setError(null);
    try {
      const { reference } = await apiClient.submitContactMessage({
        requestId: lastAttempt.current.requestId,
        ...fields
      });
      setSent({ reference, email: fields.email });
      lastAttempt.current = { content: '', requestId: '' };
      form.reset();
    } catch (err) {
      setError(
        err instanceof ApiClientError && err.isValidationError
          ? 'Please check your name, email address and message.'
          : err instanceof ApiClientError
            ? err.message
            : 'Something went wrong. Please try again.'
      );
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <div role="status" className="pop-in grid min-h-[420px] content-center justify-items-center rounded-[28px] bg-oat p-6 text-center sm:p-10">
        <span className="grid size-16 place-items-center rounded-full bg-wine text-white">
          <Check size={30} strokeWidth={3} aria-hidden="true" />
        </span>
        <h3 className="t-heading mt-5">Message sent</h3>
        <p className="t-body mt-3">
          We reply to <strong className="font-semibold text-ink">{sent.email}</strong> within 1 to 2 working days. Your reference is{' '}
          <strong className="font-semibold text-ink">{sent.reference}</strong>.
        </p>
        <button type="button" onClick={() => setSent(null)} className="btn btn-quiet mt-6">
          Send another
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 rounded-[28px] bg-oat p-5 sm:p-8">
      <div className="grid gap-5 sm:grid-cols-2">
        <label htmlFor="contact-name" className="block font-semibold">
          Your name
          <input id="contact-name" name="name" autoComplete="name" maxLength={100} required type="text" className={FIELD} />
        </label>
        <label htmlFor="contact-email" className="block font-semibold">
          Your email
          <input id="contact-email" name="email" autoComplete="email" maxLength={254} required type="email" className={FIELD} />
        </label>
      </div>
      <label htmlFor="contact-message" className="block font-semibold">
        Your message
        <textarea id="contact-message" name="message" maxLength={4000} required rows={6} className={`${FIELD} resize-y`} />
      </label>
      <button type="submit" disabled={sending} className="btn btn-primary w-full sm:w-auto">
        {sending ? 'Sending…' : 'Send message'}
      </button>
      <div aria-live="polite">
        {error ? (
          <p className="rounded-2xl bg-wineSoft p-4 text-wineSoftInk">
            <strong>Your message was not sent.</strong> {error} You can also email {ACADHUB_CONFIG.supportEmail}.
          </p>
        ) : null}
      </div>
    </form>
  );
}

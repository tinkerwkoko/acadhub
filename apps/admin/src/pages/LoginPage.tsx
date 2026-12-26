import { useState } from 'react';
import { Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAdminAuth } from '../context/AdminAuthContext';

export function LoginPage() {
  const { status, email, errorMessage, signInWithPassword, signOut } = useAdminAuth();
  const [emailInput, setEmailInput] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFormError(null);
    const res = await signInWithPassword(emailInput, password);
    if (!res.ok) {
      setFormError(res.error ?? 'Sign-in failed.');
    }
    setSubmitting(false);
  };

  if (status === 'denied') {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#FAF7F2]">
        <div className="admin-card max-w-md w-full p-8 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#F5E6E8] text-[#7A1E2C] flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="font-serif text-2xl font-bold text-[#1C1917]">
            Administrative Access Denied
          </h1>
          <p className="text-xs sm:text-sm text-[#57534E] leading-relaxed">
            {errorMessage ??
              'This account does not have server-verified administrative privileges for AcadHub.'}
          </p>
          {email ? (
            <p className="text-xs font-mono text-[#78716C]">Signed in as {email}</p>
          ) : null}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => void signOut()}
              className="px-5 py-2.5 rounded-full bg-[#7A1E2C] hover:bg-[#631723] text-white text-xs font-semibold cursor-pointer"
            >
              Sign out and switch account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#FAF7F2]">
      <div className="admin-card max-w-md w-full p-8 space-y-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F5E6E8] text-[#6D1B28] text-[11px] font-bold">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>AcadHub Operations &amp; Intelligence</span>
          </div>
          <h1 className="font-serif text-2xl font-bold text-[#1C1917]">
            Administrative Sign In
          </h1>
          <p className="text-xs text-[#57534E] leading-relaxed">
            Access is strictly restricted to verified Course Representatives, Moderators, and
            Platform Administrators. All administrative sign-ins and actions are audited.
          </p>
        </div>

        {formError || errorMessage ? (
          <div
            role="alert"
            className="p-3 rounded-xl bg-[#F5E6E8] border border-[#7A1E2C]/30 text-xs text-[#6D1B28] font-medium"
          >
            {formError ?? errorMessage}
          </div>
        ) : null}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label htmlFor="admin-email" className="block text-xs font-semibold text-[#1C1917] mb-1">
              Administrator Email
            </label>
            <input
              id="admin-email"
              type="email"
              required
              autoComplete="username"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="admin@acadhub.study"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-sm text-[#1C1917] focus:outline-none focus:border-[#7A1E2C]"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-xs font-semibold text-[#1C1917] mb-1"
            >
              Password
            </label>
            <input
              id="admin-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#E4DDD2] text-sm text-[#1C1917] focus:outline-none focus:border-[#7A1E2C]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-full bg-[#7A1E2C] hover:bg-[#631723] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            <Lock className="w-4 h-4" />
            <span>{submitting ? 'Verifying privileges...' : 'Sign In to Admin Portal'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}

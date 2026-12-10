import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { GoogleSignInButton } from '../../components/GoogleSignInButton';
import { PasswordInput } from '../../components/PasswordInput';
import { useSession } from '../../context/SessionContext';

function describeRedirectTarget(nextParam: string | null): string {
  if (!nextParam) return 'Log in to continue your courses, materials, and study pods.';
  if (nextParam.includes('/courses')) return 'Log in to view your courses, past papers, and quizzes.';
  if (nextParam.includes('/pods-partners')) return 'Log in to explore course pods and match with study partners.';
  if (nextParam.includes('/library')) return 'Log in to open your offline library and saved notes.';
  if (nextParam.includes('/messages')) return 'Log in to open your pod and partner messages.';
  if (nextParam.includes('/timer')) return 'Log in to start your course study timers.';
  if (nextParam.includes('/analytics')) return 'Log in to check your study consistency and hours.';
  return 'Log in to continue where you left off.';
}

export function LoginPage() {
  const { loginWithPassword, signInWithGoogle, showToast } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawNext = searchParams.get('next');
  const nextUrl = rawNext || '/app';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await loginWithPassword(email.trim(), password);
      if (!res.ok) {
        setError(res.error ?? 'Unable to log in with those details.');
        return;
      }
      showToast('Signed in successfully');
      navigate(nextUrl, { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="card-float p-8 sm:p-11 space-y-6">
      <div className="text-center">
        <h1 className="font-serif text-3xl font-semibold text-ink">Welcome back</h1>
        <p className="mt-1.5 text-sm text-slateWarm">{describeRedirectTarget(rawNext)}</p>
      </div>

      <GoogleSignInButton
        label="Sign in with Google"
        onClick={() => void signInWithGoogle(nextUrl)}
      />

      <div className="flex items-center gap-3 text-xs text-stoneWarm">
        <div className="h-px bg-divider flex-1" />
        <span>or log in with email</span>
        <div className="h-px bg-divider flex-1" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="login-email" className="block text-xs font-semibold text-ink mb-1.5">
            Email Address
          </label>
          <input
            id="login-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className="w-full px-4 py-3 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
          />
        </div>

        <PasswordInput
          id="login-password"
          label="Password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          rightSlot={
            <Link to="/auth/reset-password" className="text-xs font-semibold text-wine hover:underline">
              Forgot password?
            </Link>
          }
        />

        {error ? <p className="text-xs font-semibold text-wine">{error}</p> : null}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3.5 rounded-full bg-wine hover:bg-wineHover disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          {submitting ? 'Logging in...' : 'Log in'}
        </button>
      </form>

      <p className="text-center text-sm text-slateWarm pt-2">
        Don&apos;t have an account?{' '}
        <Link
          to={rawNext ? `/auth/signup?next=${encodeURIComponent(nextUrl)}` : '/auth/signup'}
          className="font-bold text-wine hover:underline"
        >
          Create one
        </Link>
      </p>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { formatAuthError, loginSchema } from '@acadhub/shared';
import { GoogleSignInButton } from '../../components/GoogleSignInButton';
import { PasswordInput } from '../../components/PasswordInput';
import { AuthFrame, PapersWaiting } from './AuthFrame';
import { useSession } from '../../context/SessionContext';
import { trackVisitorEvent } from '../../lib/analyticsClient';
import { apiClient, isApiConfigured } from '../../lib/apiClient';
import {
  resolvePostAuthDestination,
  resolvePostLoginDestination,
  resolveSignupForwardNext
} from '../../lib/navigationGuards';
import { supabase } from '../../lib/supabase';
import { isFirstTimeOnboardingProfile } from '../../lib/workspaceHydration';
import { extractSubmittedLoginCredentials } from './loginFormHelpers';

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
  const { loginWithPassword, getUnverifiedName, showToast } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawNext = searchParams.get('next');
  const nextUrl = resolvePostLoginDestination(rawNext);
  const signupNext = resolveSignupForwardNext(rawNext);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    trackVisitorEvent('login_page_view', '/auth/login');
  }, []);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setNeedsVerification(false);

    const credentials = extractSubmittedLoginCredentials(e.currentTarget, {
      email,
      password
    });
    if (credentials.email !== email) {
      setEmail(credentials.email);
    }
    if (credentials.password !== password) {
      setPassword(credentials.password);
    }

    const parsed = loginSchema.safeParse(credentials);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await loginWithPassword(parsed.data.email, parsed.data.password);
      if (!res.ok) {
        setError(res.error ?? 'Unable to log in with those details.');
        if (res.needsVerification) setNeedsVerification(true);
        return;
      }
      let destination = nextUrl;
      if (isApiConfigured) {
        try {
          const apiProfile = await apiClient.fetchMyProfile();
          destination = resolvePostAuthDestination({
            isFirstTimeOnboarding: isFirstTimeOnboardingProfile({
              onboardingCompletedSteps: apiProfile.onboardingCompletedSteps,
              onboardingTotalSteps: apiProfile.onboardingTotalSteps,
              institutionId: apiProfile.institution?.id ?? null,
              programmeId: apiProfile.programme?.id ?? null
            }),
            rawNext
          });
        } catch {
          // Transient API error should never block login; fall back to standard destination.
          destination = nextUrl;
        }
      }

      showToast('Signed in successfully');
      navigate(destination, { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyUnconfirmed = async () => {
    if (submitting) return;
    const cleanEmail = email.trim();
    if (!supabase || !cleanEmail) {
      setError('Authentication service is not configured.');
      return;
    }
    setSubmitting(true);
    try {
      const { error: resendErr } = await supabase.auth.resend({ type: 'signup', email: cleanEmail });
      if (resendErr) {
        setError(formatAuthError(resendErr.message));
        return;
      }
      const knownName = getUnverifiedName(cleanEmail);
      sessionStorage.setItem(
        'acadhub_pending_signup',
        JSON.stringify({ email: cleanEmail, fullName: knownName || cleanEmail.split('@')[0] || 'Student' })
      );
      showToast(`Fresh verification code sent to ${cleanEmail}`);
      const nextQuery = signupNext ? `&next=${encodeURIComponent(signupNext)}` : '';
      navigate(
        `/auth/verify?email=${encodeURIComponent(cleanEmail)}&name=${encodeURIComponent(knownName)}${nextQuery}`
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthFrame aside={<PapersWaiting />}>
      <div className="mb-7">
        <h1 className="t-title text-oxblood">Welcome back</h1>
        <p className="mt-3 text-slateWarm">{describeRedirectTarget(rawNext)}</p>
      </div>

      <GoogleSignInButton mode="signin" nextPath={nextUrl} />

      <div className="my-6 flex items-center gap-4 text-sm text-slateWarm">
        <div className="h-px bg-divider flex-1" />
        <span>or use your email</span>
        <div className="h-px bg-divider flex-1" />
      </div>

      <form onSubmit={handleSubmit} method="post" autoComplete="on" noValidate className="space-y-5">
        <div>
          <label htmlFor="login-email" className="mb-2 block font-semibold">
            Email address
          </label>
          <input
            id="login-email"
            name="username"
            type="email"
            inputMode="email"
            required
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setNeedsVerification(false);
            }}
            onInput={(e) => {
              const next = e.currentTarget.value;
              if (next !== email) {
                setEmail(next);
                setNeedsVerification(false);
              }
            }}
            placeholder="name@example.com"
            className="auth-field"
          />
        </div>

        <PasswordInput
          id="login-password"
          name="password"
          label="Password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          rightSlot={
            <Link to="/auth/reset-password" className="font-semibold text-wine underline-offset-4 hover:underline">
              Forgot password?
            </Link>
          }
        />

        {needsVerification ? (
          <div role="alert" className="auth-note space-y-4">
            <p className="font-semibold">
              You already signed up with this email. Confirm it and you are in.
            </p>
            <button
              type="button"
              onClick={() => void handleVerifyUnconfirmed()}
              className="btn btn-sm btn-primary"
            >
              Send me a new code
            </button>
          </div>
        ) : error ? (
          <p role="alert" className="auth-note">{error}</p>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="btn btn-primary w-full"
        >
          {submitting ? 'Logging you in…' : 'Log in'}
        </button>
      </form>

      <p className="mt-7 text-slateWarm">
        New here?{' '}
        <Link
          to={signupNext ? `/auth/signup?next=${encodeURIComponent(signupNext)}` : '/auth/signup'}
          className="font-semibold text-wine underline-offset-4 hover:underline"
        >
          Create an account
        </Link>
      </p>
    </AuthFrame>
  );
}

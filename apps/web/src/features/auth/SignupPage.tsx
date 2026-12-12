import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { evaluatePasswordStrength, formatAuthError, PASSWORD_REQUIREMENT_COPY } from '@acadhub/shared';
import { GoogleSignInButton } from '../../components/GoogleSignInButton';
import { PasswordInput } from '../../components/PasswordInput';
import { useSession } from '../../context/SessionContext';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

export function SignupPage() {
  const {
    accountExistsLocally,
    isUnverifiedEmail,
    markEmailUnverified,
    getUnverifiedName,
    showToast
  } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawNext = searchParams.get('next');
  const nextUrl = rawNext || '/app';

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nameUnlocked, setNameUnlocked] = useState(false);
  const [emailUnlocked, setEmailUnlocked] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [unverifiedNotice, setUnverifiedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const goVerifyUnconfirmed = async () => {
    const cleanEmail = email.trim();
    const knownName = fullName.trim() || getUnverifiedName(cleanEmail) || cleanEmail.split('@')[0] || 'Student';
    if (supabase && cleanEmail) {
      await supabase.auth.resend({ type: 'signup', email: cleanEmail });
    }
    sessionStorage.setItem(
      'acadhub_pending_signup',
      JSON.stringify({ email: cleanEmail, fullName: knownName, password })
    );
    showToast(`Fresh verification code sent to ${cleanEmail}`);
    navigate(
      `/auth/verify?email=${encodeURIComponent(cleanEmail)}&name=${encodeURIComponent(knownName)}&next=${encodeURIComponent(nextUrl)}`
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = fullName.trim();
    const cleanEmail = email.trim();
    const strength = evaluatePasswordStrength(password);
    setUnverifiedNotice(false);

    if (!cleanName) {
      setError('Please enter your full name.');
      return;
    }
    if (!strength.isValid) {
      setError(PASSWORD_REQUIREMENT_COPY);
      return;
    }
    if (!accepted) {
      setError('Please tick the box to accept the Terms & Conditions and Privacy Policy.');
      return;
    }

    // Recognize previously registered but unverified email
    if (isUnverifiedEmail(cleanEmail)) {
      setError(null);
      setUnverifiedNotice(true);
      return;
    }

    if (!isSupabaseConfigured && accountExistsLocally(cleanEmail)) {
      setError('An account with this email already exists. Please log in instead.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      if (supabase) {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/onboarding`,
            data: { full_name: cleanName }
          }
        });
        if (signUpErr) {
          setError(formatAuthError(signUpErr.message));
          return;
        }
        // Supabase returns empty identities when email already exists in auth.users
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setError('An account with this email already exists. Please log in instead.');
          return;
        }
        showToast(`Verification code sent to ${cleanEmail}`);
      }

      markEmailUnverified(cleanEmail, cleanName);
      sessionStorage.setItem(
        'acadhub_pending_signup',
        JSON.stringify({ email: cleanEmail, fullName: cleanName, password })
      );

      navigate(
        `/auth/verify?email=${encodeURIComponent(cleanEmail)}&name=${encodeURIComponent(cleanName)}&next=${encodeURIComponent(nextUrl)}`
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="card-float p-8 sm:p-11 space-y-6">
      <div className="text-center">
        <h1 className="font-serif text-3xl font-semibold text-ink">Create your account</h1>
        <p className="mt-1.5 text-sm text-slateWarm">
          Free throughout the pilot. Set up your semester in under two minutes.
        </p>
      </div>

      <GoogleSignInButton
        mode="signup"
        onSuccess={({ isNewUser }) => {
          showToast('Signed in with Google');
          navigate(
            isNewUser ? `/onboarding?next=${encodeURIComponent(nextUrl)}` : nextUrl,
            { replace: true }
          );
        }}
      />

      <div className="flex items-center gap-3 text-xs text-stoneWarm">
        <div className="h-px bg-divider flex-1" />
        <span>or create with email</span>
        <div className="h-px bg-divider flex-1" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="signup-name" className="block text-xs font-semibold text-ink mb-1.5">
            Full Name
          </label>
          <input
            id="signup-name"
            type="text"
            required
            readOnly={!nameUnlocked}
            onFocus={() => setNameUnlocked(true)}
            onPointerDown={() => setNameUnlocked(true)}
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Your full name"
            className="w-full px-4 py-3 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
          />
        </div>

        <div>
          <label htmlFor="signup-email" className="block text-xs font-semibold text-ink mb-1.5">
            Email Address
          </label>
          <input
            id="signup-email"
            type="email"
            required
            readOnly={!emailUnlocked}
            onFocus={() => setEmailUnlocked(true)}
            onPointerDown={() => setEmailUnlocked(true)}
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setUnverifiedNotice(false);
            }}
            placeholder="name@example.com"
            className="w-full px-4 py-3 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
          />
        </div>

        <PasswordInput
          id="signup-password"
          label="Password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          placeholder="Create a strong password"
          showStrength
        />

        <label className="flex items-start gap-2.5 text-xs text-slateWarm cursor-pointer">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            className="mt-0.5 accent-wine"
          />
          <span>
            I agree to the{' '}
            <Link to="/terms" className="font-semibold text-wine hover:underline">
              Terms &amp; Conditions
            </Link>{' '}
            and{' '}
            <Link to="/privacy" className="font-semibold text-wine hover:underline">
              Privacy Policy
            </Link>
            .
          </span>
        </label>

        {unverifiedNotice ? (
          <div className="p-4 rounded-xl bg-wineSoft/80 text-xs text-wineSoftInk space-y-2.5">
            <p className="font-semibold">
              This email is already registered, just waiting for verification. Verify your email to activate your account.
            </p>
            <button
              type="button"
              onClick={() => void goVerifyUnconfirmed()}
              className="px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white font-semibold cursor-pointer"
            >
              Send fresh code &amp; verify email →
            </button>
          </div>
        ) : error ? (
          <p className="text-xs font-semibold text-wine">{error}</p>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3.5 rounded-full bg-wine hover:bg-wineHover disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          {submitting ? 'Creating account...' : 'Create account'}
        </button>
      </form>

      <p className="text-center text-sm text-slateWarm pt-2">
        Already have an account?{' '}
        <Link
          to={rawNext ? `/auth/login?next=${encodeURIComponent(nextUrl)}` : '/auth/login'}
          className="font-bold text-wine hover:underline"
        >
          Log in
        </Link>
      </p>
    </div>
  );
}

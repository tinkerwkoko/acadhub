import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Check } from 'lucide-react';
import { ACADHUB_CONFIG, formatAuthError, otpVerifySchema } from '@acadhub/shared';
import { AuthFrame, SemesterCard } from './AuthFrame';
import { useSession } from '../../context/SessionContext';
import { resolvePostOnboardingDestination } from '../../lib/navigationGuards';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import {
  extractOtpDigits,
  isCompleteOtpCode,
  shouldAutoVerifyOtp
} from './otpController';

interface PendingSignup {
  email: string;
  fullName: string;
}

export function VerifyOtpPage() {
  const { completeVerifiedSignup, showToast } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const pending = useMemo<PendingSignup | null>(() => {
    try {
      const raw = sessionStorage.getItem('acadhub_pending_signup');
      return raw ? (JSON.parse(raw) as PendingSignup) : null;
    } catch {
      return null;
    }
  }, []);

  const email = (pending?.email || searchParams.get('email') || '').trim();
  const fullName = (pending?.fullName || searchParams.get('name') || '').trim();
  const safePostOnboardingNext = resolvePostOnboardingDestination(searchParams.get('next'));

  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [cooldown, setCooldown] = useState<number>(ACADHUB_CONFIG.otpResendCooldownSeconds);
  const [submitting, setSubmitting] = useState(false);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const inFlightRef = useRef(false);
  const lastAttemptedCodeRef = useRef<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(id);
  }, [cooldown]);

  const code = digits.join('');

  const submitVerification = useCallback(
    async (candidateCode: string) => {
      if (inFlightRef.current || verified) return;

      const parsed = otpVerifySchema.safeParse({ email, token: candidateCode });
      if (!parsed.success) {
        setError(
          !email
            ? 'Missing signup email. Please start from Create Account.'
            : (parsed.error.issues[0]?.message ?? 'Enter all 6 digits from your verification email.')
        );
        return;
      }
      if (!supabase) {
        setError('Authentication service is not configured.');
        return;
      }

      inFlightRef.current = true;
      lastAttemptedCodeRef.current = parsed.data.token;
      setSubmitting(true);
      setError(null);

      try {
        const { data, error: otpErr } = await supabase.auth.verifyOtp({
          email: parsed.data.email,
          token: parsed.data.token,
          type: 'signup'
        });
        if (otpErr) {
          setError(formatAuthError(otpErr.message));
          return;
        }

        const resolvedName =
          fullName ||
          (data.user?.user_metadata?.full_name as string | undefined) ||
          email.split('@')[0] ||
          'Student';

        completeVerifiedSignup({ email, fullName: resolvedName });
        sessionStorage.removeItem('acadhub_pending_signup');
        setVerified(true);
        const onboardingTarget =
          safePostOnboardingNext === '/app'
            ? '/onboarding'
            : `/onboarding?next=${encodeURIComponent(safePostOnboardingNext)}`;
        window.setTimeout(() => {
          navigate(onboardingTarget, { replace: true });
        }, 700);
      } finally {
        inFlightRef.current = false;
        setSubmitting(false);
      }
    },
    [completeVerifiedSignup, email, fullName, navigate, safePostOnboardingNext, verified]
  );

  // Automatically verify as soon as all 6 digits are entered or pasted, while preventing
  // duplicate requests and preventing repeated auto-submission of the same failed code.
  useEffect(() => {
    if (
      shouldAutoVerifyOtp({
        code,
        hasEmail: Boolean(email),
        isSubmitting: submitting || inFlightRef.current,
        isVerified: verified,
        lastAttemptedCode: lastAttemptedCodeRef.current
      })
    ) {
      void submitVerification(code);
    }
  }, [code, email, submitting, verified, submitVerification]);

  const handleDigitChange = (idx: number, val: string) => {
    if (submitting || verified) return;
    const clean = val.replace(/[^0-9]/g, '');

    // Handle multi-digit autofill (e.g. iOS/Android SMS/email OTP autofill into first box)
    if (clean.length > 1) {
      const next = extractOtpDigits(clean);
      setDigits(next);
      setError(null);
      if (lastAttemptedCodeRef.current && next.join('') !== lastAttemptedCodeRef.current) {
        lastAttemptedCodeRef.current = null;
      }
      inputsRef.current[Math.min(5, clean.length)]?.focus();
      return;
    }

    const single = clean.slice(0, 1);
    setDigits((prev) => {
      const next = [...prev];
      next[idx] = single;
      if (lastAttemptedCodeRef.current && next.join('') !== lastAttemptedCodeRef.current) {
        lastAttemptedCodeRef.current = null;
      }
      return next;
    });
    setError(null);
    if (single && idx < 5) {
      inputsRef.current[idx + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    if (submitting || verified) return;
    const pasted = e.clipboardData.getData('text').replace(/[^0-9]/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = extractOtpDigits(pasted);
    setDigits(next);
    setError(null);
    if (lastAttemptedCodeRef.current && next.join('') !== lastAttemptedCodeRef.current) {
      lastAttemptedCodeRef.current = null;
    }
    inputsRef.current[Math.min(5, pasted.length)]?.focus();
  };

  const handleResend = async () => {
    if (submitting || verified) return;
    if (!supabase || !email) {
      setError('Authentication service is not configured.');
      return;
    }
    const { error: resendErr } = await supabase.auth.resend({ type: 'signup', email });
    if (resendErr) {
      setError(formatAuthError(resendErr.message));
      return;
    }
    lastAttemptedCodeRef.current = null;
    setDigits(['', '', '', '', '', '']);
    setError(null);
    setCooldown(ACADHUB_CONFIG.otpResendCooldownSeconds);
    inputsRef.current[0]?.focus();
    showToast(`New 6-digit code sent to ${email} (expires in ${ACADHUB_CONFIG.otpExpiryMinutes} mins)`);
  };

  if (verified) {
    return (
      <AuthFrame aside={<SemesterCard name={fullName} done={2} />}>
        <span className="grid size-16 place-items-center rounded-full bg-wineSoft text-wine">
          <Check size={30} strokeWidth={2.5} aria-hidden="true" />
        </span>
        <h1 className="t-title mt-6 text-oxblood">Email confirmed</h1>
        <p role="status" className="mt-3 text-slateWarm">Taking you to your courses…</p>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame aside={<SemesterCard name={fullName} done={1} />}>
      <div>
        <h1 className="t-title text-oxblood">Check your email</h1>
        <p className="mt-3 text-slateWarm">
          We sent a 6-digit code to <strong className="text-ink">{email || 'your email'}</strong>.
        </p>
        <p className="mt-2 text-slateWarm">
          It works for {ACADHUB_CONFIG.otpExpiryMinutes} minutes. Not there? Look in your spam folder.
        </p>
        {!isSupabaseConfigured ? (
          <p className="auth-note mt-4">
            Authentication service is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in apps/web/.env.local.
          </p>
        ) : null}
      </div>

      <div className="my-7 grid grid-cols-6 gap-2 sm:gap-3">
        {digits.map((digit, idx) => (
          <input
            key={idx}
            ref={(el) => {
              inputsRef.current[idx] = el;
            }}
            type="text"
            inputMode="numeric"
            autoComplete={idx === 0 ? 'one-time-code' : 'off'}
            aria-label={`Verification digit ${idx + 1} of 6`}
            maxLength={6}
            disabled={submitting}
            value={digit}
            onPaste={handlePaste}
            onChange={(e) => handleDigitChange(idx, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Backspace' && !digit && idx > 0) {
                inputsRef.current[idx - 1]?.focus();
              } else if (e.key === 'ArrowLeft' && idx > 0) {
                e.preventDefault();
                inputsRef.current[idx - 1]?.focus();
              } else if (e.key === 'ArrowRight' && idx < 5) {
                e.preventDefault();
                inputsRef.current[idx + 1]?.focus();
              }
            }}
            className="auth-field auth-digit"
          />
        ))}
      </div>

      {submitting ? (
        <div role="status" className="mb-4 flex items-center gap-2 font-semibold text-wine">
          <span className="w-4 h-4 rounded-full border-2 border-wine/30 border-t-wine animate-spin" />
          Checking your code…
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="auth-note mb-4">
          {error}
        </p>
      ) : null}

      <button
        type="button"
        disabled={submitting || !isCompleteOtpCode(code)}
        onClick={() => {
          lastAttemptedCodeRef.current = null;
          void submitVerification(code);
        }}
        className="btn btn-primary w-full"
      >
        {submitting ? 'Checking…' : 'Confirm my email'}
      </button>

      <div className="mt-5">
        {cooldown > 0 ? (
          <span className="inline-flex min-h-11 items-center tabular-nums text-slateWarm">
            Send another in 0:{String(cooldown).padStart(2, '0')}
          </span>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleResend()}
            className="auth-link"
          >
            Send another code
          </button>
        )}
      </div>
    </AuthFrame>
  );
}

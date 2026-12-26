import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Check } from 'lucide-react';
import { ACADHUB_CONFIG, formatAuthError, otpVerifySchema } from '@acadhub/shared';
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
      <div className="card-float p-10 text-center space-y-5">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-wineSoft text-wine flex items-center justify-center">
          <Check size={28} />
        </div>
        <div>
          <h2 className="font-serif text-2xl font-semibold text-ink">Email confirmed</h2>
          <p className="mt-1.5 text-sm text-slateWarm">Opening your quick semester setup...</p>
        </div>
        <div className="max-w-xs mx-auto h-1.5 rounded-full bg-oat overflow-hidden">
          <div className="h-full bg-wine rounded-full animate-pulse w-4/5" />
        </div>
      </div>
    );
  }

  return (
    <div className="card-float p-8 sm:p-11 text-center space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold text-ink">Confirm it&apos;s you</h1>
        <p className="mt-2 text-sm text-slateWarm">
          We sent a 6-digit verification code to <strong className="text-ink">{email || 'your email'}</strong>.
        </p>
        <p className="mt-1 text-xs font-medium text-stoneWarm">
          Code verifies automatically once all 6 digits are entered (expires in {ACADHUB_CONFIG.otpExpiryMinutes} minutes).
        </p>
        {!isSupabaseConfigured ? (
          <p className="mt-2 text-xs text-wine font-medium">
            Authentication service is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in apps/web/.env.local.
          </p>
        ) : null}
      </div>

      <div className="flex items-center justify-center gap-2.5 py-2">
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
            className="w-11 h-13 sm:w-12 sm:h-14 text-center font-mono text-lg font-bold rounded-xl bg-body border-2 border-divider text-ink focus:outline-none focus:border-wine disabled:opacity-60"
          />
        ))}
      </div>

      {submitting ? (
        <div role="status" className="flex items-center justify-center gap-2 text-xs font-semibold text-wine">
          <span className="w-4 h-4 rounded-full border-2 border-wine/30 border-t-wine animate-spin" />
          Verifying your code...
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-xs font-semibold text-wine">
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
        className="w-full py-3.5 rounded-full bg-oxblood hover:bg-wine disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
      >
        {submitting ? 'Verifying...' : 'Verify code'}
      </button>

      <div className="pt-1">
        {cooldown > 0 ? (
          <span className="font-mono text-xs text-stoneWarm">
            Resend code in 0:{String(cooldown).padStart(2, '0')}
          </span>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleResend()}
            className="text-xs font-semibold text-wine hover:underline cursor-pointer disabled:opacity-50"
          >
            Resend code
          </button>
        )}
      </div>
    </div>
  );
}

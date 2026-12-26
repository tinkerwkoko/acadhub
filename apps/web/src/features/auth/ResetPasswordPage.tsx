import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  ACADHUB_CONFIG,
  evaluatePasswordStrength,
  formatAuthError,
  otpVerifySchema,
  PASSWORD_MAX_LENGTH_COPY,
  PASSWORD_REQUIREMENT_COPY,
  resetPasswordConfirmSchema,
  resetPasswordRequestSchema
} from '@acadhub/shared';
import { PasswordInput } from '../../components/PasswordInput';
import { useSession } from '../../context/SessionContext';
import { createRecoveryOwnerToken, describeSignOutOutcome } from '../../lib/authLifecycle';
import { supabase } from '../../lib/supabase';
import { extractOtpDigits } from './otpController';

export function ResetPasswordPage() {
  const {
    showToast,
    signOut,
    verifyRecoveryOtp,
    completeRecoveryPasswordUpdate,
    handleResetPageUnmount,
    clearRecoveryFlowIfOwner,
    isRecoverySessionActive
  } = useSession();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [email, setEmail] = useState('');
  const [emailUnlocked, setEmailUnlocked] = useState(false);
  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [newPassword, setNewPassword] = useState('');
  const [cooldown, setCooldown] = useState<number>(ACADHUB_CONFIG.otpResendCooldownSeconds);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [passwordUpdatedPendingSignOut, setPasswordUpdatedPendingSignOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Tracks whether THIS page actually established a temporary Supabase recovery session,
  // whether the component is still mounted (StrictMode-safe), and a stable per-mount owner token.
  const hasRecoverySessionRef = useRef(false);
  const isMountedRef = useRef(true);
  const ownerTokenRef = useRef<string | null>(null);
  const otpInputsRef = useRef<Array<HTMLInputElement | null>>([]);
  if (!ownerTokenRef.current) {
    ownerTokenRef.current = createRecoveryOwnerToken();
  }

  useEffect(() => {
    if (step !== 2 || cooldown <= 0) return;
    const id = window.setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(id);
  }, [step, cooldown]);

  useEffect(() => {
    if (step === 2) {
      otpInputsRef.current[0]?.focus();
    }
  }, [step]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      const hadLocalSession = hasRecoverySessionRef.current;
      hasRecoverySessionRef.current = false;
      void handleResetPageUnmount({ hasLocalRecoverySession: hadLocalSession });
    };
  }, [handleResetPageUnmount]);

  const handleSendReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const parsed = resetPasswordRequestSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter your account email address.');
      return;
    }
    if (!supabase) {
      setError('Authentication service is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(parsed.data.email);
      if (resetErr) {
        setError(formatAuthError(resetErr.message));
        return;
      }
      setEmail(parsed.data.email);
      setCooldown(ACADHUB_CONFIG.otpResendCooldownSeconds);
      setStep(2);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyResetCode = async () => {
    if (submitting) return;
    const code = digits.join('');
    const parsed = otpVerifySchema.safeParse({ email, token: code });
    if (!parsed.success) {
      setError('Enter the 6-digit reset code sent to your email.');
      return;
    }
    setError(null);
    if (!supabase) {
      setError('Authentication service is not configured.');
      return;
    }

    setSubmitting(true);
    const ownerToken = ownerTokenRef.current!;
    try {
      const result = await verifyRecoveryOtp({
        ownerToken,
        email: parsed.data.email,
        token: parsed.data.token,
        isStillMounted: () => isMountedRef.current
      });
      if (!result.ok) {
        if (!result.unmounted && isMountedRef.current) {
          setError(result.error ?? 'Unable to verify reset code right now. Please try again.');
        }
        return;
      }
      hasRecoverySessionRef.current = true;
      setStep(3);
    } finally {
      if (isMountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  const handleResendReset = async () => {
    if (resending || submitting) return;
    setError(null);

    const parsed = resetPasswordRequestSchema.safeParse({ email });
    if (!parsed.success) {
      setError('Enter your account email address first.');
      return;
    }
    if (!supabase) {
      setError('Authentication service is not configured.');
      return;
    }

    setResending(true);
    try {
      const { error: resendErr } = await supabase.auth.resetPasswordForEmail(parsed.data.email);
      if (resendErr) {
        setError(formatAuthError(resendErr.message));
        return;
      }
      setCooldown(ACADHUB_CONFIG.otpResendCooldownSeconds);
      showToast(`New reset code sent to ${parsed.data.email}`);
    } finally {
      setResending(false);
    }
  };

  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const strength = evaluatePasswordStrength(newPassword);
    if (!strength.withinMaxBytes) {
      setError(PASSWORD_MAX_LENGTH_COPY);
      return;
    }
    const parsed = resetPasswordConfirmSchema.safeParse({
      email,
      token: digits.join(''),
      newPassword
    });
    if (!parsed.success || !strength.isValid) {
      setError(PASSWORD_REQUIREMENT_COPY);
      return;
    }
    setError(null);
    if (!supabase) {
      setError('Authentication service is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const updateRes = await completeRecoveryPasswordUpdate({
        newPassword: parsed.data.newPassword,
        isStillMounted: () => isMountedRef.current
      });
      if (!updateRes.ok || !updateRes.signOutResult) {
        if (isMountedRef.current) {
          setError(updateRes.error ?? 'Unable to update password right now.');
        }
        return;
      }

      const signOutResult = updateRes.signOutResult;
      const outcomeMessage = describeSignOutOutcome(signOutResult, 'password_reset');

      if (signOutResult.status === 'failed') {
        showToast(outcomeMessage);
        if (isMountedRef.current) {
          setPasswordUpdatedPendingSignOut(true);
          setError(outcomeMessage);
        }
        return;
      }

      hasRecoverySessionRef.current = false;
      showToast(outcomeMessage);
      if (updateRes.stillMounted && isMountedRef.current) {
        navigate('/auth/login', { replace: true });
      }
    } finally {
      if (isMountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  const handleRetryPostResetSignOut = async () => {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const signOutResult = await signOut({ scope: 'global', silent: true });
      const outcomeMessage = describeSignOutOutcome(signOutResult, 'password_reset');
      if (signOutResult.status === 'failed') {
        setError(outcomeMessage);
        showToast(outcomeMessage);
        return;
      }
      hasRecoverySessionRef.current = false;
      setPasswordUpdatedPendingSignOut(false);
      showToast(outcomeMessage);
      if (isMountedRef.current) {
        navigate('/auth/login', { replace: true });
      }
    } finally {
      if (isMountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  const handleCancelRecoveryStep = async () => {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      if (hasRecoverySessionRef.current || isRecoverySessionActive()) {
        const signOutResult = await signOut({ scope: 'local', silent: true });
        if (!signOutResult.localCleared) {
          setError('Unable to end the temporary recovery session cleanly. Please try again or close this tab.');
          return;
        }
        hasRecoverySessionRef.current = false;
      } else if (ownerTokenRef.current) {
        clearRecoveryFlowIfOwner(ownerTokenRef.current);
      }
      navigate('/auth/login', { replace: true });
    } finally {
      if (isMountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  return (
    <div className="card-float p-8 sm:p-11 space-y-6">
      {step === 1 ? (
        <>
          <div>
            <Link to="/auth/login" className="text-xs font-semibold text-wine hover:underline mb-3 inline-block">
              ← Back to log in
            </Link>
            <h1 className="font-serif text-3xl font-semibold text-ink">Reset your password</h1>
            <p className="mt-1.5 text-sm text-slateWarm">
              Enter your account email and we will send a 6-digit reset code.
            </p>
          </div>
          <form onSubmit={handleSendReset} className="space-y-4">
            <div>
              <label htmlFor="reset-email" className="block text-xs font-semibold text-ink mb-1.5">
                Email Address
              </label>
              <input
                id="reset-email"
                type="email"
                required
                readOnly={!emailUnlocked}
                onFocus={() => setEmailUnlocked(true)}
                onPointerDown={() => setEmailUnlocked(true)}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full px-4 py-3 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
              />
            </div>
            {error ? <p className="text-xs font-semibold text-wine">{error}</p> : null}
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-full bg-wine hover:bg-wineHover disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              {submitting ? 'Sending code...' : 'Send reset code'}
            </button>
          </form>
        </>
      ) : null}

      {step === 2 ? (
        <div className="space-y-6">
          <div className="flex items-center justify-between text-xs font-semibold">
            <button
              type="button"
              disabled={submitting || resending}
              onClick={() => {
                setError(null);
                setStep(1);
              }}
              className="text-wine hover:underline disabled:opacity-50 cursor-pointer"
            >
              ← Back
            </button>
            <button
              type="button"
              disabled={submitting || resending}
              onClick={() => navigate('/auth/login')}
              className="text-slateWarm hover:text-ink disabled:opacity-50 cursor-pointer"
            >
              Cancel &amp; log in
            </button>
          </div>

          <div className="text-center">
            <h1 className="font-serif text-3xl font-semibold text-ink">Enter reset code</h1>
            <p className="mt-1.5 text-sm text-slateWarm">
              We sent a 6-digit code to <strong className="text-ink">{email}</strong>.
            </p>
            <p className="mt-1 text-xs font-medium text-stoneWarm">
              Code expires in {ACADHUB_CONFIG.otpExpiryMinutes} minutes.
            </p>
          </div>
          <div className="flex items-center justify-center gap-2.5 py-2">
            {digits.map((d, idx) => (
              <input
                key={idx}
                ref={(el) => {
                  otpInputsRef.current[idx] = el;
                }}
                type="text"
                inputMode="numeric"
                autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                aria-label={`Reset code digit ${idx + 1} of 6`}
                maxLength={6}
                disabled={submitting}
                value={d}
                onPaste={(e) => {
                  if (submitting) return;
                  const pasted = e.clipboardData.getData('text').replace(/[^0-9]/g, '').slice(0, 6);
                  if (!pasted) return;
                  e.preventDefault();
                  setDigits(extractOtpDigits(pasted));
                  setError(null);
                  otpInputsRef.current[Math.min(5, pasted.length)]?.focus();
                }}
                onChange={(e) => {
                  if (submitting) return;
                  const clean = e.target.value.replace(/[^0-9]/g, '');
                  if (clean.length > 1) {
                    setDigits(extractOtpDigits(clean));
                    setError(null);
                    otpInputsRef.current[Math.min(5, clean.length)]?.focus();
                    return;
                  }
                  const single = clean.slice(0, 1);
                  setDigits((prev) => prev.map((x, i) => (i === idx ? single : x)));
                  setError(null);
                  if (single && idx < 5) {
                    otpInputsRef.current[idx + 1]?.focus();
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Backspace' && !d && idx > 0) {
                    otpInputsRef.current[idx - 1]?.focus();
                  } else if (e.key === 'ArrowLeft' && idx > 0) {
                    e.preventDefault();
                    otpInputsRef.current[idx - 1]?.focus();
                  } else if (e.key === 'ArrowRight' && idx < 5) {
                    e.preventDefault();
                    otpInputsRef.current[idx + 1]?.focus();
                  }
                }}
                className="w-11 h-13 text-center font-mono text-lg font-bold rounded-xl bg-body border-2 border-divider focus:outline-none focus:border-wine disabled:opacity-60"
              />
            ))}
          </div>
          {error ? <p className="text-xs font-semibold text-wine text-center">{error}</p> : null}
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleVerifyResetCode()}
            className="w-full py-3.5 rounded-full bg-wine hover:bg-wineHover disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
          >
            {submitting ? 'Verifying code...' : 'Verify code'}
          </button>
          <div className="text-center">
            {cooldown > 0 ? (
              <span className="font-mono text-xs text-stoneWarm">
                Resend code in 0:{String(cooldown).padStart(2, '0')}
              </span>
            ) : (
              <button
                type="button"
                disabled={resending || submitting}
                onClick={() => void handleResendReset()}
                className="text-xs font-semibold text-wine hover:underline disabled:opacity-50 cursor-pointer"
              >
                {resending ? 'Sending fresh code...' : 'Resend code'}
              </button>
            )}
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <>
          <div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleCancelRecoveryStep()}
              className="text-xs font-semibold text-wine hover:underline disabled:opacity-50 mb-3 inline-block cursor-pointer"
            >
              ← Back to log in
            </button>
            <h1 className="font-serif text-3xl font-semibold text-ink">Choose a new password</h1>
            <p className="mt-1.5 text-sm text-slateWarm">
              {PASSWORD_REQUIREMENT_COPY}
            </p>
          </div>
          <form onSubmit={handleSaveNewPassword} className="space-y-4">
            <PasswordInput
              id="reset-new-pw"
              label="New Password"
              value={newPassword}
              onChange={setNewPassword}
              autoComplete="new-password"
              placeholder="Enter a new password"
              showStrength
            />
            {error ? <p className="text-xs font-semibold text-wine">{error}</p> : null}
            {passwordUpdatedPendingSignOut ? (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleRetryPostResetSignOut()}
                className="w-full py-3.5 rounded-full bg-wine hover:bg-wineHover disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                {submitting ? 'Signing out...' : 'Retry sign out'}
              </button>
            ) : (
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 rounded-full bg-wine hover:bg-wineHover disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                {submitting ? 'Updating password...' : 'Update password & Log in'}
              </button>
            )}
          </form>
        </>
      ) : null}
    </div>
  );
}

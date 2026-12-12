import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ACADHUB_CONFIG, evaluatePasswordStrength, formatAuthError, PASSWORD_REQUIREMENT_COPY } from '@acadhub/shared';
import { PasswordInput } from '../../components/PasswordInput';
import { useSession } from '../../context/SessionContext';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

export function ResetPasswordPage() {
  const { accountExistsLocally, resetLocalPassword, showToast } = useSession();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [email, setEmail] = useState('');
  const [emailUnlocked, setEmailUnlocked] = useState(false);
  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [newPassword, setNewPassword] = useState('');
  const [cooldown, setCooldown] = useState<number>(ACADHUB_CONFIG.otpResendCooldownSeconds);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (step !== 2 || cooldown <= 0) return;
    const id = window.setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(id);
  }, [step, cooldown]);

  const handleSendReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim()) {
      setError('Enter your account email address.');
      return;
    }
    if (!isSupabaseConfigured && !accountExistsLocally(email.trim())) {
      setError('No active account found for that email address.');
      return;
    }
    if (supabase) {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim());
      if (resetErr) {
        setError(formatAuthError(resetErr.message));
        return;
      }
    }
    setCooldown(ACADHUB_CONFIG.otpResendCooldownSeconds);
    setStep(2);
  };

  const handleVerifyResetCode = async () => {
    const code = digits.join('');
    if (code.length < 6) {
      setError('Enter the 6-digit reset code sent to your email.');
      return;
    }
    setError(null);
    if (supabase) {
      const { error: otpErr } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: code,
        type: 'recovery'
      });
      if (otpErr) {
        setError(formatAuthError(otpErr.message));
        return;
      }
    }
    setStep(3);
  };

  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evaluatePasswordStrength(newPassword).isValid) {
      setError(PASSWORD_REQUIREMENT_COPY);
      return;
    }
    setError(null);
    if (supabase) {
      const { error: updateErr } = await supabase.auth.updateUser({ password: newPassword });
      if (updateErr) {
        setError(formatAuthError(updateErr.message));
        return;
      }
    } else {
      const res = resetLocalPassword(email.trim(), newPassword);
      if (!res.ok) {
        setError(res.error ?? 'Could not update password.');
        return;
      }
    }
    showToast('Password updated. You can now log in.');
    navigate('/auth/login', { replace: true });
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
              className="w-full py-3.5 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold cursor-pointer"
            >
              Send reset code
            </button>
          </form>
        </>
      ) : null}

      {step === 2 ? (
        <div className="space-y-6">
          <div className="flex items-center justify-between text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep(1);
              }}
              className="text-wine hover:underline cursor-pointer"
            >
              ← Back
            </button>
            <Link to="/auth/login" className="text-slateWarm hover:text-ink">
              Cancel &amp; log in
            </Link>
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
                type="text"
                inputMode="numeric"
                maxLength={1}
                value={d}
                onChange={(e) => {
                  const val = e.target.value.replace(/[^0-9]/g, '').slice(0, 1);
                  setDigits((prev) => prev.map((x, i) => (i === idx ? val : x)));
                }}
                className="w-11 h-13 text-center font-mono text-lg font-bold rounded-xl bg-body border-2 border-divider focus:outline-none focus:border-wine"
              />
            ))}
          </div>
          {error ? <p className="text-xs font-semibold text-wine text-center">{error}</p> : null}
          <button
            type="button"
            onClick={() => void handleVerifyResetCode()}
            className="w-full py-3.5 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold cursor-pointer"
          >
            Verify code
          </button>
          <div className="text-center">
            {cooldown > 0 ? (
              <span className="font-mono text-xs text-stoneWarm">
                Resend code in 0:{String(cooldown).padStart(2, '0')}
              </span>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  if (supabase && email) await supabase.auth.resetPasswordForEmail(email.trim());
                  setCooldown(ACADHUB_CONFIG.otpResendCooldownSeconds);
                  showToast(`New reset code sent to ${email}`);
                }}
                className="text-xs font-semibold text-wine hover:underline cursor-pointer"
              >
                Resend code
              </button>
            )}
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <>
          <div>
            <Link to="/auth/login" className="text-xs font-semibold text-wine hover:underline mb-3 inline-block">
              ← Back to log in
            </Link>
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
            <button
              type="submit"
              className="w-full py-3.5 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold cursor-pointer"
            >
              Update password &amp; Log in
            </button>
          </form>
        </>
      ) : null}
    </div>
  );
}

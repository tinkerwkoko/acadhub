export const OTP_CODE_LENGTH = 6;

export function extractOtpDigits(raw: string, length = OTP_CODE_LENGTH): string[] {
  const clean = raw.replace(/[^0-9]/g, '').slice(0, length);
  const digits = Array.from({ length }, () => '');
  for (let i = 0; i < clean.length; i++) {
    digits[i] = clean[i]!;
  }
  return digits;
}

export function isCompleteOtpCode(code: string, length = OTP_CODE_LENGTH): boolean {
  return new RegExp(`^\\d{${length}}$`).test(code);
}

/**
 * Pure guard controlling automatic OTP submission:
 * - Triggers automatically as soon as all 6 digits are entered.
 * - Blocks duplicate calls while a verification request is already in flight.
 * - Blocks automatic re-submission of an identical code that was already attempted
 *   (e.g. invalid or expired) until the user edits the digits or requests a new code.
 */
export function shouldAutoVerifyOtp(params: {
  code: string;
  hasEmail: boolean;
  isSubmitting: boolean;
  isVerified: boolean;
  lastAttemptedCode: string | null;
}): boolean {
  if (!params.hasEmail || params.isSubmitting || params.isVerified) {
    return false;
  }
  if (!isCompleteOtpCode(params.code)) {
    return false;
  }
  if (params.lastAttemptedCode === params.code) {
    return false;
  }
  return true;
}

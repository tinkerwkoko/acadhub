/**
 * Safe post-authentication & post-onboarding navigation helpers.
 * Prevents open redirects and ensures newly registered / onboarded accounts
 * always land on the Dashboard (/app) rather than inheriting a stale /app/settings
 * redirect captured during a prior user's sign-out or account deletion.
 */

export function isSafeInternalAppPath(raw: string | null | undefined): raw is string {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/app')) return false;
  if (trimmed.startsWith('//') || trimmed.includes('://')) return false;
  // Ensure path boundary is either exact "/app", "/app/...", "/app?...", or "/app#..."
  const nextChar = trimmed.charAt(4);
  if (nextChar && nextChar !== '/' && nextChar !== '?' && nextChar !== '#') {
    return false;
  }
  return true;
}

export function isSettingsPath(path: string | null | undefined): boolean {
  if (!path) return false;
  const pathname = path.trim().split(/[?#]/)[0] ?? '';
  return pathname === '/app/settings' || pathname.startsWith('/app/settings/');
}

/**
 * Returning user login destination: honors a safe internal /app path when present,
 * otherwise defaults to /app (Dashboard).
 */
export function resolvePostLoginDestination(rawNext: string | null | undefined): string {
  if (isSafeInternalAppPath(rawNext)) {
    return rawNext.trim();
  }
  return '/app';
}

/**
 * Unified post-authentication destination for both email/password and Google OAuth login.
 * Brand-new un-onboarded accounts are routed directly to `/onboarding` (preserving safe
 * non-settings `?next=` when supplied), while onboarded accounts go to `resolvePostLoginDestination`.
 */
export function resolvePostAuthDestination(params: {
  isFirstTimeOnboarding: boolean;
  rawNext: string | null | undefined;
}): string {
  if (params.isFirstTimeOnboarding) {
    const postOnb = resolvePostOnboardingDestination(params.rawNext);
    return postOnb === '/app'
      ? '/onboarding'
      : `/onboarding?next=${encodeURIComponent(postOnb)}`;
  }
  return resolvePostLoginDestination(params.rawNext);
}

/**
 * New-account signup / onboarding destination: newly registered accounts must land
 * on the Dashboard (/app) after completing onboarding — never /app/settings.
 */
export function resolvePostOnboardingDestination(rawNext: string | null | undefined): string {
  if (!isSafeInternalAppPath(rawNext)) {
    return '/app';
  }
  if (isSettingsPath(rawNext)) {
    return '/app';
  }
  return rawNext.trim();
}

/**
 * Computes the safe `next` query value to pass from Login -> Signup.
 * Never carries /app/settings over to a brand-new account registration flow.
 */
export function resolveSignupForwardNext(rawNext: string | null | undefined): string | null {
  if (!isSafeInternalAppPath(rawNext)) return null;
  if (isSettingsPath(rawNext)) return null;
  const trimmed = rawNext.trim();
  return trimmed === '/app' ? null : trimmed;
}

/**
 * Determines whether ProtectedRoute should preserve the current route in `?next=`
 * when redirecting an unauthenticated visitor to /auth/login.
 * Intentional sign-out or account deletion should redirect cleanly without poisoning `?next=`.
 */
export function shouldPreserveNextOnUnauthenticated(params: {
  pathname: string;
  intentionalSignOut: boolean;
}): boolean {
  if (params.intentionalSignOut) {
    return false;
  }
  return isSafeInternalAppPath(params.pathname);
}

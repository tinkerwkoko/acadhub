import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { AuthFrame, PapersWaiting } from './AuthFrame';
import { useSession } from '../../context/SessionContext';
import { isApiConfigured } from '../../lib/apiClient';
import { resolvePostAuthDestination } from '../../lib/navigationGuards';
import { isFirstTimeOnboardingProfile } from '../../lib/workspaceHydration';

export function resolveOAuthCallbackDestination(params: {
  isFirstTimeOnboarding: boolean;
  rawNext: string | null;
}): string {
  return resolvePostAuthDestination(params);
}

/**
 * Handles the Supabase Auth OAuth 2.0 PKCE callback (`/auth/callback`).
 * Waits for Supabase session exchange and authoritative backend profile hydration,
 * routing brand-new accounts to `/onboarding` and returning accounts directly to their
 * destination without triggering first-time personalization.
 */
export function OAuthCallbackPage() {
  const { isAuthenticated, authLoading, profile, profileError, refreshProfile } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [callbackError, setCallbackError] = useState<string | null>(null);

  const oauthError =
    searchParams.get('error_description') || searchParams.get('error');
  const rawNext = searchParams.get('next');

  useEffect(() => {
    if (oauthError) {
      setCallbackError(oauthError);
      return;
    }
    if (authLoading) return;

    if (!isAuthenticated) {
      // Allow a brief grace window for Supabase PKCE URL exchange to settle
      const timer = window.setTimeout(() => {
        setCallbackError('Google sign-in did not complete. Please try again.');
      }, 4500);
      return () => window.clearTimeout(timer);
    }

    // When backend API is configured, wait for authoritative profile hydration so
    // onboarding completion status is read from PostgreSQL (never guessed locally).
    if (isApiConfigured && !profile.backendHydrated) {
      return;
    }

    const destination = resolveOAuthCallbackDestination({
      isFirstTimeOnboarding: isFirstTimeOnboardingProfile(profile),
      rawNext
    });
    navigate(destination, { replace: true });
  }, [authLoading, isAuthenticated, oauthError, profile, rawNext, navigate]);

  if (callbackError || profileError) {
    return (
      <AuthFrame aside={<PapersWaiting />}>
        <h1 className="t-title text-oxblood">Google sign-in did not finish</h1>
        <p role="alert" className="auth-note mt-5">
          {callbackError ?? profileError}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {profileError && isAuthenticated ? (
            <button type="button" onClick={() => void refreshProfile()} className="btn btn-primary">
              Try again
            </button>
          ) : null}
          <Link to="/auth/login" className="btn btn-quiet">
            Back to log in
          </Link>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame aside={<PapersWaiting />}>
      <div role="status" aria-live="polite">
        <span className="block size-10 animate-spin rounded-full border-4 border-wineSoft border-t-wine motion-reduce:animate-none" />
        <h1 className="t-title mt-6 text-oxblood">Signing you in…</h1>
        <p className="mt-3 text-slateWarm">This takes a moment.</p>
      </div>
    </AuthFrame>
  );
}

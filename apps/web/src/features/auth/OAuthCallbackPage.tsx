import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useSession } from '../../context/SessionContext';
import { isApiConfigured } from '../../lib/apiClient';
import {
  resolvePostLoginDestination,
  resolvePostOnboardingDestination
} from '../../lib/navigationGuards';
import { isFirstTimeOnboardingProfile } from '../../lib/workspaceHydration';

export function resolveOAuthCallbackDestination(params: {
  isFirstTimeOnboarding: boolean;
  rawNext: string | null;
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
      <div className="card-float p-8 sm:p-10 text-center space-y-4">
        <h1 className="font-serif text-2xl font-semibold text-ink">
          Unable to finish Google sign-in
        </h1>
        <p role="alert" className="text-xs text-slateWarm">
          {callbackError ?? profileError}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {profileError && isAuthenticated ? (
            <button
              type="button"
              onClick={() => void refreshProfile()}
              className="px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
            >
              Retry loading account
            </button>
          ) : null}
          <Link
            to="/auth/login"
            className="px-5 py-2.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold"
          >
            Back to Log in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div role="status" aria-live="polite" className="card-float p-10 text-center space-y-4">
      <div className="w-8 h-8 mx-auto rounded-full border-2 border-wine/30 border-t-wine animate-spin motion-reduce:animate-none" />
      <div>
        <h1 className="font-serif text-2xl font-semibold text-ink">
          Completing Google sign-in...
        </h1>
        <p className="mt-1.5 text-xs text-slateWarm">
          Verifying your session and loading your account.
        </p>
      </div>
    </div>
  );
}

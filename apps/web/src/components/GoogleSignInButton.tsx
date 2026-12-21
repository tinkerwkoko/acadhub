import { useState } from 'react';
import { formatAuthError } from '@acadhub/shared';
import { buildGoogleOAuthRequestConfig } from '../lib/googleIdentity';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface GoogleSignInButtonProps {
  mode: 'signin' | 'signup';
  nextPath?: string | null;
  onSuccess?: (result: { isNewUser: boolean }) => void;
  onError?: (message: string) => void;
}

export function GoogleSignInButton({ mode, nextPath, onError }: GoogleSignInButtonProps) {
  const [redirecting, setRedirecting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleGoogleOAuth = async () => {
    if (redirecting) return;
    if (!isSupabaseConfigured || !supabase) {
      const msg = 'Authentication service is not configured.';
      setLocalError(msg);
      onError?.(msg);
      return;
    }

    setLocalError(null);
    setRedirecting(true);
    try {
      const oauthConfig = buildGoogleOAuthRequestConfig({
        origin: window.location.origin,
        nextPath
      });
      const { error } = await supabase.auth.signInWithOAuth(oauthConfig);
      if (error) {
        const formatted = formatAuthError(error.message);
        setLocalError(formatted);
        onError?.(formatted);
        setRedirecting(false);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start Google sign-in.';
      setLocalError(msg);
      onError?.(msg);
      setRedirecting(false);
    }
  };

  const buttonLabel = redirecting
    ? 'Opening Google account chooser...'
    : mode === 'signup'
      ? 'Continue with Google'
      : 'Sign in with Google';

  return (
    <div className="w-full space-y-2">
      <button
        type="button"
        disabled={redirecting || !isSupabaseConfigured}
        onClick={() => void handleGoogleOAuth()}
        className="w-full py-3 px-4 rounded-full bg-white hover:bg-oatSoft disabled:opacity-55 border border-divider text-ink text-sm font-semibold flex items-center justify-center gap-3 transition-colors cursor-pointer shadow-xs"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3c-1.07.72-2.45 1.14-4.06 1.14-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.29A7.18 7.18 0 0 1 4.9 12c0-.79.14-1.56.38-2.29v-3.1H1.28a12 12 0 0 0 0 10.78l4-3.1Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1C6.23 6.87 8.88 4.76 12 4.76Z"
          />
        </svg>
        <span>{buttonLabel}</span>
      </button>

      {localError ? (
        <p role="alert" className="text-xs font-semibold text-wine text-center">
          {localError}
        </p>
      ) : null}
    </div>
  );
}

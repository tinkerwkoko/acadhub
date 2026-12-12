import { useCallback, useEffect, useRef, useState } from 'react';
import { useSession } from '../context/SessionContext';
import {
  generateGoogleNonce,
  getGoogleClientId,
  loadGoogleIdentityScript,
  type GoogleCredentialResponse
} from '../lib/googleIdentity';

interface GoogleSignInButtonProps {
  mode: 'signin' | 'signup';
  onSuccess: (result: { isNewUser: boolean }) => void;
  onError?: (message: string) => void;
}

export function GoogleSignInButton({ mode, onSuccess, onError }: GoogleSignInButtonProps) {
  const { signInWithGoogleIdToken } = useSession();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const buttonSlotRef = useRef<HTMLDivElement | null>(null);
  const rawNonceRef = useRef<string>('');
  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);
  const signInRef = useRef(signInWithGoogleIdToken);

  onSuccessRef.current = onSuccess;
  onErrorRef.current = onError;
  signInRef.current = signInWithGoogleIdToken;

  const clientId = getGoogleClientId();
  const [scriptReady, setScriptReady] = useState(false);
  const [exchanging, setExchanging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [initTick, setInitTick] = useState(0);

  const reportError = useCallback((msg: string) => {
    setLocalError(msg);
    onErrorRef.current?.(msg);
  }, []);

  useEffect(() => {
    if (!clientId) return;

    let cancelled = false;

    const setupGoogleButton = async () => {
      try {
        const [gsi, { rawNonce, hashedNonce }] = await Promise.all([
          loadGoogleIdentityScript(),
          generateGoogleNonce()
        ]);

        if (cancelled) return;
        rawNonceRef.current = rawNonce;

        gsi.disableAutoSelect();
        gsi.initialize({
          client_id: clientId,
          nonce: hashedNonce,
          ux_mode: 'popup',
          auto_select: false,
          cancel_on_tap_outside: true,
          context: mode === 'signup' ? 'signup' : 'signin',
          callback: async (response: GoogleCredentialResponse) => {
            if (cancelled) return;

            if (!response?.credential) {
              reportError('Google sign-in was cancelled before completing. You can try again anytime.');
              setInitTick((n) => n + 1);
              return;
            }

            setLocalError(null);
            setExchanging(true);
            try {
              const res = await signInRef.current(response.credential, rawNonceRef.current);
              if (cancelled) return;
              if (!res.ok) {
                reportError(res.error ?? 'Unable to sign in with Google.');
                setInitTick((n) => n + 1);
                return;
              }
              onSuccessRef.current({ isNewUser: Boolean(res.isNewUser) });
            } catch (err) {
              if (!cancelled) {
                reportError(err instanceof Error ? err.message : 'Unable to complete Google sign-in.');
                setInitTick((n) => n + 1);
              }
            } finally {
              if (!cancelled) setExchanging(false);
            }
          }
        });

        const slot = buttonSlotRef.current;
        if (slot) {
          slot.innerHTML = '';
          const measuredWidth = wrapperRef.current?.clientWidth ?? 360;
          const clampedWidth = Math.max(220, Math.min(400, Math.floor(measuredWidth)));
          gsi.renderButton(slot, {
            type: 'standard',
            theme: 'outline',
            size: 'large',
            shape: 'pill',
            text: mode === 'signup' ? 'signup_with' : 'signin_with',
            logo_alignment: 'left',
            width: clampedWidth
          });
        }

        setScriptReady(true);
      } catch (err) {
        if (!cancelled) {
          reportError(
            err instanceof Error ? err.message : 'Unable to initialize Google Sign-In.'
          );
        }
      }
    };

    void setupGoogleButton();

    return () => {
      cancelled = true;
    };
  }, [clientId, mode, initTick, reportError]);

  if (!clientId) {
    return (
      <div className="w-full px-4 py-3 rounded-xl bg-body border border-divider text-xs text-slateWarm text-center">
        Google Sign-In requires <code className="font-mono text-ink">VITE_GOOGLE_CLIENT_ID</code> in{' '}
        <code className="font-mono text-ink">apps/web/.env.local</code>.
      </div>
    );
  }

  return (
    <div ref={wrapperRef} className="w-full space-y-2">
      <div className="relative flex justify-center min-h-[44px]">
        {!scriptReady && !localError ? (
          <div className="w-full max-w-[400px] h-[44px] rounded-full bg-body border border-divider flex items-center justify-center text-xs font-medium text-stoneWarm">
            Loading Google Sign-In...
          </div>
        ) : null}

        <div
          ref={buttonSlotRef}
          className={`flex justify-center w-full ${!scriptReady ? 'sr-only' : ''} ${
            exchanging ? 'pointer-events-none opacity-55' : ''
          }`}
        />

        {exchanging ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="px-4 py-1.5 rounded-full bg-white/95 border border-divider text-xs font-semibold text-ink shadow-sm">
              Signing in with Google...
            </span>
          </div>
        ) : null}
      </div>

      {localError ? <p className="text-xs font-semibold text-wine text-center">{localError}</p> : null}
    </div>
  );
}

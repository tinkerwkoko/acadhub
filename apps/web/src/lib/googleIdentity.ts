// Official Google Identity Services (GIS) helper for ID token sign-in with SHA-256 nonce validation.

export interface GoogleCredentialResponse {
  credential?: string;
  select_by?: string;
  clientId?: string;
}

export interface GoogleIdConfiguration {
  client_id: string;
  callback: (response: GoogleCredentialResponse) => void;
  nonce?: string;
  auto_select?: boolean;
  cancel_on_tap_outside?: boolean;
  ux_mode?: 'popup' | 'redirect';
  context?: 'signin' | 'signup' | 'use';
  use_fedcm_for_prompt?: boolean;
}

export interface GoogleRenderButtonOptions {
  type?: 'standard' | 'icon';
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'large' | 'medium' | 'small';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  shape?: 'rectangular' | 'pill' | 'circle' | 'square';
  logo_alignment?: 'left' | 'center';
  width?: number;
}

interface GoogleAccountsIdApi {
  initialize: (config: GoogleIdConfiguration) => void;
  renderButton: (parent: HTMLElement, options: GoogleRenderButtonOptions) => void;
  cancel: () => void;
  disableAutoSelect: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsIdApi;
      };
    };
  }
}

export const GOOGLE_GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

export function getGoogleClientId(): string {
  return ((import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '').trim();
}

export interface GoogleOAuthRequestConfig {
  provider: 'google';
  options: {
    redirectTo: string;
    queryParams: {
      prompt: 'select_account';
    };
  };
}

/**
 * Builds the Supabase OAuth 2.0 PKCE request options for Google Sign-In.
 * Always passes `prompt=select_account` (never `prompt=consent`) so every sign-in
 * lets the user choose which Google account to use without clearing their browser session.
 */
export function buildGoogleOAuthRequestConfig(params: {
  origin: string;
  nextPath?: string | null;
}): GoogleOAuthRequestConfig {
  const cleanOrigin = params.origin.replace(/\/+$/, '');
  const callbackUrl = new URL(`${cleanOrigin}/auth/callback`);
  if (params.nextPath && params.nextPath !== '/app') {
    callbackUrl.searchParams.set('next', params.nextPath);
  }
  return {
    provider: 'google',
    options: {
      redirectTo: callbackUrl.toString(),
      queryParams: {
        prompt: 'select_account'
      }
    }
  };
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Generates a cryptographically random raw nonce and its SHA-256 hex digest.
 * - Pass `hashedNonce` to `google.accounts.id.initialize({ nonce: hashedNonce })`.
 * - Pass `rawNonce` to `supabase.auth.signInWithIdToken({ provider: 'google', token, nonce: rawNonce })`.
 * Supabase hashes `rawNonce` server-side and verifies it matches the JWT `nonce` claim.
 */
export async function generateGoogleNonce(): Promise<{ rawNonce: string; hashedNonce: string }> {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const rawNonce = bytesToHex(randomBytes);
  const encoded = new TextEncoder().encode(rawNonce);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const hashedNonce = bytesToHex(new Uint8Array(digest));
  return { rawNonce, hashedNonce };
}

let scriptLoadPromise: Promise<GoogleAccountsIdApi> | null = null;

export function loadGoogleIdentityScript(): Promise<GoogleAccountsIdApi> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Sign-In is only available in the browser.'));
  }

  if (window.google?.accounts?.id) {
    return Promise.resolve(window.google.accounts.id);
  }

  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise<GoogleAccountsIdApi>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GOOGLE_GSI_SCRIPT_SRC}"]`);

    const onReady = () => {
      const api = window.google?.accounts?.id;
      if (api) {
        resolve(api);
      } else {
        scriptLoadPromise = null;
        reject(new Error('Google Identity Services loaded without accounts.id API.'));
      }
    };

    const onError = () => {
      scriptLoadPromise = null;
      reject(new Error('Unable to load Google Sign-In script. Check your internet connection or ad blocker.'));
    };

    if (existing) {
      if (window.google?.accounts?.id) {
        onReady();
        return;
      }
      existing.addEventListener('load', onReady, { once: true });
      existing.addEventListener('error', onError, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = GOOGLE_GSI_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.addEventListener('load', onReady, { once: true });
    script.addEventListener('error', onError, { once: true });
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

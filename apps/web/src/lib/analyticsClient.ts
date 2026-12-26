import {
  ANALYTICS_SCHEMA_VERSION,
  sanitizeAnalyticsProperties,
  type AnalyticsEventName,
  type AnalyticsFeatureArea,
  type OperationalTelemetryKind
} from '@acadhub/shared';
import { supabase } from './supabase';

const ANON_ID_KEY = 'acadhub_anon_id_v1';
const SESSION_ID_KEY = 'acadhub_session_id_v1';

interface QueuedEvent {
  eventId: string;
  eventName: AnalyticsEventName;
  schemaVersion: number;
  anonymousId: string | null;
  sessionId: string | null;
  appName: 'web';
  properties: Record<string, string | number | boolean | null>;
  timestamp: string;
}

const envApiBaseUrl = (
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_API_BASE_URL ?? ''
)
  .trim()
  .replace(/\/+$/, '');

let consentEnabled = true;
const queue: QueuedEvent[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let listenersAttached = false;

function makeUuid(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fallback below
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function getAnonymousId(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    let id = window.localStorage.getItem(ANON_ID_KEY);
    if (!id) {
      id = `anon_${makeUuid()}`;
      window.localStorage.setItem(ANON_ID_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

function getSessionId(): string | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    let id = window.sessionStorage.getItem(SESSION_ID_KEY);
    if (!id) {
      id = `sess_${makeUuid()}`;
      window.sessionStorage.setItem(SESSION_ID_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

async function getBearerToken(): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export function setAnalyticsConsent(enabled: boolean): void {
  consentEnabled = Boolean(enabled);
  if (!consentEnabled) {
    queue.length = 0;
  }
}

export async function flushAnalyticsQueue(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (!envApiBaseUrl || queue.length === 0) {
    queue.length = 0;
    return;
  }
  const batch = queue.splice(0, 25);
  try {
    const token = await getBearerToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    await fetch(`${envApiBaseUrl}/api/v1/analytics/events`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ events: batch }),
      keepalive: true
    });
  } catch {
    // Non-fatal: never interrupt student experience on analytics transport failure
  }
}

function ensureLifecycleFlushListeners(): void {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;

  const flushOnHide = () => {
    if (document.visibilityState === 'hidden') {
      void flushAnalyticsQueue();
    }
  };
  document.addEventListener('visibilitychange', flushOnHide);
  window.addEventListener('pagehide', () => {
    void flushAnalyticsQueue();
  });
}

export function trackAnalyticsEvent(
  eventName: AnalyticsEventName,
  properties?: Record<string, unknown>
): void {
  if (!consentEnabled || !envApiBaseUrl) return;
  ensureLifecycleFlushListeners();

  queue.push({
    eventId: makeUuid(),
    eventName,
    schemaVersion: ANALYTICS_SCHEMA_VERSION,
    anonymousId: getAnonymousId(),
    sessionId: getSessionId(),
    appName: 'web',
    properties: sanitizeAnalyticsProperties(properties),
    timestamp: new Date().toISOString()
  });

  if (queue.length >= 10) {
    void flushAnalyticsQueue();
  } else if (!flushTimer) {
    flushTimer = setTimeout(() => {
      void flushAnalyticsQueue();
    }, 2500);
  }
}

export function reportClientTelemetry(params: {
  eventKind: OperationalTelemetryKind;
  routePattern?: string;
  statusCode?: number;
  errorCode?: string;
  featureArea?: AnalyticsFeatureArea;
  metadata?: Record<string, unknown>;
}): void {
  if (!envApiBaseUrl) return;
  try {
    void fetch(`${envApiBaseUrl}/api/v1/analytics/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventKind: params.eventKind,
        appName: 'web',
        routePattern: params.routePattern?.slice(0, 160),
        statusCode: params.statusCode,
        errorCode: params.errorCode?.slice(0, 80),
        featureArea: params.featureArea,
        metadata: sanitizeAnalyticsProperties(params.metadata)
      }),
      keepalive: true
    }).catch(() => undefined);
  } catch {
    // Never throw
  }
}

export function trackVisitorEvent(
  eventName:
    | 'page_view'
    | 'landing_view'
    | 'cta_click'
    | 'signup_page_view'
    | 'login_page_view'
    | 'exit',
  pathOverride?: string
): void {
  if (!envApiBaseUrl || typeof window === 'undefined') return;
  try {
    const params = new URLSearchParams(window.location.search);
    const referrerDomain = (() => {
      if (!document.referrer) return null;
      try {
        return new URL(document.referrer).hostname.slice(0, 120);
      } catch {
        return null;
      }
    })();
    const width = window.innerWidth || 0;
    const deviceCategory =
      width > 0 && width < 768 ? 'mobile' : width >= 768 && width < 1024 ? 'tablet' : 'desktop';

    void fetch(`${envApiBaseUrl}/api/v1/analytics/visitors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: makeUuid(),
        visitorSessionId: getSessionId() ?? `anon_${makeUuid()}`,
        eventName,
        path: (pathOverride ?? window.location.pathname).slice(0, 240),
        referrerDomain,
        utmSource: params.get('utm_source')?.slice(0, 80) ?? null,
        utmMedium: params.get('utm_medium')?.slice(0, 80) ?? null,
        utmCampaign: params.get('utm_campaign')?.slice(0, 120) ?? null,
        utmTerm: params.get('utm_term')?.slice(0, 80) ?? null,
        utmContent: params.get('utm_content')?.slice(0, 80) ?? null,
        deviceCategory
      }),
      keepalive: true
    }).catch(() => undefined);
  } catch {
    // Non-fatal
  }
}

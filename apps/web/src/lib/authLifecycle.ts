import { formatAuthError } from '@acadhub/shared';

export const RECOVERY_FLOW_STORAGE_KEY = 'acadhub_recovery_flow_v1';
/** @deprecated Alias kept for backwards compatibility; marker now persists in localStorage. */
export const RECOVERY_FLOW_SESSION_KEY = RECOVERY_FLOW_STORAGE_KEY;
export const RECOVERY_TAB_ID_SESSION_KEY = 'acadhub_tab_id_v1';
export const NORMAL_LOGIN_IN_FLIGHT_STORAGE_KEY = 'acadhub_normal_login_lock_v1';
export const RECOVERY_BROADCAST_CHANNEL_NAME = 'acadhub_recovery_coord_v1';
export const RECOVERY_AUTH_LOCK_NAME = 'acadhub_auth_recovery_lock_v1';
export const AUTH_LISTENER_RECOVERY_OWNER = 'auth_listener';

/** Short TTL applied ONLY to unestablished (in-flight OTP) recovery markers. */
export const PENDING_RECOVERY_TTL_MS = 5 * 60 * 1000;
/**
 * Substantially longer fallback lease window (5 minutes) so normal browser
 * background-tab timer throttling (~60s) never expires an open tab's lease.
 * When BroadcastChannel is available, an expired heartbeat still triggers an
 * active liveness probe before assuming the owning tab closed.
 */
export const ACTIVE_TAB_LEASE_MS = 5 * 60 * 1000;
export const ACTIVE_TAB_HEARTBEAT_INTERVAL_MS = 15_000;
export const LIVENESS_PROBE_TIMEOUT_MS = 200;
export const NORMAL_LOGIN_IN_FLIGHT_TTL_MS = 15_000;

export interface RecoveryMarker {
  markerId?: string;
  version?: number;
  owner: string;
  tabId: string;
  instanceId?: string;
  sessionEstablished: boolean;
  startedAtMs: number;
  expiresAtMs?: number;
  lastActiveAtMs: number;
  abandoned: boolean;
}

export interface BroadcastChannelLike {
  postMessage: (message: unknown) => void;
  close: () => void;
  addEventListener?: (type: 'message', listener: (event: { data: unknown }) => void) => void;
  removeEventListener?: (type: 'message', listener: (event: { data: unknown }) => void) => void;
  onmessage?: ((event: { data: unknown }) => void) | null;
}

export interface WebLockManagerLike {
  request: <T>(name: string, callback: () => Promise<T> | T) => Promise<T>;
}

export interface WindowEventTargetLike {
  addEventListener: (type: string, listener: (event: unknown) => void) => void;
  removeEventListener: (type: string, listener: (event: unknown) => void) => void;
}

export interface DocumentEventTargetLike extends WindowEventTargetLike {
  visibilityState?: string;
}

export type SignOutStatus = 'global_signed_out' | 'local_signed_out' | 'failed';

export interface SignOutResult {
  status: SignOutStatus;
  ok: boolean;
  localCleared: boolean;
  scope: 'local' | 'global';
  error?: string;
}

export interface SupabaseAuthSignOutClient {
  signOut: (options?: { scope?: 'local' | 'global' }) => Promise<{ error: { message?: string } | null }>;
}

export interface SessionUserLike {
  email?: string;
  user_metadata?: Record<string, unknown>;
}

export interface AuthSessionLike {
  access_token?: string;
  user?: SessionUserLike | null;
}

export type AuthChangeCallback = (event: string, session: AuthSessionLike | null) => void;

export interface SupabaseAuthLifecycleClient extends SupabaseAuthSignOutClient {
  getSession: () => Promise<{ data: { session: AuthSessionLike | null }; error?: { message?: string } | null }>;
  onAuthStateChange: (callback: AuthChangeCallback) => {
    data: { subscription: { unsubscribe: () => void } };
  };
  signInWithPassword: (credentials: { email: string; password: string }) => Promise<{
    data: { user: SessionUserLike | null; session?: AuthSessionLike | null };
    error: { message?: string } | null;
  }>;
  signInWithIdToken: (credentials: { provider: 'google'; token: string; nonce: string }) => Promise<{
    data: { user: SessionUserLike | null; session?: AuthSessionLike | null };
    error: { message?: string } | null;
  }>;
  verifyOtp: (params: { email: string; token: string; type: 'recovery' }) => Promise<{
    data?: { user?: SessionUserLike | null; session?: AuthSessionLike | null };
    error: { message?: string } | null;
  }>;
  updateUser: (attributes: { password: string }) => Promise<{
    data?: { user?: SessionUserLike | null };
    error: { message?: string } | null;
  }>;
}

function getDefaultLocalStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function getDefaultSessionStorage(): Storage | null {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}

function getDefaultRecoveryStorage(): Storage | null {
  return getDefaultLocalStorage() ?? getDefaultSessionStorage();
}

let ownerTokenCounter = 0;
let tabTokenCounter = 0;
let instanceTokenCounter = 0;
let markerIdCounter = 0;

export function createRecoveryOwnerToken(prefix = 'reset_page'): string {
  ownerTokenCounter += 1;
  return `${prefix}_${Date.now()}_${ownerTokenCounter}`;
}

/**
 * Creates a strictly in-memory runtime instance ID (never persisted in sessionStorage)
 * so duplicated browser tabs that clone sessionStorage still have distinct identities.
 */
export function createTabInstanceId(): string {
  instanceTokenCounter += 1;
  return `inst_${Date.now()}_${instanceTokenCounter}_${Math.random().toString(36).slice(2, 8)}`;
}

function createRecoveryMarkerId(): string {
  markerIdCounter += 1;
  return `rm_${Date.now()}_${markerIdCounter}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getOrCreateTabId(
  tabSessionStorage: Storage | null = getDefaultSessionStorage()
): { tabId: string; persisted: boolean } {
  if (tabSessionStorage) {
    try {
      const existing = tabSessionStorage.getItem(RECOVERY_TAB_ID_SESSION_KEY);
      if (existing && existing.trim()) {
        return { tabId: existing, persisted: true };
      }
      tabTokenCounter += 1;
      const generated = `tab_${Date.now()}_${tabTokenCounter}_${Math.random().toString(36).slice(2, 8)}`;
      tabSessionStorage.setItem(RECOVERY_TAB_ID_SESSION_KEY, generated);
      return { tabId: generated, persisted: true };
    } catch {
      // Fall back to ephemeral in-memory tab ID
    }
  }
  tabTokenCounter += 1;
  return {
    tabId: `ephemeral_tab_${Date.now()}_${tabTokenCounter}`,
    persisted: false
  };
}

function parseRawRecoveryMarker(raw: string | null, fallbackTabId: string, nowMs: number): RecoveryMarker | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<RecoveryMarker>;
    if (!parsed || typeof parsed.owner !== 'string' || typeof parsed.sessionEstablished !== 'boolean') {
      return null;
    }
    const startedAtMs = typeof parsed.startedAtMs === 'number' ? parsed.startedAtMs : nowMs;
    const expiresAtMs = parsed.sessionEstablished
      ? undefined
      : typeof parsed.expiresAtMs === 'number'
        ? parsed.expiresAtMs
        : startedAtMs + PENDING_RECOVERY_TTL_MS;
    const lastActiveAtMs = typeof parsed.lastActiveAtMs === 'number' ? parsed.lastActiveAtMs : startedAtMs;
    const tabId = typeof parsed.tabId === 'string' && parsed.tabId.trim() ? parsed.tabId : fallbackTabId;
    const abandoned = parsed.abandoned === true;
    const markerId =
      typeof parsed.markerId === 'string' && parsed.markerId.trim() ? parsed.markerId : undefined;
    const version = typeof parsed.version === 'number' && Number.isFinite(parsed.version) ? parsed.version : undefined;
    const instanceId =
      typeof parsed.instanceId === 'string' && parsed.instanceId.trim() ? parsed.instanceId : undefined;

    return {
      ...(markerId ? { markerId } : {}),
      ...(version !== undefined ? { version } : {}),
      owner: parsed.owner,
      tabId,
      ...(instanceId ? { instanceId } : {}),
      sessionEstablished: parsed.sessionEstablished,
      startedAtMs,
      expiresAtMs,
      lastActiveAtMs,
      abandoned
    };
  } catch {
    return null;
  }
}

/**
 * Compares recovery marker identity, version, lifecycle phase, and ownership.
 * Ignores volatile fields (`lastActiveAtMs`, `abandoned`) so heartbeats or unload
 * flags on the same recovery flow do not look like a different recovery flow, while
 * any newer flow (`markerId`), promotion (`version`/`sessionEstablished`), or owner
 * change is detected reliably.
 */
export function isSameRecoveryMarker(a: RecoveryMarker | null, b: RecoveryMarker | null): boolean {
  if (!a || !b) return false;
  if (a.markerId || b.markerId) {
    return (
      a.markerId === b.markerId &&
      a.version === b.version &&
      a.owner === b.owner &&
      a.tabId === b.tabId &&
      a.instanceId === b.instanceId &&
      a.sessionEstablished === b.sessionEstablished
    );
  }
  return (
    a.owner === b.owner &&
    a.tabId === b.tabId &&
    a.instanceId === b.instanceId &&
    a.startedAtMs === b.startedAtMs &&
    a.sessionEstablished === b.sessionEstablished
  );
}

function isMarkerOwnedByActor(
  marker: RecoveryMarker,
  tabId: string,
  instanceId?: string
): boolean {
  if (marker.instanceId) {
    return Boolean(instanceId && marker.instanceId === instanceId);
  }
  return Boolean(marker.tabId && marker.tabId === tabId);
}

function writeRecoveryMarker(
  marker: RecoveryMarker,
  storage: Storage | null = getDefaultRecoveryStorage()
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(RECOVERY_FLOW_STORAGE_KEY, JSON.stringify(marker));
    return true;
  } catch {
    return false;
  }
}

function readRawRecoveryMarkerUnpruned(
  storage: Storage | null,
  nowMs: number
): { raw: string; marker: RecoveryMarker } | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(RECOVERY_FLOW_STORAGE_KEY);
    if (!raw) return null;
    const marker = parseRawRecoveryMarker(raw, '', nowMs);
    if (!marker) return null;
    return { raw, marker };
  } catch {
    return null;
  }
}

/**
 * Safely migrates any legacy sessionStorage recovery marker into localStorage
 * and removes the legacy sessionStorage key ONLY when migration succeeded or the
 * legacy marker was corrupt/expired (so storage quota errors never lose a marker).
 */
export function migrateLegacySessionRecoveryMarker(params?: {
  storage?: Storage | null;
  legacySessionStorage?: Storage | null;
  tabId?: string;
  nowMs?: number;
}): void {
  const storage = params?.storage !== undefined ? params.storage : getDefaultRecoveryStorage();
  const legacyStorage =
    params?.legacySessionStorage !== undefined ? params.legacySessionStorage : getDefaultSessionStorage();
  const nowMs = params?.nowMs ?? Date.now();
  const fallbackTabId = params?.tabId ?? getOrCreateTabId(legacyStorage).tabId;

  if (!legacyStorage || legacyStorage === storage) return;

  try {
    const legacyRaw = legacyStorage.getItem(RECOVERY_FLOW_STORAGE_KEY);
    if (!legacyRaw) return;

    const legacyMarker = parseRawRecoveryMarker(legacyRaw, fallbackTabId, nowMs);
    if (!legacyMarker) {
      legacyStorage.removeItem(RECOVERY_FLOW_STORAGE_KEY);
      return;
    }
    if (
      !legacyMarker.sessionEstablished &&
      typeof legacyMarker.expiresAtMs === 'number' &&
      nowMs >= legacyMarker.expiresAtMs
    ) {
      // Compare-and-remove so we never delete a concurrently promoted legacy marker.
      if (legacyStorage.getItem(RECOVERY_FLOW_STORAGE_KEY) === legacyRaw) {
        legacyStorage.removeItem(RECOVERY_FLOW_STORAGE_KEY);
      }
      return;
    }

    if (!storage) return;

    const existing = readRecoveryMarker(storage, { nowMs });
    if (!existing || (!existing.sessionEstablished && legacyMarker.sessionEstablished)) {
      const migrated = writeRecoveryMarker(
        {
          ...legacyMarker,
          markerId: legacyMarker.markerId ?? createRecoveryMarkerId(),
          version: legacyMarker.version ?? (legacyMarker.sessionEstablished ? 2 : 1),
          tabId: legacyMarker.tabId || fallbackTabId,
          lastActiveAtMs: nowMs
        },
        storage
      );
      if (migrated && legacyStorage.getItem(RECOVERY_FLOW_STORAGE_KEY) === legacyRaw) {
        legacyStorage.removeItem(RECOVERY_FLOW_STORAGE_KEY);
      }
    } else if (legacyStorage.getItem(RECOVERY_FLOW_STORAGE_KEY) === legacyRaw) {
      legacyStorage.removeItem(RECOVERY_FLOW_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function readRecoveryMarker(
  storage: Storage | null = getDefaultRecoveryStorage(),
  options?: { nowMs?: number }
): RecoveryMarker | null {
  if (!storage) return null;
  const nowMs = options?.nowMs ?? Date.now();
  try {
    const raw = storage.getItem(RECOVERY_FLOW_STORAGE_KEY);
    const marker = parseRawRecoveryMarker(raw, '', nowMs);
    if (!marker) return null;

    // Unestablished markers expire after PENDING_RECOVERY_TTL_MS so a crash mid-OTP
    // never wedges an ordinary session. Established markers NEVER expire on wall-clock TTL.
    if (!marker.sessionEstablished && typeof marker.expiresAtMs === 'number' && nowMs >= marker.expiresAtMs) {
      // Compare-and-remove: re-read before removing so an interleaved promotion to
      // sessionEstablished=true (or replacement by a newer marker) is never deleted.
      const latestRaw = storage.getItem(RECOVERY_FLOW_STORAGE_KEY);
      if (latestRaw === raw) {
        storage.removeItem(RECOVERY_FLOW_STORAGE_KEY);
        return null;
      }
      const latestMarker = parseRawRecoveryMarker(latestRaw, '', nowMs);
      if (
        latestMarker &&
        (latestMarker.sessionEstablished ||
          typeof latestMarker.expiresAtMs !== 'number' ||
          nowMs < latestMarker.expiresAtMs)
      ) {
        return latestMarker;
      }
      return null;
    }

    return marker;
  } catch {
    return null;
  }
}

export function isRecoveryFlowMarked(
  storage: Storage | null = getDefaultRecoveryStorage(),
  options?: { nowMs?: number }
): boolean {
  return readRecoveryMarker(storage, options) !== null;
}

export function hasEstablishedRecoverySession(
  storage: Storage | null = getDefaultRecoveryStorage(),
  options?: { nowMs?: number }
): boolean {
  return readRecoveryMarker(storage, options)?.sessionEstablished === true;
}

/**
 * Records that a recovery flow has been initiated by `owner` (right before
 * calling `verifyOtp({ type: 'recovery' })`).
 * Preserves an already-established recovery marker so an unrelated caller cannot
 * downgrade an active recovery session back to unestablished.
 */
export function markRecoveryFlowStarted(
  owner: string,
  storage: Storage | null = getDefaultRecoveryStorage(),
  options?: { tabId?: string; instanceId?: string; nowMs?: number; fallbackStorage?: Storage | null }
): RecoveryMarker {
  const nowMs = options?.nowMs ?? Date.now();
  const existing = readRecoveryMarker(storage, { nowMs });
  if (existing?.sessionEstablished) {
    return existing;
  }
  const tabId = options?.tabId ?? getOrCreateTabId().tabId;
  const marker: RecoveryMarker = {
    markerId: createRecoveryMarkerId(),
    version: 1,
    owner,
    tabId,
    ...(options?.instanceId ? { instanceId: options.instanceId } : {}),
    sessionEstablished: false,
    startedAtMs: nowMs,
    expiresAtMs: nowMs + PENDING_RECOVERY_TTL_MS,
    lastActiveAtMs: nowMs,
    abandoned: false
  };
  const wrote = writeRecoveryMarker(marker, storage);
  if (!wrote && options?.fallbackStorage && options.fallbackStorage !== storage) {
    writeRecoveryMarker(marker, options.fallbackStorage);
  }
  return marker;
}

/**
 * Records that Supabase Auth has established a temporary recovery session
 * (either via `PASSWORD_RECOVERY` auth event or successful recovery `verifyOtp`).
 * Established markers have no wall-clock expiry so they survive browser restarts
 * as long as Supabase persists the recovery session in localStorage.
 *
 * Reads the unpruned raw marker first so promoting a pending marker near its TTL
 * boundary happens directly in place without an intermediate removeItem gap.
 */
export function markRecoverySessionEstablished(
  owner: string,
  storage: Storage | null = getDefaultRecoveryStorage(),
  options?: { tabId?: string; instanceId?: string; nowMs?: number; fallbackStorage?: Storage | null }
): RecoveryMarker {
  const nowMs = options?.nowMs ?? Date.now();
  const existingEntry =
    readRawRecoveryMarkerUnpruned(storage, nowMs) ??
    (options?.fallbackStorage && options.fallbackStorage !== storage
      ? readRawRecoveryMarkerUnpruned(options.fallbackStorage, nowMs)
      : null);
  const existing = existingEntry?.marker ?? null;
  const sameFlowPending =
    existing !== null &&
    !existing.sessionEstablished &&
    (owner === AUTH_LISTENER_RECOVERY_OWNER || existing.owner === owner) &&
    (!options?.instanceId || !existing.instanceId || existing.instanceId === options.instanceId);
  const sameFlowEstablished =
    existing !== null &&
    existing.sessionEstablished &&
    (owner === AUTH_LISTENER_RECOVERY_OWNER || existing.owner === owner) &&
    (!options?.instanceId || !existing.instanceId || existing.instanceId === options.instanceId);

  const resolvedOwner =
    (sameFlowPending || sameFlowEstablished) && existing?.owner && owner === AUTH_LISTENER_RECOVERY_OWNER
      ? existing.owner
      : owner;
  const tabId = options?.tabId ?? (existing?.tabId || getOrCreateTabId().tabId);
  const instanceId = options?.instanceId ?? (sameFlowPending || sameFlowEstablished ? existing?.instanceId : undefined);
  const markerId = sameFlowPending || sameFlowEstablished ? existing?.markerId ?? createRecoveryMarkerId() : createRecoveryMarkerId();
  const version = sameFlowPending
    ? (existing?.version ?? 1) + 1
    : sameFlowEstablished
      ? existing?.version ?? 2
      : 2;

  const marker: RecoveryMarker = {
    markerId,
    version,
    owner: resolvedOwner,
    tabId,
    ...(instanceId ? { instanceId } : {}),
    sessionEstablished: true,
    startedAtMs: sameFlowPending || sameFlowEstablished ? existing?.startedAtMs ?? nowMs : nowMs,
    lastActiveAtMs: nowMs,
    abandoned: false
  };
  const wrote = writeRecoveryMarker(marker, storage);
  if (!wrote && options?.fallbackStorage && options.fallbackStorage !== storage) {
    writeRecoveryMarker(marker, options.fallbackStorage);
  }
  return marker;
}

/**
 * Refreshes the active-tab heartbeat lease ONLY if this tab/instance still owns the marker.
 */
export function refreshRecoveryMarkerHeartbeat(
  tabId: string,
  storage: Storage | null = getDefaultRecoveryStorage(),
  nowMs: number = Date.now(),
  options?: { instanceId?: string; fallbackStorage?: Storage | null }
): boolean {
  const existingPrimary = readRecoveryMarker(storage, { nowMs });
  if (existingPrimary) {
    if (!isMarkerOwnedByActor(existingPrimary, tabId, options?.instanceId) || existingPrimary.abandoned) {
      return false;
    }
    return writeRecoveryMarker({ ...existingPrimary, lastActiveAtMs: nowMs }, storage);
  }
  if (options?.fallbackStorage && options.fallbackStorage !== storage) {
    const existingFallback = readRecoveryMarker(options.fallbackStorage, { nowMs });
    if (!existingFallback || !isMarkerOwnedByActor(existingFallback, tabId, options.instanceId) || existingFallback.abandoned) {
      return false;
    }
    return writeRecoveryMarker({ ...existingFallback, lastActiveAtMs: nowMs }, options.fallbackStorage);
  }
  return false;
}

/**
 * Synchronously marks the recovery marker as abandoned on tab/browser unload (`pagehide`)
 * ONLY when this exact tab/instance owns the marker, so a duplicated or observer tab
 * closing never marks another tab's active recovery flow abandoned.
 */
export function markRecoveryMarkerAbandonedForTab(
  tabId: string,
  storage: Storage | null = getDefaultRecoveryStorage(),
  nowMs: number = Date.now(),
  options?: { instanceId?: string; fallbackStorage?: Storage | null }
): boolean {
  const existingPrimary = readRecoveryMarker(storage, { nowMs });
  if (existingPrimary) {
    if (!isMarkerOwnedByActor(existingPrimary, tabId, options?.instanceId)) {
      return false;
    }
    return writeRecoveryMarker({ ...existingPrimary, abandoned: true, lastActiveAtMs: 0 }, storage);
  }
  if (options?.fallbackStorage && options.fallbackStorage !== storage) {
    const existingFallback = readRecoveryMarker(options.fallbackStorage, { nowMs });
    if (!existingFallback || !isMarkerOwnedByActor(existingFallback, tabId, options.instanceId)) {
      return false;
    }
    return writeRecoveryMarker({ ...existingFallback, abandoned: true, lastActiveAtMs: 0 }, options.fallbackStorage);
  }
  return false;
}

/**
 * Returns true when another tab/instance currently appears to own an active,
 * non-abandoned recovery flow (within the fallback heartbeat lease window), or
 * when safe cross-tab ownership cannot be confirmed (including duplicated tabs
 * sharing a cloned sessionStorage tabId or unavailable sessionStorage).
 */
export function isOtherTabActivelyOwningRecovery(params: {
  marker: RecoveryMarker | null;
  currentTabId: string;
  currentInstanceId?: string;
  tabIdPersisted?: boolean;
  nowMs?: number;
}): boolean {
  const { marker, currentTabId, currentInstanceId } = params;
  if (!marker) return false;
  if (marker.abandoned) return false;

  const nowMs = params.nowMs ?? Date.now();
  const leaseStillFresh = nowMs - marker.lastActiveAtMs < ACTIVE_TAB_LEASE_MS;
  if (!leaseStillFresh) {
    return false;
  }

  // Per-runtime instanceId distinguishes duplicated tabs that cloned sessionStorage.
  if (marker.instanceId) {
    if (currentInstanceId && marker.instanceId === currentInstanceId) {
      return false;
    }
    return true;
  }

  // If this tab cannot reliably verify its own tab identity via sessionStorage,
  // fail closed by assuming another tab may own the fresh lease rather than destroying it.
  if (params.tabIdPersisted === false) {
    return true;
  }

  // Legacy markers without a tabId are treated as abandoned only after lease expiry.
  if (!marker.tabId) {
    return true;
  }

  return marker.tabId !== currentTabId;
}

/**
 * Clears the recovery marker unconditionally (and removes any legacy/fallback sessionStorage entry).
 * Only call after confirmed replacement with a fresh non-recovery login/signup or confirmed
 * account deletion. For async sign-out cleanup, prefer `clearRecoveryMarkerIfMatching`.
 */
export function clearRecoveryMarker(
  storage: Storage | null = getDefaultRecoveryStorage(),
  legacySessionStorage: Storage | null = getDefaultSessionStorage()
): void {
  if (storage) {
    try {
      storage.removeItem(RECOVERY_FLOW_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  if (legacySessionStorage && legacySessionStorage !== storage) {
    try {
      legacySessionStorage.removeItem(RECOVERY_FLOW_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

/**
 * Clears the recovery marker ONLY if the stored marker's identity, version, lifecycle
 * phase, and ownership still match `expectedMarker`. Prevents a stale async sign-out
 * in Tab 1 from ever deleting a newer recovery marker created by Tab 2.
 */
export function clearRecoveryMarkerIfMatching(
  expectedMarker: RecoveryMarker | null,
  storage: Storage | null = getDefaultRecoveryStorage(),
  options?: { nowMs?: number; legacySessionStorage?: Storage | null }
): boolean {
  if (!expectedMarker) {
    return false;
  }
  const nowMs = options?.nowMs ?? Date.now();
  let clearedAny = false;

  const tryRemoveFrom = (target: Storage | null | undefined) => {
    if (!target) return;
    try {
      const entry = readRawRecoveryMarkerUnpruned(target, nowMs);
      if (!entry) return;
      if (!isSameRecoveryMarker(entry.marker, expectedMarker)) {
        return;
      }
      if (target.getItem(RECOVERY_FLOW_STORAGE_KEY) === entry.raw) {
        target.removeItem(RECOVERY_FLOW_STORAGE_KEY);
        clearedAny = true;
      }
    } catch {
      // Ignore storage errors
    }
  };

  tryRemoveFrom(storage);
  if (options?.legacySessionStorage && options.legacySessionStorage !== storage) {
    tryRemoveFrom(options.legacySessionStorage);
  }
  return clearedAny;
}

/**
 * Clears an unestablished recovery marker ONLY if `owner` still owns it and it has
 * not been promoted to `sessionEstablished: true`.
 */
export function clearRecoveryMarkerIfUnestablishedOwner(
  owner: string,
  storage: Storage | null = getDefaultRecoveryStorage(),
  options?: { nowMs?: number; legacySessionStorage?: Storage | null; instanceId?: string }
): boolean {
  const nowMs = options?.nowMs ?? Date.now();
  let cleared = false;

  const tryClearFrom = (target: Storage | null | undefined) => {
    if (!target) return;
    try {
      const entry = readRawRecoveryMarkerUnpruned(target, nowMs);
      if (!entry) return;
      const existing = entry.marker;
      if (existing.owner !== owner || existing.sessionEstablished) {
        return;
      }
      if (options?.instanceId && existing.instanceId && existing.instanceId !== options.instanceId) {
        return;
      }
      if (target.getItem(RECOVERY_FLOW_STORAGE_KEY) === entry.raw) {
        target.removeItem(RECOVERY_FLOW_STORAGE_KEY);
        cleared = true;
      }
    } catch {
      // Ignore storage errors
    }
  };

  tryClearFrom(storage);
  if (options?.legacySessionStorage && options.legacySessionStorage !== storage) {
    tryClearFrom(options.legacySessionStorage);
  }
  return cleared;
}

interface NormalLoginInFlightRecord {
  instanceId: string;
  expiresAtMs: number;
}

function markCrossTabNormalLoginStarted(
  storage: Storage | null,
  instanceId: string,
  nowMs: number
): void {
  if (!storage) return;
  try {
    const record: NormalLoginInFlightRecord = {
      instanceId,
      expiresAtMs: nowMs + NORMAL_LOGIN_IN_FLIGHT_TTL_MS
    };
    storage.setItem(NORMAL_LOGIN_IN_FLIGHT_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage errors
  }
}

function clearCrossTabNormalLoginStarted(
  storage: Storage | null,
  instanceId: string
): void {
  if (!storage) return;
  try {
    const raw = storage.getItem(NORMAL_LOGIN_IN_FLIGHT_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<NormalLoginInFlightRecord>;
    if (parsed?.instanceId === instanceId) {
      storage.removeItem(NORMAL_LOGIN_IN_FLIGHT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function hasOtherTabNormalLoginInFlight(
  storage: Storage | null,
  currentInstanceId: string,
  nowMs: number
): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(NORMAL_LOGIN_IN_FLIGHT_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<NormalLoginInFlightRecord>;
    if (
      !parsed ||
      typeof parsed.instanceId !== 'string' ||
      typeof parsed.expiresAtMs !== 'number'
    ) {
      return false;
    }
    if (nowMs >= parsed.expiresAtMs) {
      if (storage.getItem(NORMAL_LOGIN_IN_FLIGHT_STORAGE_KEY) === raw) {
        storage.removeItem(NORMAL_LOGIN_IN_FLIGHT_STORAGE_KEY);
      }
      return false;
    }
    return parsed.instanceId !== currentInstanceId;
  } catch {
    return false;
  }
}

function decodeBase64UrlToUtf8(segment: string): string | null {
  try {
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLength);
    if (typeof atob === 'function') {
      const binary = atob(padded);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      return new TextDecoder().decode(bytes);
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(padded, 'base64').toString('utf8');
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Defense-in-depth inspection of Supabase GoTrue JWT `amr` (Authentication Methods
 * References) claim. Returns true if the token explicitly records `recovery` as its
 * latest authentication method. Never assumes `amr` is always present or preserved
 * across token refreshes; the persistent localStorage recovery marker remains primary.
 */
export function isRecoveryAccessToken(accessToken?: string | null): boolean {
  if (!accessToken || typeof accessToken !== 'string') return false;
  const parts = accessToken.trim().split('.');
  if (parts.length !== 3 || !parts[1]) return false;

  const json = decodeBase64UrlToUtf8(parts[1]);
  if (!json) return false;

  let payload: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object') return false;
    payload = parsed as Record<string, unknown>;
  } catch {
    return false;
  }

  if (!Array.isArray(payload.amr) || payload.amr.length === 0) {
    return false;
  }

  type AmrEntry = { method: string; timestamp?: number };
  const entries: AmrEntry[] = [];
  for (const item of payload.amr) {
    if (item && typeof item === 'object' && typeof (item as { method?: unknown }).method === 'string') {
      const rawTs = (item as { timestamp?: unknown }).timestamp;
      entries.push({
        method: ((item as { method: string }).method).toLowerCase(),
        timestamp: typeof rawTs === 'number' ? rawTs : undefined
      });
    } else if (typeof item === 'string') {
      entries.push({ method: item.toLowerCase() });
    }
  }
  if (entries.length === 0) return false;

  const hasTimestamps = entries.some((e) => typeof e.timestamp === 'number');
  if (hasTimestamps) {
    let latest = entries[0]!;
    for (const entry of entries) {
      if ((entry.timestamp ?? -Infinity) >= (latest.timestamp ?? -Infinity)) {
        latest = entry;
      }
    }
    return latest.method === 'recovery';
  }

  return entries[entries.length - 1]!.method === 'recovery';
}

export type ResetPageUnmountAction = 'terminate_local_session' | 'defer_to_active_update' | 'noop';

/**
 * Determines what ResetPasswordPage's unmount cleanup should do without breaking
 * React StrictMode, without prematurely clearing an unresolved recovery OTP marker,
 * and without killing the recovery session while a password update is in flight.
 */
export function resolveResetPageUnmountAction(params: {
  hasLocalRecoverySession: boolean;
  isPasswordUpdateInFlight?: boolean;
  storage?: Storage | null;
}): ResetPageUnmountAction {
  if (params.isPasswordUpdateInFlight) {
    return 'defer_to_active_update';
  }
  if (params.hasLocalRecoverySession) {
    return 'terminate_local_session';
  }
  // Never clear a pending (!sessionEstablished) recovery marker on unmount:
  // if verifyOtp is in flight, its own resolution/error handler owns cleanup.
  return 'noop';
}

/**
 * Executes Supabase sign-out while inspecting `{ error }`.
 * Distinguishes confirmed global sign-out, confirmed local sign-out (including
 * local fallback after a failed global attempt), and complete sign-out failure.
 */
export async function executeSupabaseSignOut(
  authClient: SupabaseAuthSignOutClient | null,
  scope: 'local' | 'global' = 'global'
): Promise<SignOutResult> {
  if (!authClient) {
    return {
      status: scope === 'global' ? 'global_signed_out' : 'local_signed_out',
      ok: true,
      localCleared: true,
      scope
    };
  }

  let primaryErrorMessage: string | null = null;
  try {
    const { error } = await authClient.signOut({ scope });
    if (!error) {
      return {
        status: scope === 'global' ? 'global_signed_out' : 'local_signed_out',
        ok: true,
        localCleared: true,
        scope
      };
    }
    primaryErrorMessage = formatAuthError(error.message || 'Unable to sign out right now.');
  } catch (err) {
    primaryErrorMessage = formatAuthError(
      err instanceof Error ? err.message : 'Unable to sign out right now.'
    );
  }

  if (scope === 'global') {
    let localCleared = false;
    try {
      const { error: localErr } = await authClient.signOut({ scope: 'local' });
      localCleared = !localErr;
    } catch {
      localCleared = false;
    }
    return {
      status: localCleared ? 'local_signed_out' : 'failed',
      ok: false,
      localCleared,
      scope: 'global',
      error: primaryErrorMessage
    };
  }

  return {
    status: 'failed',
    ok: false,
    localCleared: false,
    scope: 'local',
    error: primaryErrorMessage
  };
}

export function describeSignOutOutcome(
  result: SignOutResult,
  context: 'standard' | 'password_reset'
): string {
  if (context === 'password_reset') {
    if (result.status === 'global_signed_out') {
      return 'Password updated and all sessions signed out. Please log in with your new password.';
    }
    if (result.status === 'local_signed_out') {
      return 'Password updated and signed out on this device, but other active sessions could not be revoked automatically.';
    }
    return 'Password updated, but we could not sign out this device. Your recovery session may still be active; retry sign-out or close this tab before logging in.';
  }

  if (result.status === 'global_signed_out') {
    return 'Signed out of acadhub';
  }
  if (result.status === 'local_signed_out') {
    return result.scope === 'global'
      ? 'Signed out on this device, but we could not confirm sign-out on other devices.'
      : 'Signed out on this device.';
  }
  return result.error
    ? `Could not sign out on this device (${result.error}). Your session may still be active; please try again.`
    : 'Could not sign out on this device. Your session may still be active; please try again.';
}

export type SessionSyncSource =
  | 'GET_SESSION'
  | 'INITIAL_SESSION'
  | 'SIGNED_IN'
  | 'TOKEN_REFRESHED'
  | 'USER_UPDATED'
  | string;

/**
 * Only allow hydrating workspace state from localStorage during initial restoration
 * of a valid session. Never reload stale snapshots on TOKEN_REFRESHED, USER_UPDATED,
 * or after an interactive session is already active.
 */
export function shouldHydrateWorkspaceFromCache(params: {
  source: SessionSyncSource;
  initialHydrationDone: boolean;
  activeEmail: string | null;
}): boolean {
  if (params.initialHydrationDone || params.activeEmail !== null) {
    return false;
  }
  return params.source === 'GET_SESSION' || params.source === 'INITIAL_SESSION';
}

/**
 * Guards an asynchronous initial getSession() result against racing with a newer
 * interactive login, signup, recovery event, or sign-out that occurred after mount.
 */
export function isInitialGetSessionResultCurrent(params: {
  mounted: boolean;
  hydrationEpoch: number;
  currentEpoch: number;
}): boolean {
  return params.mounted && params.hydrationEpoch === params.currentEpoch;
}

/**
 * Determines whether a route transition away from /auth/reset-password should
 * terminate an abandoned established recovery session.
 * Returns false on initial mount / React StrictMode replay (prevPath === nextPath),
 * false when no recovery session has been established, false while a password update
 * is actively submitting, and false if another tab currently owns the active recovery flow.
 */
export function shouldTerminateRecoveryOnRouteChange(params: {
  prevPathname: string;
  nextPathname: string;
  isPasswordUpdateInFlight?: boolean;
  currentTabId?: string;
  currentInstanceId?: string;
  tabIdPersisted?: boolean;
  nowMs?: number;
  storage?: Storage | null;
  marker?: RecoveryMarker | null;
}): boolean {
  if (params.prevPathname === params.nextPathname) {
    return false;
  }
  if (params.nextPathname === '/auth/reset-password') {
    return false;
  }
  if (params.isPasswordUpdateInFlight) {
    return false;
  }
  const marker =
    params.marker !== undefined
      ? params.marker
      : readRecoveryMarker(params.storage, { nowMs: params.nowMs });
  if (!marker?.sessionEstablished) {
    return false;
  }
  if (
    params.currentTabId !== undefined &&
    isOtherTabActivelyOwningRecovery({
      marker,
      currentTabId: params.currentTabId,
      currentInstanceId: params.currentInstanceId,
      tabIdPersisted: params.tabIdPersisted,
      nowMs: params.nowMs
    })
  ) {
    return false;
  }
  return true;
}

export interface MergeableStudentProfile {
  fullName: string;
  firstName: string;
  email: string;
  initials: string;
  level: string;
  programme: 'full_time' | 'part_time';
  programmeLabel: string;
  enrolledCourseCodes: string[];
  matchingOptIn: boolean;
  studyStyle: 'quiet' | 'discussion' | 'mixed';
  backendHydrated?: boolean;
  institutionId?: string | null;
  departmentId?: string | null;
  programmeId?: string | null;
  enrolledCourses?: ReadonlyArray<unknown>;
}

function buildIdentityFields(email: string, fullName: string) {
  const trimmedName = fullName.trim();
  const cleanName = trimmedName || (email ? (email.split('@')[0] ?? 'Student') : 'Student');
  const parts = cleanName.split(/\s+/).filter(Boolean);
  const firstName = parts[0] ?? 'Student';
  const initials =
    parts
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'ST';
  return { email: email.trim(), fullName: cleanName, firstName, initials };
}

/**
 * Non-destructively merges a Supabase Auth session user into the active in-memory
 * profile without reading stale localStorage snapshots.
 * On TOKEN_REFRESHED for the same user, returns `prev` unchanged so in-memory
 * onboarding/profile edits are never overwritten by rotated JWT metadata.
 */
export function mergeSessionUserIntoProfile<T extends MergeableStudentProfile>(params: {
  prev: T;
  fallbackBase: T;
  user: SessionUserLike;
  source: SessionSyncSource;
  preferBackendOverLegacyMetadata?: boolean;
}): T {
  const email = (params.user.email ?? '').trim();
  const sameUser = params.prev.email.trim().toLowerCase() === email.toLowerCase();

  if (params.source === 'TOKEN_REFRESHED' && sameUser) {
    return params.prev;
  }

  const meta = params.user.user_metadata ?? {};
  const metaName = (meta.full_name as string | undefined) || (meta.name as string | undefined) || '';
  const metaLevel = (meta.level as string | undefined) || undefined;
  const metaProgramme = (meta.programme as 'full_time' | 'part_time' | undefined) || undefined;
  const metaCourses = Array.isArray(meta.enrolled_courses) ? (meta.enrolled_courses as string[]) : undefined;
  const metaStudyStyle =
    meta.study_style === 'quiet' || meta.study_style === 'discussion' || meta.study_style === 'mixed'
      ? (meta.study_style as 'quiet' | 'discussion' | 'mixed')
      : undefined;
  const metaMatchingOptIn = typeof meta.matching_opt_in === 'boolean' ? meta.matching_opt_in : undefined;

  const base = sameUser ? params.prev : params.fallbackBase;
  const nextFull = metaName.trim() || (sameUser && params.prev.fullName !== 'Student' ? params.prev.fullName : '');
  const identity = buildIdentityFields(email, nextFull);

  const hasAuthoritativeAcademicProfile =
    sameUser &&
    Boolean(
      params.prev.backendHydrated ||
        params.prev.institutionId ||
        params.prev.departmentId ||
        params.prev.programmeId ||
        (Array.isArray(params.prev.enrolledCourses) && params.prev.enrolledCourses.length > 0)
    );

  // Never allow stale legacy Supabase user_metadata to overwrite backend-authoritative
  // academic fields (or seed stale legacy metadata when the NestJS API is authoritative).
  if (hasAuthoritativeAcademicProfile || params.preferBackendOverLegacyMetadata) {
    return {
      ...base,
      ...identity
    };
  }

  const chosenLevel = metaLevel || base.level;
  const chosenProg = metaProgramme || base.programme;
  const progText = chosenProg === 'full_time' ? 'Full-Time' : 'Part-Time';

  return {
    ...base,
    ...identity,
    level: chosenLevel,
    programme: chosenProg,
    programmeLabel: `${chosenLevel} ${progText}`,
    enrolledCourseCodes: metaCourses ?? (sameUser ? params.prev.enrolledCourseCodes : []),
    studyStyle: metaStudyStyle ?? base.studyStyle,
    matchingOptIn: metaMatchingOptIn ?? base.matchingOptIn
  };
}

export interface AuthSessionCoordinatorCallbacks {
  onSessionUser: (user: SessionUserLike, options: { source: SessionSyncSource; hydrateFromCache: boolean }) => void;
  onInteractiveLoginSuccess: (
    user: SessionUserLike,
    context: { provider: 'password' | 'google' | 'signup_otp'; fallbackEmail: string; fallbackFullName?: string }
  ) => void;
  onSignedOut: (options: { clearStorage: boolean }) => void;
  onAuthLoadingChange: (loading: boolean) => void;
  onToast?: (message: string) => void;
}

export interface AuthSessionCoordinator {
  mount: () => () => void;
  getTabId: () => string;
  getInstanceId: () => string;
  isRecoveryActive: () => boolean;
  isRecoverySessionEstablished: () => boolean;
  isFailedClosedForRecovery: () => boolean;
  isPasswordUpdateInFlight: () => boolean;
  getAuthEpoch: () => number;
  beginRecoveryFlow: (ownerToken: string) => void;
  markRecoverySessionActive: (ownerToken: string) => void;
  markCurrentTabRecoveryAbandoned: () => boolean;
  clearRecoveryFlowIfOwner: (ownerToken: string) => boolean;
  verifyRecoveryOtp: (params: {
    ownerToken: string;
    email: string;
    token: string;
    isStillMounted: () => boolean;
  }) => Promise<{ ok: boolean; unmounted?: boolean; error?: string }>;
  completeRecoveryPasswordUpdate: (params: {
    newPassword: string;
    isStillMounted: () => boolean;
  }) => Promise<{ ok: boolean; signOutResult?: SignOutResult; stillMounted?: boolean; error?: string }>;
  handleResetPageUnmount: (params: { hasLocalRecoverySession: boolean }) => Promise<void>;
  handleRouteChange: (prevPathname: string, nextPathname: string) => Promise<void>;
  completeVerifiedSignup: (input: { email: string; fullName: string }) => void;
  loginWithPassword: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; needsVerification?: boolean }>;
  signInWithGoogleIdToken: (
    credential: string,
    rawNonce: string
  ) => Promise<{ ok: boolean; error?: string; isNewUser?: boolean }>;
  signOut: (options?: { scope?: 'local' | 'global'; silent?: boolean }) => Promise<SignOutResult>;
  markAccountDeleted: () => void;
}

type RecoveryCoordMessage =
  | {
      type: 'RECOVERY_LIVENESS_PING';
      probeId: string;
      markerId?: string;
      ownerTabId: string;
      ownerInstanceId?: string;
      senderInstanceId: string;
    }
  | {
      type: 'RECOVERY_LIVENESS_PONG';
      probeId: string;
      markerId?: string;
      ownerTabId: string;
      ownerInstanceId: string;
    }
  | {
      type: 'RECOVERY_ENDED';
      markerId?: string;
      reason: 'completed' | 'signed_out' | 'normal_login';
      senderInstanceId: string;
    };

function getDefaultBroadcastChannel(): BroadcastChannelLike | null {
  try {
    if (typeof BroadcastChannel === 'function') {
      return new BroadcastChannel(RECOVERY_BROADCAST_CHANNEL_NAME) as unknown as BroadcastChannelLike;
    }
  } catch {
    // BroadcastChannel unavailable or blocked in restricted context
  }
  return null;
}

function getDefaultWebLocks(): WebLockManagerLike | null {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator &&
      'locks' in navigator &&
      navigator.locks &&
      typeof navigator.locks.request === 'function'
    ) {
      return navigator.locks as unknown as WebLockManagerLike;
    }
  } catch {
    // Web Locks unavailable
  }
  return null;
}

function getDefaultWindowTarget(): WindowEventTargetLike | null {
  try {
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      return window as unknown as WindowEventTargetLike;
    }
  } catch {
    // Ignore
  }
  return null;
}

function getDefaultDocumentTarget(): DocumentEventTargetLike | null {
  try {
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      return document as unknown as DocumentEventTargetLike;
    }
  } catch {
    // Ignore
  }
  return null;
}

/**
 * Centralized authentication lifecycle coordinator used by SessionProvider,
 * ResetPasswordPage, and RecoveryRouteGuard so all async races (browser restart,
 * cross-tab recovery protection, duplicated tabs, storage quota failures,
 * background-tab throttling, recovery OTP unmount, password update vs.
 * route-change cleanup, recovery cleanup vs. fresh login, failed sign-out
 * preservation, and slow getSession()) are handled in one deterministic,
 * directly testable state machine.
 */
export function createAuthSessionCoordinator(params: {
  authClient: SupabaseAuthLifecycleClient | null;
  storage?: Storage | null;
  sessionStorage?: Storage | null;
  tabId?: string;
  instanceId?: string;
  broadcastChannel?: BroadcastChannelLike | null;
  createBroadcastChannel?: () => BroadcastChannelLike | null;
  locks?: WebLockManagerLike | null;
  windowTarget?: WindowEventTargetLike | null;
  documentTarget?: DocumentEventTargetLike | null;
  livenessProbeTimeoutMs?: number;
  now?: () => number;
  callbacks: AuthSessionCoordinatorCallbacks;
}): AuthSessionCoordinator {
  const { authClient, callbacks } = params;
  const now = params.now ?? (() => Date.now());
  const legacySessionStorage =
    params.sessionStorage !== undefined ? params.sessionStorage : getDefaultSessionStorage();
  const storage =
    params.storage !== undefined
      ? params.storage
      : params.sessionStorage !== undefined
        ? params.sessionStorage
        : getDefaultRecoveryStorage();
  const webLocks = params.locks !== undefined ? params.locks : getDefaultWebLocks();
  const windowTarget = params.windowTarget !== undefined ? params.windowTarget : getDefaultWindowTarget();
  const documentTarget =
    params.documentTarget !== undefined ? params.documentTarget : getDefaultDocumentTarget();
  const livenessProbeTimeoutMs = params.livenessProbeTimeoutMs ?? LIVENESS_PROBE_TIMEOUT_MS;

  const tabIdentity = params.tabId
    ? { tabId: params.tabId, persisted: true }
    : getOrCreateTabId(legacySessionStorage);
  const currentTabId = tabIdentity.tabId;
  const tabIdPersisted = tabIdentity.persisted;
  const currentInstanceId = params.instanceId ?? createTabInstanceId();

  migrateLegacySessionRecoveryMarker({
    storage,
    legacySessionStorage,
    tabId: currentTabId,
    nowMs: now()
  });

  let authEpoch = 0;
  // Explicit fail-closed in-memory marker used whenever localStorage is unavailable OR setItem throws.
  let memoryFallbackMarker: RecoveryMarker | null = null;
  let failedClosedForRecovery = false;
  let initialHydrationDone = false;
  let activeEmail: string | null = null;
  let pendingInteractiveLoginCount = 0;
  let passwordUpdateInFlight = false;
  let deferredCleanupDuringPasswordUpdate = false;
  let inFlightRecoverySignOut: Promise<SignOutResult> | null = null;
  let inFlightRecoveryCleanup: Promise<SignOutResult | null> | null = null;
  let executingInternalSignOutCount = 0;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let activeChannel: BroadcastChannelLike | null = null;
  let probeSeq = 0;
  const pendingLivenessProbes = new Map<string, (alive: boolean) => void>();

  const withCrossTabAuthLock = async <T>(fn: () => Promise<T>): Promise<T> => {
    if (!webLocks) {
      return fn();
    }
    try {
      return await webLocks.request(RECOVERY_AUTH_LOCK_NAME, () => fn());
    } catch {
      return fn();
    }
  };

  const broadcastMessage = (msg: RecoveryCoordMessage): void => {
    if (!activeChannel) return;
    try {
      activeChannel.postMessage(msg);
    } catch {
      // Ignore BroadcastChannel postMessage errors (e.g., closed channel)
    }
  };

  const stopHeartbeat = (): void => {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  };

  const readCurrentMarker = (): RecoveryMarker | null => {
    const nowMs = now();
    const primary = readRecoveryMarker(storage, { nowMs });
    if (primary) {
      return primary;
    }
    if (legacySessionStorage && legacySessionStorage !== storage) {
      const fallback = readRecoveryMarker(legacySessionStorage, { nowMs });
      if (fallback) {
        return fallback;
      }
    }
    if (memoryFallbackMarker) {
      if (
        !memoryFallbackMarker.sessionEstablished &&
        typeof memoryFallbackMarker.expiresAtMs === 'number' &&
        nowMs >= memoryFallbackMarker.expiresAtMs
      ) {
        memoryFallbackMarker = null;
        return null;
      }
      return memoryFallbackMarker;
    }
    return null;
  };

  const persistMarkerWithFailClosedFallback = (marker: RecoveryMarker): boolean => {
    const wrotePrimary = writeRecoveryMarker(marker, storage);
    if (wrotePrimary) {
      memoryFallbackMarker = null;
      if (legacySessionStorage && legacySessionStorage !== storage) {
        try {
          legacySessionStorage.removeItem(RECOVERY_FLOW_STORAGE_KEY);
        } catch {
          // Ignore storage cleanup errors
        }
      }
      return true;
    }
    // Primary storage unavailable or threw (e.g. QuotaExceededError / SecurityError):
    // try sessionStorage fallback, and ALWAYS retain the explicit in-memory fail-closed marker
    // so isRecoveryActive() can never falsely return false.
    if (legacySessionStorage && legacySessionStorage !== storage) {
      writeRecoveryMarker(marker, legacySessionStorage);
    }
    memoryFallbackMarker = marker;
    return false;
  };

  const refreshOwnedHeartbeat = (): boolean => {
    const nowMs = now();
    const refreshedStorage = refreshRecoveryMarkerHeartbeat(currentTabId, storage, nowMs, {
      instanceId: currentInstanceId,
      fallbackStorage: legacySessionStorage
    });
    if (refreshedStorage) {
      if (
        memoryFallbackMarker &&
        isMarkerOwnedByActor(memoryFallbackMarker, currentTabId, currentInstanceId) &&
        !memoryFallbackMarker.abandoned
      ) {
        memoryFallbackMarker = { ...memoryFallbackMarker, lastActiveAtMs: nowMs };
      }
      return true;
    }
    if (
      memoryFallbackMarker &&
      isMarkerOwnedByActor(memoryFallbackMarker, currentTabId, currentInstanceId) &&
      !memoryFallbackMarker.abandoned
    ) {
      memoryFallbackMarker = { ...memoryFallbackMarker, lastActiveAtMs: nowMs };
      return true;
    }
    return false;
  };

  const ensureHeartbeat = (): void => {
    if (heartbeatTimer !== null || typeof setInterval !== 'function') return;
    heartbeatTimer = setInterval(() => {
      const refreshed = refreshOwnedHeartbeat();
      if (!refreshed) {
        stopHeartbeat();
      }
    }, ACTIVE_TAB_HEARTBEAT_INTERVAL_MS);
    if (typeof (heartbeatTimer as { unref?: () => void }).unref === 'function') {
      (heartbeatTimer as { unref: () => void }).unref();
    }
  };

  const probeOtherTabLiveness = async (marker: RecoveryMarker): Promise<boolean> => {
    if (!activeChannel) {
      return false;
    }
    probeSeq += 1;
    const probeId = `probe_${currentInstanceId}_${probeSeq}`;

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (alive: boolean) => {
        if (settled) return;
        settled = true;
        pendingLivenessProbes.delete(probeId);
        clearTimeout(timer);
        resolve(alive);
      };

      const timer = setTimeout(() => finish(false), livenessProbeTimeoutMs);
      if (typeof (timer as { unref?: () => void }).unref === 'function') {
        (timer as { unref: () => void }).unref();
      }

      pendingLivenessProbes.set(probeId, finish);
      broadcastMessage({
        type: 'RECOVERY_LIVENESS_PING',
        probeId,
        markerId: marker.markerId,
        ownerTabId: marker.tabId,
        ownerInstanceId: marker.instanceId,
        senderInstanceId: currentInstanceId
      });
    });
  };

  /**
   * Determines whether another tab/instance actively owns `marker`.
   * Never assumes an expired heartbeat alone proves the owning tab closed:
   * when BroadcastChannel is available, actively probes live tabs before
   * concluding the flow was abandoned.
   */
  const checkOtherTabActivelyOwningRecovery = async (marker: RecoveryMarker | null): Promise<boolean> => {
    if (!marker) return false;
    if (marker.abandoned) return false;

    const nowMs = now();
    const ownedByThisInstance = marker.instanceId
      ? marker.instanceId === currentInstanceId
      : tabIdPersisted && Boolean(marker.tabId) && marker.tabId === currentTabId;
    if (ownedByThisInstance) {
      return false;
    }

    // Fast path: fallback lease is still fresh -> fail closed immediately without waiting on IPC.
    if (
      isOtherTabActivelyOwningRecovery({
        marker,
        currentTabId,
        currentInstanceId,
        tabIdPersisted,
        nowMs
      })
    ) {
      return true;
    }

    // Heartbeat lease expired, but do NOT assume the owning tab closed (e.g., background
    // tab throttling or browser suspension). Probe live tabs over BroadcastChannel first.
    if (activeChannel) {
      const aliveViaBroadcast = await probeOtherTabLiveness(marker);
      if (aliveViaBroadcast) {
        return true;
      }
      // Re-read marker in case the owning tab refreshed its heartbeat or replaced the marker
      // while the probe was in flight.
      const afterProbe = readCurrentMarker();
      if (
        afterProbe &&
        isOtherTabActivelyOwningRecovery({
          marker: afterProbe,
          currentTabId,
          currentInstanceId,
          tabIdPersisted,
          nowMs: now()
        })
      ) {
        return true;
      }
    }

    return false;
  };

  const isRecoveryActive = (): boolean => {
    return readCurrentMarker() !== null;
  };

  const isRecoverySessionEstablished = (): boolean => {
    return readCurrentMarker()?.sessionEstablished === true;
  };

  const isFailedClosedForRecovery = (): boolean => failedClosedForRecovery;

  const isPasswordUpdateInFlight = (): boolean => passwordUpdateInFlight;

  const beginRecoveryFlow = (ownerToken: string): void => {
    authEpoch += 1;
    failedClosedForRecovery = false;
    const nowMs = now();
    const existing = readCurrentMarker();
    if (existing?.sessionEstablished) {
      ensureHeartbeat();
      return;
    }
    const marker: RecoveryMarker = {
      markerId: createRecoveryMarkerId(),
      version: 1,
      owner: ownerToken,
      tabId: currentTabId,
      instanceId: currentInstanceId,
      sessionEstablished: false,
      startedAtMs: nowMs,
      expiresAtMs: nowMs + PENDING_RECOVERY_TTL_MS,
      lastActiveAtMs: nowMs,
      abandoned: false
    };
    persistMarkerWithFailClosedFallback(marker);
    ensureHeartbeat();
  };

  const markRecoverySessionActive = (ownerToken: string): void => {
    authEpoch += 1;
    failedClosedForRecovery = false;
    const nowMs = now();
    const existing =
      readRawRecoveryMarkerUnpruned(storage, nowMs)?.marker ??
      (legacySessionStorage && legacySessionStorage !== storage
        ? readRawRecoveryMarkerUnpruned(legacySessionStorage, nowMs)?.marker
        : null) ??
      memoryFallbackMarker;

    const sameFlowPending =
      existing !== null &&
      !existing.sessionEstablished &&
      (ownerToken === AUTH_LISTENER_RECOVERY_OWNER || existing.owner === ownerToken) &&
      (!existing.instanceId || existing.instanceId === currentInstanceId);
    const sameFlowEstablished =
      existing !== null &&
      existing.sessionEstablished &&
      (ownerToken === AUTH_LISTENER_RECOVERY_OWNER || existing.owner === ownerToken) &&
      (!existing.instanceId || existing.instanceId === currentInstanceId);

    const resolvedOwner =
      (sameFlowPending || sameFlowEstablished) && existing?.owner && ownerToken === AUTH_LISTENER_RECOVERY_OWNER
        ? existing.owner
        : ownerToken;

    const marker: RecoveryMarker = {
      markerId:
        sameFlowPending || sameFlowEstablished
          ? existing?.markerId ?? createRecoveryMarkerId()
          : createRecoveryMarkerId(),
      version: sameFlowPending
        ? (existing?.version ?? 1) + 1
        : sameFlowEstablished
          ? existing?.version ?? 2
          : 2,
      owner: resolvedOwner,
      tabId: currentTabId,
      instanceId: currentInstanceId,
      sessionEstablished: true,
      startedAtMs: sameFlowPending || sameFlowEstablished ? existing?.startedAtMs ?? nowMs : nowMs,
      lastActiveAtMs: nowMs,
      abandoned: false
    };
    persistMarkerWithFailClosedFallback(marker);
    ensureHeartbeat();
  };

  const markCurrentTabRecoveryAbandoned = (): boolean => {
    stopHeartbeat();
    const nowMs = now();
    const markedStorage = markRecoveryMarkerAbandonedForTab(currentTabId, storage, nowMs, {
      instanceId: currentInstanceId,
      fallbackStorage: legacySessionStorage
    });
    if (
      memoryFallbackMarker &&
      isMarkerOwnedByActor(memoryFallbackMarker, currentTabId, currentInstanceId)
    ) {
      memoryFallbackMarker = { ...memoryFallbackMarker, abandoned: true, lastActiveAtMs: 0 };
      return true;
    }
    return markedStorage;
  };

  const clearRecoveryFlowIfOwner = (ownerToken: string): boolean => {
    const clearedStorage = clearRecoveryMarkerIfUnestablishedOwner(ownerToken, storage, {
      nowMs: now(),
      legacySessionStorage,
      instanceId: currentInstanceId
    });
    let clearedMemory = false;
    if (
      memoryFallbackMarker &&
      memoryFallbackMarker.owner === ownerToken &&
      !memoryFallbackMarker.sessionEstablished &&
      (!memoryFallbackMarker.instanceId || memoryFallbackMarker.instanceId === currentInstanceId)
    ) {
      memoryFallbackMarker = null;
      clearedMemory = true;
    }
    if (clearedStorage || clearedMemory) {
      stopHeartbeat();
      return true;
    }
    return false;
  };

  const applySessionUser = (user: SessionUserLike | null, source: SessionSyncSource): void => {
    if (!user || isRecoveryActive()) return;
    failedClosedForRecovery = false;
    const email = (user.email ?? '').trim().toLowerCase();
    const hydrateFromCache = shouldHydrateWorkspaceFromCache({
      source,
      initialHydrationDone,
      activeEmail
    });
    initialHydrationDone = true;
    activeEmail = email || null;
    callbacks.onSessionUser(user, { source, hydrateFromCache });
  };

  const signOutInternal = async (options?: {
    scope?: 'local' | 'global';
    silent?: boolean;
    expectedMarker?: RecoveryMarker | null;
    endedReason?: 'completed' | 'signed_out';
  }): Promise<SignOutResult> => {
    const requestedScope = options?.scope ?? 'global';
    const isSilentLocalRecovery = requestedScope === 'local' && Boolean(options?.silent);

    if (isSilentLocalRecovery && inFlightRecoverySignOut) {
      return inFlightRecoverySignOut;
    }

    const targetMarker =
      options?.expectedMarker !== undefined ? options.expectedMarker : readCurrentMarker();
    const wasRecoveryContext = targetMarker !== null;
    const opEpoch = ++authEpoch;
    stopHeartbeat();

    const run = async (): Promise<SignOutResult> => {
      executingInternalSignOutCount += 1;
      let result: SignOutResult;
      try {
        result = await executeSupabaseSignOut(authClient, requestedScope);
      } finally {
        executingInternalSignOutCount = Math.max(0, executingInternalSignOutCount - 1);
      }

      const isCurrentOp = authEpoch === opEpoch;

      // Clear recovery marker ONLY if local termination succeeded AND the stored marker
      // still matches the exact identity/version/ownership captured when this sign-out started.
      // Never use tab-local authEpoch (`isCurrentOp`) or wall-clock comparison to override a
      // newer recovery marker created in another tab.
      if (result.localCleared && targetMarker) {
        const currentMarker = readCurrentMarker();
        if (currentMarker && isSameRecoveryMarker(currentMarker, targetMarker)) {
          clearRecoveryMarkerIfMatching(targetMarker, storage, {
            nowMs: now(),
            legacySessionStorage
          });
          if (memoryFallbackMarker && isSameRecoveryMarker(memoryFallbackMarker, targetMarker)) {
            memoryFallbackMarker = null;
          }
          broadcastMessage({
            type: 'RECOVERY_ENDED',
            markerId: targetMarker.markerId,
            reason: options?.endedReason ?? 'signed_out',
            senderInstanceId: currentInstanceId
          });
        }
      }

      // A newer interactive login or auth operation superseded this async sign-out:
      // never clear the newer authenticated session or workspace storage.
      if (!isCurrentOp) {
        return result;
      }

      if (result.localCleared) {
        failedClosedForRecovery = false;
        activeEmail = null;
        initialHydrationDone = true;
        callbacks.onSignedOut({ clearStorage: true });
        callbacks.onAuthLoadingChange(false);
      } else if (wasRecoveryContext) {
        // Recovery session failed local sign-out: keep recovery marker retained and
        // keep UI unauthenticated (never promote or keep a recovery session active).
        activeEmail = null;
        initialHydrationDone = true;
        callbacks.onSignedOut({ clearStorage: true });
        callbacks.onAuthLoadingChange(false);
      } else {
        // Complete standard sign-out failure: session may remain persisted on this device.
        // Preserve authenticated workspace state instead of falsely clearing it.
        callbacks.onAuthLoadingChange(false);
      }

      if (!options?.silent) {
        callbacks.onToast?.(describeSignOutOutcome(result, 'standard'));
      }
      return result;
    };

    const promise = run();
    if (isSilentLocalRecovery) {
      inFlightRecoverySignOut = promise;
      void promise.finally(() => {
        if (inFlightRecoverySignOut === promise) {
          inFlightRecoverySignOut = null;
        }
      });
    }
    return promise;
  };

  const signOut = async (options?: { scope?: 'local' | 'global'; silent?: boolean }): Promise<SignOutResult> =>
    signOutInternal(options);

  const runAbandonedRecoveryCleanup = async (cleanupParams: {
    expectedMarker: RecoveryMarker | null;
    triggeredByRecoveryAmr: boolean;
    expectedAuthEpoch?: number;
  }): Promise<SignOutResult | null> => {
    if (inFlightRecoveryCleanup) {
      return inFlightRecoveryCleanup;
    }

    const execute = async (): Promise<SignOutResult | null> =>
      withCrossTabAuthLock(async () => {
        if (pendingInteractiveLoginCount > 0) {
          return null;
        }
        if (
          cleanupParams.expectedAuthEpoch !== undefined &&
          authEpoch !== cleanupParams.expectedAuthEpoch
        ) {
          return null;
        }

        // Guard against racing with a fresh normal login starting in another tab.
        if (hasOtherTabNormalLoginInFlight(storage, currentInstanceId, now())) {
          failedClosedForRecovery = true;
          activeEmail = null;
          initialHydrationDone = true;
          callbacks.onSignedOut({ clearStorage: false });
          return null;
        }

        const latestMarker = readCurrentMarker();

        if (cleanupParams.expectedMarker) {
          // Marker was cleared by a fresh normal login or replaced/promoted by another tab:
          // abort cleanup immediately and never call Supabase signOut.
          if (!latestMarker || !isSameRecoveryMarker(latestMarker, cleanupParams.expectedMarker)) {
            return null;
          }
          // Re-verify ownership right before signOut in case another tab refreshed or reclaimed it.
          if (
            isOtherTabActivelyOwningRecovery({
              marker: latestMarker,
              currentTabId,
              currentInstanceId,
              tabIdPersisted,
              nowMs: now()
            })
          ) {
            failedClosedForRecovery = true;
            activeEmail = null;
            initialHydrationDone = true;
            callbacks.onSignedOut({ clearStorage: false });
            return null;
          }
        } else if (cleanupParams.triggeredByRecoveryAmr) {
          if (
            latestMarker &&
            isOtherTabActivelyOwningRecovery({
              marker: latestMarker,
              currentTabId,
              currentInstanceId,
              tabIdPersisted,
              nowMs: now()
            })
          ) {
            failedClosedForRecovery = true;
            activeEmail = null;
            initialHydrationDone = true;
            callbacks.onSignedOut({ clearStorage: false });
            return null;
          }
          if (!latestMarker) {
            // Record recovery context so failed local sign-out stays fail-closed.
            const recorded: RecoveryMarker = {
              markerId: createRecoveryMarkerId(),
              version: 2,
              owner: AUTH_LISTENER_RECOVERY_OWNER,
              tabId: currentTabId,
              instanceId: currentInstanceId,
              sessionEstablished: true,
              startedAtMs: now(),
              lastActiveAtMs: now(),
              abandoned: false
            };
            persistMarkerWithFailClosedFallback(recorded);
          }
        }

        const targetForSignOut = readCurrentMarker();
        return signOutInternal({
          scope: 'local',
          silent: true,
          expectedMarker: targetForSignOut,
          endedReason: 'signed_out'
        });
      });

    const promise = execute();
    inFlightRecoveryCleanup = promise;
    void promise.finally(() => {
      if (inFlightRecoveryCleanup === promise) {
        inFlightRecoveryCleanup = null;
      }
    });
    return promise;
  };

  const mount = (): (() => void) => {
    if (!authClient) {
      callbacks.onAuthLoadingChange(false);
      return () => {};
    }

    let mounted = true;
    const hydrationEpoch = authEpoch;
    const markerOnMount = readCurrentMarker();
    const hadRecoveryMarkerOnMount = markerOnMount !== null;

    // Setup BroadcastChannel for cross-tab liveness probes and recovery-ended notifications.
    let ownedChannel = false;
    let channel: BroadcastChannelLike | null = null;
    if (params.broadcastChannel !== undefined) {
      channel = params.broadcastChannel;
    } else if (params.createBroadcastChannel) {
      channel = params.createBroadcastChannel();
      ownedChannel = channel !== null;
    } else {
      channel = getDefaultBroadcastChannel();
      ownedChannel = channel !== null;
    }
    activeChannel = channel;

    const resyncAfterRecoveryEnded = async (): Promise<void> => {
      if (!mounted || pendingInteractiveLoginCount > 0 || isRecoveryActive() || activeEmail !== null) {
        return;
      }
      const resyncEpoch = authEpoch;
      try {
        const { data } = await authClient.getSession();
        if (!mounted || authEpoch !== resyncEpoch || pendingInteractiveLoginCount > 0) {
          return;
        }
        if (isRecoveryActive() || isRecoveryAccessToken(data.session?.access_token)) {
          failedClosedForRecovery = true;
          return;
        }
        failedClosedForRecovery = false;
        if (data.session?.user) {
          initialHydrationDone = false;
          applySessionUser(data.session.user, 'GET_SESSION');
        }
      } catch {
        // Keep current signed-out state if getSession fails during re-sync
      }
    };

    const handleChannelMessage = (event: { data: unknown }) => {
      if (!mounted) return;
      const msg = event?.data as RecoveryCoordMessage | null | undefined;
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

      if (msg.type === 'RECOVERY_LIVENESS_PING') {
        if (msg.senderInstanceId === currentInstanceId) return;
        const current = readCurrentMarker();
        const ownsCurrent =
          current !== null &&
          !current.abandoned &&
          isMarkerOwnedByActor(current, currentTabId, currentInstanceId) &&
          (!msg.markerId || !current.markerId || current.markerId === msg.markerId);
        if (ownsCurrent || passwordUpdateInFlight) {
          refreshOwnedHeartbeat();
          broadcastMessage({
            type: 'RECOVERY_LIVENESS_PONG',
            probeId: msg.probeId,
            markerId: current?.markerId ?? msg.markerId,
            ownerTabId: currentTabId,
            ownerInstanceId: currentInstanceId
          });
        }
        return;
      }

      if (msg.type === 'RECOVERY_LIVENESS_PONG') {
        const resolver = pendingLivenessProbes.get(msg.probeId);
        if (resolver) {
          resolver(true);
        }
        return;
      }

      if (msg.type === 'RECOVERY_ENDED') {
        if (msg.senderInstanceId === currentInstanceId) return;
        if (failedClosedForRecovery && !isRecoveryActive()) {
          failedClosedForRecovery = false;
          if (activeEmail === null) {
            initialHydrationDone = false;
            if (msg.reason === 'normal_login') {
              void resyncAfterRecoveryEnded();
            }
          }
        }
      }
    };

    if (channel) {
      if (typeof channel.addEventListener === 'function') {
        channel.addEventListener('message', handleChannelMessage);
      } else {
        channel.onmessage = handleChannelMessage;
      }
    }

    const handlePageHide = () => {
      markCurrentTabRecoveryAbandoned();
    };

    const handleVisibilityOrFocus = () => {
      if (!mounted) return;
      refreshOwnedHeartbeat();
      if (
        failedClosedForRecovery &&
        !isRecoveryActive() &&
        (!documentTarget || documentTarget.visibilityState !== 'hidden')
      ) {
        void resyncAfterRecoveryEnded();
      }
    };

    const handleStorageEvent = (event: unknown) => {
      if (!mounted) return;
      const storageEvt = event as { key?: string | null; newValue?: string | null } | null;
      if (
        storageEvt &&
        (storageEvt.key === RECOVERY_FLOW_STORAGE_KEY || storageEvt.key === null) &&
        storageEvt.newValue === null &&
        failedClosedForRecovery &&
        !isRecoveryActive()
      ) {
        failedClosedForRecovery = false;
        if (activeEmail === null) {
          initialHydrationDone = false;
          void resyncAfterRecoveryEnded();
        }
      }
    };

    if (windowTarget) {
      windowTarget.addEventListener('pagehide', handlePageHide);
      windowTarget.addEventListener('focus', handleVisibilityOrFocus);
      windowTarget.addEventListener('storage', handleStorageEvent);
    }
    if (documentTarget) {
      documentTarget.addEventListener('visibilitychange', handleVisibilityOrFocus);
    }

    // Resume heartbeat if this exact live instance already owns an active recovery flow
    // (e.g., after a React StrictMode unmount/remount cycle).
    const existingOnMount = readCurrentMarker();
    if (
      existingOnMount &&
      !existingOnMount.abandoned &&
      existingOnMount.instanceId === currentInstanceId
    ) {
      ensureHeartbeat();
    }

    const { data: listener } = authClient.onAuthStateChange((event, session) => {
      if (!mounted) return;

      if (event === 'PASSWORD_RECOVERY') {
        authEpoch += 1;
        failedClosedForRecovery = false;
        markRecoverySessionActive(AUTH_LISTENER_RECOVERY_OWNER);
        activeEmail = null;
        callbacks.onSignedOut({ clearStorage: true });
        callbacks.onAuthLoadingChange(false);
        return;
      }

      if (event === 'SIGNED_OUT') {
        // If our own signOut() is currently executing (e.g., an abandoned recovery cleanup
        // being awaited before a fresh interactive login), let signOut() handle epoch/state
        // cleanly without clobbering the pending login.
        if (executingInternalSignOutCount > 0 || pendingInteractiveLoginCount > 0) {
          return;
        }
        authEpoch += 1;
        stopHeartbeat();
        const current = readCurrentMarker();
        // Only clear a marker if this exact instance owns it or it is already abandoned;
        // never let a cross-tab SIGNED_OUT delete another tab's brand-new active recovery marker.
        if (
          current &&
          (current.abandoned || isMarkerOwnedByActor(current, currentTabId, currentInstanceId))
        ) {
          clearRecoveryMarkerIfMatching(current, storage, {
            nowMs: now(),
            legacySessionStorage
          });
          if (memoryFallbackMarker && isSameRecoveryMarker(memoryFallbackMarker, current)) {
            memoryFallbackMarker = null;
          }
        } else if (!current) {
          memoryFallbackMarker = null;
        }
        if (!isRecoveryActive()) {
          failedClosedForRecovery = false;
          initialHydrationDone = false;
        }
        activeEmail = null;
        callbacks.onSignedOut({ clearStorage: true });
        callbacks.onAuthLoadingChange(false);
        return;
      }

      const tokenIsRecovery = isRecoveryAccessToken(session?.access_token);
      if (isRecoveryActive() || tokenIsRecovery) {
        // During an active/pending recovery flow (or interactive login replacing a stale
        // recovery marker), never promote the session via onAuthStateChange.
        if (pendingInteractiveLoginCount > 0) {
          return;
        }
        if (session?.user && event !== 'INITIAL_SESSION') {
          const existing = readCurrentMarker();
          // Only establish/promote when no marker exists yet (e.g. JWT amr=recovery) OR
          // when this exact instance already owns the unestablished marker. Never let an
          // observer/stale tab hijack or overwrite another tab's recovery marker or lease.
          if (!existing) {
            markRecoverySessionActive(AUTH_LISTENER_RECOVERY_OWNER);
          } else if (
            !existing.sessionEstablished &&
            isMarkerOwnedByActor(existing, currentTabId, currentInstanceId)
          ) {
            markRecoverySessionActive(existing.owner);
          } else if (!isMarkerOwnedByActor(existing, currentTabId, currentInstanceId)) {
            failedClosedForRecovery = true;
          }
          callbacks.onAuthLoadingChange(false);
        }
        return;
      }

      if (event === 'INITIAL_SESSION') {
        if (
          session?.user &&
          pendingInteractiveLoginCount === 0 &&
          isInitialGetSessionResultCurrent({
            mounted,
            hydrationEpoch,
            currentEpoch: authEpoch
          }) &&
          !initialHydrationDone
        ) {
          applySessionUser(session.user, 'INITIAL_SESSION');
          callbacks.onAuthLoadingChange(false);
        }
        return;
      }

      if (event === 'SIGNED_IN') {
        if (pendingInteractiveLoginCount > 0) {
          // The active interactive login handler owns applying workspace state and authEpoch.
          return;
        }
        authEpoch += 1;
        failedClosedForRecovery = false;
        if (session?.user) {
          applySessionUser(session.user, 'SIGNED_IN');
          callbacks.onAuthLoadingChange(false);
        }
        return;
      }

      if ((event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') && session?.user) {
        applySessionUser(session.user, event);
        callbacks.onAuthLoadingChange(false);
      }
    });

    authClient
      .getSession()
      .then(async ({ data }) => {
        if (
          !isInitialGetSessionResultCurrent({
            mounted,
            hydrationEpoch,
            currentEpoch: authEpoch
          }) ||
          pendingInteractiveLoginCount > 0
        ) {
          return;
        }

        const latestMarker = readCurrentMarker();
        const sessionHasRecoveryAmr = isRecoveryAccessToken(data.session?.access_token);

        if (hadRecoveryMarkerOnMount || latestMarker !== null || sessionHasRecoveryAmr) {
          // If a recovery marker was already cleared by another tab completing a fresh
          // non-recovery login AND the session token is not a recovery token, hydrate normally.
          if (latestMarker === null && !sessionHasRecoveryAmr) {
            failedClosedForRecovery = false;
            if (data.session?.user && !initialHydrationDone) {
              applySessionUser(data.session.user, 'GET_SESSION');
            } else if (!data.session) {
              initialHydrationDone = true;
              activeEmail = null;
              callbacks.onSignedOut({ clearStorage: true });
            }
            return;
          }

          // If THIS exact live coordinator instance already owns a non-abandoned recovery
          // flow (e.g., React StrictMode unmount/remount of SessionProvider while recovery
          // is active), preserve it untouched instead of treating it as an abandoned reload.
          if (
            latestMarker &&
            !latestMarker.abandoned &&
            latestMarker.instanceId === currentInstanceId
          ) {
            ensureHeartbeat();
            return;
          }

          // Cross-tab protection: if another tab/instance actively owns a non-abandoned
          // recovery flow (either within the fallback lease OR confirmed alive via
          // BroadcastChannel liveness probe), FAIL CLOSED (block /app, stay unauthenticated)
          // WITHOUT calling signOut or deleting that other tab's active recovery session.
          const otherTabOwns = await checkOtherTabActivelyOwningRecovery(latestMarker);
          if (
            !isInitialGetSessionResultCurrent({
              mounted,
              hydrationEpoch,
              currentEpoch: authEpoch
            }) ||
            pendingInteractiveLoginCount > 0
          ) {
            return;
          }
          if (otherTabOwns) {
            failedClosedForRecovery = true;
            activeEmail = null;
            initialHydrationDone = true;
            callbacks.onSignedOut({ clearStorage: false });
            return;
          }

          // Re-check marker after async liveness probe in case another tab completed
          // normal login or replaced the marker while probing.
          const markerAfterProbe = readCurrentMarker();
          if (latestMarker && !markerAfterProbe && !sessionHasRecoveryAmr) {
            failedClosedForRecovery = false;
            if (data.session?.user && !initialHydrationDone) {
              applySessionUser(data.session.user, 'GET_SESSION');
            }
            return;
          }
          if (latestMarker && markerAfterProbe && !isSameRecoveryMarker(markerAfterProbe, latestMarker)) {
            failedClosedForRecovery = true;
            activeEmail = null;
            initialHydrationDone = true;
            callbacks.onSignedOut({ clearStorage: false });
            return;
          }

          // Recovery session was confirmed abandoned (same-tab reload, owner tab unloaded
          // via pagehide, no BroadcastChannel pong + expired fallback lease, or JWT amr=recovery
          // without an active owner tab): refuse promotion and terminate locally under lock.
          if (data.session) {
            await runAbandonedRecoveryCleanup({
              expectedMarker: markerAfterProbe,
              triggeredByRecoveryAmr: sessionHasRecoveryAmr,
              expectedAuthEpoch: hydrationEpoch
            });
          } else {
            if (markerAfterProbe) {
              clearRecoveryMarkerIfMatching(markerAfterProbe, storage, {
                nowMs: now(),
                legacySessionStorage
              });
              if (memoryFallbackMarker && isSameRecoveryMarker(memoryFallbackMarker, markerAfterProbe)) {
                memoryFallbackMarker = null;
              }
            } else {
              memoryFallbackMarker = null;
            }
            stopHeartbeat();
            failedClosedForRecovery = false;
            activeEmail = null;
            initialHydrationDone = true;
            callbacks.onSignedOut({ clearStorage: true });
          }
          return;
        }

        if (data.session?.user) {
          if (!initialHydrationDone) {
            applySessionUser(data.session.user, 'GET_SESSION');
          }
        } else {
          initialHydrationDone = true;
          activeEmail = null;
          callbacks.onSignedOut({ clearStorage: true });
        }
      })
      .catch(() => {
        if (
          !isInitialGetSessionResultCurrent({
            mounted,
            hydrationEpoch,
            currentEpoch: authEpoch
          }) ||
          pendingInteractiveLoginCount > 0
        ) {
          return;
        }
        initialHydrationDone = true;
        activeEmail = null;
        callbacks.onSignedOut({ clearStorage: true });
      })
      .finally(() => {
        if (mounted) callbacks.onAuthLoadingChange(false);
      });

    return () => {
      mounted = false;
      stopHeartbeat();
      for (const resolveProbe of pendingLivenessProbes.values()) {
        resolveProbe(false);
      }
      pendingLivenessProbes.clear();
      if (channel) {
        if (typeof channel.removeEventListener === 'function') {
          channel.removeEventListener('message', handleChannelMessage);
        } else if (channel.onmessage === handleChannelMessage) {
          channel.onmessage = null;
        }
        if (ownedChannel) {
          try {
            channel.close();
          } catch {
            // Ignore close errors
          }
        }
      }
      if (activeChannel === channel) {
        activeChannel = null;
      }
      if (windowTarget) {
        windowTarget.removeEventListener('pagehide', handlePageHide);
        windowTarget.removeEventListener('focus', handleVisibilityOrFocus);
        windowTarget.removeEventListener('storage', handleStorageEvent);
      }
      if (documentTarget) {
        documentTarget.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      }
      listener.subscription.unsubscribe();
    };
  };

  const verifyRecoveryOtp = async (verifyParams: {
    ownerToken: string;
    email: string;
    token: string;
    isStillMounted: () => boolean;
  }): Promise<{ ok: boolean; unmounted?: boolean; error?: string }> => {
    if (!authClient) {
      return { ok: false, error: 'Authentication service is not configured.' };
    }

    beginRecoveryFlow(verifyParams.ownerToken);
    try {
      const { error: otpErr } = await authClient.verifyOtp({
        email: verifyParams.email,
        token: verifyParams.token,
        type: 'recovery'
      });
      if (otpErr) {
        clearRecoveryFlowIfOwner(verifyParams.ownerToken);
        return { ok: false, error: formatAuthError(otpErr.message || 'Invalid or expired code.') };
      }

      markRecoverySessionActive(verifyParams.ownerToken);

      // If the user navigated away / unmounted while verifyOtp was in flight,
      // never leave an abandoned recovery session active: terminate it locally right away.
      if (!verifyParams.isStillMounted()) {
        await signOutInternal({
          scope: 'local',
          silent: true,
          expectedMarker: readCurrentMarker(),
          endedReason: 'signed_out'
        });
        return { ok: false, unmounted: true };
      }

      return { ok: true, unmounted: false };
    } catch {
      clearRecoveryFlowIfOwner(verifyParams.ownerToken);
      return { ok: false, error: 'Unable to verify reset code right now. Please try again.' };
    }
  };

  const completeRecoveryPasswordUpdate = async (updateParams: {
    newPassword: string;
    isStillMounted: () => boolean;
  }): Promise<{ ok: boolean; signOutResult?: SignOutResult; stillMounted?: boolean; error?: string }> => {
    if (!authClient) {
      return { ok: false, error: 'Authentication service is not configured.' };
    }

    passwordUpdateInFlight = true;
    deferredCleanupDuringPasswordUpdate = false;
    refreshOwnedHeartbeat();
    let updateErr: { message?: string } | null = null;
    try {
      const res = await authClient.updateUser({ password: updateParams.newPassword });
      updateErr = res.error;
    } catch (err) {
      updateErr = { message: err instanceof Error ? err.message : 'Unable to update password right now.' };
    } finally {
      passwordUpdateInFlight = false;
    }

    if (updateErr) {
      const shouldCleanAbandoned = deferredCleanupDuringPasswordUpdate || !updateParams.isStillMounted();
      deferredCleanupDuringPasswordUpdate = false;
      if (shouldCleanAbandoned && isRecoveryActive()) {
        await signOutInternal({
          scope: 'local',
          silent: true,
          expectedMarker: readCurrentMarker(),
          endedReason: 'signed_out'
        });
      }
      return { ok: false, error: formatAuthError(updateErr.message || 'Unable to update password.') };
    }

    deferredCleanupDuringPasswordUpdate = false;
    // The recovery session was preserved while updateUser was in flight so global
    // sign-out runs against a real active session rather than a prematurely cleared one.
    const signOutResult = await signOutInternal({
      scope: 'global',
      silent: true,
      expectedMarker: readCurrentMarker(),
      endedReason: 'completed'
    });
    return {
      ok: true,
      signOutResult,
      stillMounted: updateParams.isStillMounted()
    };
  };

  const handleResetPageUnmount = async (unmountParams: { hasLocalRecoverySession: boolean }): Promise<void> => {
    const action = resolveResetPageUnmountAction({
      hasLocalRecoverySession: unmountParams.hasLocalRecoverySession,
      isPasswordUpdateInFlight: passwordUpdateInFlight,
      storage
    });
    if (action === 'defer_to_active_update') {
      deferredCleanupDuringPasswordUpdate = true;
      return;
    }
    if (action === 'terminate_local_session') {
      await signOutInternal({
        scope: 'local',
        silent: true,
        expectedMarker: readCurrentMarker(),
        endedReason: 'signed_out'
      });
    }
  };

  const handleRouteChange = async (prevPathname: string, nextPathname: string): Promise<void> => {
    if (prevPathname === nextPathname || nextPathname === '/auth/reset-password') {
      return;
    }
    if (passwordUpdateInFlight) {
      deferredCleanupDuringPasswordUpdate = true;
      return;
    }
    const currentMarker = readCurrentMarker();
    if (
      shouldTerminateRecoveryOnRouteChange({
        prevPathname,
        nextPathname,
        isPasswordUpdateInFlight: passwordUpdateInFlight,
        currentTabId,
        currentInstanceId,
        tabIdPersisted,
        nowMs: now(),
        storage,
        marker: currentMarker
      })
    ) {
      const otherTabOwns = await checkOtherTabActivelyOwningRecovery(currentMarker);
      if (otherTabOwns) {
        failedClosedForRecovery = true;
        return;
      }
      await runAbandonedRecoveryCleanup({
        expectedMarker: currentMarker,
        triggeredByRecoveryAmr: false
      });
    }
  };

  const completeVerifiedSignup = (input: { email: string; fullName: string }): void => {
    const cleanEmail = input.email.trim();
    const cleanName = input.fullName.trim();
    authEpoch += 1;
    failedClosedForRecovery = false;
    initialHydrationDone = true;
    activeEmail = cleanEmail.toLowerCase();
    memoryFallbackMarker = null;
    stopHeartbeat();
    const prevMarker = readCurrentMarker();
    clearRecoveryMarker(storage, legacySessionStorage);
    broadcastMessage({
      type: 'RECOVERY_ENDED',
      markerId: prevMarker?.markerId,
      reason: 'normal_login',
      senderInstanceId: currentInstanceId
    });
    callbacks.onInteractiveLoginSuccess(
      { email: cleanEmail, user_metadata: { full_name: cleanName } },
      { provider: 'signup_otp', fallbackEmail: cleanEmail, fallbackFullName: cleanName }
    );
    callbacks.onAuthLoadingChange(false);
  };

  const loginWithPassword = async (
    email: string,
    password: string
  ): Promise<{ ok: boolean; error?: string; needsVerification?: boolean }> => {
    const cleanEmail = email.trim();
    if (!authClient) {
      return {
        ok: false,
        error:
          'Authentication service is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in apps/web/.env.local.'
      };
    }

    pendingInteractiveLoginCount += 1;
    // Advance epoch BEFORE awaiting anything so a slow initial getSession() or an
    // in-flight recovery cleanup cannot overwrite this login's state.
    authEpoch += 1;
    try {
      // Await any same-tab recovery cleanup BEFORE acquiring the cross-tab lock to avoid self-deadlock.
      if (inFlightRecoveryCleanup) {
        await inFlightRecoveryCleanup.catch(() => undefined);
      }
      if (inFlightRecoverySignOut) {
        await inFlightRecoverySignOut.catch(() => undefined);
      }

      return await withCrossTabAuthLock(async () => {
        markCrossTabNormalLoginStarted(storage, currentInstanceId, now());
        try {
          const loginEpoch = ++authEpoch;
          const { data, error } = await authClient.signInWithPassword({
            email: cleanEmail,
            password
          });

          if (error) {
            const lower = (error.message || '').toLowerCase();
            if (lower.includes('email not confirmed')) {
              return {
                ok: false,
                needsVerification: true,
                error: 'You have already registered with this email. Verify it with a 6-digit code to continue.'
              };
            }
            return { ok: false, error: formatAuthError(error.message || 'Unable to log in.') };
          }

          if (authEpoch !== loginEpoch) {
            return { ok: false, error: 'Sign-in was superseded by another authentication action.' };
          }

          failedClosedForRecovery = false;
          initialHydrationDone = true;
          activeEmail = cleanEmail.toLowerCase();
          memoryFallbackMarker = null;
          stopHeartbeat();
          const prevMarker = readCurrentMarker();
          clearRecoveryMarker(storage, legacySessionStorage);
          broadcastMessage({
            type: 'RECOVERY_ENDED',
            markerId: prevMarker?.markerId,
            reason: 'normal_login',
            senderInstanceId: currentInstanceId
          });
          callbacks.onInteractiveLoginSuccess(data.user ?? { email: cleanEmail }, {
            provider: 'password',
            fallbackEmail: cleanEmail
          });
          callbacks.onAuthLoadingChange(false);
          return { ok: true };
        } finally {
          clearCrossTabNormalLoginStarted(storage, currentInstanceId);
        }
      });
    } finally {
      pendingInteractiveLoginCount = Math.max(0, pendingInteractiveLoginCount - 1);
    }
  };

  const signInWithGoogleIdToken = async (
    credential: string,
    rawNonce: string
  ): Promise<{ ok: boolean; error?: string; isNewUser?: boolean }> => {
    if (!authClient) {
      return {
        ok: false,
        error:
          'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in apps/web/.env.local.'
      };
    }

    pendingInteractiveLoginCount += 1;
    authEpoch += 1;
    try {
      if (inFlightRecoveryCleanup) {
        await inFlightRecoveryCleanup.catch(() => undefined);
      }
      if (inFlightRecoverySignOut) {
        await inFlightRecoverySignOut.catch(() => undefined);
      }

      return await withCrossTabAuthLock(async () => {
        markCrossTabNormalLoginStarted(storage, currentInstanceId, now());
        try {
          const loginEpoch = ++authEpoch;
          const { data, error } = await authClient.signInWithIdToken({
            provider: 'google',
            token: credential,
            nonce: rawNonce
          });

          if (error) {
            return { ok: false, error: formatAuthError(error.message || 'Unable to sign in with Google.') };
          }

          const user = data.user;
          if (!user?.email) {
            return { ok: false, error: 'Google sign-in completed without an email address.' };
          }

          if (authEpoch !== loginEpoch) {
            return { ok: false, error: 'Sign-in was superseded by another authentication action.' };
          }

          const meta = user.user_metadata ?? {};
          const hasCompletedTrack = Boolean(meta.level && meta.programme);

          failedClosedForRecovery = false;
          initialHydrationDone = true;
          activeEmail = user.email.trim().toLowerCase();
          memoryFallbackMarker = null;
          stopHeartbeat();
          const prevMarker = readCurrentMarker();
          clearRecoveryMarker(storage, legacySessionStorage);
          broadcastMessage({
            type: 'RECOVERY_ENDED',
            markerId: prevMarker?.markerId,
            reason: 'normal_login',
            senderInstanceId: currentInstanceId
          });
          callbacks.onInteractiveLoginSuccess(user, {
            provider: 'google',
            fallbackEmail: user.email
          });
          callbacks.onAuthLoadingChange(false);
          return { ok: true, isNewUser: !hasCompletedTrack };
        } finally {
          clearCrossTabNormalLoginStarted(storage, currentInstanceId);
        }
      });
    } finally {
      pendingInteractiveLoginCount = Math.max(0, pendingInteractiveLoginCount - 1);
    }
  };

  const markAccountDeleted = (): void => {
    authEpoch += 1;
    failedClosedForRecovery = false;
    activeEmail = null;
    initialHydrationDone = true;
    memoryFallbackMarker = null;
    stopHeartbeat();
    clearRecoveryMarker(storage, legacySessionStorage);
  };

  return {
    mount,
    getTabId: () => currentTabId,
    getInstanceId: () => currentInstanceId,
    isRecoveryActive,
    isRecoverySessionEstablished,
    isFailedClosedForRecovery,
    isPasswordUpdateInFlight,
    getAuthEpoch: () => authEpoch,
    beginRecoveryFlow,
    markRecoverySessionActive,
    markCurrentTabRecoveryAbandoned,
    clearRecoveryFlowIfOwner,
    verifyRecoveryOtp,
    completeRecoveryPasswordUpdate,
    handleResetPageUnmount,
    handleRouteChange,
    completeVerifiedSignup,
    loginWithPassword,
    signInWithGoogleIdToken,
    signOut,
    markAccountDeleted
  };
}

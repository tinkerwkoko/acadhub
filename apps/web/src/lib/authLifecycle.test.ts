import { describe, expect, it, vi } from 'vitest';
import {
  ACTIVE_TAB_LEASE_MS,
  AUTH_LISTENER_RECOVERY_OWNER,
  createAuthSessionCoordinator,
  createRecoveryOwnerToken,
  describeSignOutOutcome,
  hasEstablishedRecoverySession,
  isRecoveryAccessToken,
  isRecoveryFlowMarked,
  markRecoveryFlowStarted,
  markRecoverySessionEstablished,
  mergeSessionUserIntoProfile,
  PENDING_RECOVERY_TTL_MS,
  readRecoveryMarker,
  RECOVERY_FLOW_STORAGE_KEY,
  RECOVERY_TAB_ID_SESSION_KEY,
  type AuthChangeCallback,
  type AuthSessionLike,
  type BroadcastChannelLike,
  type DocumentEventTargetLike,
  type MergeableStudentProfile,
  type SessionSyncSource,
  type SessionUserLike,
  type SupabaseAuthLifecycleClient,
  type WebLockManagerLike,
  type WindowEventTargetLike
} from './authLifecycle';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    }
  };
}

function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.signature`;
}

function createMockSupabaseAuth() {
  const listeners = new Set<AuthChangeCallback>();

  const getSession = vi.fn<SupabaseAuthLifecycleClient['getSession']>().mockResolvedValue({
    data: { session: null },
    error: null
  });
  const signInWithPassword = vi.fn<SupabaseAuthLifecycleClient['signInWithPassword']>().mockResolvedValue({
    data: { user: { email: 'ada@acadhub.study', user_metadata: { full_name: 'Ada Student' } } },
    error: null
  });
  const signInWithIdToken = vi.fn<SupabaseAuthLifecycleClient['signInWithIdToken']>().mockResolvedValue({
    data: { user: { email: 'ada@acadhub.study', user_metadata: { full_name: 'Ada Student' } } },
    error: null
  });
  const signOut = vi.fn<SupabaseAuthLifecycleClient['signOut']>().mockResolvedValue({ error: null });
  const verifyOtp = vi.fn<SupabaseAuthLifecycleClient['verifyOtp']>().mockResolvedValue({
    data: { user: { email: 'ada@acadhub.study' } },
    error: null
  });
  const updateUser = vi.fn<SupabaseAuthLifecycleClient['updateUser']>().mockResolvedValue({
    data: { user: { email: 'ada@acadhub.study' } },
    error: null
  });

  const onAuthStateChange = vi.fn<SupabaseAuthLifecycleClient['onAuthStateChange']>((cb) => {
    listeners.add(cb);
    return {
      data: {
        subscription: {
          unsubscribe: () => {
            listeners.delete(cb);
          }
        }
      }
    };
  });

  const emitAuthChange = (event: string, session: AuthSessionLike | null) => {
    for (const cb of Array.from(listeners)) {
      cb(event, session);
    }
  };

  const client: SupabaseAuthLifecycleClient = {
    getSession,
    onAuthStateChange,
    signInWithPassword,
    signInWithIdToken,
    signOut,
    verifyOtp,
    updateUser
  };

  return {
    client,
    emitAuthChange,
    mocks: {
      getSession,
      onAuthStateChange,
      signInWithPassword,
      signInWithIdToken,
      signOut,
      verifyOtp,
      updateUser
    }
  };
}

function createVirtualBroadcastBus() {
  const peers = new Set<{
    listeners: Set<(event: { data: unknown }) => void>;
    closed: boolean;
    channel: BroadcastChannelLike;
  }>();

  const createPeer = (): BroadcastChannelLike => {
    const entry = {
      listeners: new Set<(event: { data: unknown }) => void>(),
      closed: false,
      channel: null as unknown as BroadcastChannelLike
    };
    const channel: BroadcastChannelLike = {
      postMessage(message: unknown) {
        if (entry.closed) return;
        for (const other of Array.from(peers)) {
          if (other === entry || other.closed) continue;
          for (const listener of Array.from(other.listeners)) {
            listener({ data: message });
          }
        }
      },
      close() {
        entry.closed = true;
        entry.listeners.clear();
        peers.delete(entry);
      },
      addEventListener(_type, listener) {
        entry.listeners.add(listener);
      },
      removeEventListener(_type, listener) {
        entry.listeners.delete(listener);
      }
    };
    entry.channel = channel;
    peers.add(entry);
    return channel;
  };

  return { createPeer };
}

function createVirtualLockManager(): WebLockManagerLike {
  const queues = new Map<string, Promise<unknown>>();
  return {
    request<T>(name: string, callback: () => Promise<T> | T): Promise<T> {
      const prev = queues.get(name) ?? Promise.resolve();
      const next = prev.then(() => callback());
      queues.set(
        name,
        next.catch(() => undefined)
      );
      return next;
    }
  };
}

function createFakeEventTarget(): WindowEventTargetLike &
  DocumentEventTargetLike & {
    visibilityState: string;
    dispatch: (type: string, event?: unknown) => void;
  } {
  const map = new Map<string, Set<(event: unknown) => void>>();
  return {
    visibilityState: 'visible',
    addEventListener(type, listener) {
      let set = map.get(type);
      if (!set) {
        set = new Set();
        map.set(type, set);
      }
      set.add(listener);
    },
    removeEventListener(type, listener) {
      map.get(type)?.delete(listener);
    },
    dispatch(type, event = {}) {
      const listeners = map.get(type);
      if (!listeners) return;
      for (const listener of Array.from(listeners)) {
        listener(event);
      }
    }
  };
}

function createQuotaExceededStorage(backing: Storage = createMemoryStorage()): Storage {
  return {
    get length() {
      return backing.length;
    },
    clear() {
      backing.clear();
    },
    getItem(key: string) {
      return backing.getItem(key);
    },
    key(index: number) {
      return backing.key(index);
    },
    removeItem(key: string) {
      backing.removeItem(key);
    },
    setItem() {
      const err = new Error('QuotaExceededError: storage quota exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    }
  };
}

function createHarness(options?: {
  localStorage?: Storage | null;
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
}) {
  const local = options?.localStorage !== undefined ? options.localStorage : createMemoryStorage();
  const session = options?.sessionStorage !== undefined ? options.sessionStorage : createMemoryStorage();
  const mockAuth = createMockSupabaseAuth();
  const state = {
    isAuthenticated: false,
    authLoading: true,
    activeEmail: null as string | null,
    workspaceClearedCount: 0,
    signedOutCalls: 0,
    sessionUserEvents: [] as Array<{ email?: string; source: SessionSyncSource; hydrateFromCache: boolean }>,
    toasts: [] as string[]
  };

  const coordinator = createAuthSessionCoordinator({
    authClient: mockAuth.client,
    storage: local,
    sessionStorage: session,
    tabId: options?.tabId,
    instanceId: options?.instanceId,
    broadcastChannel: options?.broadcastChannel,
    createBroadcastChannel: options?.createBroadcastChannel,
    locks: options?.locks,
    windowTarget: options?.windowTarget,
    documentTarget: options?.documentTarget,
    livenessProbeTimeoutMs: options?.livenessProbeTimeoutMs ?? 30,
    now: options?.now,
    callbacks: {
      onSessionUser: (user: SessionUserLike, opts) => {
        state.isAuthenticated = true;
        state.activeEmail = user.email ?? null;
        state.sessionUserEvents.push({
          email: user.email,
          source: opts.source,
          hydrateFromCache: opts.hydrateFromCache
        });
      },
      onInteractiveLoginSuccess: (user, ctx) => {
        state.isAuthenticated = true;
        state.activeEmail = user.email ?? ctx.fallbackEmail;
      },
      onSignedOut: ({ clearStorage }) => {
        state.signedOutCalls += 1;
        state.isAuthenticated = false;
        state.activeEmail = null;
        if (clearStorage) {
          state.workspaceClearedCount += 1;
        }
      },
      onAuthLoadingChange: (loading) => {
        state.authLoading = loading;
      },
      onToast: (msg) => {
        state.toasts.push(msg);
      }
    }
  });

  return { coordinator, mockAuth, localStorage: local, sessionStorage: session, state };
}

function makeProfile(overrides: Partial<MergeableStudentProfile> = {}): MergeableStudentProfile {
  return {
    fullName: 'Ada Student',
    firstName: 'Ada',
    email: 'ada@acadhub.study',
    initials: 'AS',
    level: '300L',
    programme: 'full_time',
    programmeLabel: '300L Full-Time',
    enrolledCourseCodes: ['CSC 301'],
    matchingOptIn: false,
    studyStyle: 'mixed',
    ...overrides
  };
}

describe('AuthSessionCoordinator end-to-end lifecycle orchestration', () => {
  it('1. keeps pending recovery marker protected when navigating away while recovery OTP is in flight, and clears it if OTP fails', async () => {
    const { coordinator, mockAuth, localStorage, state } = createHarness();
    const unmountProvider = coordinator.mount();
    await Promise.resolve();

    const otpDeferred = createDeferred<{ error: { message?: string } | null }>();
    mockAuth.mocks.verifyOtp.mockReturnValueOnce(otpDeferred.promise);

    let isResetPageMounted = true;
    const ownerToken = createRecoveryOwnerToken();

    const verifyPromise = coordinator.verifyRecoveryOtp({
      ownerToken,
      email: 'ada@acadhub.study',
      token: '123456',
      isStillMounted: () => isResetPageMounted
    });

    isResetPageMounted = false;
    await coordinator.handleResetPageUnmount({ hasLocalRecoverySession: false });
    await coordinator.handleRouteChange('/auth/reset-password', '/auth/login');

    expect(isRecoveryFlowMarked(localStorage)).toBe(true);
    expect(coordinator.isRecoveryActive()).toBe(true);
    expect(mockAuth.mocks.signOut).not.toHaveBeenCalled();

    otpDeferred.resolve({ error: { message: 'Token has expired' } });
    const res = await verifyPromise;

    expect(res.ok).toBe(false);
    expect(isRecoveryFlowMarked(localStorage)).toBe(false);
    expect(coordinator.isRecoveryActive()).toBe(false);
    expect(state.isAuthenticated).toBe(false);
    expect(mockAuth.mocks.signOut).not.toHaveBeenCalled();

    unmountProvider();
  });

  it('2. refuses to promote a recovery session and terminates it locally when recovery OTP succeeds after ResetPasswordPage unmounts', async () => {
    const { coordinator, mockAuth, localStorage, state } = createHarness();
    const unmountProvider = coordinator.mount();
    await Promise.resolve();

    const otpDeferred = createDeferred<{ error: { message?: string } | null }>();
    mockAuth.mocks.verifyOtp.mockReturnValueOnce(otpDeferred.promise);

    let isResetPageMounted = true;
    const ownerToken = createRecoveryOwnerToken();

    const verifyPromise = coordinator.verifyRecoveryOtp({
      ownerToken,
      email: 'ada@acadhub.study',
      token: '123456',
      isStillMounted: () => isResetPageMounted
    });

    isResetPageMounted = false;
    await coordinator.handleResetPageUnmount({ hasLocalRecoverySession: false });
    await coordinator.handleRouteChange('/auth/reset-password', '/auth/login');

    mockAuth.emitAuthChange('SIGNED_IN', { user: { email: 'ada@acadhub.study' } });
    expect(state.isAuthenticated).toBe(false);
    expect(state.sessionUserEvents).toHaveLength(0);

    otpDeferred.resolve({ error: null });
    const res = await verifyPromise;

    expect(res).toEqual({ ok: false, unmounted: true });
    expect(state.isAuthenticated).toBe(false);
    expect(state.sessionUserEvents).toHaveLength(0);
    expect(mockAuth.mocks.signOut).toHaveBeenCalledTimes(1);
    expect(mockAuth.mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(isRecoveryFlowMarked(localStorage)).toBe(false);

    unmountProvider();
  });

  it('3. survives React StrictMode cleanup/remount while OTP verification is in flight and with PASSWORD_RECOVERY', async () => {
    const { coordinator, mockAuth, localStorage, state } = createHarness();
    const unmountProvider = coordinator.mount();
    await Promise.resolve();

    const otpDeferred = createDeferred<{ error: { message?: string } | null }>();
    mockAuth.mocks.verifyOtp.mockReturnValueOnce(otpDeferred.promise);

    let isResetPageMounted = true;
    const ownerToken = createRecoveryOwnerToken();

    const verifyPromise = coordinator.verifyRecoveryOtp({
      ownerToken,
      email: 'ada@acadhub.study',
      token: '654321',
      isStillMounted: () => isResetPageMounted
    });

    isResetPageMounted = false;
    await coordinator.handleResetPageUnmount({ hasLocalRecoverySession: false });
    isResetPageMounted = true;

    expect(isRecoveryFlowMarked(localStorage)).toBe(true);
    expect(mockAuth.mocks.signOut).not.toHaveBeenCalled();

    mockAuth.emitAuthChange('PASSWORD_RECOVERY', { user: { email: 'ada@acadhub.study' } });
    otpDeferred.resolve({ error: null });
    const res = await verifyPromise;

    expect(res).toEqual({ ok: true, unmounted: false });
    expect(hasEstablishedRecoverySession(localStorage)).toBe(true);
    expect(state.isAuthenticated).toBe(false);
    expect(mockAuth.mocks.signOut).not.toHaveBeenCalled();

    await coordinator.handleRouteChange('/auth/reset-password', '/auth/reset-password');
    expect(mockAuth.mocks.signOut).not.toHaveBeenCalled();
    expect(hasEstablishedRecoverySession(localStorage)).toBe(true);

    unmountProvider();
  });

  it('4. coordinates an in-flight recovery cleanup when normal password login starts so the new session is never cleared', async () => {
    const sharedLocal = createMemoryStorage();
    const tabSession = createMemoryStorage();
    const tabId = 'tab_same_reload';
    markRecoverySessionEstablished(AUTH_LISTENER_RECOVERY_OWNER, sharedLocal, { tabId });

    const { coordinator, mockAuth, state } = createHarness({
      localStorage: sharedLocal,
      sessionStorage: tabSession,
      tabId
    });
    const callOrder: string[] = [];

    mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });

    const cleanupSignOutDeferred = createDeferred<{ error: { message?: string } | null }>();
    mockAuth.mocks.signOut.mockImplementationOnce(async () => {
      callOrder.push('recovery_signout_start');
      const res = await cleanupSignOutDeferred.promise;
      mockAuth.emitAuthChange('SIGNED_OUT', null);
      callOrder.push('recovery_signout_end');
      return res;
    });

    mockAuth.mocks.signInWithPassword.mockImplementationOnce(async ({ email }) => {
      callOrder.push('password_login');
      const user = { email, user_metadata: { full_name: 'Ada Student', level: '400L' } };
      mockAuth.emitAuthChange('SIGNED_IN', { user });
      return { data: { user }, error: null };
    });

    const unmountProvider = coordinator.mount();
    await vi.waitFor(() => {
      expect(mockAuth.mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    });

    const loginPromise = coordinator.loginWithPassword('ada@acadhub.study', 'ValidPass2026');
    await Promise.resolve();
    expect(mockAuth.mocks.signInWithPassword).not.toHaveBeenCalled();

    cleanupSignOutDeferred.resolve({ error: null });
    const loginRes = await loginPromise;

    expect(loginRes).toEqual({ ok: true });
    expect(callOrder).toEqual(['recovery_signout_start', 'recovery_signout_end', 'password_login']);
    expect(state.isAuthenticated).toBe(true);
    expect(state.activeEmail).toBe('ada@acadhub.study');
    expect(state.signedOutCalls).toBe(0);
    expect(isRecoveryFlowMarked(sharedLocal)).toBe(false);

    unmountProvider();
  });

  it('5. coordinates an in-flight recovery cleanup when Google login starts so the new Google session is never cleared', async () => {
    const sharedLocal = createMemoryStorage();
    const tabId = 'tab_google_reload';
    markRecoverySessionEstablished(AUTH_LISTENER_RECOVERY_OWNER, sharedLocal, { tabId });

    const { coordinator, mockAuth, state } = createHarness({
      localStorage: sharedLocal,
      tabId
    });
    const callOrder: string[] = [];

    mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });

    const cleanupSignOutDeferred = createDeferred<{ error: { message?: string } | null }>();
    mockAuth.mocks.signOut.mockImplementationOnce(async () => {
      callOrder.push('recovery_signout_start');
      const res = await cleanupSignOutDeferred.promise;
      mockAuth.emitAuthChange('SIGNED_OUT', null);
      callOrder.push('recovery_signout_end');
      return res;
    });

    mockAuth.mocks.signInWithIdToken.mockImplementationOnce(async () => {
      callOrder.push('google_login');
      const user = {
        email: 'google.student@acadhub.study',
        user_metadata: { full_name: 'Google Student', level: '300L', programme: 'full_time' }
      };
      mockAuth.emitAuthChange('SIGNED_IN', { user });
      return { data: { user }, error: null };
    });

    const unmountProvider = coordinator.mount();
    await vi.waitFor(() => {
      expect(mockAuth.mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    });

    const googlePromise = coordinator.signInWithGoogleIdToken('google-jwt', 'raw-nonce');
    await Promise.resolve();
    expect(mockAuth.mocks.signInWithIdToken).not.toHaveBeenCalled();

    cleanupSignOutDeferred.resolve({ error: null });
    const googleRes = await googlePromise;

    expect(googleRes).toEqual({ ok: true, isNewUser: false });
    expect(callOrder).toEqual(['recovery_signout_start', 'recovery_signout_end', 'google_login']);
    expect(state.isAuthenticated).toBe(true);
    expect(state.activeEmail).toBe('google.student@acadhub.study');
    expect(state.signedOutCalls).toBe(0);
    expect(isRecoveryFlowMarked(sharedLocal)).toBe(false);

    unmountProvider();
  });

  it('6a. defers route-change cleanup while password update is in flight so global sign-out runs against the real session', async () => {
    const { coordinator, mockAuth, localStorage } = createHarness();
    const unmountProvider = coordinator.mount();
    await Promise.resolve();

    const ownerToken = createRecoveryOwnerToken();
    const verifyRes = await coordinator.verifyRecoveryOtp({
      ownerToken,
      email: 'ada@acadhub.study',
      token: '123456',
      isStillMounted: () => true
    });
    expect(verifyRes.ok).toBe(true);

    const updateDeferred = createDeferred<{ error: { message?: string } | null }>();
    mockAuth.mocks.updateUser.mockReturnValueOnce(updateDeferred.promise);

    let isResetPageMounted = true;
    const updatePromise = coordinator.completeRecoveryPasswordUpdate({
      newPassword: 'NewStrongPass2026',
      isStillMounted: () => isResetPageMounted
    });

    isResetPageMounted = false;
    await coordinator.handleResetPageUnmount({ hasLocalRecoverySession: true });
    await coordinator.handleRouteChange('/auth/reset-password', '/courses');

    expect(coordinator.isPasswordUpdateInFlight()).toBe(true);
    expect(mockAuth.mocks.signOut).not.toHaveBeenCalled();

    updateDeferred.resolve({ error: null });
    const updateRes = await updatePromise;

    expect(updateRes.ok).toBe(true);
    expect(updateRes.stillMounted).toBe(false);
    expect(updateRes.signOutResult).toEqual({
      status: 'global_signed_out',
      ok: true,
      localCleared: true,
      scope: 'global'
    });
    expect(mockAuth.mocks.signOut).toHaveBeenCalledTimes(1);
    expect(mockAuth.mocks.signOut).toHaveBeenCalledWith({ scope: 'global' });
    expect(isRecoveryFlowMarked(localStorage)).toBe(false);

    unmountProvider();
  });

  it('6b. runs deferred local recovery cleanup when user navigated away and in-flight password update fails', async () => {
    const { coordinator, mockAuth, localStorage } = createHarness();
    const unmountProvider = coordinator.mount();
    await Promise.resolve();

    const ownerToken = createRecoveryOwnerToken();
    await coordinator.verifyRecoveryOtp({
      ownerToken,
      email: 'ada@acadhub.study',
      token: '123456',
      isStillMounted: () => true
    });

    const updateDeferred = createDeferred<{ error: { message?: string } | null }>();
    mockAuth.mocks.updateUser.mockReturnValueOnce(updateDeferred.promise);

    let isResetPageMounted = true;
    const updatePromise = coordinator.completeRecoveryPasswordUpdate({
      newPassword: 'NewStrongPass2026',
      isStillMounted: () => isResetPageMounted
    });

    isResetPageMounted = false;
    await coordinator.handleResetPageUnmount({ hasLocalRecoverySession: true });
    await coordinator.handleRouteChange('/auth/reset-password', '/');
    expect(mockAuth.mocks.signOut).not.toHaveBeenCalled();

    updateDeferred.resolve({ error: { message: 'Password update rejected' } });
    const updateRes = await updatePromise;

    expect(updateRes.ok).toBe(false);
    expect(mockAuth.mocks.signOut).toHaveBeenCalledTimes(1);
    expect(mockAuth.mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(isRecoveryFlowMarked(localStorage)).toBe(false);

    unmountProvider();
  });

  it('7. falls back to local sign-out when global sign-out fails and reports partial revocation accurately', async () => {
    const { coordinator, mockAuth, localStorage, state } = createHarness();
    const unmountProvider = coordinator.mount();
    await Promise.resolve();

    await coordinator.loginWithPassword('ada@acadhub.study', 'ValidPass2026');
    expect(state.isAuthenticated).toBe(true);

    mockAuth.mocks.signOut
      .mockResolvedValueOnce({ error: { message: 'Upstream 503' } })
      .mockResolvedValueOnce({ error: null });

    const res = await coordinator.signOut({ scope: 'global', silent: true });

    expect(mockAuth.mocks.signOut).toHaveBeenCalledTimes(2);
    expect(mockAuth.mocks.signOut).toHaveBeenNthCalledWith(1, { scope: 'global' });
    expect(mockAuth.mocks.signOut).toHaveBeenNthCalledWith(2, { scope: 'local' });
    expect(res).toEqual({
      status: 'local_signed_out',
      ok: false,
      localCleared: true,
      scope: 'global',
      error: 'Upstream 503'
    });
    expect(state.isAuthenticated).toBe(false);
    expect(state.workspaceClearedCount).toBeGreaterThanOrEqual(1);
    expect(isRecoveryFlowMarked(localStorage)).toBe(false);

    expect(describeSignOutOutcome(res, 'standard')).toContain('Signed out on this device');
    expect(describeSignOutOutcome(res, 'standard')).toContain('other devices');
    expect(describeSignOutOutcome(res, 'password_reset')).toContain('signed out on this device');
    expect(describeSignOutOutcome(res, 'password_reset')).not.toContain('all sessions signed out');

    unmountProvider();
  });

  it('8a. preserves standard authenticated workspace state and surfaces actionable failure when both global and local sign-out fail', async () => {
    const { coordinator, mockAuth, state } = createHarness();
    const unmountProvider = coordinator.mount();
    await Promise.resolve();

    await coordinator.loginWithPassword('ada@acadhub.study', 'ValidPass2026');
    const signedOutCountBefore = state.signedOutCalls;
    const workspaceClearedBefore = state.workspaceClearedCount;
    expect(state.isAuthenticated).toBe(true);

    mockAuth.mocks.signOut
      .mockResolvedValueOnce({ error: { message: 'Network unreachable' } })
      .mockResolvedValueOnce({ error: { message: 'Storage locked' } });

    const res = await coordinator.signOut({ scope: 'global', silent: true });

    expect(res).toEqual({
      status: 'failed',
      ok: false,
      localCleared: false,
      scope: 'global',
      error: 'Network unreachable'
    });
    expect(state.isAuthenticated).toBe(true);
    expect(state.activeEmail).toBe('ada@acadhub.study');
    expect(state.signedOutCalls).toBe(signedOutCountBefore);
    expect(state.workspaceClearedCount).toBe(workspaceClearedBefore);

    const msg = describeSignOutOutcome(res, 'standard');
    expect(msg).toContain('Could not sign out on this device');
    expect(msg).toContain('Network unreachable');
    expect(msg).toContain('session may still be active');

    unmountProvider();
  });

  it('8b. retains recovery marker when local recovery sign-out fails so a subsequent reload blocks promotion and retries cleanup', async () => {
    const sharedLocal = createMemoryStorage();
    const tabId = 'tab_retry_cleanup';
    markRecoverySessionEstablished(AUTH_LISTENER_RECOVERY_OWNER, sharedLocal, { tabId });

    const reload1 = createHarness({ localStorage: sharedLocal, tabId });
    reload1.mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });
    reload1.mockAuth.mocks.signOut.mockResolvedValueOnce({
      error: { message: 'Local storage busy' }
    });

    const unmount1 = reload1.coordinator.mount();
    await vi.waitFor(() => {
      expect(reload1.mockAuth.mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    });

    expect(reload1.state.isAuthenticated).toBe(false);
    expect(isRecoveryFlowMarked(sharedLocal)).toBe(true);
    expect(readRecoveryMarker(sharedLocal)?.sessionEstablished).toBe(true);
    expect(sharedLocal.getItem(RECOVERY_FLOW_STORAGE_KEY)).toBeTruthy();
    unmount1();

    const reload2 = createHarness({ localStorage: sharedLocal, tabId });
    reload2.mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });
    reload2.mockAuth.mocks.signOut.mockResolvedValueOnce({ error: null });

    const unmount2 = reload2.coordinator.mount();
    await vi.waitFor(() => {
      expect(reload2.mockAuth.mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    });

    expect(reload2.state.isAuthenticated).toBe(false);
    expect(isRecoveryFlowMarked(sharedLocal)).toBe(false);
    unmount2();
  });

  it('9a. prevents a slow initial getSession() null result from clearing a newer interactive login', async () => {
    const { coordinator, mockAuth, state } = createHarness();
    const slowGetSession = createDeferred<{ data: { session: AuthSessionLike | null }; error: null }>();
    mockAuth.mocks.getSession.mockReturnValueOnce(slowGetSession.promise);

    const unmountProvider = coordinator.mount();
    expect(state.authLoading).toBe(true);

    const loginRes = await coordinator.loginWithPassword('ada@acadhub.study', 'ValidPass2026');
    expect(loginRes).toEqual({ ok: true });
    expect(state.isAuthenticated).toBe(true);
    expect(state.authLoading).toBe(false);

    slowGetSession.resolve({ data: { session: null }, error: null });
    await Promise.resolve();
    await Promise.resolve();

    expect(state.isAuthenticated).toBe(true);
    expect(state.activeEmail).toBe('ada@acadhub.study');
    expect(state.signedOutCalls).toBe(0);

    unmountProvider();
  });

  it('9b. prevents a stale async signOut() from clearing a newer authenticated session', async () => {
    const { coordinator, mockAuth, state } = createHarness();
    const unmountProvider = coordinator.mount();
    await Promise.resolve();

    const staleSignOutDeferred = createDeferred<{ error: { message?: string } | null }>();
    mockAuth.mocks.signOut.mockReturnValueOnce(staleSignOutDeferred.promise);

    const staleSignOutPromise = coordinator.signOut({ scope: 'global', silent: true });

    const loginRes = await coordinator.loginWithPassword('ada@acadhub.study', 'ValidPass2026');
    expect(loginRes).toEqual({ ok: true });
    expect(state.isAuthenticated).toBe(true);
    const signedOutCountAfterLogin = state.signedOutCalls;

    staleSignOutDeferred.resolve({ error: null });
    await staleSignOutPromise;

    expect(state.isAuthenticated).toBe(true);
    expect(state.activeEmail).toBe('ada@acadhub.study');
    expect(state.signedOutCalls).toBe(signedOutCountAfterLogin);

    unmountProvider();
  });

  it('10. hydrates cache only during initial restoration and never overwrites profile on TOKEN_REFRESHED or USER_UPDATED', async () => {
    const { coordinator, mockAuth, state } = createHarness();
    mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study', user_metadata: { full_name: 'Ada Student' } } } },
      error: null
    });

    const unmountProvider = coordinator.mount();
    await vi.waitFor(() => {
      expect(state.sessionUserEvents).toHaveLength(1);
    });
    expect(state.sessionUserEvents[0]).toMatchObject({ source: 'GET_SESSION', hydrateFromCache: true });

    mockAuth.emitAuthChange('TOKEN_REFRESHED', {
      user: { email: 'ada@acadhub.study', user_metadata: { level: '300L' } }
    });
    mockAuth.emitAuthChange('USER_UPDATED', {
      user: { email: 'ada@acadhub.study', user_metadata: { full_name: 'Ada Lovelace', level: '400L' } }
    });

    expect(state.sessionUserEvents[1]).toMatchObject({ source: 'TOKEN_REFRESHED', hydrateFromCache: false });
    expect(state.sessionUserEvents[2]).toMatchObject({ source: 'USER_UPDATED', hydrateFromCache: false });

    const updatedInMemory = makeProfile({
      level: '400L',
      programme: 'part_time',
      programmeLabel: '400L Part-Time',
      enrolledCourseCodes: ['CSC 401', 'CSC 405'],
      matchingOptIn: true,
      studyStyle: 'quiet'
    });
    const fallbackBase = makeProfile({ level: '300L', programme: 'full_time', enrolledCourseCodes: [] });

    const afterRefresh = mergeSessionUserIntoProfile({
      prev: updatedInMemory,
      fallbackBase,
      source: 'TOKEN_REFRESHED',
      user: { email: 'ada@acadhub.study', user_metadata: { level: '300L', enrolled_courses: ['CSC 301'] } }
    });
    expect(afterRefresh).toBe(updatedInMemory);

    const afterUserUpdated = mergeSessionUserIntoProfile({
      prev: updatedInMemory,
      fallbackBase,
      source: 'USER_UPDATED',
      user: {
        email: 'ada@acadhub.study',
        user_metadata: { full_name: 'Ada Lovelace', level: '400L', enrolled_courses: ['CSC 401', 'CSC 405', 'CSC 409'] }
      }
    });
    expect(afterUserUpdated.fullName).toBe('Ada Lovelace');
    expect(afterUserUpdated.enrolledCourseCodes).toEqual(['CSC 401', 'CSC 405', 'CSC 409']);
    expect(afterUserUpdated.matchingOptIn).toBe(true);
    expect(afterUserUpdated.studyStyle).toBe('quiet');

    // Once backendHydrated is true, stale legacy Supabase user_metadata (e.g. 400L)
    // must never overwrite authoritative backend academic fields on USER_UPDATED.
    const backendHydratedProfile = {
      ...makeProfile({
        level: '300L',
        programme: 'full_time',
        programmeLabel: 'LASU · 300L Full-Time',
        enrolledCourseCodes: ['CSC 301', 'CSC 305'],
        matchingOptIn: true,
        studyStyle: 'mixed'
      }),
      backendHydrated: true
    };
    const afterLegacyMetadataEvent = mergeSessionUserIntoProfile({
      prev: backendHydratedProfile,
      fallbackBase,
      source: 'USER_UPDATED',
      preferBackendOverLegacyMetadata: true,
      user: {
        email: 'ada@acadhub.study',
        user_metadata: {
          full_name: 'Ada Lovelace',
          level: '400L',
          programme: 'part_time',
          enrolled_courses: ['CSC 401'],
          matching_opt_in: false,
          study_style: 'quiet'
        }
      }
    });
    expect(afterLegacyMetadataEvent.fullName).toBe('Ada Lovelace');
    expect(afterLegacyMetadataEvent.level).toBe('300L');
    expect(afterLegacyMetadataEvent.programme).toBe('full_time');
    expect(afterLegacyMetadataEvent.programmeLabel).toBe('LASU · 300L Full-Time');
    expect(afterLegacyMetadataEvent.enrolledCourseCodes).toEqual(['CSC 301', 'CSC 305']);
    expect(afterLegacyMetadataEvent.matchingOptIn).toBe(true);
    expect(afterLegacyMetadataEvent.studyStyle).toBe('mixed');

    unmountProvider();
  });
});

describe('Browser-restart, cross-tab, TTL, migration, and JWT amr recovery protections', () => {
  it('11. blocks promotion and terminates persisted recovery session after full browser restart (empty sessionStorage, surviving localStorage)', async () => {
    const sharedLocal = createMemoryStorage();
    let nowMs = 1_700_000_000_000;

    // Session 1 (Tab 1): user completes recovery OTP verification
    const tab1 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      now: () => nowMs
    });
    const unmountTab1 = tab1.coordinator.mount();
    await Promise.resolve();

    const otpRes = await tab1.coordinator.verifyRecoveryOtp({
      ownerToken: createRecoveryOwnerToken(),
      email: 'ada@acadhub.study',
      token: '123456',
      isStillMounted: () => true
    });
    expect(otpRes).toEqual({ ok: true, unmounted: false });
    expect(hasEstablishedRecoverySession(sharedLocal, { nowMs })).toBe(true);

    // User completely closes the browser (pagehide marks tab 1's marker abandoned; sessionStorage is wiped)
    tab1.coordinator.markCurrentTabRecoveryAbandoned();
    unmountTab1();

    // Browser reopens with a brand-new empty sessionStorage while Supabase still restores recovery session from localStorage
    nowMs += 2_000;
    const reopened = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      now: () => nowMs
    });
    reopened.mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });

    const unmountReopened = reopened.coordinator.mount();
    // Simulate Supabase emitting INITIAL_SESSION with the persisted recovery session
    reopened.mockAuth.emitAuthChange('INITIAL_SESSION', { user: { email: 'ada@acadhub.study' } });

    await vi.waitFor(() => {
      expect(reopened.mockAuth.mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    });

    expect(reopened.state.isAuthenticated).toBe(false);
    expect(reopened.state.sessionUserEvents).toHaveLength(0);
    expect(isRecoveryFlowMarked(sharedLocal, { nowMs })).toBe(false);

    unmountReopened();
  });

  it('12. second tab opening /app during active recovery fails closed WITHOUT destroying Tab 1 active reset flow', async () => {
    const sharedLocal = createMemoryStorage();
    let nowMs = 1_700_000_000_000;

    // Tab 1 actively verifies recovery OTP and sits on Step 3
    const tab1 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      now: () => nowMs
    });
    const unmountTab1 = tab1.coordinator.mount();
    await Promise.resolve();

    const otpRes = await tab1.coordinator.verifyRecoveryOtp({
      ownerToken: createRecoveryOwnerToken(),
      email: 'ada@acadhub.study',
      token: '123456',
      isStillMounted: () => true
    });
    expect(otpRes.ok).toBe(true);

    // 3 seconds later (well within ACTIVE_TAB_LEASE_MS), Tab 2 opens /app
    nowMs += 3_000;
    const tab2 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      now: () => nowMs
    });
    tab2.mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });

    const unmountTab2 = tab2.coordinator.mount();
    tab2.mockAuth.emitAuthChange('INITIAL_SESSION', { user: { email: 'ada@acadhub.study' } });
    await vi.waitFor(() => {
      expect(tab2.state.authLoading).toBe(false);
    });

    // Tab 2 MUST fail closed (never promote) AND MUST NOT call signOut or clear Tab 1's marker
    expect(tab2.state.isAuthenticated).toBe(false);
    expect(tab2.state.sessionUserEvents).toHaveLength(0);
    expect(tab2.mockAuth.mocks.signOut).not.toHaveBeenCalled();
    expect(hasEstablishedRecoverySession(sharedLocal, { nowMs })).toBe(true);

    // Tab 2 navigating to /app also MUST NOT kill Tab 1's active flow
    await tab2.coordinator.handleRouteChange('/', '/app');
    expect(tab2.mockAuth.mocks.signOut).not.toHaveBeenCalled();
    expect(hasEstablishedRecoverySession(sharedLocal, { nowMs })).toBe(true);

    // Tab 1 can still complete its password update and global sign-out cleanly!
    const updateRes = await tab1.coordinator.completeRecoveryPasswordUpdate({
      newPassword: 'NewStrongPass2026',
      isStillMounted: () => true
    });
    expect(updateRes.ok).toBe(true);
    expect(updateRes.signOutResult?.status).toBe('global_signed_out');
    expect(tab1.mockAuth.mocks.signOut).toHaveBeenCalledWith({ scope: 'global' });
    expect(isRecoveryFlowMarked(sharedLocal, { nowMs })).toBe(false);

    unmountTab2();
    unmountTab1();
  });

  it('13. second tab opening /app after abandoned recovery (lease expired after crash) refuses promotion and cleans up locally', async () => {
    const sharedLocal = createMemoryStorage();
    let nowMs = 1_700_000_000_000;

    // Tab 1 starts recovery and crashes hard without firing pagehide
    markRecoverySessionEstablished('reset_page_crashed', sharedLocal, {
      tabId: 'tab_crashed_1',
      nowMs
    });

    // Advance past ACTIVE_TAB_LEASE_MS (owner tab heartbeat stopped -> abandoned)
    nowMs += ACTIVE_TAB_LEASE_MS + 1_000;

    const tab2 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      now: () => nowMs
    });
    tab2.mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });

    const unmountTab2 = tab2.coordinator.mount();
    tab2.mockAuth.emitAuthChange('INITIAL_SESSION', { user: { email: 'ada@acadhub.study' } });

    await vi.waitFor(() => {
      expect(tab2.mockAuth.mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    });

    expect(tab2.state.isAuthenticated).toBe(false);
    expect(tab2.state.sessionUserEvents).toHaveLength(0);
    expect(isRecoveryFlowMarked(sharedLocal, { nowMs })).toBe(false);

    unmountTab2();
  });

  it('14. expires unestablished pending markers after PENDING_RECOVERY_TTL_MS so ordinary sessions are not wedged', async () => {
    const sharedLocal = createMemoryStorage();
    let nowMs = 1_700_000_000_000;

    markRecoveryFlowStarted('reset_page_pending', sharedLocal, {
      tabId: 'tab_pending_1',
      nowMs
    });
    expect(isRecoveryFlowMarked(sharedLocal, { nowMs })).toBe(true);

    // Advance beyond 5-minute unestablished TTL
    nowMs += PENDING_RECOVERY_TTL_MS + 1_000;
    expect(isRecoveryFlowMarked(sharedLocal, { nowMs })).toBe(false);
    expect(sharedLocal.getItem(RECOVERY_FLOW_STORAGE_KEY)).toBeNull();

    // Ordinary returning user session restores cleanly after expired unestablished marker
    const nextTab = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      now: () => nowMs
    });
    nextTab.mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study', user_metadata: { full_name: 'Ada Student' } } } },
      error: null
    });

    const unmount = nextTab.coordinator.mount();
    await vi.waitFor(() => {
      expect(nextTab.state.isAuthenticated).toBe(true);
    });
    expect(nextTab.state.activeEmail).toBe('ada@acadhub.study');
    expect(nextTab.mockAuth.mocks.signOut).not.toHaveBeenCalled();

    unmount();
  });

  it('15. keeps established recovery markers active far beyond PENDING_RECOVERY_TTL_MS (24h+) until confirmed termination', async () => {
    const sharedLocal = createMemoryStorage();
    let nowMs = 1_700_000_000_000;

    markRecoverySessionEstablished('reset_page_established', sharedLocal, {
      tabId: 'tab_old_session',
      nowMs
    });

    // Advance 24 hours (far beyond the 5-minute pending TTL)
    nowMs += 24 * 60 * 60 * 1000;
    expect(hasEstablishedRecoverySession(sharedLocal, { nowMs })).toBe(true);

    const reopened = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      now: () => nowMs
    });
    reopened.mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });

    const unmount = reopened.coordinator.mount();
    await vi.waitFor(() => {
      expect(reopened.mockAuth.mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    });

    expect(reopened.state.isAuthenticated).toBe(false);
    expect(isRecoveryFlowMarked(sharedLocal, { nowMs })).toBe(false);

    unmount();
  });

  it('16. migrates legacy sessionStorage recovery marker to localStorage and removes the legacy key', async () => {
    const sharedLocal = createMemoryStorage();
    const legacySession = createMemoryStorage();
    const nowMs = 1_700_000_000_000;

    // Seed legacy format directly in sessionStorage
    legacySession.setItem(
      RECOVERY_FLOW_STORAGE_KEY,
      JSON.stringify({
        owner: 'reset_page_legacy',
        sessionEstablished: true,
        startedAtMs: nowMs - 1_000
      })
    );

    const { coordinator, mockAuth, state } = createHarness({
      localStorage: sharedLocal,
      sessionStorage: legacySession,
      now: () => nowMs
    });

    // Legacy key removed and migrated to localStorage immediately upon coordinator creation
    expect(legacySession.getItem(RECOVERY_FLOW_STORAGE_KEY)).toBeNull();
    expect(hasEstablishedRecoverySession(sharedLocal, { nowMs })).toBe(true);

    mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });

    const unmount = coordinator.mount();
    await vi.waitFor(() => {
      expect(mockAuth.mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    });
    expect(state.isAuthenticated).toBe(false);
    expect(isRecoveryFlowMarked(sharedLocal, { nowMs })).toBe(false);

    unmount();
  });

  it('17. detects recovery sessions via JWT amr defense-in-depth even if localStorage marker was manually cleared', async () => {
    const recoveryJwt = makeFakeJwt({
      sub: 'user-1',
      amr: [{ method: 'recovery', timestamp: 1700000000 }]
    });
    const passwordJwt = makeFakeJwt({
      sub: 'user-1',
      amr: [{ method: 'password', timestamp: 1700000000 }]
    });
    const upgradedAfterRecoveryJwt = makeFakeJwt({
      sub: 'user-1',
      amr: [
        { method: 'recovery', timestamp: 1700000000 },
        { method: 'password', timestamp: 1700000500 }
      ]
    });

    expect(isRecoveryAccessToken(recoveryJwt)).toBe(true);
    expect(isRecoveryAccessToken(passwordJwt)).toBe(false);
    expect(isRecoveryAccessToken(upgradedAfterRecoveryJwt)).toBe(false);
    expect(isRecoveryAccessToken('not-a-jwt')).toBe(false);

    // Empty localStorage marker, but restored session access_token has amr=recovery
    const { coordinator, mockAuth, state } = createHarness();
    mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { access_token: recoveryJwt, user: { email: 'ada@acadhub.study' } } },
      error: null
    });

    const unmount = coordinator.mount();
    mockAuth.emitAuthChange('INITIAL_SESSION', {
      access_token: recoveryJwt,
      user: { email: 'ada@acadhub.study' }
    });

    await vi.waitFor(() => {
      expect(mockAuth.mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    });
    expect(state.isAuthenticated).toBe(false);
    expect(state.sessionUserEvents).toHaveLength(0);

    unmount();
  });

  it('18. normal login in another tab clears recovery state so a second tab with pending getSession does not terminate the newer normal login', async () => {
    const sharedLocal = createMemoryStorage();
    let nowMs = 1_700_000_000_000;

    // Abandoned recovery marker exists in localStorage
    markRecoverySessionEstablished('reset_page_old', sharedLocal, {
      tabId: 'tab_old',
      nowMs
    });
    nowMs += ACTIVE_TAB_LEASE_MS + 5_000;

    // Tab 2 starts mounting with a slow getSession()
    const tab2 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      now: () => nowMs
    });
    const tab2GetSession = createDeferred<{ data: { session: AuthSessionLike | null }; error: null }>();
    tab2.mockAuth.mocks.getSession.mockReturnValueOnce(tab2GetSession.promise);
    const unmountTab2 = tab2.coordinator.mount();

    // Meanwhile Tab 1 completes a fresh normal login, clearing the shared localStorage marker
    const tab1 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      now: () => nowMs
    });
    const loginRes = await tab1.coordinator.loginWithPassword('ada@acadhub.study', 'ValidPass2026');
    expect(loginRes).toEqual({ ok: true });
    expect(isRecoveryFlowMarked(sharedLocal, { nowMs })).toBe(false);

    // Now Tab 2's getSession() resolves with the new normal session (password amr)
    const normalJwt = makeFakeJwt({
      sub: 'user-1',
      amr: [{ method: 'password', timestamp: Math.floor(nowMs / 1000) }]
    });
    tab2GetSession.resolve({
      data: { session: { access_token: normalJwt, user: { email: 'ada@acadhub.study' } } },
      error: null
    });

    await vi.waitFor(() => {
      expect(tab2.state.isAuthenticated).toBe(true);
    });
    // Tab 2 MUST NOT run stale recovery signOut against the fresh normal login!
    expect(tab2.mockAuth.mocks.signOut).not.toHaveBeenCalled();

    unmountTab2();
  });
});

describe('Cross-tab recovery concurrency, storage failure, liveness, locks, and duplicated-tab hardening', () => {
  it('19. prevents Tab 1 in-flight signOut from deleting a newer recovery marker created by Tab 2', async () => {
    const sharedLocal = createMemoryStorage();
    const bus = createVirtualBroadcastBus();
    let nowMs = 1_700_000_000_000;

    // Tab 1 starts with an older recovery marker M1 (and also test standard signOut with no marker)
    const tab1 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      createBroadcastChannel: bus.createPeer,
      now: () => nowMs
    });
    const unmountTab1 = tab1.coordinator.mount();
    await Promise.resolve();

    const tab1Otp = await tab1.coordinator.verifyRecoveryOtp({
      ownerToken: createRecoveryOwnerToken('tab1_reset'),
      email: 'ada@acadhub.study',
      token: '111111',
      isStillMounted: () => true
    });
    expect(tab1Otp.ok).toBe(true);
    const marker1 = readRecoveryMarker(sharedLocal, { nowMs });
    expect(marker1?.markerId).toBeTruthy();

    // Tab 1 begins signOut (deferred)
    const tab1SignOutDeferred = createDeferred<{ error: { message?: string } | null }>();
    tab1.mockAuth.mocks.signOut.mockReturnValueOnce(tab1SignOutDeferred.promise);
    const tab1SignOutPromise = tab1.coordinator.signOut({ scope: 'global', silent: true });

    // While Tab 1's signOut is still in flight (even at the EXACT same timestamp!),
    // Tab 2 starts and establishes a newer recovery marker M2
    const tab2 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      createBroadcastChannel: bus.createPeer,
      now: () => nowMs
    });
    const unmountTab2 = tab2.coordinator.mount();
    await Promise.resolve();

    const tab2Owner = createRecoveryOwnerToken('tab2_reset');
    tab2.coordinator.markRecoverySessionActive(tab2Owner);
    const marker2 = readRecoveryMarker(sharedLocal, { nowMs });
    expect(marker2?.markerId).toBeTruthy();
    expect(marker2?.markerId).not.toBe(marker1?.markerId);
    expect(marker2?.owner).toBe(tab2Owner);

    // Tab 1's stale signOut finishes locally: it MUST NOT delete Tab 2's newer marker M2
    tab1SignOutDeferred.resolve({ error: null });
    const tab1SignOutRes = await tab1SignOutPromise;
    expect(tab1SignOutRes.localCleared).toBe(true);

    const surviving = readRecoveryMarker(sharedLocal, { nowMs });
    expect(surviving).not.toBeNull();
    expect(surviving?.markerId).toBe(marker2?.markerId);
    expect(surviving?.owner).toBe(tab2Owner);
    expect(surviving?.instanceId).toBe(tab2.coordinator.getInstanceId());
    expect(surviving?.sessionEstablished).toBe(true);

    // Also verify standard signOut started with NO marker cannot delete a newer marker created mid-flight
    sharedLocal.removeItem(RECOVERY_FLOW_STORAGE_KEY);
    const stdSignOutDeferred = createDeferred<{ error: { message?: string } | null }>();
    tab1.mockAuth.mocks.signOut.mockReturnValueOnce(stdSignOutDeferred.promise);
    const stdSignOutPromise = tab1.coordinator.signOut({ scope: 'global', silent: true });

    const tab2Owner3 = createRecoveryOwnerToken('tab2_reset_3');
    tab2.coordinator.markRecoverySessionActive(tab2Owner3);
    const marker3 = readRecoveryMarker(sharedLocal, { nowMs });

    stdSignOutDeferred.resolve({ error: null });
    await stdSignOutPromise;
    expect(readRecoveryMarker(sharedLocal, { nowMs })?.markerId).toBe(marker3?.markerId);

    unmountTab2();
    unmountTab1();
  });

  it('20. fails closed when localStorage.setItem throws QuotaExceededError (both with sessionStorage fallback and with no working storage)', async () => {
    // Part A: localStorage throws QuotaExceededError, sessionStorage works
    const quotaLocalA = createQuotaExceededStorage();
    const workingSessionA = createMemoryStorage();
    const tabA = createHarness({
      localStorage: quotaLocalA,
      sessionStorage: workingSessionA,
      broadcastChannel: null
    });
    const unmountA = tabA.coordinator.mount();
    await Promise.resolve();

    const ownerA = createRecoveryOwnerToken('quota_a');
    const verifyA = await tabA.coordinator.verifyRecoveryOtp({
      ownerToken: ownerA,
      email: 'ada@acadhub.study',
      token: '123456',
      isStillMounted: () => true
    });
    expect(verifyA.ok).toBe(true);
    // localStorage is empty because setItem threw, but recovery MUST remain active via fallback!
    expect(quotaLocalA.getItem(RECOVERY_FLOW_STORAGE_KEY)).toBeNull();
    expect(workingSessionA.getItem(RECOVERY_FLOW_STORAGE_KEY)).toBeTruthy();
    expect(tabA.coordinator.isRecoveryActive()).toBe(true);
    expect(tabA.coordinator.isRecoverySessionEstablished()).toBe(true);

    // SIGNED_IN must NOT promote recovery session to /app
    tabA.mockAuth.emitAuthChange('SIGNED_IN', { user: { email: 'ada@acadhub.study' } });
    expect(tabA.state.isAuthenticated).toBe(false);

    // Completing password update clears fallback marker cleanly, and subsequent normal login works
    const updateA = await tabA.coordinator.completeRecoveryPasswordUpdate({
      newPassword: 'NewStrongPass2026',
      isStillMounted: () => true
    });
    expect(updateA.ok).toBe(true);
    expect(tabA.coordinator.isRecoveryActive()).toBe(false);
    expect(workingSessionA.getItem(RECOVERY_FLOW_STORAGE_KEY)).toBeNull();

    const loginA = await tabA.coordinator.loginWithPassword('ada@acadhub.study', 'NewStrongPass2026');
    expect(loginA.ok).toBe(true);
    expect(tabA.state.isAuthenticated).toBe(true);
    unmountA();

    // Part B: BOTH localStorage.setItem AND sessionStorage.setItem throw QuotaExceededError
    const quotaLocalB = createQuotaExceededStorage();
    const quotaSessionB = createQuotaExceededStorage();
    const tabB = createHarness({
      localStorage: quotaLocalB,
      sessionStorage: quotaSessionB,
      broadcastChannel: null
    });
    const unmountB = tabB.coordinator.mount();
    await Promise.resolve();

    const ownerB = createRecoveryOwnerToken('quota_b');
    const verifyB = await tabB.coordinator.verifyRecoveryOtp({
      ownerToken: ownerB,
      email: 'ada@acadhub.study',
      token: '654321',
      isStillMounted: () => true
    });
    expect(verifyB.ok).toBe(true);
    // Even though BOTH browser storages exist and threw QuotaExceededError,
    // isRecoveryActive() MUST fail closed via explicit in-memory recovery marker!
    expect(tabB.coordinator.isRecoveryActive()).toBe(true);
    expect(tabB.coordinator.isRecoverySessionEstablished()).toBe(true);

    tabB.mockAuth.emitAuthChange('SIGNED_IN', { user: { email: 'ada@acadhub.study' } });
    expect(tabB.state.isAuthenticated).toBe(false);
    expect(tabB.state.sessionUserEvents).toHaveLength(0);

    // Route change away still terminates local recovery session and clears in-memory fallback
    await tabB.coordinator.handleRouteChange('/auth/reset-password', '/app');
    expect(tabB.mockAuth.mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(tabB.coordinator.isRecoveryActive()).toBe(false);

    // Fresh normal login works cleanly afterwards
    const loginB = await tabB.coordinator.loginWithPassword('ada@acadhub.study', 'ValidPass2026');
    expect(loginB.ok).toBe(true);
    expect(tabB.state.isAuthenticated).toBe(true);
    unmountB();
  });

  it('21. fails closed safely across tabs when sessionStorage is completely unavailable', async () => {
    const sharedLocal = createMemoryStorage();
    const bus = createVirtualBroadcastBus();
    let nowMs = 1_700_000_000_000;

    // Tab 1 has sessionStorage unavailable (null) and establishes recovery
    const tab1 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: null,
      createBroadcastChannel: bus.createPeer,
      now: () => nowMs
    });
    const unmountTab1 = tab1.coordinator.mount();
    await Promise.resolve();

    const otpRes = await tab1.coordinator.verifyRecoveryOtp({
      ownerToken: createRecoveryOwnerToken('no_ss_tab1'),
      email: 'ada@acadhub.study',
      token: '123456',
      isStillMounted: () => true
    });
    expect(otpRes.ok).toBe(true);
    expect(hasEstablishedRecoverySession(sharedLocal, { nowMs })).toBe(true);

    // Tab 2 also has sessionStorage unavailable and opens /app
    nowMs += 5_000;
    const tab2 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: null,
      createBroadcastChannel: bus.createPeer,
      now: () => nowMs
    });
    tab2.mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });

    const unmountTab2 = tab2.coordinator.mount();
    await vi.waitFor(() => {
      expect(tab2.state.authLoading).toBe(false);
    });

    // Tab 2 fails closed without terminating Tab 1's active recovery
    expect(tab2.state.isAuthenticated).toBe(false);
    expect(tab2.coordinator.isFailedClosedForRecovery()).toBe(true);
    expect(tab2.mockAuth.mocks.signOut).not.toHaveBeenCalled();
    expect(hasEstablishedRecoverySession(sharedLocal, { nowMs })).toBe(true);

    // Tab 1 can still mark its own marker abandoned on pagehide via its in-memory instanceId
    expect(tab1.coordinator.markCurrentTabRecoveryAbandoned()).toBe(true);
    expect(readRecoveryMarker(sharedLocal, { nowMs })?.abandoned).toBe(true);

    unmountTab2();
    unmountTab1();
  });

  it('22. allows a failed-closed Tab 2 to restore normal access after Tab 1 completes recovery and a normal login occurs', async () => {
    const sharedLocal = createMemoryStorage();
    const bus = createVirtualBroadcastBus();
    const tab2Win = createFakeEventTarget();
    let nowMs = 1_700_000_000_000;

    // Tab 1 establishes active recovery
    const tab1 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      createBroadcastChannel: bus.createPeer,
      now: () => nowMs
    });
    const unmountTab1 = tab1.coordinator.mount();
    await Promise.resolve();

    await tab1.coordinator.verifyRecoveryOtp({
      ownerToken: createRecoveryOwnerToken('restore_tab1'),
      email: 'ada@acadhub.study',
      token: '123456',
      isStillMounted: () => true
    });

    // Tab 2 opens /app -> fails closed while Tab 1 owns recovery
    nowMs += 2_000;
    const tab2 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      createBroadcastChannel: bus.createPeer,
      windowTarget: tab2Win,
      now: () => nowMs
    });
    tab2.mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });

    const unmountTab2 = tab2.coordinator.mount();
    await vi.waitFor(() => {
      expect(tab2.state.authLoading).toBe(false);
    });
    expect(tab2.state.isAuthenticated).toBe(false);
    expect(tab2.coordinator.isFailedClosedForRecovery()).toBe(true);
    expect(tab2.mockAuth.mocks.signOut).not.toHaveBeenCalled();

    // Tab 1 completes password update & global sign-out (broadcasts RECOVERY_ENDED)
    const updateRes = await tab1.coordinator.completeRecoveryPasswordUpdate({
      newPassword: 'NewStrongPass2026',
      isStillMounted: () => true
    });
    expect(updateRes.ok).toBe(true);
    expect(isRecoveryFlowMarked(sharedLocal, { nowMs })).toBe(false);
    expect(tab2.coordinator.isFailedClosedForRecovery()).toBe(false);

    // Now the user signs in normally (e.g., Supabase emits normal SIGNED_IN to Tab 2)
    const normalJwt = makeFakeJwt({
      sub: 'user-1',
      amr: [{ method: 'password', timestamp: Math.floor(nowMs / 1000) }]
    });
    tab2.mockAuth.emitAuthChange('SIGNED_IN', {
      access_token: normalJwt,
      user: { email: 'ada@acadhub.study', user_metadata: { full_name: 'Ada Student' } }
    });

    expect(tab2.state.isAuthenticated).toBe(true);
    expect(tab2.state.activeEmail).toBe('ada@acadhub.study');
    expect(tab2.coordinator.isFailedClosedForRecovery()).toBe(false);

    unmountTab2();
    unmountTab1();
  });

  it('23. protects background Tab 1 beyond 15 seconds AND beyond lease expiry via BroadcastChannel liveness probe, and refreshes on visibilitychange/focus', async () => {
    const sharedLocal = createMemoryStorage();
    const bus = createVirtualBroadcastBus();
    const tab1Win = createFakeEventTarget();
    const tab1Doc = createFakeEventTarget();
    let nowMs = 1_700_000_000_000;

    const tab1 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      createBroadcastChannel: bus.createPeer,
      windowTarget: tab1Win,
      documentTarget: tab1Doc,
      now: () => nowMs
    });
    const unmountTab1 = tab1.coordinator.mount();
    await Promise.resolve();

    await tab1.coordinator.verifyRecoveryOtp({
      ownerToken: createRecoveryOwnerToken('bg_tab1'),
      email: 'ada@acadhub.study',
      token: '123456',
      isStillMounted: () => true
    });
    const initialLastActive = readRecoveryMarker(sharedLocal, { nowMs })!.lastActiveAtMs;

    // 45 seconds later (well beyond old 15s lease) with throttled timers: Tab 2 opens /app
    nowMs += 45_000;
    const tab2 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      createBroadcastChannel: bus.createPeer,
      now: () => nowMs
    });
    tab2.mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });

    const unmountTab2 = tab2.coordinator.mount();
    await vi.waitFor(() => {
      expect(tab2.state.authLoading).toBe(false);
    });
    expect(tab2.state.isAuthenticated).toBe(false);
    expect(tab2.mockAuth.mocks.signOut).not.toHaveBeenCalled();
    unmountTab2();

    // Advance PAST the entire 5-minute ACTIVE_TAB_LEASE_MS without any heartbeat firing
    // (simulating heavy browser background throttling / timer suspension while Tab 1 stays open).
    nowMs += ACTIVE_TAB_LEASE_MS + 60_000;
    const tab3 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      createBroadcastChannel: bus.createPeer,
      now: () => nowMs
    });
    tab3.mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });

    const unmountTab3 = tab3.coordinator.mount();
    await vi.waitFor(() => {
      expect(tab3.state.authLoading).toBe(false);
    });

    // Tab 3's BroadcastChannel liveness probe reached open Tab 1 -> Tab 3 MUST fail closed
    // without calling signOut, and Tab 1 refreshed its heartbeat on pong!
    expect(tab3.state.isAuthenticated).toBe(false);
    expect(tab3.coordinator.isFailedClosedForRecovery()).toBe(true);
    expect(tab3.mockAuth.mocks.signOut).not.toHaveBeenCalled();
    expect(readRecoveryMarker(sharedLocal, { nowMs })!.lastActiveAtMs).toBe(nowMs);
    expect(readRecoveryMarker(sharedLocal, { nowMs })!.lastActiveAtMs).toBeGreaterThan(initialLastActive);

    // visibilitychange and focus in Tab 1 also refresh lastActiveAtMs
    nowMs += 20_000;
    tab1Doc.visibilityState = 'visible';
    tab1Doc.dispatch('visibilitychange');
    expect(readRecoveryMarker(sharedLocal, { nowMs })!.lastActiveAtMs).toBe(nowMs);

    nowMs += 20_000;
    tab1Win.dispatch('focus');
    expect(readRecoveryMarker(sharedLocal, { nowMs })!.lastActiveAtMs).toBe(nowMs);

    unmountTab3();
    unmountTab1();
  });

  it('24. distinguishes real pagehide event (marks owner abandoned) from React StrictMode cleanup/remount (preserves active recovery)', async () => {
    const sharedLocal = createMemoryStorage();
    const bus = createVirtualBroadcastBus();
    const tab1Win = createFakeEventTarget();
    const tab2Win = createFakeEventTarget();
    let nowMs = 1_700_000_000_000;

    const tab1 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      createBroadcastChannel: bus.createPeer,
      windowTarget: tab1Win,
      now: () => nowMs
    });

    let unmountTab1 = tab1.coordinator.mount();
    await Promise.resolve();

    await tab1.coordinator.verifyRecoveryOtp({
      ownerToken: createRecoveryOwnerToken('strict_tab1'),
      email: 'ada@acadhub.study',
      token: '123456',
      isStillMounted: () => true
    });

    // Simulate React StrictMode unmount + immediate remount (NO pagehide event),
    // with getSession() returning the active recovery session on remount.
    unmountTab1();
    expect(readRecoveryMarker(sharedLocal, { nowMs })?.abandoned).toBe(false);
    tab1.mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });
    unmountTab1 = tab1.coordinator.mount();
    await Promise.resolve();
    await Promise.resolve();
    expect(readRecoveryMarker(sharedLocal, { nowMs })?.abandoned).toBe(false);
    expect(tab1.mockAuth.mocks.signOut).not.toHaveBeenCalled();
    expect(tab1.state.isAuthenticated).toBe(false);

    // Observer Tab 2 firing pagehide MUST NOT mark Tab 1's marker abandoned
    const tab2 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      createBroadcastChannel: bus.createPeer,
      windowTarget: tab2Win,
      now: () => nowMs
    });
    const unmountTab2 = tab2.coordinator.mount();
    await Promise.resolve();
    tab2Win.dispatch('pagehide');
    expect(readRecoveryMarker(sharedLocal, { nowMs })?.abandoned).toBe(false);
    unmountTab2();

    // Real pagehide on owning Tab 1 synchronously marks the recovery flow abandoned
    tab1Win.dispatch('pagehide');
    expect(readRecoveryMarker(sharedLocal, { nowMs })?.abandoned).toBe(true);
    unmountTab1();

    // Next tab / reopened browser immediately terminates the abandoned recovery session
    const reopened = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      createBroadcastChannel: bus.createPeer,
      now: () => nowMs
    });
    reopened.mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });
    const unmountReopened = reopened.coordinator.mount();
    await vi.waitFor(() => {
      expect(reopened.mockAuth.mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    });
    expect(reopened.state.isAuthenticated).toBe(false);
    expect(isRecoveryFlowMarked(sharedLocal, { nowMs })).toBe(false);
    unmountReopened();
  });

  it('25. prevents Tab 2 abandoned-recovery cleanup from terminating Tab 3 fresh normal login (both with navigator.locks and without)', async () => {
    // Part A: With navigator.locks serialization
    const sharedLocalA = createMemoryStorage();
    const lockManager = createVirtualLockManager();
    let nowMs = 1_700_000_000_000;

    markRecoverySessionEstablished('reset_abandoned_a', sharedLocalA, {
      tabId: 'tab_dead_a',
      instanceId: 'inst_dead_a',
      nowMs
    });
    nowMs += ACTIVE_TAB_LEASE_MS + 5_000;

    const tab2A = createHarness({
      localStorage: sharedLocalA,
      sessionStorage: createMemoryStorage(),
      broadcastChannel: null,
      locks: lockManager,
      now: () => nowMs
    });
    const tab3A = createHarness({
      localStorage: sharedLocalA,
      sessionStorage: createMemoryStorage(),
      broadcastChannel: null,
      locks: lockManager,
      now: () => nowMs
    });

    const tab3LoginDeferred = createDeferred<{
      data: { user: SessionUserLike | null };
      error: { message?: string } | null;
    }>();
    tab3A.mockAuth.mocks.signInWithPassword.mockReturnValueOnce(tab3LoginDeferred.promise);

    const tab2GetSessionDeferred = createDeferred<{
      data: { session: AuthSessionLike | null };
      error: null;
    }>();
    tab2A.mockAuth.mocks.getSession.mockReturnValueOnce(tab2GetSessionDeferred.promise);

    const unmountTab2A = tab2A.coordinator.mount();
    const unmountTab3A = tab3A.coordinator.mount();
    await Promise.resolve();

    // Tab 3 acquires the cross-tab lock and begins fresh normal login
    const tab3LoginPromise = tab3A.coordinator.loginWithPassword('ada@acadhub.study', 'ValidPass2026');
    await vi.waitFor(() => {
      expect(tab3A.mockAuth.mocks.signInWithPassword).toHaveBeenCalledTimes(1);
    });

    // While Tab 3 is mid-login, Tab 2's getSession resolves with the old recovery session
    tab2GetSessionDeferred.resolve({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });
    await Promise.resolve();
    await Promise.resolve();

    // Tab 2 MUST wait on lock (cannot call signOut while Tab 3 is logging in)
    expect(tab2A.mockAuth.mocks.signOut).not.toHaveBeenCalled();

    // Tab 3 finishes login and clears recovery marker before releasing the lock
    tab3LoginDeferred.resolve({
      data: { user: { email: 'ada@acadhub.study', user_metadata: { full_name: 'Ada Student' } } },
      error: null
    });
    const tab3ResA = await tab3LoginPromise;
    expect(tab3ResA).toEqual({ ok: true });

    await vi.waitFor(() => {
      expect(tab2A.state.authLoading).toBe(false);
    });

    // Once Tab 2 enters the lock, it re-reads storage -> marker is gone -> aborts without signOut!
    expect(tab2A.mockAuth.mocks.signOut).not.toHaveBeenCalled();
    expect(tab3A.state.isAuthenticated).toBe(true);
    unmountTab2A();
    unmountTab3A();

    // Part B: Without navigator.locks (locks: null) - Tab 3 login in flight while Tab 2 resolves getSession
    const sharedLocalB = createMemoryStorage();
    markRecoverySessionEstablished('reset_abandoned_b', sharedLocalB, {
      tabId: 'tab_dead_b',
      instanceId: 'inst_dead_b',
      nowMs
    });
    nowMs += ACTIVE_TAB_LEASE_MS + 5_000;

    const tab2B = createHarness({
      localStorage: sharedLocalB,
      sessionStorage: createMemoryStorage(),
      broadcastChannel: null,
      locks: null,
      now: () => nowMs
    });
    const tab3B = createHarness({
      localStorage: sharedLocalB,
      sessionStorage: createMemoryStorage(),
      broadcastChannel: null,
      locks: null,
      now: () => nowMs
    });

    const tab3LoginDeferredB = createDeferred<{
      data: { user: SessionUserLike | null };
      error: { message?: string } | null;
    }>();
    tab3B.mockAuth.mocks.signInWithPassword.mockReturnValueOnce(tab3LoginDeferredB.promise);
    const tab2GetSessionDeferredB = createDeferred<{
      data: { session: AuthSessionLike | null };
      error: null;
    }>();
    tab2B.mockAuth.mocks.getSession.mockReturnValueOnce(tab2GetSessionDeferredB.promise);

    const unmountTab2B = tab2B.coordinator.mount();
    const unmountTab3B = tab3B.coordinator.mount();
    await Promise.resolve();

    const tab3LoginPromiseB = tab3B.coordinator.loginWithPassword('ada@acadhub.study', 'ValidPass2026');
    await vi.waitFor(() => {
      expect(tab3B.mockAuth.mocks.signInWithPassword).toHaveBeenCalledTimes(1);
    });

    tab2GetSessionDeferredB.resolve({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });
    await vi.waitFor(() => {
      expect(tab2B.state.authLoading).toBe(false);
    });

    // Even without navigator.locks, Tab 2 detects Tab 3's in-flight normal login and
    // fails closed WITHOUT calling signOut!
    expect(tab2B.mockAuth.mocks.signOut).not.toHaveBeenCalled();
    expect(tab2B.state.isAuthenticated).toBe(false);

    tab3LoginDeferredB.resolve({
      data: { user: { email: 'ada@acadhub.study', user_metadata: { full_name: 'Ada Student' } } },
      error: null
    });
    expect(await tab3LoginPromiseB).toEqual({ ok: true });
    expect(tab3B.state.isAuthenticated).toBe(true);
    expect(tab2B.mockAuth.mocks.signOut).not.toHaveBeenCalled();

    unmountTab2B();
    unmountTab3B();
  });

  it('26. protects expired pending-marker removal against racing with promotion to an established recovery marker', () => {
    const backing = createMemoryStorage();
    const startMs = 1_700_000_000_000;
    const owner = createRecoveryOwnerToken('promote_race');

    const pending = markRecoveryFlowStarted(owner, backing, {
      tabId: 'tab_promote_1',
      instanceId: 'inst_promote_1',
      nowMs: startMs
    });
    expect(pending.sessionEstablished).toBe(false);

    // Advance past PENDING_RECOVERY_TTL_MS
    const expiryCheckMs = startMs + PENDING_RECOVERY_TTL_MS + 100;

    // Instrument storage so that on the FIRST getItem (when Tab 2 reads the expired pending marker),
    // Tab 1 immediately promotes the marker to sessionEstablished=true before Tab 2 reaches removeItem.
    let getCount = 0;
    let promoted = false;
    const racingStorage: Storage = {
      get length() {
        return backing.length;
      },
      clear() {
        backing.clear();
      },
      key(index: number) {
        return backing.key(index);
      },
      setItem(key: string, value: string) {
        backing.setItem(key, value);
      },
      removeItem(key: string) {
        backing.removeItem(key);
      },
      getItem(key: string) {
        const value = backing.getItem(key);
        if (key === RECOVERY_FLOW_STORAGE_KEY && !promoted) {
          getCount += 1;
          if (getCount === 1) {
            promoted = true;
            // Tab 1 promotes the pending marker right after Tab 2 read the expired raw string
            markRecoverySessionEstablished(owner, backing, {
              tabId: 'tab_promote_1',
              instanceId: 'inst_promote_1',
              nowMs: expiryCheckMs
            });
          }
        }
        return value;
      }
    };

    // Tab 2's readRecoveryMarker MUST NOT delete the newly promoted established marker!
    const result = readRecoveryMarker(racingStorage, { nowMs: expiryCheckMs });
    expect(result).not.toBeNull();
    expect(result?.sessionEstablished).toBe(true);
    expect(result?.markerId).toBe(pending.markerId);
    expect(result?.version).toBeGreaterThan(pending.version ?? 1);
    expect(hasEstablishedRecoverySession(backing, { nowMs: expiryCheckMs })).toBe(true);
  });

  it('27. prevents a duplicated tab (identical cloned sessionStorage tabId) from terminating or abandoning Tab 1 active recovery', async () => {
    const sharedLocal = createMemoryStorage();
    const bus = createVirtualBroadcastBus();
    const tab1Session = createMemoryStorage();
    const tab2Win = createFakeEventTarget();
    let nowMs = 1_700_000_000_000;

    // Tab 1 establishes recovery
    const tab1 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: tab1Session,
      createBroadcastChannel: bus.createPeer,
      now: () => nowMs
    });
    const unmountTab1 = tab1.coordinator.mount();
    await Promise.resolve();

    const otpRes = await tab1.coordinator.verifyRecoveryOtp({
      ownerToken: createRecoveryOwnerToken('dup_owner'),
      email: 'ada@acadhub.study',
      token: '123456',
      isStillMounted: () => true
    });
    expect(otpRes.ok).toBe(true);

    // Simulate browser "Duplicate Tab": Tab 2 receives a CLONE of Tab 1's sessionStorage
    // containing the exact same RECOVERY_TAB_ID_SESSION_KEY!
    const clonedTab2Session = createMemoryStorage();
    const clonedTabId = tab1Session.getItem(RECOVERY_TAB_ID_SESSION_KEY)!;
    expect(clonedTabId).toBeTruthy();
    clonedTab2Session.setItem(RECOVERY_TAB_ID_SESSION_KEY, clonedTabId);

    // Test WITHOUT BroadcastChannel too to prove instanceId alone fails closed on duplicated tabs
    const tab2 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: clonedTab2Session,
      broadcastChannel: null,
      windowTarget: tab2Win,
      now: () => nowMs
    });
    expect(tab2.coordinator.getTabId()).toBe(tab1.coordinator.getTabId());
    expect(tab2.coordinator.getInstanceId()).not.toBe(tab1.coordinator.getInstanceId());

    tab2.mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });

    const unmountTab2 = tab2.coordinator.mount();
    await vi.waitFor(() => {
      expect(tab2.state.authLoading).toBe(false);
    });

    // Duplicated Tab 2 MUST fail closed, NEVER call signOut, NEVER kill Tab 1 on route change,
    // and NEVER mark Tab 1 abandoned when duplicated Tab 2 closes (pagehide)!
    expect(tab2.state.isAuthenticated).toBe(false);
    expect(tab2.coordinator.isFailedClosedForRecovery()).toBe(true);
    expect(tab2.mockAuth.mocks.signOut).not.toHaveBeenCalled();

    await tab2.coordinator.handleRouteChange('/', '/app');
    expect(tab2.mockAuth.mocks.signOut).not.toHaveBeenCalled();

    tab2Win.dispatch('pagehide');
    expect(readRecoveryMarker(sharedLocal, { nowMs })?.abandoned).toBe(false);

    // Tab 1 still completes its password reset cleanly
    const updateRes = await tab1.coordinator.completeRecoveryPasswordUpdate({
      newPassword: 'NewStrongPass2026',
      isStillMounted: () => true
    });
    expect(updateRes.ok).toBe(true);
    expect(isRecoveryFlowMarked(sharedLocal, { nowMs })).toBe(false);

    unmountTab2();
    unmountTab1();
  });

  it('28. preserves safe fail-closed behaviour when BroadcastChannel is completely unavailable', async () => {
    const sharedLocal = createMemoryStorage();
    let nowMs = 1_700_000_000_000;

    // Both Tab 1 and Tab 2 run in an environment without BroadcastChannel (broadcastChannel: null)
    const tab1 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      broadcastChannel: null,
      now: () => nowMs
    });
    const unmountTab1 = tab1.coordinator.mount();
    await Promise.resolve();

    const otpRes = await tab1.coordinator.verifyRecoveryOtp({
      ownerToken: createRecoveryOwnerToken('no_bc_tab1'),
      email: 'ada@acadhub.study',
      token: '123456',
      isStillMounted: () => true
    });
    expect(otpRes.ok).toBe(true);

    // 90 seconds pass (far beyond old 15s lease, within the 5-minute fallback lease)
    nowMs += 90_000;
    const tab2 = createHarness({
      localStorage: sharedLocal,
      sessionStorage: createMemoryStorage(),
      broadcastChannel: null,
      now: () => nowMs
    });
    tab2.mockAuth.mocks.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'ada@acadhub.study' } } },
      error: null
    });

    const unmountTab2 = tab2.coordinator.mount();
    await vi.waitFor(() => {
      expect(tab2.state.authLoading).toBe(false);
    });

    // Tab 2 fails closed safely without signing out Tab 1
    expect(tab2.state.isAuthenticated).toBe(false);
    expect(tab2.coordinator.isFailedClosedForRecovery()).toBe(true);
    expect(tab2.mockAuth.mocks.signOut).not.toHaveBeenCalled();
    expect(hasEstablishedRecoverySession(sharedLocal, { nowMs })).toBe(true);

    // Tab 1 completes recovery cleanly
    const updateRes = await tab1.coordinator.completeRecoveryPasswordUpdate({
      newPassword: 'NewStrongPass2026',
      isStillMounted: () => true
    });
    expect(updateRes.ok).toBe(true);
    expect(isRecoveryFlowMarked(sharedLocal, { nowMs })).toBe(false);

    unmountTab2();
    unmountTab1();
  });
});

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { hasAdminPermission, type AdminPermission } from '@acadhub/shared';
import { adminApi, AdminApiError, type AdminAccessProfile } from '../lib/adminApi';
import { adminSupabase } from '../lib/supabase';

type AdminAuthStatus = 'loading' | 'unauthenticated' | 'denied' | 'authorized';

interface AdminAuthContextValue {
  status: AdminAuthStatus;
  email: string | null;
  access: AdminAccessProfile | null;
  errorMessage: string | null;
  windowDays: number;
  setWindowDays: (days: number) => void;
  includeFixtures: boolean;
  setIncludeFixtures: (v: boolean) => void;
  can: (perm: AdminPermission) => boolean;
  signInWithPassword: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  recheckAccess: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AdminAuthStatus>('loading');
  const [email, setEmail] = useState<string | null>(null);
  const [access, setAccess] = useState<AdminAccessProfile | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [windowDays, setWindowDays] = useState<number>(30);
  const [includeFixtures, setIncludeFixtures] = useState<boolean>(false);

  const verifyServerAccess = useCallback(async () => {
    if (!adminSupabase) {
      setStatus('unauthenticated');
      setErrorMessage('Supabase admin environment variables are not configured.');
      return;
    }
    const { data } = await adminSupabase.auth.getSession();
    const session = data.session;
    if (!session?.access_token) {
      setEmail(null);
      setAccess(null);
      setStatus('unauthenticated');
      return;
    }

    setEmail(session.user.email ?? null);
    setStatus('loading');
    setErrorMessage(null);
    try {
      const verified = await adminApi.getMe();
      setAccess(verified);
      setStatus('authorized');
    } catch (err) {
      setAccess(null);
      if (err instanceof AdminApiError && err.statusCode === 403) {
        setErrorMessage(err.message || 'This account does not hold administrative privileges.');
        setStatus('denied');
      } else if (err instanceof AdminApiError && err.statusCode === 401) {
        setStatus('unauthenticated');
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to verify administrative access.');
        setStatus('denied');
      }
    }
  }, []);

  useEffect(() => {
    void verifyServerAccess();
    if (!adminSupabase) return;
    const { data } = adminSupabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        setEmail(null);
        setAccess(null);
        setStatus('unauthenticated');
      } else {
        void verifyServerAccess();
      }
    });
    return () => data.subscription.unsubscribe();
  }, [verifyServerAccess]);

  const signInWithPassword = async (emailInput: string, password: string) => {
    if (!adminSupabase) {
      return { ok: false, error: 'Supabase configuration missing.' };
    }
    const { error } = await adminSupabase.auth.signInWithPassword({
      email: emailInput.trim(),
      password
    });
    if (error) {
      return { ok: false, error: error.message };
    }
    await verifyServerAccess();
    return { ok: true };
  };

  const signOut = async () => {
    if (adminSupabase) {
      await adminSupabase.auth.signOut();
    }
    setEmail(null);
    setAccess(null);
    setErrorMessage(null);
    setStatus('unauthenticated');
  };

  const can = useCallback(
    (perm: AdminPermission) =>
      access ? hasAdminPermission(access.permissions, perm) : false,
    [access]
  );

  return (
    <AdminAuthContext.Provider
      value={{
        status,
        email,
        access,
        errorMessage,
        windowDays,
        setWindowDays,
        includeFixtures,
        setIncludeFixtures,
        can,
        signInWithPassword,
        signOut,
        recheckAccess: verifyServerAccess
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  }
  return ctx;
}

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, setUnauthorizedHandler, tokenStore } from '../services/api';
import { Role } from '../types';

type Status = 'checking' | 'signedOut' | 'signedIn';

interface AuthState {
  status: Status;
  role: Role | null;
  /** True only for the Owner. Gate EVERY finance-related piece of UI on this. */
  canViewFinance: boolean;
  /** Message shown on the login screen (e.g. "Your session expired"). */
  notice: string;
  login: (role: Role, password: string) => Promise<void>;
  logout: (notice?: string) => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'touchstart', 'scroll'] as const;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>('checking');
  const [role, setRole] = useState<Role | null>(null);
  const [notice, setNotice] = useState('');
  const [idleMinutes, setIdleMinutes] = useState(120);
  const idleTimer = useRef<number | undefined>(undefined);

  const clearSession = useCallback((message = '') => {
    tokenStore.clear();
    setRole(null);
    setNotice(message);
    setStatus('signedOut');
  }, []);

  const logout = useCallback(async (message = '') => {
    try {
      if (tokenStore.get()) await api.logout();
    } catch {
      /* the server may already have dropped the session; sign out locally anyway */
    }
    clearSession(message);
  }, [clearSession]);

  // Any API call that comes back 401 sends the user to the login screen.
  useEffect(() => {
    setUnauthorizedHandler(() => clearSession('Your session has expired. Please sign in again.'));
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  // On first load, resume the session if the token in this tab is still valid.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!tokenStore.get()) {
        if (!cancelled) setStatus('signedOut');
        return;
      }
      try {
        const info = await api.me();
        if (cancelled) return;
        setRole(info.role);
        setIdleMinutes(info.idleMinutes);
        setStatus('signedIn');
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) clearSession('Your session has expired. Please sign in again.');
        else clearSession(err instanceof Error ? err.message : '');
      }
    })();
    return () => { cancelled = true; };
  }, [clearSession]);

  // Inactivity sign-out, matching the server's idle timeout.
  useEffect(() => {
    if (status !== 'signedIn') return;
    const arm = () => {
      window.clearTimeout(idleTimer.current);
      idleTimer.current = window.setTimeout(
        () => { void logout('You were signed out because of inactivity.'); },
        idleMinutes * 60 * 1000,
      );
    };
    arm();
    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, arm, { passive: true }));
    return () => {
      window.clearTimeout(idleTimer.current);
      ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, arm));
    };
  }, [status, idleMinutes, logout]);

  const login = useCallback(async (r: Role, password: string) => {
    const info = await api.login(r, password);        // throws ApiError with a user-facing message
    if (!info.token) throw new ApiError('Login failed. Please try again.', 500);
    tokenStore.set(info.token);
    setRole(info.role);
    setIdleMinutes(info.idleMinutes);
    setNotice('');
    setStatus('signedIn');
  }, []);

  const value = useMemo<AuthState>(
    () => ({ status, role, canViewFinance: role === 'owner', notice, login, logout }),
    [status, role, notice, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

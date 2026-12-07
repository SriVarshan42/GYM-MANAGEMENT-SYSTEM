import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { Role } from '../types';

const ROLES: { role: Role; title: string; blurb: string; icon: string }[] = [
  { role: 'owner', title: 'Owner', blurb: 'Full access, including Finance and security settings', icon: 'admin_panel_settings' },
  { role: 'employee', title: 'Employee', blurb: 'Members, renewals, plans and daily front-desk work', icon: 'badge' },
];

export default function LoginView() {
  const { login, notice } = useAuth();
  const [role, setRole] = useState<Role | null>(null);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (role) passwordRef.current?.focus();
  }, [role]);

  const chooseRole = (r: Role) => {
    setRole(r);
    setPassword('');
    setError('');
    setShowPassword(false);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!role || busy) return;
    if (!password) {
      setError('Please enter the password.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await login(role, password);             // on success the app swaps this screen out
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed. Please try again.');
      setPassword('');
      passwordRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const selected = ROLES.find((r) => r.role === role);

  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl shadow-lg border border-outline-variant/40 p-6 sm:p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="h-11 w-11 rounded-xl bg-primary text-on-primary flex items-center justify-center">
            <span className="material-symbols-outlined">lock</span>
          </div>
          <div>
            <h1 className="font-headline-sm text-headline-sm text-on-surface leading-tight">Gym Manager</h1>
            <p className="text-sm text-on-surface-variant">Sign in to continue</p>
          </div>
        </div>

        {notice && !error && (
          <div role="status" className="mb-4 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-sm px-3 py-2">
            {notice}
          </div>
        )}

        {!role ? (
          <div>
            <p className="text-sm font-semibold text-on-surface mb-3">Who is signing in?</p>
            <div className="grid gap-3">
              {ROLES.map((r) => (
                <button
                  key={r.role}
                  type="button"
                  onClick={() => chooseRole(r.role)}
                  className="flex items-center gap-4 text-left rounded-xl border border-outline-variant bg-surface-container-low hover:border-primary hover:bg-primary-fixed/40 transition-colors p-4 focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <span className="material-symbols-outlined text-primary text-3xl">{r.icon}</span>
                  <span>
                    <span className="block font-bold text-on-surface">{r.title}</span>
                    <span className="block text-sm text-on-surface-variant">{r.blurb}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <form onSubmit={submit} noValidate>
            <button
              type="button"
              onClick={() => { setRole(null); setError(''); }}
              className="flex items-center gap-1 text-sm text-on-surface-variant hover:text-primary mb-4"
            >
              <span className="material-symbols-outlined text-base">arrow_back</span> Change role
            </button>

            <div className="flex items-center gap-3 mb-4 rounded-xl bg-surface-container-low p-3">
              <span className="material-symbols-outlined text-primary text-2xl">{selected?.icon}</span>
              <span className="font-bold text-on-surface">Signing in as {selected?.title}</span>
            </div>

            <label htmlFor="password" className="block text-sm font-semibold text-on-surface mb-1">
              {selected?.title} password
            </label>
            <div className="relative">
              <input
                id="password"
                ref={passwordRef}
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => { setPassword(e.target.value); if (error) setError(''); }}
                autoComplete="current-password"
                maxLength={128}
                aria-invalid={!!error}
                aria-describedby={error ? 'login-error' : undefined}
                className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2.5 pr-11 text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-on-surface-variant hover:text-primary"
              >
                <span className="material-symbols-outlined text-xl">{showPassword ? 'visibility_off' : 'visibility'}</span>
              </button>
            </div>

            {error && (
              <p id="login-error" role="alert" className="mt-2 text-sm text-error font-medium">{error}</p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-5 w-full rounded-lg bg-primary text-on-primary font-bold py-2.5 hover:bg-primary-container transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

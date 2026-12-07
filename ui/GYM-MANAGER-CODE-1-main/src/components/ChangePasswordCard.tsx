import React, { useState } from 'react';
import { api } from '../services/api';
import { Role } from '../types';

const MIN_LENGTH = 8;   // the server enforces the real rule; this just gives instant feedback

function PasswordField({
  id, label, value, onChange, autoComplete, show,
}: { id: string; label: string; value: string; onChange: (v: string) => void; autoComplete: string; show: boolean }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-on-surface mb-1">{label}</label>
      <input
        id={id}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        maxLength={128}
        className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
      />
    </div>
  );
}

/** Settings > Change Password. Rendered for the Owner only (and the server
 *  rejects everyone else with 403 regardless of what the UI shows). */
export default function ChangePasswordCard() {
  const [target, setTarget] = useState<Role>('owner');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const validate = (): string => {
    if (!current) return 'Please enter your current Owner password.';
    if (!next) return 'Please enter a new password.';
    if (next.length < MIN_LENGTH) return `The new password must be at least ${MIN_LENGTH} characters long.`;
    if (next !== next.trim()) return 'The password cannot start or end with a space.';
    if (next !== confirm) return 'The new password and the confirmation do not match.';
    if (target === 'owner' && next === current) return 'The new password must be different from the current one.';
    return '';
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setSuccess('');
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await api.changePassword({ currentPassword: current, newPassword: next, confirmPassword: confirm, target });
      setSuccess(res.message);
      setCurrent(''); setNext(''); setConfirm('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change the password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="bg-surface-container-lowest rounded-xl border border-outline-variant p-5 sm:p-6" aria-labelledby="change-pw-title">
      <nav aria-label="Breadcrumb" className="text-xs text-on-surface-variant mb-2">
        Project <span aria-hidden="true">›</span> Settings <span aria-hidden="true">›</span>{' '}
        <span className="font-semibold text-on-surface">Change Password</span>
      </nav>
      <h2 id="change-pw-title" className="font-headline-sm text-headline-sm text-on-surface mb-1">Change Password</h2>
      <p className="text-sm text-on-surface-variant mb-4">
        Confirm your current Owner password first. Anyone signed in with an old password is signed out.
      </p>

      <form onSubmit={submit} noValidate className="grid gap-4 max-w-md">
        <fieldset>
          <legend className="block text-sm font-semibold text-on-surface mb-1">Change password for</legend>
          <div className="flex gap-2">
            {(['owner', 'employee'] as Role[]).map((r) => (
              <label key={r} className={`flex-1 cursor-pointer rounded-lg border px-3 py-2 text-sm text-center font-semibold ${target === r ? 'border-primary bg-primary-fixed/50 text-primary' : 'border-outline-variant text-on-surface-variant'}`}>
                <input type="radio" name="target" className="sr-only" checked={target === r} onChange={() => { setTarget(r); setError(''); setSuccess(''); }} />
                {r === 'owner' ? 'My (Owner) password' : 'Employee password'}
              </label>
            ))}
          </div>
        </fieldset>

        <PasswordField id="cp-current" label="Current Owner password" value={current} onChange={setCurrent} autoComplete="current-password" show={show} />
        <PasswordField id="cp-new" label={target === 'owner' ? 'New password' : 'New Employee password'} value={next} onChange={setNext} autoComplete="new-password" show={show} />
        <PasswordField id="cp-confirm" label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" show={show} />

        <label className="flex items-center gap-2 text-sm text-on-surface-variant cursor-pointer">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show passwords
        </label>

        <p className="text-xs text-on-surface-variant -mt-2">At least {MIN_LENGTH} characters, no leading or trailing spaces.</p>

        {error && <p role="alert" className="text-sm font-medium text-error bg-error-container/60 rounded-lg px-3 py-2">{error}</p>}
        {success && <p role="status" className="text-sm font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{success}</p>}

        <button type="submit" disabled={busy} className="rounded-lg bg-primary text-on-primary font-bold py-2.5 hover:bg-primary-container transition-colors disabled:opacity-60">
          {busy ? 'Saving…' : 'Update password'}
        </button>
      </form>
    </section>
  );
}

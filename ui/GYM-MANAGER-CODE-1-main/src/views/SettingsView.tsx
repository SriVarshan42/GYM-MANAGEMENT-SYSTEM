import React, { useState, useEffect } from 'react';
import { AppSettings } from '../types';
import { api } from '../services/api';
import ChangePasswordCard from '../components/ChangePasswordCard';
import { todayISO } from '../utils/dates';

interface SettingsViewProps {
  settings: AppSettings | null;
  /** Owner only: Employees see the club profile but cannot change it, and have no
   *  access to backups or password management. */
  isOwner: boolean;
  telegramConfigured: boolean;
  onSaveSettings: (settings: Partial<AppSettings>) => Promise<void>;
  onTestTelegram: () => Promise<boolean>;
  onRunExpiryCheck: () => Promise<void>;
  onReloadData: () => Promise<void>;
  onShowToast: (msg: string, title?: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  isOwner,
  telegramConfigured,
  onSaveSettings,
  onTestTelegram,
  onRunExpiryCheck,
  onReloadData,
  onShowToast
}) => {
  const [gymName, setGymName] = useState(settings?.gymName || '');
  const [branch, setBranch] = useState(settings?.branch || '');
  const [gstin, setGstin] = useState(settings?.gstin || '');
  const [upiId, setUpiId] = useState(settings?.upiId || '');
  const [turnstileIp, setTurnstileIp] = useState(settings?.turnstileIp || '');
  const [autoSyncInterval, setAutoSyncInterval] = useState(settings?.autoSyncInterval || '15');
  const [telegramActive, setTelegramActive] = useState(settings?.telegramActive ?? true);
  const [turnstileStrictLock, setTurnstileStrictLock] = useState(settings?.turnstileStrictLock ?? true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (settings) {
      setGymName(settings.gymName);
      setBranch(settings.branch);
      setGstin(settings.gstin);
      setUpiId(settings.upiId);
      setTurnstileIp(settings.turnstileIp);
      setAutoSyncInterval(settings.autoSyncInterval);
      setTelegramActive(settings.telegramActive);
      setTurnstileStrictLock(settings.turnstileStrictLock);
    }
  }, [settings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings({
        gymName,
        branch,
        gstin,
        upiId,
        turnstileIp,
        autoSyncInterval,
        telegramActive,
        turnstileStrictLock,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleExportBackup = async () => {
    try {
      const backup = await api.getBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.setAttribute('download', `gym_backup_${todayISO()}.json`);
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      onShowToast('Database snapshot exported to a JSON backup file. It contains member and payment data, so store it safely.', 'Backup Ready', 'success');
    } catch (err: any) {
      onShowToast(err?.message || 'Failed to export backup', 'Error', 'error');
    }
  };

  return (
    <div className="flex flex-col w-full">
      <div className="w-full max-w-[1600px] mx-auto px-space-md lg:px-space-xl py-space-lg space-y-space-lg">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-space-md">
          <div>
            <div className="flex items-center gap-space-xs text-secondary font-label-sm uppercase tracking-wider mb-1">
              <span>Administration</span>
              <span>/</span>
              <span className="text-primary font-semibold">Club Profile &amp; Telegram Setup</span>
            </div>
            <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">System Settings</h1>
            <p className="font-body-md text-secondary mt-0.5">
              Club profile, Telegram reminders, backups and account security.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className={`px-3 py-1.5 rounded-full text-xs font-bold border ${
              telegramConfigured
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}>
              {telegramConfigured ? 'Telegram Bot Connected (.env)' : 'Telegram Bot Missing .env Keys'}
            </span>
          </div>
        </div>

        {!isOwner && (
          <p role="note" className="rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-sm px-4 py-3">
            You are signed in as an Employee. Club settings can only be changed by the Owner.
          </p>
        )}

        <form onSubmit={handleSaveSettings} className="space-y-space-md">
          {/* Gym Profile */}
          <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-xs border border-surface-container/60 space-y-4">
            <div className="flex items-center gap-2 border-b border-surface-container pb-3">
              <span className="material-symbols-outlined text-primary text-[22px]">store</span>
              <h2 className="font-headline-sm text-headline-sm font-bold text-on-surface">{gymName || 'Gym'} Profile</h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-secondary mb-1">Club Name</label>
                <input
                  disabled={!isOwner}
                  value={gymName}
                  onChange={(e) => setGymName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-on-surface text-sm border border-surface-container"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-secondary mb-1">Branch / Facility</label>
                <input
                  disabled={!isOwner}
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-on-surface text-sm border border-surface-container"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-secondary mb-1">GSTIN Registration</label>
                <input
                  disabled={!isOwner}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-on-surface text-sm font-mono border border-surface-container"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-secondary mb-1">UPI VPA for Desk QR</label>
                <input
                  disabled={!isOwner}
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-on-surface text-sm font-mono border border-surface-container"
                />
              </div>
            </div>
          </div>

          {/* Biometric Turnstile & Telegram Bot Integration */}
          <div className="bg-surface-container-lowest p-6 rounded-2xl shadow-xs border border-surface-container/60 space-y-4">
            <div className="flex items-center justify-between border-b border-surface-container pb-3 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-[22px]">sensors</span>
                <h2 className="font-headline-sm text-headline-sm font-bold text-on-surface">
                  Telegram Bot &amp; Turnstile Settings
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void onTestTelegram()}
                  className="px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
                >
                  <span className="material-symbols-outlined text-[16px]">send</span>
                  <span>Test Telegram Bot</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onRunExpiryCheck()}
                  className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
                >
                  <span className="material-symbols-outlined text-[16px]">schedule_send</span>
                  <span>Run Expiry Check Now</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-secondary mb-1">Turnstile Controller IP (saved for future use)</label>
                <input
                  disabled={!isOwner}
                  value={turnstileIp}
                  onChange={(e) => setTurnstileIp(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-on-surface text-sm font-mono border border-surface-container"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-secondary mb-1">Sync Frequency (saved for future use)</label>
                <select
                  disabled={!isOwner}
                  value={autoSyncInterval}
                  onChange={(e) => setAutoSyncInterval(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-on-surface text-sm border border-surface-container"
                >
                  <option value="5">Every 5 minutes</option>
                  <option value="15">Every 15 minutes (Recommended)</option>
                  <option value="30">Every 30 minutes</option>
                  <option value="60">Hourly</option>
                </select>
              </div>
            </div>

            <p className="text-xs text-secondary">
              Turnstile hardware is not connected in this version, so the turnstile values above are stored but have no effect.
            </p>

            <div className="space-y-2 pt-2">
              <label className="flex items-center gap-2.5 cursor-pointer text-sm font-medium">
                <input
                  disabled={!isOwner}
                  checked={turnstileStrictLock}
                  onChange={(e) => setTurnstileStrictLock(e.target.checked)}
                  type="checkbox"
                  className="w-4 h-4 accent-primary rounded cursor-pointer"
                />
                <span>Strict Turnstile Lockout (saved for future use)</span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer text-sm font-medium">
                <input
                  disabled={!isOwner}
                  checked={telegramActive}
                  onChange={(e) => setTelegramActive(e.target.checked)}
                  type="checkbox"
                  className="w-4 h-4 accent-primary rounded cursor-pointer"
                />
                <span>Telegram Bot Integration: Enable automated expiry alerts, welcome messages, and receipts</span>
              </label>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-between pt-2 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              {isOwner && (
              <button
                type="button"
                onClick={handleExportBackup}
                className="px-4 py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-sm transition-colors border border-surface-container flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">cloud_download</span>
                <span>Export SQLite JSON Backup</span>
              </button>
              )}

              <button
                type="button"
                onClick={() => void onReloadData()}
                className="px-4 py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-sm transition-colors border border-surface-container flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">sync</span>
                <span>Sync with SQLite</span>
              </button>
            </div>

            {isOwner && (
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary font-bold shadow transition-all cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Configuration'}
            </button>
            )}
          </div>
        </form>

        {/* Project > Settings > Change Password : Owner only (the server enforces this too) */}
        {isOwner && <ChangePasswordCard />}

      </div>
    </div>
  );
};

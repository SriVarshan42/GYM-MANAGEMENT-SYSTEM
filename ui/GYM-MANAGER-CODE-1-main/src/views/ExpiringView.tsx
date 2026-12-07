import React, { useState, useEffect } from 'react';
import { Member, MembershipPlan } from '../types';
import { downloadCsv } from '../utils/csv';
import { addDaysISO, parseISODate, todayISO } from '../utils/dates';

interface ExpiringViewProps {
  members: Member[];
  plans: MembershipPlan[];
  /** Owner only: money columns (LTV, at-risk revenue) are hidden from Employees. */
  canViewFinance: boolean;
  telegramConfigured?: boolean;
  onOpenRenewModal: (member: Member) => void;
  onOpenReminderModal: (member: Member) => void;
  onSendTelegram: (memberId: string, message: string) => Promise<boolean>;
  onRunExpiryCheck: (mode: 'scheduler' | 'expiring_pool') => Promise<void>;
  onShowToast: (msg: string, title?: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const ExpiringView: React.FC<ExpiringViewProps> = ({
  members,
  plans,
  canViewFinance,
  telegramConfigured = false,
  onOpenRenewModal,
  onOpenReminderModal,
  onSendTelegram,
  onRunExpiryCheck,
  onShowToast
}) => {
  const [activeTab, setActiveTab] = useState<'expired' | 'today' | '7days' | '30days'>('expired');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedMemberForSandbox, setSelectedMemberForSandbox] = useState<Member | null>(() => {
    return members.find(m => m.status === 'EXPIRED' || m.status === 'EXPIRING') || members[0] || null;
  });
  const deliveryChannel = 'telegram' as const;   // SMS is not implemented, so it is not offered
  const [sendingSandbox, setSendingSandbox] = useState(false);

  useEffect(() => {
    if (!selectedMemberForSandbox && members.length > 0) {
      setSelectedMemberForSandbox(
        members.find(m => m.status === 'EXPIRED' || m.status === 'EXPIRING') || members[0]
      );
    }
  }, [members, selectedMemberForSandbox]);

  const expiredList = members.filter(m => m.status === 'EXPIRED' || m.daysLeft < 0);
  const todayList = members.filter(m => m.daysLeft === 0);
  const sevenDaysList = members.filter(m => m.daysLeft > 0 && m.daysLeft <= 7);
  const thirtyDaysList = members.filter(m => m.daysLeft > 0 && m.daysLeft <= 30);

  // Filter members based on active tab
  const tabMembers = members.filter(m => {
    if (activeTab === 'expired') {
      return m.status === 'EXPIRED' || m.daysLeft < 0;
    } else if (activeTab === 'today') {
      return m.daysLeft === 0;
    } else if (activeTab === '7days') {
      return m.daysLeft > 0 && m.daysLeft <= 7;
    } else {
      return m.daysLeft > 0 && m.daysLeft <= 30;
    }
  });

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedIds(tabMembers.map(m => m.id));
    } else {
      setSelectedIds([]);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const handleBatchPing = () => {
    void onRunExpiryCheck('expiring_pool');
  };

  const handleBulkRenew = () => {
    if (selectedIds.length === 0) {
      onShowToast('Please check at least 1 member to bulk renew', 'Selection Required', 'warning');
      return;
    }
    const target = members.find(m => m.id === selectedIds[0]);
    if (target) {
      if (selectedIds.length > 1) {
        onShowToast(`Renewals are processed one at a time. Starting with ${target.name}; ${selectedIds.length - 1} more selected.`, 'Renewing first selected', 'info');
      }
      onOpenRenewModal(target);
    }
  };

  const handleExportCallSheet = () => {
    const header = ['Member ID', 'Name', 'Phone', 'Plan', 'Expiry', ...(canViewFinance ? ['LTV'] : [])];
    downloadCsv(
      `WinBack_${activeTab}_${todayISO()}.csv`,
      header,
      tabMembers.map((m) => [m.id, m.name, m.phone, m.plan, m.expiryDate, ...(canViewFinance ? [m.ltv ?? 0] : [])]),
    );
    onShowToast(`Exported call list for ${tabMembers.length} members.`);
  };

  const reminderText = (m: Member) =>
    `Hi ${m.name.split(' ')[0]}, your gym membership (${m.plan}) ${m.status === 'EXPIRED' ? 'has expired' : 'is expiring soon'}. Please renew at the front desk to keep your access.`;

  const handleSendInstantSandbox = async () => {
    if (!selectedMemberForSandbox) return;
    const m = selectedMemberForSandbox;
    const message = reminderText(m);
    setSendingSandbox(true);
    try {
      await onSendTelegram(m.id, message);
    } finally {
      setSendingSandbox(false);
    }
  };

  // ---- real figures (the banner used to show fixed sample numbers) ----
  const total = members.length;
  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 1000) / 10 : 0);
  const activeN = members.filter((m) => m.status === 'ACTIVE').length;
  const expiringN = members.filter((m) => m.status === 'EXPIRING').length;
  const expiredN = members.filter((m) => m.status === 'EXPIRED').length;
  const pipeline = members.filter((m) => m.daysLeft >= 0 && m.daysLeft <= 30);
  const priceOf = (planName: string) => plans.find((p) => p.name === planName)?.price ?? 0;
  const pipelineValue = pipeline.reduce((acc, m) => acc + priceOf(m.plan), 0);
  const forecast = Array.from({ length: 7 }, (_, i) => {
    const iso = addDaysISO(todayISO(), i);
    return {
      label: parseISODate(iso).toLocaleDateString('en-IN', { weekday: 'short' }),
      count: members.filter((m) => m.expiryDate === iso).length,
    };
  });
  const forecastMax = Math.max(...forecast.map((f) => f.count), 1);

  return (
    <div className="flex flex-col w-full">
      <div className="px-space-md sm:px-space-lg lg:px-space-xl py-space-lg flex flex-col gap-space-lg max-w-[1600px] w-full mx-auto">

        {/* KPI Metric Retention Banner & Benchmark Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-space-md items-stretch">

          <div className="md:col-span-8 bg-surface-container-lowest p-space-md sm:p-space-lg rounded-xl shadow-xs flex flex-col justify-between relative overflow-hidden border border-surface-container/60">
            <div className="absolute -right-8 -bottom-10 w-48 h-48 rounded-full bg-primary/5 pointer-events-none blur-2xl"></div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm mb-space-md relative z-10">
              <div className="flex items-center gap-space-xs">
                <span className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse"></span>
                <span className="font-label-sm text-label-sm uppercase tracking-wider text-secondary font-semibold">
                  Membership Health
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container text-on-surface font-label-sm text-label-sm font-semibold border border-surface-container">
                <span className="material-symbols-outlined text-[16px] text-tertiary">verified</span>
                Reminders: daily at 30, 7, 5 and 1 days
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-md relative z-10">
              <div className="flex flex-col">
                <span className="font-label-sm text-label-sm text-secondary uppercase font-semibold">Active Members</span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="font-display text-display text-on-surface font-extrabold tracking-tight">{pct(activeN)}%</span>
                </div>
                <span className="font-body-sm text-body-sm text-secondary mt-1">{activeN} of {total} have a valid membership</span>
              </div>

              <div className="flex flex-col sm:pl-space-md sm:border-l sm:border-surface-container">
                <span className="font-label-sm text-label-sm text-secondary uppercase font-semibold">{canViewFinance ? 'At-Risk Revenue Pool' : 'Due in 30 days'}</span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="font-kpi-metric text-kpi-metric text-on-surface font-bold">
                    {canViewFinance ? `₹${pipelineValue.toLocaleString('en-IN')}` : pipeline.length}
                  </span>
                  <span className="font-label-sm text-label-sm text-error font-semibold">{pipeline.length} member{pipeline.length === 1 ? '' : 's'}</span>
                </div>
                <span className="font-body-sm text-body-sm text-secondary mt-1">Expiring in the next 30 days</span>
              </div>

              <div className="flex flex-col sm:pl-space-md sm:border-l sm:border-surface-container">
                <span className="font-label-sm text-label-sm text-secondary uppercase font-semibold">Already Expired</span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="font-kpi-metric text-kpi-metric text-on-surface font-bold">{expiredN}</span>
                  <span className="font-label-sm text-label-sm text-secondary font-medium">{pct(expiredN)}% of members</span>
                </div>
                <span className="font-body-sm text-body-sm text-secondary mt-1">Win-back list below</span>
              </div>
            </div>

            <div className="mt-space-md pt-space-sm flex items-center justify-between text-secondary relative z-10">
              <div className="w-full bg-surface-container rounded-full h-2 overflow-hidden flex">
                <div className="bg-tertiary h-full" style={{ width: `${pct(activeN)}%` }}></div>
                <div className="bg-primary h-full" style={{ width: `${pct(expiringN)}%` }}></div>
                <div className="bg-secondary h-full" style={{ width: `${pct(expiredN)}%` }}></div>
              </div>
            </div>
          </div>

          {/* Quick Action Alert Box */}
          <div className="md:col-span-4 bg-inverse-surface text-inverse-on-surface p-space-md sm:p-space-lg rounded-xl shadow-md flex flex-col justify-between relative overflow-hidden border border-surface-variant/20">
            <div className="relative z-10">
              <div className="flex items-center justify-between mb-space-sm">
                <span className="px-2 py-0.5 rounded text-[11px] font-label-sm font-bold bg-primary text-on-primary uppercase">
                  Immediate Action
                </span>
                <span className="material-symbols-outlined text-primary-fixed-dim text-[20px]">bolt</span>
              </div>
              <h3 className="font-headline-md text-headline-md text-surface-container-lowest font-bold">
                Urgent Win-Back Queue
              </h3>
              <p className="font-body-sm text-body-sm text-secondary-fixed-dim mt-1">
                {members.filter((m) => m.daysLeft <= 7).length} membership(s) expired or expiring within 7 days need attention today.
              </p>
            </div>

            <div className="mt-space-md flex gap-space-sm relative z-10">
              <button
                onClick={handleBatchPing}
                className="flex-1 py-2.5 px-3 bg-primary hover:bg-primary-container text-on-primary font-label-md text-label-md rounded-lg flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer"
                type="button"
              >
                <span className="material-symbols-outlined text-[18px]">send</span>
                <span>Batch Ping All</span>
              </button>
              <button
                onClick={handleExportCallSheet}
                className="py-2.5 px-3 bg-surface-variant/20 hover:bg-surface-variant/30 text-inverse-on-surface font-label-md text-label-md rounded-lg flex items-center justify-center transition-colors cursor-pointer"
                title="Export High-Value Calls"
                type="button"
              >
                <span className="material-symbols-outlined text-[18px]">phone_forwarded</span>
              </button>
            </div>
          </div>

        </div>

        {/* Urgency Filter Tabs & Command Bar */}
        <div className="flex flex-col gap-space-md">
          <div className="flex flex-wrap items-center justify-between gap-space-sm">

            {/* Tabs Strip */}
            <div className="inline-flex p-1 bg-surface-container-lowest rounded-xl shadow-xs border border-surface-container overflow-x-auto max-w-full">
              <button
                onClick={() => setActiveTab('expired')}
                className={`px-4 py-2 rounded-lg font-label-md text-label-md transition-all flex items-center gap-2 cursor-pointer ${activeTab === 'expired'
                    ? 'bg-surface-container-high text-on-surface font-bold shadow-xs'
                    : 'text-secondary hover:text-on-surface font-semibold'
                  }`}
                type="button"
              >
                <span className="w-2 h-2 rounded-full bg-error"></span>
                <span>Expired</span>
                <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-error-container text-on-error-container font-extrabold">{expiredList.length}</span>
              </button>

              <button
                onClick={() => setActiveTab('today')}
                className={`px-4 py-2 rounded-lg font-label-md text-label-md transition-all flex items-center gap-2 cursor-pointer ${activeTab === 'today'
                    ? 'bg-surface-container-high text-on-surface font-bold shadow-xs'
                    : 'text-secondary hover:text-on-surface font-semibold'
                  }`}
                type="button"
              >
                <span className="w-2 h-2 rounded-full bg-primary animate-ping"></span>
                <span>Expiring Today</span>
                <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-primary-fixed text-on-primary-fixed font-extrabold">{todayList.length}</span>
              </button>

              <button
                onClick={() => setActiveTab('7days')}
                className={`px-4 py-2 rounded-lg font-label-md text-label-md transition-all flex items-center gap-2 cursor-pointer ${activeTab === '7days'
                    ? 'bg-surface-container-high text-on-surface font-bold shadow-xs'
                    : 'text-secondary hover:text-on-surface font-semibold'
                  }`}
                type="button"
              >
                <span className="w-2 h-2 rounded-full bg-primary"></span>
                <span>Within 7 Days</span>
                <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-surface-container text-on-surface font-extrabold">{sevenDaysList.length}</span>
              </button>

              <button
                onClick={() => setActiveTab('30days')}
                className={`px-4 py-2 rounded-lg font-label-md text-label-md transition-all flex items-center gap-2 cursor-pointer ${activeTab === '30days'
                    ? 'bg-surface-container-high text-on-surface font-bold shadow-xs'
                    : 'text-secondary hover:text-on-surface font-semibold'
                  }`}
                type="button"
              >
                <span className="w-2 h-2 rounded-full bg-secondary"></span>
                <span>Within 30 Days</span>
                <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-surface-container text-on-surface font-extrabold">{thirtyDaysList.length}</span>
              </button>
            </div>

            {/* Right Toolbelt */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => void onRunExpiryCheck('expiring_pool')}
                className="px-3.5 py-2 bg-surface-container-lowest hover:bg-surface-container text-on-surface rounded-lg font-label-md text-label-md font-semibold flex items-center gap-2 shadow-xs transition-colors border border-surface-container cursor-pointer"
                type="button"
              >
                <span className="material-symbols-outlined text-[18px] text-tertiary">send</span>
                <span className="hidden sm:inline">Bulk Telegram Reminder</span>
              </button>

              <button
                onClick={handleExportCallSheet}
                className="px-3.5 py-2 bg-surface-container-lowest hover:bg-surface-container text-on-surface rounded-lg font-label-md text-label-md font-semibold flex items-center gap-2 shadow-xs transition-colors border border-surface-container cursor-pointer"
                type="button"
              >
                <span className="material-symbols-outlined text-[18px] text-secondary">download</span>
                <span className="hidden sm:inline">Export Call List</span>
              </button>

              <button
                onClick={handleBulkRenew}
                className="px-4 py-2 bg-primary hover:bg-primary-container text-on-primary rounded-lg font-label-md text-label-md font-semibold flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
                type="button"
              >
                <span className="material-symbols-outlined text-[18px]">restart_alt</span>
                <span>Renew Selected ({selectedIds.length})</span>
              </button>
            </div>

          </div>
        </div>

        {/* Main Content Area: Table + Live Sandbox Card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">

          {/* Table Container (8 cols) */}
          <div className="lg:col-span-8 bg-surface-container-lowest rounded-xl shadow-xs overflow-hidden flex flex-col border border-surface-container/60">
            <div className="px-space-md py-space-sm bg-surface-container-lowest flex items-center justify-between gap-space-sm border-b border-surface-container">
              <div className="flex items-center gap-2">
                <input
                  checked={selectedIds.length === tabMembers.length && tabMembers.length > 0}
                  onChange={handleSelectAll}
                  className="w-4 h-4 rounded text-primary focus:ring-primary cursor-pointer accent-primary"
                  type="checkbox"
                />
                <span className="font-label-sm text-label-sm font-semibold uppercase text-secondary">Select All in View</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-body-sm text-body-sm text-secondary">
                  Showing <strong>{tabMembers.length}</strong> records in filter
                </span>
              </div>
            </div>

            <div className="overflow-x-auto w-full">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-container-low text-secondary font-label-sm text-label-sm uppercase tracking-wider">
                    <th className="py-3 px-4 w-10"></th>
                    <th className="py-3 px-4">Member Info</th>
                    <th className="py-3 px-4">Plan &amp; Expiry</th>
                    <th className="py-3 px-4">Last Check-in</th>
                    {canViewFinance && <th className="py-3 px-4">LTV &amp; Value</th>}
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container-low">
                  {tabMembers.map((m) => {
                    const isSelectedInPreview = selectedMemberForSandbox?.id === m.id;
                    const isChecked = selectedIds.includes(m.id);

                    return (
                      <tr
                        key={m.id}
                        onClick={() => setSelectedMemberForSandbox(m)}
                        className={`transition-colors cursor-pointer group ${isSelectedInPreview ? 'bg-primary-fixed/20' : 'hover:bg-surface-container-lowest/70'
                          }`}
                      >
                        <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                          <input
                            checked={isChecked}
                            onChange={() => toggleSelect(m.id)}
                            className="w-4 h-4 rounded text-primary focus:ring-primary cursor-pointer accent-primary"
                            type="checkbox"
                          />
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="relative">
                              {m.avatarUrl ? (
                                <img
                                  className="w-10 h-10 rounded-full object-cover shadow-xs ring-1 ring-outline/20"
                                  src={m.avatarUrl}
                                  alt={m.name}
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center font-bold text-headline-sm">
                                  {m.name.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              {m.isVIP && (
                                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-primary text-on-primary flex items-center justify-center text-[9px] font-bold">
                                  ★
                                </span>
                              )}
                            </div>
                            <div className="flex flex-col min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-headline-sm text-headline-sm text-on-surface font-bold group-hover:text-primary transition-colors truncate">
                                  {m.name}
                                </span>
                                {m.isVIP && (
                                  <span className="px-1.5 py-0.2 bg-surface-container text-on-surface text-[10px] rounded font-extrabold uppercase">
                                    VIP
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="font-label-sm text-label-sm text-secondary font-medium">#{m.id}</span>
                                <span className="text-secondary/40">•</span>
                                <span className="font-body-sm text-body-sm text-secondary">{m.phone}</span>
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex flex-col items-start gap-1">
                            <span className="font-label-md text-label-md font-semibold text-on-surface">{m.plan}</span>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-label-sm font-bold ${m.status === 'EXPIRED'
                                ? 'bg-error-container text-on-error-container'
                                : m.daysLeft <= 1
                                  ? 'bg-primary-fixed text-on-primary-fixed'
                                  : 'bg-secondary-container text-on-secondary-container'
                              }`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${m.status === 'EXPIRED' ? 'bg-error' : 'bg-primary'}`}></span>
                              {m.status === 'EXPIRED' ? `EXPIRED (${m.relativeNote})` : m.relativeNote.toUpperCase()}
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex flex-col">
                            <div className="flex items-center gap-1 text-tertiary font-label-md text-label-md font-semibold">
                              <span className="material-symbols-outlined text-[16px]">sensors</span>
                              <span>{m.lastCheckIn || 'Yesterday'}</span>
                            </div>
                            <span className="font-body-sm text-body-sm text-secondary mt-0.5">
                              {m.checkInStreak || 'Routine athlete'}
                            </span>
                          </div>
                        </td>

                        {canViewFinance && (
                        <td className="py-3 px-4">
                          <div className="flex flex-col">
                            <span className="font-currency-value text-currency-value text-on-surface font-bold">
                              ₹{(m.ltv ?? 0).toLocaleString('en-IN')}
                            </span>
                            <span className="font-body-sm text-body-sm text-secondary">
                              {m.renewalsCount ?? 0} Past Renewals
                            </span>
                          </div>
                        </td>
                        )}

                        <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => onOpenRenewModal(m)}
                              className="px-2.5 py-1.5 bg-primary hover:bg-primary-container text-on-primary rounded-lg font-label-md text-label-md font-semibold transition-all shadow-xs cursor-pointer"
                              title="Renew Membership"
                              type="button"
                            >
                              Renew
                            </button>
                            <button
                              onClick={() => onOpenReminderModal(m)}
                              className="p-1.5 bg-surface-container hover:bg-surface-container-high text-on-surface rounded-lg transition-colors cursor-pointer"
                              title="Send Telegram reminder"
                              type="button"
                            >
                              <span className="material-symbols-outlined text-[18px]">send</span>
                            </button>
                            <a
                              href={`tel:${m.phone}`}
                              className="p-1.5 bg-surface-container hover:bg-surface-container-high text-on-surface rounded-lg transition-colors"
                              title="Direct Call"
                            >
                              <span className="material-symbols-outlined text-[18px]">call</span>
                            </a>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-space-md py-3 bg-surface-container-lowest flex items-center justify-between text-secondary border-t border-surface-container">
              <span className="font-body-sm text-body-sm">Page 1 of 1</span>
              <div className="flex items-center gap-1">
                <button className="px-2.5 py-1 bg-primary text-on-primary rounded text-label-sm font-semibold">1</button>
              </div>
            </div>
          </div>

          {/* Right Column: Interactive Reminder Engine Sandbox (4 cols) */}
          <div className="lg:col-span-4 flex flex-col gap-space-md">

            <div className="bg-surface-container-lowest p-space-md sm:p-space-lg rounded-xl shadow-xs flex flex-col border border-surface-container/60">
              <div className="flex items-center justify-between mb-space-sm pb-2 border-b border-surface-container">
                <div className="flex items-center gap-2">
                  <span className="p-2 rounded-lg bg-surface-container text-tertiary">
                    <span className="material-symbols-outlined text-[20px]">mark_chat_unread</span>
                  </span>
                  <div>
                    <h4 className="font-headline-sm text-headline-sm text-on-surface font-bold">Reminder Preview</h4>
                    <span className="font-label-sm text-label-sm text-secondary">Ready-to-fire automated template</span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label-sm text-label-sm font-semibold">
                  Live Sandbox
                </span>
              </div>

              {/* Active Selection Summary */}
              {selectedMemberForSandbox ? (
                <>
                  <div className="p-3 bg-surface-container-low rounded-lg mb-space-md flex items-center justify-between border border-surface-container">
                    <div className="flex items-center gap-2.5">
                      <span className="material-symbols-outlined text-primary text-[20px]">person_pin</span>
                      <div className="flex flex-col">
                        <span className="font-label-md text-label-md text-on-surface font-bold">
                          {selectedMemberForSandbox.name}
                        </span>
                        <span className="font-label-sm text-label-sm text-secondary">
                          #{selectedMemberForSandbox.id} • {selectedMemberForSandbox.phone}
                        </span>
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-label-sm font-bold ${selectedMemberForSandbox.status === 'EXPIRED'
                        ? 'bg-error-container text-on-error-container'
                        : 'bg-primary-fixed text-on-primary-fixed'
                      }`}>
                      {selectedMemberForSandbox.status}
                    </span>
                  </div>

                  {/* Dynamic Chat Bubble Preview */}
                  <div className="p-4 bg-surface-container-high rounded-xl relative shadow-inner border border-surface-container">
                    <div className="flex items-center justify-between mb-2 pb-2 border-b border-surface-container">
                      <div className="flex items-center gap-1.5 text-on-surface">
                        <span className="material-symbols-outlined text-tertiary text-[18px]">verified</span>
                        <span className="font-label-md text-label-md font-bold">Gym Telegram Bot</span>
                      </div>
                      <span className="font-body-sm text-body-sm text-secondary">Live Preview</span>
                    </div>
                    <p className="font-body-md text-body-md text-on-surface leading-relaxed whitespace-pre-line">
                      {reminderText(selectedMemberForSandbox)}
                    </p>
                    <div className="mt-3 pt-2 flex items-center justify-between border-t border-surface-container-low">
                      <span className="font-label-sm text-label-sm text-secondary">
                        Delivery via: Telegram Bot
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-tertiary">
                        <span className="material-symbols-outlined text-[14px]">done_all</span>
                        {telegramConfigured ? 'Bot Connected' : 'Needs .env'}
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <div className="p-6 rounded-xl bg-surface-container-low text-center text-sm text-secondary border border-surface-container">
                  Select a member row to preview and dispatch a Telegram reminder.
                </div>
              )}

              {/* Channel Selection Pills */}
              <div className="grid grid-cols-1 gap-2 mt-space-md">
                <button
                  type="button"
                  onClick={() => undefined}
                  className={`py-2 px-3 rounded-lg font-label-md text-label-md font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer border ${deliveryChannel === 'telegram'
                      ? 'bg-primary-fixed border-primary text-on-primary-fixed'
                      : 'bg-surface-container text-on-surface border-surface-container hover:bg-surface-container-high'
                    }`}
                >
                  <span className="material-symbols-outlined text-[18px] text-tertiary">send</span>
                  <span>Telegram</span>
                </button>

              </div>

              {/* Trigger Action */}
              <button
                onClick={handleSendInstantSandbox}
                disabled={sendingSandbox || !selectedMemberForSandbox}
                className="mt-space-md w-full py-3 bg-primary hover:bg-primary-container text-on-primary rounded-lg font-label-md text-label-md font-bold flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer disabled:opacity-60"
                type="button"
              >
                <span className="material-symbols-outlined text-[20px]">send</span>
                <span>{sendingSandbox ? 'Sending...' : 'Send Instant Telegram Notification'}</span>
              </button>

              {/* Architecture info */}
              <div className="mt-space-md p-3 rounded-lg bg-surface-container-low text-secondary flex items-start gap-2.5 border border-surface-container">
                <span className="material-symbols-outlined text-primary text-[18px] shrink-0 mt-0.5">terminal</span>
                <div className="flex flex-col text-left">
                  <span className="font-label-sm text-label-sm font-bold text-on-surface">Python Telegram Bot Integration</span>
                  <p className="font-body-sm text-body-sm mt-0.5 leading-snug">
                    Connected directly to Python TelegramNotifier &amp; SQLite notification_log service.
                  </p>
                </div>
              </div>
            </div>

            {/* Weekly Expiry Forecast Micro-Widget */}
            <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-xs flex flex-col border border-surface-container/60">
              <div className="flex items-center justify-between mb-3">
                <span className="font-label-sm text-label-sm uppercase font-semibold text-secondary">7-Day Expiry Forecast</span>
                <span className="font-label-sm text-label-sm text-tertiary font-bold">{forecast.reduce((a, f) => a + f.count, 0)} Members</span>
              </div>

              {/* Mini Inline Bar Chart (SVG) */}
              <div className="h-20 w-full flex items-end gap-2 pt-2">
                {forecast.map((f, i) => (
                  <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end" title={`${f.count} expiring`}>
                    <div
                      className={`w-full rounded-t ${i === 0 ? 'bg-error' : f.count > 0 ? 'bg-primary' : 'bg-surface-container-high'}`}
                      style={{ height: `${Math.max(f.count > 0 ? 12 : 4, (f.count / forecastMax) * 100)}%` }}
                    ></div>
                    <span className="font-label-sm text-label-sm text-secondary">{f.label}</span>
                  </div>
                ))}
              </div>
            </div>

          </div>

        </div>

      </div>
    </div>
  );
};

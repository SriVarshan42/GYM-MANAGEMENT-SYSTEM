import React, { useState } from 'react';
import { Member, PaymentTransaction, NavigationTab } from '../types';
import { addMonthsISO, todayISO } from '../utils/dates';

interface OverviewViewProps {
  members: Member[];
  payments: PaymentTransaction[];
  /** Owner only. Employees get no revenue figures, chart or payment list at all. */
  canViewFinance: boolean;
  telegramConfigured?: boolean;
  onNavigate: (tab: NavigationTab) => void;
  onOpenAddMember: () => void;
  onOpenRecordPayment: () => void;
  onOpenRenewModal: (member?: Member) => void;
  onOpenReminderModal: (member: Member) => void;
  onSendBulkTelegram: () => Promise<void>;
  onShowReceipt: (payment: PaymentTransaction) => void;
  onShowToast: (msg: string, title?: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  members,
  payments,
  canViewFinance,
  telegramConfigured = false,
  onNavigate,
  onOpenAddMember,
  onOpenRecordPayment,
  onOpenRenewModal,
  onOpenReminderModal,
  onSendBulkTelegram,
  onShowReceipt,
  onShowToast
}) => {
  const [hoveredPoint, setHoveredPoint] = useState<number | null>(null);

  // Dynamic calculations based on live SQLite state
  const totalCount = members.length;
  const activeMembersList = members.filter(m => m.status === 'ACTIVE');
  const expiringMembersList = members.filter(m => m.status === 'EXPIRING');
  const expiredMembersList = members.filter(m => m.status === 'EXPIRED');

  const activeCount = activeMembersList.length;
  const expiringCount = expiringMembersList.length;
  const expiredCount = expiredMembersList.length;
  const activeRate = totalCount > 0 ? ((activeCount / totalCount) * 100).toFixed(1) : '0.0';
  const expiringRate = totalCount > 0 ? ((expiringCount / totalCount) * 100).toFixed(1) : '0.0';
  const expiredRate = totalCount > 0 ? ((expiredCount / totalCount) * 100).toFixed(1) : '0.0';

  const thisMonthKey = todayISO().slice(0, 7);
  const monthPayments = payments.filter(p => p.status === 'COMPLETED' && p.date.startsWith(thisMonthKey));
  const totalRevenueNumber = monthPayments.reduce((acc, curr) => acc + curr.amount, 0);
  const monthLabel = new Date().toLocaleDateString('en-IN', { month: 'long' });

  const formattedRevenue = `₹${totalRevenueNumber.toLocaleString('en-IN')}`;

  // Donut segments from the real member counts (they were hard-coded to ~79/11/10%).
  const DONUT_C = 2 * Math.PI * 38;
  const seg = (n: number) => (totalCount > 0 ? (DONUT_C * n) / totalCount : 0);
  const activeLen = seg(activeCount);
  const expiringLen = seg(expiringCount);
  const expiredLen = seg(expiredCount);

  const recentPayments = payments.slice(0, 4);

  // Expiring items for quick action
  const expiringSpotlights = members.filter(m => m.status === 'EXPIRING' || m.status === 'EXPIRED').slice(0, 3);

  // Revenue chart: the last 6 calendar months (empty months count as 0), computed from real payments.
  const shortMoney = (v: number) => (v >= 100000 ? `₹${(v / 100000).toFixed(2)}L` : `₹${v.toLocaleString('en-IN')}`);
  const monthlyRevenue = (() => {
    const start = `${todayISO().slice(0, 7)}-01`;
    const rows = Array.from({ length: 6 }, (_, i) => {
      const key = addMonthsISO(start, i - 5).slice(0, 7);
      const total = payments
        .filter(p => p.status === 'COMPLETED' && p.date.startsWith(key))
        .reduce((a, c) => a + c.amount, 0);
      return { key, total };
    });
    const max = Math.max(...rows.map(r => r.total), 1);
    const xs = [30, 130, 230, 330, 430, 530];
    return rows.map((r, i) => ({
      month: r.key.slice(5) + '/' + r.key.slice(2, 4),
      total: r.total,
      val: shortMoney(r.total),
      cx: xs[i],
      cy: Math.round(170 - (r.total / max) * 140),
    }));
  })();
  const chartPoints = monthlyRevenue;
  const lastTotal = monthlyRevenue[5].total;
  const prevTotal = monthlyRevenue[4].total;
  const trendLabel = prevTotal > 0
    ? `${lastTotal >= prevTotal ? '+' : ''}${Math.round(((lastTotal - prevTotal) / prevTotal) * 100)}% vs last month`
    : 'Collected so far this month';
  const linePoints = chartPoints.map(pt => `${pt.cx},${pt.cy}`).join(' ');
  const areaPath = `M ${chartPoints[0].cx},${chartPoints[0].cy} ` + chartPoints.slice(1).map(pt => `L ${pt.cx},${pt.cy}`).join(' ') + ` L ${chartPoints[5].cx},190 L ${chartPoints[0].cx},190 Z`;

  return (
    <div className="flex flex-col w-full">
      <div className="px-space-md lg:px-space-xl py-space-md flex flex-col gap-space-lg max-w-[1600px] w-full mx-auto">

        {/* Top Welcome Banner & Quick Action Bar */}
        <div className="relative overflow-hidden rounded-xl bg-surface-container-lowest p-space-md lg:p-space-lg shadow-xs flex flex-col xl:flex-row items-start xl:items-center justify-between gap-space-md border border-surface-container/60">
          <div className="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-primary/5 pointer-events-none blur-3xl"></div>

          <div className="flex flex-col gap-1 z-10">
            <div className="flex items-center gap-space-sm flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label-sm text-label-sm font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping"></span>
                LIVE DESK CONSOLE
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed font-label-sm text-label-sm font-semibold">
                <span className="material-symbols-outlined text-[14px]">bolt</span>{' '}
                {telegramConfigured ? 'TELEGRAM REMINDERS ON' : 'TELEGRAM NOT CONFIGURED'}
              </span>
            </div>

            <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight mt-1">
              Welcome back!
            </h1>
            <p className="font-body-md text-body-md text-secondary">
              Here is what is happening at the gym today.
            </p>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex flex-wrap items-center gap-space-xs sm:gap-space-sm z-10 w-full xl:w-auto">
            <button
              onClick={onOpenAddMember}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-space-md py-2.5 rounded-lg bg-primary text-on-primary font-label-md text-label-md hover:bg-primary-container shadow-sm transition-all transform active:scale-95"
              type="button"
            >
              <span className="material-symbols-outlined text-[18px]">person_add</span>
              <span>Add Member</span>
            </button>

            <button
              onClick={onOpenRecordPayment}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-space-md py-2.5 rounded-lg bg-surface-container-high hover:bg-surface-container text-on-surface font-label-md text-label-md transition-all active:scale-95 border border-surface-container"
              type="button"
            >
              <span className="material-symbols-outlined text-[18px]">add_card</span>
              <span>Record Payment</span>
            </button>

            <button
              onClick={() => onOpenRenewModal()}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-space-md py-2.5 rounded-lg bg-surface-container-high hover:bg-surface-container text-on-surface font-label-md text-label-md transition-all active:scale-95 border border-surface-container"
              type="button"
            >
              <span className="material-symbols-outlined text-[18px]">autorenew</span>
              <span>Renew Membership</span>
            </button>
          </div>
        </div>

        {/* 5 Key KPI Metric Cards */}
        <div className={`grid grid-cols-1 sm:grid-cols-2 ${canViewFinance ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} gap-space-md`}>
          {/* KPI 1 */}
          <div
            onClick={() => onNavigate('members')}
            className="rounded-xl bg-surface-container-lowest p-5 shadow-xs flex flex-col justify-between transition-transform hover:-translate-y-0.5 cursor-pointer border border-surface-container/60"
          >
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm text-secondary uppercase tracking-wider font-semibold">Total Members</span>
              <div className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-on-surface">
                <span className="material-symbols-outlined text-[18px]">group</span>
              </div>
            </div>
            <div className="my-3">
              <div className="font-kpi-metric text-kpi-metric text-on-surface font-bold">{totalCount}</div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-secondary font-body-sm text-body-sm">{totalCount} total registered</span>
            </div>
          </div>

          {/* KPI 2 */}
          <div
            onClick={() => onNavigate('members')}
            className="rounded-xl bg-surface-container-lowest p-5 shadow-xs flex flex-col justify-between transition-transform hover:-translate-y-0.5 cursor-pointer border border-surface-container/60"
          >
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm text-secondary uppercase tracking-wider font-semibold">Active Members</span>
              <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center">
                <span className="material-symbols-outlined text-[18px]">verified</span>
              </div>
            </div>
            <div className="my-3">
              <div className="font-kpi-metric text-kpi-metric text-on-surface font-bold">{activeCount}</div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-surface-container text-on-surface font-label-sm text-label-sm font-semibold">
                {activeRate}%
              </span>
              <span className="text-secondary font-body-sm text-body-sm">total active rate</span>
            </div>
          </div>

          {/* KPI 3 */}
          <div
            onClick={() => onNavigate('expiring-memberships')}
            className="rounded-xl bg-surface-container-lowest p-5 shadow-xs flex flex-col justify-between transition-transform hover:-translate-y-0.5 cursor-pointer border border-surface-container/60"
          >
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm text-secondary uppercase tracking-wider font-semibold">Expiring Soon</span>
              <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center">
                <span className="material-symbols-outlined text-[18px]">timer</span>
              </div>
            </div>
            <div className="my-3">
              <div className="font-kpi-metric text-kpi-metric text-on-surface font-bold text-primary">{expiringCount}</div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 font-label-sm text-label-sm font-semibold">
                Next 7-30d
              </span>
              <span className="text-primary font-label-sm text-label-sm font-semibold">Action needed</span>
            </div>
          </div>

          {/* KPI 4 */}
          <div
            onClick={() => onNavigate('expiring-memberships')}
            className="rounded-xl bg-surface-container-lowest p-5 shadow-xs flex flex-col justify-between transition-transform hover:-translate-y-0.5 cursor-pointer border border-surface-container/60"
          >
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm text-secondary uppercase tracking-wider font-semibold">Expired</span>
              <div className="w-8 h-8 rounded-full bg-rose-100 text-rose-800 flex items-center justify-center">
                <span className="material-symbols-outlined text-[18px]">person_off</span>
              </div>
            </div>
            <div className="my-3">
              <div className="font-kpi-metric text-kpi-metric text-on-surface font-bold text-error">{expiredCount}</div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-700 font-label-sm text-label-sm font-semibold">
                Pipeline
              </span>
              <span className="text-secondary font-body-sm text-body-sm">Winback pool</span>
            </div>
          </div>

          {canViewFinance && (
          <>
          {/* KPI 5 */}
          <div
            onClick={() => onNavigate('payments')}
            className="rounded-xl bg-surface-container-lowest p-5 shadow-xs flex flex-col justify-between transition-transform hover:-translate-y-0.5 cursor-pointer border border-surface-container/60"
          >
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm text-secondary uppercase tracking-wider font-semibold">{monthLabel} Revenue</span>
              <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-[18px]">currency_rupee</span>
              </div>
            </div>
            <div className="my-3">
              <div className="font-kpi-metric text-kpi-metric text-on-surface font-bold tracking-tight">{formattedRevenue}</div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-secondary font-body-sm text-body-sm">{monthPayments.length} payment{monthPayments.length === 1 ? '' : 's'} this month</span>
            </div>
          </div>
          </>
          )}
        </div>

        {/* Analytics Visual Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-md items-stretch">

          {/* Membership Status Donut (4 cols) */}
          <div className={`${canViewFinance ? 'lg:col-span-4' : 'lg:col-span-12'} rounded-xl bg-surface-container-lowest p-space-md lg:p-space-lg shadow-xs flex flex-col justify-between border border-surface-container/60`}>
            <div>
              <div className="flex items-center justify-between mb-2">
                <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">Membership Status</h2>
                <span className="material-symbols-outlined text-secondary text-[20px]">pie_chart</span>
              </div>
              <p className="font-body-sm text-body-sm text-secondary mb-4">Total headcount distribution across account states</p>

              {/* Donut Graphic Representation */}
              <div className="relative flex items-center justify-center my-6">
                <svg className="w-44 h-44 transform -rotate-90" viewBox="0 0 100 100">
                  {/* Background Circle */}
                  <circle
                    className="text-surface-container-high"
                    cx="50"
                    cy="50"
                    fill="transparent"
                    r="38"
                    stroke="currentColor"
                    strokeWidth="12"
                  />
                  {/* Expired segment */}
                  <circle
                    cx="50"
                    cy="50"
                    fill="transparent"
                    r="38"
                    stroke="#ba1a1a"
                    strokeDasharray={`${expiredLen} ${DONUT_C}`}
                    strokeDashoffset={-(activeLen + expiringLen)}
                    strokeWidth="12"
                  />
                  {/* Expiring segment */}
                  <circle
                    cx="50"
                    cy="50"
                    fill="transparent"
                    r="38"
                    stroke="#cc4900"
                    strokeDasharray={`${expiringLen} ${DONUT_C}`}
                    strokeDashoffset={-activeLen}
                    strokeWidth="12"
                  />
                  {/* Active segment */}
                  <circle
                    cx="50"
                    cy="50"
                    fill="transparent"
                    r="38"
                    stroke="#00685f"
                    strokeDasharray={`${activeLen} ${DONUT_C}`}
                    strokeDashoffset={0}
                    strokeWidth="12"
                  />
                </svg>
                <div className="absolute flex flex-col items-center justify-center text-center">
                  <span className="font-display text-display text-on-surface leading-none font-bold">{totalCount}</span>
                  <span className="font-label-sm text-label-sm text-secondary uppercase tracking-wider mt-1">Gym Members</span>
                </div>
              </div>
            </div>

            {/* Legend breakdown */}
            <div className="space-y-2.5 mt-2">
              <div
                onClick={() => onNavigate('members')}
                className="flex items-center justify-between p-2 rounded-lg bg-surface-container-low hover:bg-surface-container transition-colors cursor-pointer border border-surface-container/40"
              >
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-tertiary"></span>
                  <span className="font-label-md text-label-md text-on-surface">Active Members</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-currency-value text-currency-value text-on-surface font-bold">{activeCount}</span>
                  <span className="font-label-sm text-label-sm text-secondary bg-surface-container-lowest px-1.5 py-0.5 rounded font-semibold">{activeRate}%</span>
                </div>
              </div>

              <div
                onClick={() => onNavigate('expiring-memberships')}
                className="flex items-center justify-between p-2 rounded-lg bg-surface-container-low hover:bg-surface-container transition-colors cursor-pointer border border-surface-container/40"
              >
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-primary"></span>
                  <span className="font-label-md text-label-md text-on-surface">Expiring in 7 Days</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-currency-value text-currency-value text-on-surface font-bold">{expiringCount}</span>
                  <span className="font-label-sm text-label-sm text-primary bg-primary-fixed/50 px-1.5 py-0.5 rounded font-semibold">{expiringRate}%</span>
                </div>
              </div>

              <div
                onClick={() => onNavigate('expiring-memberships')}
                className="flex items-center justify-between p-2 rounded-lg bg-surface-container-low hover:bg-surface-container transition-colors cursor-pointer border border-surface-container/40"
              >
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-error"></span>
                  <span className="font-label-md text-label-md text-on-surface">Expired / Inactive</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-currency-value text-currency-value text-on-surface font-bold">{expiredCount}</span>
                  <span className="font-label-sm text-label-sm text-error bg-error-container/50 px-1.5 py-0.5 rounded font-semibold">{expiredRate}%</span>
                </div>
              </div>
            </div>
          </div>

          {canViewFinance && (
          <>
          {/* Revenue Trajectory Chart (8 cols) */}
          <div className="lg:col-span-8 rounded-xl bg-surface-container-lowest p-space-md lg:p-space-lg shadow-xs flex flex-col justify-between border border-surface-container/60">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-space-sm mb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">6-Month Revenue Trajectory</h2>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-label-sm text-label-sm font-semibold">{trendLabel}</span>
                </div>
                <p className="font-body-sm text-body-sm text-secondary mt-0.5">Monthly revenue based on completed payments</p>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-auto">
                <span className="inline-flex items-center gap-1 font-label-sm text-label-sm text-secondary bg-surface-container-low px-2 py-1 rounded-md border border-surface-container">
                  <span className="w-2 h-2 rounded-full bg-primary"></span> Revenue (INR)
                </span>
              </div>
            </div>

            {/* SVG Revenue Chart */}
            <div className="relative w-full h-64 flex flex-col justify-end pt-4">
              <svg className="w-full h-full overflow-visible" preserveAspectRatio="none" viewBox="0 0 600 200">
                <defs>
                  <linearGradient id="primaryGrad" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#cc4900" stopOpacity="0.25"></stop>
                    <stop offset="100%" stopColor="#cc4900" stopOpacity="0.0"></stop>
                  </linearGradient>
                </defs>

                {/* Horizontal Guide Lines */}
                <line stroke="#eff4ff" strokeDasharray="4" strokeWidth="1.5" x1="0" x2="600" y1="40" y2="40"></line>
                <line stroke="#eff4ff" strokeDasharray="4" strokeWidth="1.5" x1="0" x2="600" y1="90" y2="90"></line>
                <line stroke="#eff4ff" strokeDasharray="4" strokeWidth="1.5" x1="0" x2="600" y1="140" y2="140"></line>

                {/* Area Fill */}
                <path d={areaPath} fill="url(#primaryGrad)"></path>

                {/* Trend Line */}
                <polyline
                  fill="none"
                  points={linePoints}
                  stroke="#a33900"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="3"
                ></polyline>


                {/* Data Points */}
                {chartPoints.map((pt, idx) => {
                  const isHovered = hoveredPoint === idx;
                  const isLast = idx === chartPoints.length - 1;
                  return (
                    <g
                      key={pt.month}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredPoint(idx)}
                      onMouseLeave={() => setHoveredPoint(null)}
                      onClick={() => onShowToast(`${pt.month} Collection Total: ${pt.val}`)}
                    >
                      <circle
                        cx={pt.cx}
                        cy={pt.cy}
                        fill={isLast ? '#cc4900' : '#a33900'}
                        r={isHovered ? 8 : (isLast ? 6 : 5)}
                        stroke="#ffffff"
                        strokeWidth={isLast ? 2 : 1}
                        className="transition-all"
                      />
                      <text
                        className="font-label-sm text-[10px] fill-secondary font-semibold"
                        textAnchor="middle"
                        x={pt.cx}
                        y={pt.cy - 12}
                      >
                        {pt.val}
                      </text>
                    </g>
                  );
                })}
              </svg>

              {/* X-Axis Labels */}
              <div className="grid grid-cols-6 pt-2 text-center border-t border-surface-container">
                {chartPoints.map((p, i) => (
                  <span
                    key={p.month}
                    className={`font-label-sm text-label-sm ${i === chartPoints.length - 1 ? 'font-bold text-primary' : 'text-secondary'
                      }`}
                  >
                    {p.month}
                  </span>
                ))}
              </div>
            </div>

            {/* Quick Metrics Bar inside Chart panel */}
            {(() => {
              const completed = payments.filter(p => p.status === 'COMPLETED');
              const totalRev = completed.reduce((a, c) => a + c.amount, 0);
              const avgPayment = completed.length > 0 ? `₹${Math.round(totalRev / completed.length).toLocaleString('en-IN')}` : '—';
              const annualRate = totalRev > 0 ? shortMoney(totalRev) : '—';
              return (
                <div className="grid grid-cols-3 gap-space-sm pt-4 mt-2 bg-surface-container-low rounded-lg p-3 border border-surface-container">
                  <div>
                    <div className="font-label-sm text-label-sm text-secondary uppercase font-semibold">All-time Revenue</div>
                    <div className="font-headline-sm text-headline-sm text-on-surface font-bold">{annualRate}</div>
                  </div>
                  <div>
                    <div className="font-label-sm text-label-sm text-secondary uppercase font-semibold">Total Payments</div>
                    <div className="font-headline-sm text-headline-sm text-tertiary font-bold">{completed.length}</div>
                  </div>
                  <div>
                    <div className="font-label-sm text-label-sm text-secondary uppercase font-semibold">Avg Payment</div>
                    <div className="font-headline-sm text-headline-sm text-on-surface font-bold">{avgPayment}</div>
                  </div>
                </div>
              );
            })()}
          </div>

          </>
          )}
        </div>

        {/* Quick Two-Column Operational Activity Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-md mb-8">

          {canViewFinance && (
          <>
          {/* Left Column: Recent Payments Table (7 cols) */}
          <div className="lg:col-span-7 rounded-xl bg-surface-container-lowest p-space-md lg:p-space-lg shadow-xs flex flex-col justify-between border border-surface-container/60">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-surface-container">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary text-[22px]">receipt_long</span>
                  <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">Recent Payments</h2>
                </div>
                <button
                  onClick={onOpenRecordPayment}
                  className="font-label-sm text-label-sm text-primary hover:text-primary-container font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                  type="button"
                >
                  <span>+ Record New</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="bg-surface-container-low text-secondary font-label-sm text-label-sm">
                      <th className="py-2.5 px-3 rounded-l-lg font-semibold uppercase tracking-wider">Member</th>
                      <th className="py-2.5 px-3 font-semibold uppercase tracking-wider">Plan</th>
                      <th className="py-2.5 px-3 font-semibold uppercase tracking-wider">Method</th>
                      <th className="py-2.5 px-3 font-semibold uppercase tracking-wider">Date &amp; Time</th>
                      <th className="py-2.5 px-3 text-right font-semibold uppercase tracking-wider">Amount</th>
                      <th className="py-2.5 px-3 rounded-r-lg text-center font-semibold uppercase tracking-wider">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-container-high/40">
                    {recentPayments.map((p) => {
                      const initials = p.memberName.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
                      return (
                        <tr
                          key={p.id}
                          onClick={() => onShowReceipt(p)}
                          className="hover:bg-surface-container-low transition-colors cursor-pointer group"
                        >
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-full bg-primary/10 text-primary font-bold text-xs flex items-center justify-center">
                                {initials}
                              </div>
                              <div className="flex flex-col">
                                <span className="font-label-md text-label-md font-semibold text-on-surface leading-tight group-hover:text-primary transition-colors">
                                  {p.memberName}
                                </span>
                                <span className="font-body-sm text-body-sm text-secondary">#{p.memberId}</span>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <span className="font-body-sm text-body-sm text-on-surface truncate block max-w-[140px]">
                              {p.planDescription}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <span className="inline-flex items-center gap-1 font-body-sm text-body-sm text-secondary">
                              <span className="material-symbols-outlined text-[14px]">
                                {p.method === 'UPI' ? 'qr_code_2' : p.method === 'CARD' ? 'credit_card' : p.method === 'CASH' ? 'payments' : 'account_balance'}
                              </span>
                              <span>{p.method}</span>
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-body-sm text-body-sm text-secondary">{p.date}, {p.time}</div>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <span className="font-currency-value text-currency-value font-bold text-on-surface">
                              ₹{p.amount.toLocaleString('en-IN')}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-label-sm text-label-sm font-semibold">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span> Completed
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="pt-4 flex items-center justify-between border-t border-surface-container mt-2">
              <span className="font-body-sm text-body-sm text-secondary">Showing latest {recentPayments.length} of 42 settlements</span>
              <button
                onClick={() => onNavigate('payments')}
                className="font-label-md text-label-md text-primary font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                type="button"
              >
                <span>View All Ledger History</span>
                <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
              </button>
            </div>
          </div>

          
          </>
          )}

          {/* Right Column: Memberships Expiring Soon (5 cols) */}
          <div className={`${canViewFinance ? 'lg:col-span-5' : 'lg:col-span-12'} rounded-xl bg-surface-container-lowest p-space-md lg:p-space-lg shadow-xs flex flex-col justify-between border border-surface-container/60`}>
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-surface-container">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-error text-[22px]">notification_important</span>
                  <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">Expiring Memberships</h2>
                </div>
                <span className="font-label-sm text-label-sm px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-semibold">
                  {expiringCount + expiredCount} Critical
                </span>
              </div>
              <p className="font-body-sm text-body-sm text-secondary my-3">Send Telegram reminder or auto-invoice directly</p>

              <div className="space-y-3">
                {expiringSpotlights.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-lg bg-surface-container-low flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-surface-container transition-colors border border-surface-container/60"
                  >
                    <div className="flex items-center gap-3">
                      {m.avatarUrl ? (
                        <img className="w-10 h-10 rounded-full object-cover ring-1 ring-surface-container" src={m.avatarUrl} alt={m.name} />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-surface-container text-on-surface font-bold text-sm flex items-center justify-center shrink-0">
                          {m.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="flex flex-col">
                        <div className="flex items-center gap-2">
                          <span className="font-label-md text-label-md font-bold text-on-surface">{m.name}</span>
                          <span className="px-2 py-0.2 rounded-full bg-rose-100 text-rose-800 font-label-sm text-[10px] font-bold">
                            {m.relativeNote}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 font-body-sm text-body-sm text-secondary mt-0.5">
                          <span>{m.plan} • {m.phone}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                      <button
                        onClick={() => onOpenReminderModal(m)}
                        className="p-2 rounded-lg bg-surface-container-lowest hover:bg-sky-50 text-secondary hover:text-sky-700 transition-colors border border-surface-container"
                        title="Send Telegram Reminder"
                        type="button"
                      >
                        <span className="material-symbols-outlined text-[18px]">send</span>
                      </button>
                      <button
                        onClick={() => onOpenRenewModal(m)}
                        className="px-3 py-1.5 rounded-lg bg-primary text-on-primary font-label-sm text-label-sm font-semibold hover:bg-primary-container transition-all shadow-xs"
                        type="button"
                      >
                        Renew
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 flex items-center justify-between border-t border-surface-container mt-3">
              <span className="font-body-sm text-body-sm text-secondary">
                {expiringCount + expiredCount} total awaiting follow-up
              </span>
              <button
                onClick={onSendBulkTelegram}
                className="font-label-md text-label-md text-primary font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                type="button"
              >
                <span>Send All via Telegram</span>
                <span className="material-symbols-outlined text-[16px]">send</span>
              </button>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { Member, PaymentMethod, PaymentTransaction } from '../types';
import { downloadCsv } from '../utils/csv';
import { addMonthsISO, todayISO } from '../utils/dates';

interface ReportsViewProps {
  payments: PaymentTransaction[];
  members: Member[];
  onShowToast: (msg: string) => void;
}

type Period = 'month' | 'quarter' | 'year' | 'all';

const PERIODS: { id: Period; label: string }[] = [
  { id: 'month', label: 'This month' },
  { id: 'quarter', label: 'Last 3 months' },
  { id: 'year', label: 'This year' },
  { id: 'all', label: 'All time' },
];
const METHODS: PaymentMethod[] = ['UPI', 'CASH', 'CARD', 'NETBANKING'];
const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const sum = (l: PaymentTransaction[]) => l.reduce((a, p) => a + p.amount, 0);

const card = 'p-5 rounded-xl bg-surface-container-lowest shadow-xs border border-surface-container/60';
const label = 'font-label-sm text-label-sm uppercase tracking-wider text-secondary font-semibold';

/** Owner-only financial report. Every number is computed from the live ledger;
 *  nothing here is sample data. */
export const ReportsView: React.FC<ReportsViewProps> = ({ payments, members, onShowToast }) => {
  const [period, setPeriod] = useState<Period>('month');

  const today = todayISO();
  const from = useMemo(() => {
    if (period === 'month') return `${today.slice(0, 7)}-01`;
    if (period === 'quarter') return `${addMonthsISO(`${today.slice(0, 7)}-01`, -2)}`;
    if (period === 'year') return `${today.slice(0, 4)}-01-01`;
    return '0000-00-00';
  }, [period, today]);

  const inPeriod = useMemo(() => payments.filter((p) => p.date >= from && p.date <= today), [payments, from, today]);
  const completed = inPeriod.filter((p) => p.status === 'COMPLETED');
  const refunded = inPeriod.filter((p) => p.status === 'REFUNDED');
  const gross = sum(completed);
  const refundTotal = sum(refunded);

  const byMethod = METHODS.map((m) => ({ method: m, total: sum(completed.filter((p) => p.method === m)) }));
  const methodMax = Math.max(...byMethod.map((x) => x.total), 1);

  const months = useMemo(() => {
    const start = `${today.slice(0, 7)}-01`;
    return Array.from({ length: 6 }, (_, i) => {
      const key = addMonthsISO(start, i - 5).slice(0, 7);
      const list = payments.filter((p) => p.status === 'COMPLETED' && p.date.startsWith(key));
      return { key, total: sum(list), count: list.length };
    });
  }, [payments, today]);
  const monthMax = Math.max(...months.map((x) => x.total), 1);

  const active = members.filter((m) => m.status === 'ACTIVE').length;
  const expiring = members.filter((m) => m.status === 'EXPIRING').length;
  const expired = members.filter((m) => m.status === 'EXPIRED').length;
  const totalLtv = members.reduce((a, m) => a + (m.ltv || 0), 0);

  const exportReport = () => {
    downloadCsv(
      `finance_report_${period}_${today}.csv`,
      ['Receipt ID', 'Member', 'Plan', 'Amount', 'Date', 'Method', 'Status'],
      inPeriod.map((p) => [p.id, p.memberName, p.planDescription, p.amount, p.date, p.method, p.status]),
    );
    onShowToast(`Exported ${inPeriod.length} transactions.`);
  };

  return (
    <div className="flex flex-col w-full">
      <div className="w-full max-w-[1600px] mx-auto px-space-md lg:px-space-xl py-space-lg space-y-space-lg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-space-md">
          <div>
            <div className="flex items-center gap-space-xs text-secondary font-label-sm uppercase tracking-wider mb-1">
              <span>Finance</span><span>/</span>
              <span className="text-primary font-semibold">Reports</span>
            </div>
            <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">Financial Reports</h1>
            <p className="font-body-md text-secondary mt-0.5">Computed live from your payment ledger. Visible to the Owner only.</p>
          </div>
          <div className="flex items-center flex-wrap gap-space-sm">
            <div className="inline-flex rounded-lg border border-surface-container overflow-hidden" role="group" aria-label="Report period">
              {PERIODS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriod(p.id)}
                  aria-pressed={period === p.id}
                  className={`px-3 py-2 text-sm font-semibold ${period === p.id ? 'bg-primary text-on-primary' : 'bg-surface-container-lowest text-secondary hover:bg-surface-container'}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={exportReport} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-surface-container-lowest border border-surface-container text-on-surface font-label-md hover:bg-surface-container">
              <span className="material-symbols-outlined text-[18px] text-primary">download</span> Export CSV
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-space-md">
          <div className={card}><div className={label}>Collected</div><div className="font-kpi-metric text-kpi-metric text-on-surface mt-3">{inr(gross)}</div><div className="text-secondary text-sm mt-1">{completed.length} payments</div></div>
          <div className={card}><div className={label}>Refunded</div><div className="font-kpi-metric text-kpi-metric text-error mt-3">{inr(refundTotal)}</div><div className="text-secondary text-sm mt-1">{refunded.length} refunds</div></div>
          <div className={card}><div className={label}>Average payment</div><div className="font-kpi-metric text-kpi-metric text-on-surface mt-3">{completed.length ? inr(Math.round(gross / completed.length)) : '—'}</div><div className="text-secondary text-sm mt-1">per transaction</div></div>
          <div className={card}><div className={label}>Lifetime value, all members</div><div className="font-kpi-metric text-kpi-metric text-on-surface mt-3">{inr(totalLtv)}</div><div className="text-secondary text-sm mt-1">{members.length} members</div></div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-space-md">
          <div className={card}>
            <h3 className="font-headline-sm text-headline-sm text-on-surface mb-4">Collections by method</h3>
            <div className="space-y-3">
              {byMethod.map((x) => (
                <div key={x.method}>
                  <div className="flex justify-between text-sm mb-1"><span className="text-secondary">{x.method}</span><span className="font-semibold text-on-surface">{inr(x.total)}</span></div>
                  <div className="h-2 rounded-full bg-surface-container"><div className="h-2 rounded-full bg-primary" style={{ width: `${(x.total / methodMax) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          </div>

          <div className={card}>
            <h3 className="font-headline-sm text-headline-sm text-on-surface mb-4">Last 6 months</h3>
            <div className="space-y-3">
              {months.map((x) => (
                <div key={x.key}>
                  <div className="flex justify-between text-sm mb-1"><span className="text-secondary">{x.key} · {x.count} payments</span><span className="font-semibold text-on-surface">{inr(x.total)}</span></div>
                  <div className="h-2 rounded-full bg-surface-container"><div className="h-2 rounded-full bg-tertiary" style={{ width: `${(x.total / monthMax) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className={card}>
          <h3 className="font-headline-sm text-headline-sm text-on-surface mb-4">Membership health</h3>
          <div className="grid grid-cols-3 gap-space-md text-center">
            <div><div className="font-kpi-metric text-kpi-metric text-tertiary">{active}</div><div className={label}>Active</div></div>
            <div><div className="font-kpi-metric text-kpi-metric text-primary">{expiring}</div><div className={label}>Expiring</div></div>
            <div><div className="font-kpi-metric text-kpi-metric text-error">{expired}</div><div className={label}>Expired</div></div>
          </div>
          <p className="text-xs text-secondary mt-4">Attendance and footfall reports are not available: this app has no turnstile or check-in data source.</p>
        </div>
      </div>
    </div>
  );
};

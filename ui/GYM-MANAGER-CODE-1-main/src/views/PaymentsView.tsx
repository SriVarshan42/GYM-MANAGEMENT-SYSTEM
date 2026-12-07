import React, { useState, useMemo, useEffect } from 'react';
import { PaymentMethod, PaymentStatus, PaymentTransaction } from '../types';
import { downloadCsv } from '../utils/csv';
import { addDaysISO, addMonthsISO, todayISO } from '../utils/dates';

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const sumAmount = (list: PaymentTransaction[]) => list.reduce((a, p) => a + p.amount, 0);

interface PaymentsViewProps {
  payments: PaymentTransaction[];
  onOpenRecordPayment: () => void;
  onOpenRenewModal: (memberNameOrObject?: any) => void;
  onShowReceipt: (payment: PaymentTransaction) => void;
  onRefundPayment: (paymentId: string) => void;
  onShowToast: (msg: string) => void;
}

export const PaymentsView: React.FC<PaymentsViewProps> = ({
  payments,
  onOpenRecordPayment,
  onOpenRenewModal,
  onShowReceipt,
  onRefundPayment,
  onShowToast
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<'ALL' | PaymentMethod>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PaymentStatus>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 6;

  // Filtered Payments
  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      if (methodFilter !== 'ALL' && p.method !== methodFilter) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchId = p.id.toLowerCase().includes(q);
        const matchName = p.memberName.toLowerCase().includes(q);
        const matchPhone = p.memberPhone.includes(q);
        const matchMemberId = p.memberId.toLowerCase().includes(q);
        const matchPlan = p.planDescription.toLowerCase().includes(q);
        if (!matchId && !matchName && !matchPhone && !matchMemberId && !matchPlan) return false;
      }
      return true;
    });
  }, [payments, methodFilter, statusFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredPayments.length / pageSize));
  const paginatedPayments = filteredPayments.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Back to page 1 when filters change (otherwise the table can show an empty page).
  useEffect(() => { setCurrentPage(1); }, [methodFilter, statusFilter, searchQuery]);

  const handleExportLedger = () => {
    downloadCsv(
      `payments_${todayISO()}.csv`,
      ['Receipt ID', 'Member ID', 'Member Name', 'Phone', 'Plan Description', 'Amount', 'Date', 'Time', 'Method', 'Status'],
      payments.map((p) => [p.id, p.memberId, p.memberName, p.memberPhone, p.planDescription, p.amount, p.date, p.time, p.method, p.status]),
    );
    onShowToast(`Ledger exported: ${payments.length} transactions.`);
  };

  // The caller (App) already reports success or failure, so no second, possibly
  // false, "Ledger balanced" toast here.
  const confirmRefund = (paymentId: string) => {
    if (window.confirm(`Authorize refund reversal for transaction #${paymentId}? This cannot be undone.`)) {
      onRefundPayment(paymentId);
    }
  };

  // ---- real figures (these used to be hard-coded) ----
  const today = todayISO();
  const monthKey = today.slice(0, 7);
  const prevMonthKey = addMonthsISO(`${monthKey}-01`, -1).slice(0, 7);
  const completed = payments.filter((p) => p.status === 'COMPLETED');
  const thisMonth = completed.filter((p) => p.date.startsWith(monthKey));
  const lastMonthTotal = sumAmount(completed.filter((p) => p.date.startsWith(prevMonthKey)));
  const monthTotal = sumAmount(thisMonth);
  const monthChange = lastMonthTotal > 0 ? Math.round(((monthTotal - lastMonthTotal) / lastMonthTotal) * 100) : null;
  const cashMonth = thisMonth.filter((p) => p.method === 'CASH');
  const refundedMonth = payments.filter((p) => p.status === 'REFUNDED' && p.date.startsWith(monthKey));
  const todayList = completed.filter((p) => p.date === today);
  const monthLabel = new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  const daily = Array.from({ length: 30 }, (_, i) => {
    const d = addDaysISO(today, i - 29);
    return { d, total: sumAmount(completed.filter((p) => p.date === d)) };
  });
  const dailyMax = Math.max(...daily.map((x) => x.total), 1);
  const chartPoints = daily.map((x, i) => `${(i / 29) * 300},${96 - (x.total / dailyMax) * 88}`).join(' ');

  return (
    <div className="flex flex-col w-full">
      <div className="w-full max-w-[1600px] mx-auto px-space-md lg:px-space-xl py-space-lg space-y-space-lg">

        {/* Screen Header & Actions */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-space-md">
          <div>
            <div className="flex items-center gap-space-xs text-secondary font-label-sm uppercase tracking-wider mb-1">
              <span>Billing Operations</span>
              <span>/</span>
              <span className="text-primary font-semibold">Ledger &amp; Membership Cycle</span>
            </div>
            <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">Payments &amp; Renewals</h1>
            <p className="font-body-md text-secondary mt-0.5">
              Audit collection receipts, execute plan renewals, and handle counter cashflows.
            </p>
          </div>

          <div className="flex items-center flex-wrap gap-space-sm">
            <button
              onClick={onOpenRecordPayment}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-surface-container-lowest text-on-surface font-label-md text-label-md shadow-xs hover:bg-surface-container transition-colors border border-surface-container cursor-pointer"
              type="button"
            >
              <span className="material-symbols-outlined text-[18px] text-primary">add_card</span>
              <span>+ Record Payment</span>
            </button>

            <button
              onClick={() => onOpenRenewModal()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-on-primary font-label-md text-label-md shadow-sm hover:bg-primary-container transition-all cursor-pointer"
              type="button"
            >
              <span className="material-symbols-outlined text-[18px]">autorenew</span>
              <span>Renew Membership</span>
            </button>
          </div>
        </div>

        {/* Financial KPI Strip (all figures computed from the ledger) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-space-md">
          <div className="p-5 rounded-xl bg-surface-container-lowest shadow-xs flex flex-col justify-between border border-surface-container/60">
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm uppercase tracking-wider text-secondary font-semibold">Collected This Month</span>
              <span className="w-8 h-8 rounded-full bg-primary-fixed flex items-center justify-center text-primary">
                <span className="material-symbols-outlined text-[18px]">account_balance_wallet</span>
              </span>
            </div>
            <div className="mt-4">
              <div className="font-kpi-metric text-kpi-metric text-on-surface">{inr(monthTotal)}</div>
              <div className="font-body-sm text-body-sm text-secondary mt-2">{monthChange === null ? 'No data for last month yet' : `${monthChange >= 0 ? '+' : ''}${monthChange}% vs last month (${inr(lastMonthTotal)})`}</div>
            </div>
          </div>
          <div className="p-5 rounded-xl bg-surface-container-lowest shadow-xs flex flex-col justify-between border border-surface-container/60">
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm uppercase tracking-wider text-secondary font-semibold">Cash This Month</span>
              <span className="w-8 h-8 rounded-full bg-primary-fixed flex items-center justify-center text-primary">
                <span className="material-symbols-outlined text-[18px]">payments</span>
              </span>
            </div>
            <div className="mt-4">
              <div className="font-kpi-metric text-kpi-metric text-on-surface">{inr(sumAmount(cashMonth))}</div>
              <div className="font-body-sm text-body-sm text-secondary mt-2">{cashMonth.length} cash payment{cashMonth.length === 1 ? '' : 's'}</div>
            </div>
          </div>
          <div className="p-5 rounded-xl bg-surface-container-lowest shadow-xs flex flex-col justify-between border border-surface-container/60">
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm uppercase tracking-wider text-secondary font-semibold">Refunded This Month</span>
              <span className="w-8 h-8 rounded-full bg-primary-fixed flex items-center justify-center text-primary">
                <span className="material-symbols-outlined text-[18px]">assignment_return</span>
              </span>
            </div>
            <div className="mt-4">
              <div className="font-kpi-metric text-kpi-metric text-error">{inr(sumAmount(refundedMonth))}</div>
              <div className="font-body-sm text-body-sm text-secondary mt-2">{refundedMonth.length} refund{refundedMonth.length === 1 ? '' : 's'}</div>
            </div>
          </div>
          <div className="p-5 rounded-xl bg-surface-container-lowest shadow-xs flex flex-col justify-between border border-surface-container/60">
            <div className="flex items-center justify-between">
              <span className="font-label-sm text-label-sm uppercase tracking-wider text-secondary font-semibold">Collected Today</span>
              <span className="w-8 h-8 rounded-full bg-primary-fixed flex items-center justify-center text-primary">
                <span className="material-symbols-outlined text-[18px]">today</span>
              </span>
            </div>
            <div className="mt-4">
              <div className="font-kpi-metric text-kpi-metric text-on-surface">{inr(sumAmount(todayList))}</div>
              <div className="font-body-sm text-body-sm text-secondary mt-2">{todayList.length} transaction{todayList.length === 1 ? '' : 's'}</div>
            </div>
          </div>
        </div>

        {/* Collections chart + today by method */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-space-md">
          <div className="lg:col-span-2 p-5 rounded-xl bg-surface-container-lowest shadow-xs flex flex-col justify-between border border-surface-container/60">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-headline-sm text-headline-sm text-on-surface">Collections, last 30 days</h3>
              <span className="text-xs text-secondary">Peak day: {inr(dailyMax === 1 ? 0 : dailyMax)}</span>
            </div>
            <svg viewBox="0 0 300 100" preserveAspectRatio="none" className="w-full h-40" role="img" aria-label="Daily collections for the last 30 days">
              <polyline fill="none" stroke="#cc4900" strokeWidth="2" vectorEffect="non-scaling-stroke" points={chartPoints} />
            </svg>
            <div className="flex justify-between text-[11px] text-secondary mt-1">
              <span>{daily[0].d}</span>
              <span>{daily[29].d}</span>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-surface-container-lowest shadow-xs flex flex-col justify-between border border-surface-container/60">
            <h3 className="font-headline-sm text-headline-sm text-on-surface mb-3">Today by method</h3>
            <div className="space-y-2">
              {(['UPI', 'CASH', 'CARD', 'NETBANKING'] as PaymentMethod[]).map((method) => (
                <div key={method} className="flex items-center justify-between text-sm">
                  <span className="text-secondary">{method}</span>
                  <span className="font-semibold text-on-surface">{inr(sumAmount(todayList.filter((p) => p.method === method)))}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Filters & Primary Action Toolbar */}
        <div className="p-4 rounded-xl bg-surface-container-lowest shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-space-md border border-surface-container/60">

          <div className="relative flex-1 max-w-md">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-secondary text-[20px]">search</span>
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by receipt #, member name, or phone..."
              className="w-full pl-10 pr-4 py-2 bg-surface rounded-lg text-on-surface placeholder:text-secondary font-body-sm text-body-sm focus:outline-none focus:ring-2 focus:ring-primary/20 border border-surface-container"
              type="text"
            />
          </div>

          <div className="flex items-center flex-wrap gap-2 text-label-sm">
            <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-surface text-on-surface font-medium border border-surface-container">
              <span className="material-symbols-outlined text-[16px] text-primary">calendar_month</span>
              <span>All dates · {monthLabel} is current</span>
            </div>

            <div className="relative">
              <select
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value as any)}
                className="appearance-none bg-surface text-on-surface font-medium py-2 pl-3 pr-8 rounded-lg cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/20 border border-surface-container"
              >
                <option value="ALL">Payment Mode: All</option>
                <option value="UPI">UPI (GPay / PhonePe / Paytm)</option>
                <option value="CASH">Cash</option>
                <option value="CARD">Credit / Debit Card</option>
                <option value="NETBANKING">Net Banking</option>
              </select>
              <span className="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-secondary text-[16px]">
                arrow_drop_down
              </span>
            </div>

            <div className="relative">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="appearance-none bg-surface text-on-surface font-medium py-2 pl-3 pr-8 rounded-lg cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/20 border border-surface-container"
              >
                <option value="ALL">Status: All</option>
                <option value="COMPLETED">Completed</option>
                <option value="REFUNDED">Refunded</option>
              </select>
              <span className="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-secondary text-[16px]">
                arrow_drop_down
              </span>
            </div>

            <button
              onClick={handleExportLedger}
              className="p-2 rounded-lg bg-surface text-secondary hover:text-on-surface hover:bg-surface-container transition-colors border border-surface-container cursor-pointer"
              title="Export Ledger as CSV"
              type="button"
            >
              <span className="material-symbols-outlined text-[18px]">download</span>
            </button>
          </div>
        </div>

        {/* Data Table */}
        <div className="rounded-xl bg-surface-container-lowest shadow-xs overflow-hidden border border-surface-container/60">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low text-secondary font-label-sm text-label-sm uppercase tracking-wider border-b border-surface-container">
                  <th className="py-3 px-4">Receipt ID</th>
                  <th className="py-3 px-4">Member Name &amp; ID</th>
                  <th className="py-3 px-4">Plan / Description</th>
                  <th className="py-3 px-4 text-right">Amount (INR)</th>
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4">Payment Mode</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="font-body-md text-body-md divide-y divide-surface-container-low">
                {paginatedPayments.map((p) => {
                  const initials = p.memberName.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
                  const isRefunded = p.status === 'REFUNDED';

                  return (
                    <tr key={p.id} className="hover:bg-surface-container-low/50 transition-colors">
                      <td className={`py-3.5 px-4 font-mono font-semibold ${isRefunded ? 'text-secondary' : 'text-primary'}`}>
                        #{p.id}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs ${isRefunded
                              ? 'bg-error-container text-on-error-container'
                              : 'bg-primary-fixed text-on-primary-fixed'
                            }`}>
                            {initials}
                          </div>
                          <div className="flex flex-col">
                            <span className="font-semibold text-on-surface">{p.memberName}</span>
                            <span className="font-label-sm text-[11px] text-secondary">#{p.memberId} • {p.memberPhone}</span>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="font-medium text-on-surface">{p.planDescription}</span>
                        {p.notes && (
                          <span className={`block text-[11px] ${isRefunded ? 'text-error font-medium' : 'text-secondary'}`}>
                            {p.notes}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <span className={`font-headline-sm text-headline-sm ${isRefunded ? 'text-secondary line-through' : 'text-on-surface font-bold'
                          }`}>
                          ₹{p.amount.toLocaleString('en-IN')}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 font-body-sm text-body-sm text-secondary">
                        {p.date}<br />
                        <span className="text-[11px]">{p.time}</span>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-tertiary-fixed text-on-tertiary-fixed border border-tertiary/20">
                          <span className="material-symbols-outlined text-[14px]">
                            {p.method === 'UPI' ? 'bolt' : p.method === 'CARD' ? 'credit_card' : p.method === 'CASH' ? 'payments' : 'account_balance'}
                          </span>
                          <span>{p.method} • {p.subMethodDetails || 'Counter'}</span>
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        {isRefunded ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-error-container text-on-error-container">
                            <span className="w-1.5 h-1.5 rounded-full bg-error"></span> Refunded
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span> Completed
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <div className="flex items-center justify-center gap-1 text-secondary">
                          <button
                            onClick={() => onShowReceipt(p)}
                            className="p-1.5 rounded hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer"
                            title="Print Invoice / View Receipt"
                            type="button"
                          >
                            <span className="material-symbols-outlined text-[18px]">receipt_long</span>
                          </button>
                          <button
                            onClick={() => onShowReceipt(p)}
                            className="p-1.5 rounded hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer"
                            title="Audit Breakdown"
                            type="button"
                          >
                            <span className="material-symbols-outlined text-[18px]">visibility</span>
                          </button>
                          {!isRefunded && (
                            <button
                              onClick={() => confirmRefund(p.id)}
                              className="p-1.5 rounded hover:bg-error-container hover:text-error transition-colors cursor-pointer"
                              title="Process Refund Reversal"
                              type="button"
                            >
                              <span className="material-symbols-outlined text-[18px]">history</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Table Pagination Bar */}
          <div className="p-4 bg-surface flex flex-col sm:flex-row items-center justify-between gap-space-sm text-label-sm text-secondary border-t border-surface-container">
            <div>
              Showing <span className="font-semibold text-on-surface">{(currentPage - 1) * pageSize + 1} - {Math.min(currentPage * pageSize, filteredPayments.length)}</span> of{' '}
              <span className="font-semibold text-on-surface">{filteredPayments.length}</span> ledger transactions this month
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-3 py-1.5 rounded-lg bg-surface-container text-secondary hover:text-on-surface font-semibold disabled:opacity-50 transition-colors"
                type="button"
              >
                Previous
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((n: number) => (
                <button
                  key={n}
                  onClick={() => setCurrentPage(n)}
                  className={`w-8 h-8 rounded-lg font-bold flex items-center justify-center transition-colors ${currentPage === n
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container hover:bg-surface-container-high text-on-surface font-medium'
                    }`}
                  type="button"
                >
                  {n}
                </button>
              ))}
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold disabled:opacity-50 transition-colors"
                type="button"
              >
                Next
              </button>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};

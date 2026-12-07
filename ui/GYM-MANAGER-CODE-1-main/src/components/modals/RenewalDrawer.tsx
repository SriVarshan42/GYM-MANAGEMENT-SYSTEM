import React, { useState, useEffect } from 'react';
import { Member, MembershipPlan, PaymentInput } from '../../types';
import { addMonthsISO, parseISODate, todayISO } from '../../utils/dates';

interface RenewalDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  member: Member | null;
  plans?: MembershipPlan[];
  onConfirmRenewal: (updatedMember: Member, newPayment: PaymentInput, sendTelegram: boolean) => Promise<void>;
  onShowToast: (msg: string, title?: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const RenewalDrawer: React.FC<RenewalDrawerProps> = ({
  isOpen,
  onClose,
  member,
  plans = [],
  onConfirmRenewal,
  onShowToast
}) => {
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [startDate, setStartDate] = useState(todayISO());
  const [paymentMode, setPaymentMode] = useState<'UPI' | 'CARD' | 'CASH'>('UPI');
  const [sendInvoice, setSendInvoice] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!member) return;
    // Still active: continue from the current expiry. Expired: start today.
    // (Local-date strings: comparing against toISOString() was off by a day in India early in the morning.)
    setStartDate(member.expiryDate > todayISO() ? member.expiryDate : todayISO());
    const current = plans.find((p) => p.name === member.plan) || plans[0];
    setSelectedPlanId(current ? current.id : '');
    setPaymentMode('UPI');
    setSendInvoice(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member, plans.length]);

  if (!isOpen || !member) return null;

  // Packages come from the live Membership Plans (they used to be hard-coded, so
  // price changes made in "Membership Plans" never reached the renewal screen).
  const plan = plans.find((p) => p.id === selectedPlanId);
  const newExpiryDate = plan && startDate ? addMonthsISO(startDate, plan.durationMonths) : '';
  const formattedNewExpiry = newExpiryDate
    ? parseISODate(newExpiryDate).toLocaleDateString('en-IN', { month: 'short', day: '2-digit', year: 'numeric' })
    : '—';
  const daysAdded = newExpiryDate
    ? Math.round((parseISODate(newExpiryDate).getTime() - parseISODate(startDate).getTime()) / 86_400_000)
    : 0;

  const handleRenewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan || !newExpiryDate) {
      onShowToast('Choose a renewal package first.', 'Validation', 'warning');
      return;
    }
    if (newExpiryDate <= todayISO()) {
      onShowToast('The new expiry date must be in the future. Check the start date.', 'Validation', 'warning');
      return;
    }

    const updatedMember: Member = { ...member, plan: plan.name, expiryDate: newExpiryDate };
    // The server assigns the receipt number, date and time, and recomputes lifetime value.
    const newPayment: PaymentInput = {
      memberId: member.id,
      planDescription: `${plan.name} Renewal (${plan.durationMonths} Mo)`,
      amount: plan.price,
      method: paymentMode,
      subMethodDetails: paymentMode === 'UPI' ? '' : paymentMode === 'CARD' ? 'Card POS' : 'Counter Cash',
    };

    setSubmitting(true);
    try {
      await onConfirmRenewal(updatedMember, newPayment, sendInvoice);
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Renewal failed', 'Renewal Error', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden animate-in fade-in duration-200">
      <div
        className="absolute inset-0 bg-inverse-surface/60 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      <div className="pointer-events-none fixed inset-y-0 right-0 flex max-w-full pl-10">
        <div className="pointer-events-auto w-screen max-w-md bg-surface-container-lowest shadow-2xl flex flex-col justify-between">

          <div className="p-6 overflow-y-auto flex-1 no-scrollbar space-y-5">
            {/* Drawer Header */}
            <div className="flex items-center justify-between pb-3 border-b border-surface-container">
              <div>
                <span className="font-label-sm text-label-sm uppercase font-semibold text-secondary">Front Desk Billing</span>
                <h2 className="font-headline-md text-headline-md text-on-surface font-bold">Renew {member.name}</h2>
              </div>
              <button
                className="p-2 rounded-lg hover:bg-surface-container text-secondary transition-colors"
                onClick={onClose}
                type="button"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {/* Member Details Strip */}
            <div className="p-3 bg-surface-container-low rounded-xl flex justify-between items-center border border-surface-container">
              <div>
                <span className="font-label-sm text-label-sm text-secondary">ID: #{member.id} • {member.phone}</span>
                <p className="font-headline-sm text-headline-sm text-on-surface font-semibold">{member.plan}</p>
                <p className="text-xs text-error font-medium">Expires: {member.expiryDate} ({member.relativeNote})</p>
              </div>
            </div>

            {/* Renewal Form */}
            <form id="drawerRenewalForm" onSubmit={handleRenewSubmit} className="space-y-4">
              <div>
                <label className="block font-label-md text-label-md text-on-surface font-semibold mb-1">
                  Select Renewal Package
                </label>
                <select
                  value={selectedPlanId}
                  onChange={(e) => setSelectedPlanId(e.target.value)}
                  className="w-full h-11 px-3 bg-surface-container-lowest text-on-surface rounded-lg shadow-xs focus:outline-none focus:ring-2 focus:ring-primary/20 font-body-md text-body-md border border-surface-container"
                >
                  {plans.length === 0 && <option value="">No plans configured</option>}
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.durationMonths} mo): ₹{p.price.toLocaleString('en-IN')}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-label-md text-label-md text-on-surface font-semibold mb-1">Start Date</label>
                <input
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-10 px-3 bg-surface-container-lowest text-on-surface rounded-lg shadow-xs focus:outline-none focus:ring-2 focus:ring-primary/20 font-body-md text-body-md border border-surface-container"
                  type="date"
                />
                <span className="font-body-sm text-body-sm text-secondary mt-1 block">
                  Starts from the current expiry if still active, otherwise from today.
                </span>
              </div>

              <div className="p-3 rounded-xl bg-surface-container-low border border-surface-container flex items-center justify-between">
                <div>
                  <span className="text-xs text-secondary font-semibold uppercase">New Expiration Date</span>
                  <div className="font-bold text-on-surface text-base">{formattedNewExpiry}</div>
                </div>
                <span className="text-xs bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded">
                  +{daysAdded} Days Active
                </span>
              </div>

              <div>
                <label className="block font-label-md text-label-md text-on-surface font-semibold mb-1.5">
                  Payment Method
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMode('UPI')}
                    className={`flex flex-col items-center justify-center p-2.5 rounded-lg border transition-all text-center cursor-pointer ${paymentMode === 'UPI'
                        ? 'bg-primary-fixed border-primary text-on-primary-fixed font-bold'
                        : 'bg-surface-container-low border-surface-container hover:bg-surface-container text-on-surface'
                      }`}
                  >
                    <span className="material-symbols-outlined text-[18px]">qr_code_2</span>
                    <span className="font-label-sm text-label-sm mt-0.5">UPI / QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMode('CARD')}
                    className={`flex flex-col items-center justify-center p-2.5 rounded-lg border transition-all text-center cursor-pointer ${paymentMode === 'CARD'
                        ? 'bg-primary-fixed border-primary text-on-primary-fixed font-bold'
                        : 'bg-surface-container-low border-surface-container hover:bg-surface-container text-on-surface'
                      }`}
                  >
                    <span className="material-symbols-outlined text-[18px]">credit_card</span>
                    <span className="font-label-sm text-label-sm mt-0.5">Card POS</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMode('CASH')}
                    className={`flex flex-col items-center justify-center p-2.5 rounded-lg border transition-all text-center cursor-pointer ${paymentMode === 'CASH'
                        ? 'bg-primary-fixed border-primary text-on-primary-fixed font-bold'
                        : 'bg-surface-container-low border-surface-container hover:bg-surface-container text-on-surface'
                      }`}
                  >
                    <span className="material-symbols-outlined text-[18px]">payments</span>
                    <span className="font-label-sm text-label-sm mt-0.5">Cash Desk</span>
                  </button>
                </div>
              </div>

              {/* Price Breakdown */}
              <div className="p-3.5 bg-surface-container rounded-xl flex flex-col gap-1.5 border border-surface-container-high">
                <div className="flex justify-between font-headline-md text-headline-md text-on-surface font-bold pt-2 border-t border-surface-container-high">
                  <span>Final Payable</span>
                  <span className="text-primary font-kpi-metric">₹{(plan?.price ?? 0).toLocaleString('en-IN')}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  id="send-invoice-telegram"
                  checked={sendInvoice}
                  onChange={(e) => setSendInvoice(e.target.checked)}
                  className="w-4 h-4 rounded text-primary accent-primary cursor-pointer"
                  type="checkbox"
                />
                <label htmlFor="send-invoice-telegram" className="font-body-sm text-body-sm text-on-surface font-medium cursor-pointer">
                  Send the receipt to Telegram
                </label>
              </div>
            </form>
          </div>

          {/* Drawer Footer */}
          <div className="p-4 bg-surface-container-low border-t border-surface-container flex items-center justify-end gap-space-sm">
            <button
              onClick={onClose}
              className="px-4 py-2.5 bg-surface-container hover:bg-surface-container-high text-on-surface rounded-lg font-label-md font-semibold transition-colors"
              type="button"
            >
              Cancel
            </button>
            <button
              form="drawerRenewalForm"
              type="submit"
              disabled={submitting || !plan}
              className="px-5 py-2.5 bg-primary hover:bg-primary-container text-on-primary rounded-lg font-label-md font-bold shadow-md transition-all flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">verified</span>
              <span>{submitting ? 'Renewing...' : 'Confirm & Renew Access'}</span>
            </button>
          </div>

        </div>
      </div>
    </div>
  );
};

import React, { useState, useEffect } from 'react';
import { Member, MembershipPlan, PaymentInput, PaymentMethod, PaymentTransaction } from '../../types';

interface RecordPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  members: Member[];
  plans?: MembershipPlan[];
  prefilledMember?: Member | null;
  prefilledAmount?: number;
  onSavePayment: (payment: PaymentInput, sendTelegram: boolean) => Promise<PaymentTransaction>;
  onShowToast: (msg: string, title?: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  onPrintReceipt?: (payment: PaymentTransaction) => void;
}

export const RecordPaymentModal: React.FC<RecordPaymentModalProps> = ({
  isOpen,
  onClose,
  members,
  plans = [],
  prefilledMember,
  prefilledAmount,
  onSavePayment,
  onShowToast,
  onPrintReceipt
}) => {
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [notes, setNotes] = useState('');
  const [sendTelegram, setSendTelegram] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Start from a clean form every time the dialog opens (the old code kept the
  // previous amount/member from the last payment).
  useEffect(() => {
    if (!isOpen) return;
    const member = prefilledMember || members[0] || null;
    setSelectedMemberId(member ? member.id : '');
    const planPrice = plans.find((p) => p.name === member?.plan)?.price;
    setAmount(prefilledAmount ? String(prefilledAmount) : planPrice ? String(planPrice) : '');
    setMethod('UPI');
    setNotes('');
    setSendTelegram(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, prefilledMember, prefilledAmount]);

  if (!isOpen) return null;

  const currentMember = members.find(m => m.id === selectedMemberId) || members[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentMember) {
      onShowToast('Please select a member', 'Validation', 'warning');
      return;
    }

    const value = Number(amount);
    if (!amount.trim() || !Number.isInteger(value) || value <= 0) {
      onShowToast('Enter the amount as a whole number of rupees greater than 0.', 'Validation', 'warning');
      return;
    }
    // The server assigns the receipt number, date, time and status.
    const newPayment: PaymentInput = {
      memberId: currentMember.id,
      planDescription: `${currentMember.plan} Dues / Renewal`,
      amount: value,
      method,
      subMethodDetails: method === 'UPI' ? '' : method === 'CARD' ? 'Card POS Terminal' : method === 'CASH' ? 'Front Desk Counter' : 'Net Banking',
      notes: notes.trim() || 'Front desk settlement',
    };

    setSubmitting(true);
    try {
      const saved = await onSavePayment(newPayment, sendTelegram);
      if (onPrintReceipt) {
        onPrintReceipt(saved);      // shows the real, server-assigned receipt number
      }
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Failed to record payment', 'Error', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-surface-container-lowest rounded-2xl max-w-lg w-full p-6 shadow-2xl relative">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-surface-container">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary-fixed text-on-primary-fixed flex items-center justify-center">
              <span className="material-symbols-outlined text-[22px]">add_card</span>
            </div>
            <div>
              <h3 className="font-headline-sm text-headline-sm text-on-surface font-bold">Record Member Dues</h3>
              <p className="font-body-sm text-body-sm text-secondary">Instant desk collection receipt entry &amp; reconciliation</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-secondary hover:text-on-surface hover:bg-surface-container transition-colors"
            type="button"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4 pt-4">
          <div>
            <label className="block font-label-sm text-label-sm text-secondary uppercase mb-1">Select Member</label>
            <div className="relative">
              <select
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                className="w-full h-11 px-3 bg-surface-container-low text-on-surface rounded-lg font-body-md text-body-md focus:outline-none focus:ring-2 focus:ring-primary/20 appearance-none border border-surface-container"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} (#{m.id}) — {m.plan} ({m.status})
                  </option>
                ))}
              </select>
              <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-secondary pointer-events-none">
                expand_more
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-label-sm text-label-sm text-secondary uppercase mb-1">Amount (₹)</label>
              <input
                value={amount}
                inputMode="numeric"
                onChange={(e) => setAmount(e.target.value)}
                required
                type="number"
                min="1"
                step="1"
                className="w-full h-11 px-3 bg-surface-container-low text-on-surface rounded-lg font-kpi-metric text-lg font-bold focus:outline-none focus:ring-2 focus:ring-primary/20 border border-surface-container"
              />
            </div>
            <div>
              <label className="block font-label-sm text-label-sm text-secondary uppercase mb-1">Payment Mode</label>
              <div className="relative">
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as any)}
                  className="w-full h-11 px-3 bg-surface-container-low text-on-surface rounded-lg font-body-md text-body-md focus:outline-none focus:ring-2 focus:ring-primary/20 appearance-none border border-surface-container"
                >
                  <option value="UPI">UPI / QR Code</option>
                  <option value="CASH">Cash (Counter)</option>
                  <option value="CARD">Card (POS Terminal)</option>
                  <option value="NETBANKING">Direct Bank Transfer</option>
                </select>
                <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-secondary pointer-events-none">
                  expand_more
                </span>
              </div>
            </div>
          </div>

          <div>
            <label className="block font-label-sm text-label-sm text-secondary uppercase mb-1">Notes / Transaction Reference</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. UPI Ref #49301294819 or Counter Shift #2"
              className="w-full h-10 px-3 bg-surface-container-low text-on-surface rounded-lg font-body-md text-body-md focus:outline-none focus:ring-2 focus:ring-primary/20 border border-surface-container"
              type="text"
            />
          </div>

          <div className="flex items-center gap-2 pt-2">
            <input
              id="send-telegram-payment"
              checked={sendTelegram}
              onChange={(e) => setSendTelegram(e.target.checked)}
              className="w-4 h-4 accent-primary rounded cursor-pointer"
              type="checkbox"
            />
            <label htmlFor="send-telegram-payment" className="font-body-sm text-body-sm text-on-surface cursor-pointer">
              Send the receipt to Telegram
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-4 border-t border-surface-container">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md transition-colors"
              type="button"
            >
              Cancel
            </button>
            <button
              disabled={submitting}
              className="px-5 py-2.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary font-label-md font-bold transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              type="submit"
            >
              <span className="material-symbols-outlined text-[18px]">print</span>
              <span>{submitting ? 'Saving...' : 'Confirm & Generate Receipt'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

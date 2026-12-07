import React from 'react';
import { AppSettings, PaymentTransaction } from '../../types';

interface ReceiptModalProps {
  isOpen: boolean;
  payment: PaymentTransaction | null;
  /** Club details come from the saved Settings (the receipt used to print blank placeholders). */
  settings: AppSettings | null;
  onClose: () => void;
  onSendTelegramReceipt: (payment: PaymentTransaction) => Promise<boolean>;
  onShowToast: (msg: string, title?: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  isOpen,
  payment,
  settings,
  onClose,
  onSendTelegramReceipt,
  onShowToast
}) => {
  if (!isOpen || !payment) return null;

  const total = payment.amount;
  // GST is shown only when the club has entered a GSTIN in Settings (18% inclusive).
  const hasGst = Boolean(settings?.gstin?.trim());
  const base = hasGst ? Math.round(total / 1.18) : total;
  const gst = total - base;
  const halfGst = Math.round(gst / 2);
  const statusLabel = payment.status === 'REFUNDED' ? 'REFUNDED' : payment.status === 'PENDING' ? 'PENDING' : 'PAID & SETTLED';

  const handlePrint = () => {
    window.print();      // print styles (index.css) hide everything except the receipt
  };

  const handleSendTelegram = async () => {
    const ok = await onSendTelegramReceipt(payment);
    if (ok) {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-surface-container-lowest rounded-2xl max-w-lg w-full p-6 shadow-2xl relative border border-surface-container">
        
        {/* Modal actions */}
        <div className="flex items-center justify-between pb-3 border-b border-surface-container">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-[22px]">receipt_long</span>
            <span className="font-headline-sm text-sm font-bold text-on-surface">Payment Receipt</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-secondary hover:text-on-surface hover:bg-surface-container transition-colors"
            type="button"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Printable Ticket Receipt Layout */}
        <div id="receipt-print" className="my-4 p-5 rounded-xl bg-surface-container-low border border-surface-container-high text-on-surface font-mono text-xs space-y-3">
          
          {/* Header */}
          <div className="text-center pb-3 border-b border-dashed border-secondary/40 space-y-1">
            <div className="font-bold text-base tracking-tight font-headline text-on-surface">
              {(settings?.gymName || 'Gym').toUpperCase()}
            </div>
            {settings?.branch && <div className="text-[11px] text-secondary font-sans">{settings.branch}</div>}
            {hasGst && <div className="text-[10px] text-secondary font-sans">GSTIN: {settings?.gstin}</div>}
            {settings?.upiId && <div className="text-[10px] text-secondary font-sans">UPI: {settings.upiId}</div>}
          </div>

          {/* Meta Details */}
          <div className="grid grid-cols-2 gap-2 text-[11px] font-sans pb-2 border-b border-dashed border-secondary/40">
            <div>
              <span className="text-secondary block">RECEIPT NO:</span>
              <span className="font-bold font-mono text-primary text-xs">{payment.id}</span>
            </div>
            <div className="text-right">
              <span className="text-secondary block">DATE &amp; TIME:</span>
              <span className="font-semibold">{payment.date} {payment.time}</span>
            </div>
            <div>
              <span className="text-secondary block">ATHLETE NAME:</span>
              <span className="font-bold">{payment.memberName} ({payment.memberId})</span>
            </div>
            <div className="text-right">
              <span className="text-secondary block">PHONE:</span>
              <span className="font-semibold">{payment.memberPhone}</span>
            </div>
          </div>

          {/* Line items */}
          <div className="space-y-1.5 font-sans pt-1">
            <div className="flex justify-between font-bold text-secondary text-[11px] pb-1 border-b border-surface-container-high">
              <span>DESCRIPTION</span>
              <span>AMOUNT</span>
            </div>
            <div className="flex justify-between py-1 text-xs">
              <div>
                <div className="font-bold text-on-surface">{payment.planDescription}</div>
                <div className="text-[10px] text-secondary">{payment.notes}</div>
              </div>
              <div className="font-bold font-mono text-right">₹{base.toLocaleString('en-IN')}</div>
            </div>
          </div>

          {/* Taxes */}
          <div className="pt-2 border-t border-dashed border-secondary/40 space-y-1 text-[11px] font-sans text-secondary">
            {hasGst && (
            <>
            <div className="flex justify-between">
              <span>Taxable Subtotal:</span>
              <span className="font-mono">₹{base.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between">
              <span>CGST (9.0%):</span>
              <span className="font-mono">₹{halfGst.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between">
              <span>SGST (9.0%):</span>
              <span className="font-mono">₹{halfGst.toLocaleString('en-IN')}</span>
            </div>
            </>
            )}
            <div className="flex justify-between text-base font-bold text-on-surface pt-1 border-t border-surface-container-high font-headline">
              <span>TOTAL PAID (INR):</span>
              <span className="text-primary font-kpi-metric">₹{total.toLocaleString('en-IN')}</span>
            </div>
          </div>

          {/* Payment Method & Status */}
          <div className="p-2.5 rounded-lg bg-surface-container-lowest border border-surface-container flex items-center justify-between text-[11px] font-sans">
            <div>
              <span className="text-secondary block">PAYMENT MODE:</span>
              <span className="font-bold text-on-surface">{payment.method} ({payment.subMethodDetails || 'Front desk'})</span>
            </div>
            <div className="text-right">
              <span className="text-secondary block">STATUS:</span>
              <span className={`font-bold px-2 py-0.5 rounded ${payment.status === 'COMPLETED' ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50'}`}>{statusLabel}</span>
            </div>
          </div>

          {/* Turnstile notice */}
          <div className="text-center text-[10px] text-secondary font-sans pt-1">
            Thank you!
          </div>

        </div>

        {/* Modal Buttons */}
        <div className="flex items-center justify-between gap-2 pt-2">
          <button
            onClick={handleSendTelegram}
            className="px-4 py-2.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 font-label-md font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
            type="button"
          >
            <span className="material-symbols-outlined text-[18px]">send</span>
            <span>Telegram Receipt</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md transition-colors"
              type="button"
            >
              Close
            </button>
            <button
              onClick={handlePrint}
              className="px-5 py-2.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary font-label-md font-bold transition-all shadow-sm flex items-center gap-1.5"
              type="button"
            >
              <span className="material-symbols-outlined text-[18px]">print</span>
              <span>Print Slip</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};

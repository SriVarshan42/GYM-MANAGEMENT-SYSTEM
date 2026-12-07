import React, { useState, useEffect } from 'react';
import { Member } from '../../types';

interface ReminderModalProps {
  isOpen: boolean;
  member: Member | null;
  onClose: () => void;
  onSendTelegram: (memberId: string, message: string) => Promise<boolean>;
  onShowToast: (msg: string, title?: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const ReminderModal: React.FC<ReminderModalProps> = ({
  isOpen,
  member,
  onClose,
  onSendTelegram,
  onShowToast
}) => {
  const [templateType, setTemplateType] = useState<'urgent' | 'today' | 'soft'>('urgent');
  const [messageBody, setMessageBody] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (member) {
      const firstName = member.name.split(' ')[0];
      // Neutral wording only: the old templates invented a promo code ("REGAIN10"),
      // a website and a phone number that don't exist.
      if (templateType === 'urgent') {
        setMessageBody(`Hi ${firstName}, your gym membership has expired. Please visit the front desk to renew and restore your access.`);
      } else if (templateType === 'today') {
        setMessageBody(`Reminder: ${firstName}, your gym membership expires today. Please renew at the front desk to avoid any break in access.`);
      } else {
        setMessageBody(`Hi ${firstName}, your gym membership expires in ${Math.max(member.daysLeft, 0)} day(s). Please renew at the front desk to keep your access.`);
      }
    }
  }, [member, templateType]);

  if (!isOpen || !member) return null;

  const handleSend = async () => {
    if (!messageBody.trim()) {
      onShowToast('Please write a message first.', 'Message Required', 'warning');
      return;
    }
    setSending(true);
    try {
      const ok = await onSendTelegram(member.id, messageBody);
      if (!ok) return;
      onClose();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative bg-surface-container-lowest rounded-2xl max-w-lg w-full p-6 shadow-2xl z-10 flex flex-col gap-4 border border-surface-container">
        
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-surface-container">
          <div>
            <span className="font-label-sm text-label-sm uppercase font-semibold text-secondary">Telegram Bot Messaging</span>
            <h3 className="font-headline-md text-headline-md font-bold text-on-surface">Send Expiry Alert</h3>
          </div>
          <button 
            className="p-1.5 rounded-lg hover:bg-surface-container text-secondary transition-colors"
            onClick={onClose}
            type="button"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Form */}
        <div className="flex flex-col gap-3">
          <div>
            <label className="block font-label-md text-label-md text-secondary font-medium mb-1">Recipient Athlete</label>
            <div className="px-3.5 py-2.5 bg-surface-container-low rounded-xl font-headline-sm text-headline-sm text-on-surface font-semibold flex items-center justify-between border border-surface-container">
              <span>{member.name}</span>
              <span className="font-body-sm text-body-sm text-secondary font-normal">{member.phone}</span>
            </div>
          </div>

          <div>
            <label className="block font-label-md text-label-md text-secondary font-medium mb-1">Message Template</label>
            <select
              value={templateType}
              onChange={(e) => setTemplateType(e.target.value as any)}
              className="w-full h-11 px-3 bg-surface-container-lowest text-on-surface rounded-lg shadow-xs focus:outline-none focus:ring-2 focus:ring-primary/20 font-body-md text-body-md border border-surface-container"
            >
              <option value="urgent">Urgent: Membership Expired (10% Renewal Voucher)</option>
              <option value="today">Expiring Today: Last Chance for Streak Preservation</option>
              <option value="soft">Friendly Follow-up: 7 Days Expiry Notice</option>
            </select>
          </div>

          <div>
            <label className="block font-label-md text-label-md text-secondary font-medium mb-1">Message Body</label>
            <textarea
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              className="w-full p-3 bg-surface-container-low text-on-surface rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/20 font-body-md text-body-md border border-surface-container"
              rows={4}
            />
          </div>

          <p className="text-xs text-on-surface-variant pt-1">
            Sent through the Telegram bot to the gym's configured chat. SMS is not available in this version.
          </p>
        </div>

        {/* Buttons */}
        <div className="pt-2 flex items-center justify-end gap-2 border-t border-surface-container">
          <button
            className="px-4 py-2 bg-surface-container text-on-surface rounded-lg font-label-md font-semibold hover:bg-surface-container-high transition-colors"
            onClick={onClose}
            type="button"
          >
            Cancel
          </button>
          <button
            disabled={sending}
            className="px-5 py-2.5 bg-primary hover:bg-primary-container text-on-primary rounded-lg font-label-md font-bold shadow-sm transition-all flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            onClick={handleSend}
            type="button"
          >
            <span className="material-symbols-outlined text-[18px]">send</span>
            <span>{sending ? 'Sending...' : 'Send via Telegram'}</span>
          </button>
        </div>

      </div>
    </div>
  );
};

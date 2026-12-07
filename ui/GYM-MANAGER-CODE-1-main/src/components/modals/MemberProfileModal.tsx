import React, { useEffect, useState } from 'react';
import { Member } from '../../types';

interface MemberProfileModalProps {
  isOpen: boolean;
  member: Member | null;
  /** Owner only: lifetime value is money data and is never sent to Employees. */
  canViewFinance: boolean;
  onClose: () => void;
  onRenew: (member: Member) => void;
  onDelete: (member: Member) => Promise<void> | void;
  onShowToast?: (msg: string) => void;
}

export const MemberProfileModal: React.FC<MemberProfileModalProps> = ({
  isOpen,
  member,
  canViewFinance,
  onClose,
  onRenew,
  onDelete,
}) => {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    setConfirmingDelete(false);
    setIsDeleting(false);
  }, [isOpen, member?.id]);

  if (!isOpen || !member) return null;

  const handleConfirmDelete = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      await onDelete(member);
    } catch {
      setIsDeleting(false);
    }
  };

  const initials = member.name.trim().split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-lg bg-surface-container-lowest rounded-2xl shadow-2xl overflow-hidden pointer-events-auto border border-surface-container">
        
        {/* Banner with membership status pill */}
        <div className="relative h-28 bg-gradient-to-r from-primary-container to-surface-variant p-4 flex justify-between items-start">
          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold backdrop-blur-sm ${
            member.status === 'EXPIRED'
              ? 'bg-rose-900/80 text-white'
              : 'bg-surface-container-lowest/90 text-on-surface'
          }`}>
            <span className={`material-symbols-outlined text-[16px] ${
              member.status === 'EXPIRED' ? 'text-rose-300' : 'text-primary'
            }`}>
              {member.status === 'EXPIRED' ? 'block' : 'verified_user'}
            </span>
            {member.status === 'EXPIRED' ? 'Membership expired' : member.status === 'EXPIRING' ? 'Expiring soon' : 'Membership active'}
          </span>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-inverse-surface/40 text-surface flex items-center justify-center hover:bg-inverse-surface/70 transition-colors"
            type="button"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Content */}
        <div className="px-6 pb-6 pt-0 relative">
          
          {/* Avatar overlap */}
          <div className="-mt-12 flex justify-between items-end mb-3">
            {member.avatarUrl ? (
              <img
                src={member.avatarUrl}
                alt={member.name}
                className="w-20 h-20 rounded-2xl ring-4 ring-surface-container-lowest object-cover shadow-md"
              />
            ) : (
              <div className="w-20 h-20 rounded-2xl ring-4 ring-surface-container-lowest bg-surface-variant flex items-center justify-center text-primary font-headline-lg text-2xl font-bold shadow-md">
                {initials}
              </div>
            )}

            <div>
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                member.status === 'ACTIVE'
                  ? 'bg-emerald-100 text-emerald-800'
                  : member.status === 'EXPIRING'
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-rose-100 text-rose-900'
              }`}>
                <span className={`w-2 h-2 rounded-full ${
                  member.status === 'ACTIVE' ? 'bg-emerald-600' : member.status === 'EXPIRING' ? 'bg-amber-600' : 'bg-rose-600'
                }`}></span>
                {member.status === 'EXPIRING' ? 'EXPIRING SOON' : member.status}
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h3 className="font-headline-lg text-headline-lg text-on-surface font-bold">
                {member.name}
              </h3>
              {member.isVIP && (
                <span className="px-1.5 py-0.5 rounded text-[10px] bg-primary text-on-primary font-bold">VIP</span>
              )}
            </div>
            <div className="flex items-center gap-2 text-secondary font-body-sm text-body-sm">
              <span className="font-label-md font-semibold text-primary">#{member.id}</span>
              <span>•</span>
              <span>{member.email}</span>
            </div>
          </div>

          {/* Key Stats Grid */}
          <div className="grid grid-cols-2 gap-3 my-4 p-3.5 rounded-xl bg-surface-container-low border border-surface-container">
            <div>
              <span className="block font-label-sm text-label-sm text-secondary uppercase">Phone Number</span>
              <span className="font-headline-sm text-sm text-on-surface font-semibold">{member.phone}</span>
            </div>
            <div>
              <span className="block font-label-sm text-label-sm text-secondary uppercase">Active Plan</span>
              <span className="font-headline-sm text-sm text-on-surface font-semibold">{member.plan}</span>
            </div>
            <div>
              <span className="block font-label-sm text-label-sm text-secondary uppercase">Start Date</span>
              <span className="font-body-md text-sm text-on-surface">{member.startDate}</span>
            </div>
            <div>
              <span className="block font-label-sm text-label-sm text-secondary uppercase">Expiry Date</span>
              <span className={`font-body-md text-sm font-bold ${
                member.status === 'EXPIRED' ? 'text-rose-600 line-through' : 'text-primary'
              }`}>
                {member.expiryDate}
              </span>
            </div>
            <div>
              <span className="block font-label-sm text-label-sm text-secondary uppercase">RFID Badge / Card</span>
              <span className="font-mono text-xs font-semibold text-on-surface">{member.rfidTag || '—'}</span>
            </div>
            {canViewFinance && (
            <div>
              <span className="block font-label-sm text-label-sm text-secondary uppercase">Lifetime Value</span>
              <span className="font-currency-value font-bold text-on-surface">
                ₹{(member.ltv ?? 0).toLocaleString('en-IN')}
              </span>
            </div>
            )}
          </div>

          {/* Attendance & Streak Details */}
          <div className="p-3 bg-surface-container rounded-xl flex items-center justify-between text-xs mb-4">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-[20px]">sensors</span>
              <div>
                <span className="font-bold text-on-surface block">Last Check-in</span>
                <span className="text-secondary">{member.lastCheckIn || '—'}</span>
              </div>
            </div>
            <div className="text-right">
              <span className="font-bold text-tertiary block">Attendance Streak</span>
              <span className="text-secondary">{member.checkInStreak || '—'}</span>
            </div>
          </div>

          {/* Action buttons */}
          {confirmingDelete ? (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5">
              <p className="text-xs text-rose-900 font-medium">
                Delete <span className="font-bold">{member.name}</span> (#{member.id})? Existing payment records will be kept.
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setConfirmingDelete(false)}
                  disabled={isDeleting}
                  className="flex-1 py-2 rounded-lg bg-surface-container-lowest border border-surface-container text-on-surface font-label-md font-semibold hover:bg-surface-container transition-all disabled:opacity-50"
                  type="button"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmDelete}
                  disabled={isDeleting}
                  className="flex-1 py-2 rounded-lg bg-rose-600 text-white font-label-md font-bold hover:bg-rose-700 transition-all flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50"
                  type="button"
                >
                  <span className="material-symbols-outlined text-[18px]">delete</span>
                  <span>{isDeleting ? 'Deleting…' : 'Confirm Delete'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={() => {
                  onClose();
                  onRenew(member);
                }}
                className="flex-1 py-2.5 rounded-lg bg-primary text-on-primary font-label-md font-bold hover:bg-primary-container transition-all flex items-center justify-center gap-1.5 shadow-sm"
                type="button"
              >
                <span className="material-symbols-outlined text-[18px]">autorenew</span>
                <span>Renew Plan</span>
              </button>
              <button
                onClick={() => setConfirmingDelete(true)}
                className="px-4 py-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 font-label-md font-bold hover:bg-rose-100 transition-all flex items-center justify-center gap-1.5"
                type="button"
              >
                <span className="material-symbols-outlined text-[18px]">delete</span>
                <span>Delete</span>
              </button>
            </div>
          )}

        </div>

      </div>
    </div>
  );
};

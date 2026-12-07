import React, { useState, useEffect } from 'react';
import { Member, MembershipPlan, PaymentInput } from '../../types';
import { addMonthsISO, parseISODate, todayISO } from '../../utils/dates';

interface AddMemberModalProps {
  isOpen: boolean;
  plans?: MembershipPlan[];
  onClose: () => void;
  onSaveMember: (member: Member, payment?: PaymentInput, sendTelegram?: boolean) => Promise<void>;
  onShowToast: (msg: string, title?: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const AddMemberModal: React.FC<AddMemberModalProps> = ({
  isOpen,
  plans = [],
  onClose,
  onSaveMember,
  onShowToast
}) => {
  const availablePlans = plans;     // no fake fallback plans: enrol only onto real, saved plans
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [age, setAge] = useState<number | ''>(26);
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [address, setAddress] = useState('');
  const [selectedPlanId, setSelectedPlanId] = useState(availablePlans[0]?.id || '');
  const [startDate, setStartDate] = useState(todayISO());
  const [rfidTag, setRfidTag] = useState('');
  const [paymentMode, setPaymentMode] = useState<'UPI' | 'CASH' | 'CARD' | 'NETBANKING'>('UPI');
  const [sendTelegram, setSendTelegram] = useState(true);
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (availablePlans.length > 0 && !availablePlans.some(p => p.id === selectedPlanId)) {
      setSelectedPlanId(availablePlans[0].id);
    }
  }, [availablePlans, selectedPlanId]);

  // Fresh defaults each time the dialog opens (the old date went stale if the app stayed open overnight).
  useEffect(() => {
    if (!isOpen) return;
    setStartDate(todayISO());
    setPaymentMode('UPI');
    setSendTelegram(true);
    setAge(26);
    setGender('Male');
  }, [isOpen]);

  if (!isOpen) return null;

  if (availablePlans.length === 0) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/60">
        <div className="bg-surface-container-lowest rounded-2xl max-w-sm w-full p-6 text-center">
          <p className="text-on-surface mb-4">No membership plans exist yet. The Owner needs to create a plan before members can be enrolled.</p>
          <button onClick={onClose} type="button" className="px-5 py-2 rounded-lg bg-primary text-on-primary font-bold">OK</button>
        </div>
      </div>
    );
  }

  const currentPlan = availablePlans.find(p => p.id === selectedPlanId) || availablePlans[0];

  const calculatedExpiryIso = startDate ? addMonthsISO(startDate, currentPlan.durationMonths) : '';
  const formattedExpiry = calculatedExpiryIso
    ? parseISODate(calculatedExpiryIso).toLocaleDateString('en-IN', { month: 'short', day: '2-digit', year: 'numeric' })
    : '—';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      onShowToast('Please provide the athlete\'s full name', 'Validation', 'warning');
      return;
    }
    if (!phone.trim()) {
      onShowToast('Please provide a valid contact number', 'Validation', 'warning');
      return;
    }

    // The server assigns the member id and receipt number, and computes lifetime value.
    const newMember: Member = {
      id: '',
      name: fullName.trim(),
      email: email.trim(),
      phone: phone.trim(),
      plan: currentPlan.name,
      startDate: startDate,
      expiryDate: calculatedExpiryIso,
      dateOfBirth: dateOfBirth || undefined,
      status: 'ACTIVE',
      daysLeft: 0,
      relativeNote: '',
      gender: gender,
      age: Number(age) || 25,
      address: address.trim(),
      rfidTag: rfidTag.trim(),
      notes: remarks.trim(),
    };

    const newPayment: PaymentInput | undefined =
      currentPlan.price > 0
        ? {
            planDescription: `${currentPlan.name} (Enrollment)`,
            amount: currentPlan.price,
            method: paymentMode,
            subMethodDetails: paymentMode === 'UPI' ? '' : paymentMode,
            notes: remarks.trim() || 'Initial membership enrollment dues',
          }
        : undefined;

    setSubmitting(true);
    try {
      await onSaveMember(newMember, newPayment, sendTelegram);
      setFullName('');
      setPhone('');
      setEmail('');
      setAddress('');
      setRfidTag('');
      setRemarks('');
      setDateOfBirth('');
      onClose();
    } catch (err: any) {
      onShowToast(err?.message || 'Failed to save member', 'Enrollment Error', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-surface-container-lowest rounded-2xl max-w-2xl w-full p-6 shadow-2xl relative max-h-[90vh] flex flex-col overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-surface-container shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary-fixed text-on-primary-fixed flex items-center justify-center">
              <span className="material-symbols-outlined text-[24px]">person_add</span>
            </div>
            <div>
              <h3 className="font-headline-md text-headline-md text-on-surface font-bold">New Athlete Enrollment</h3>
              <p className="font-body-sm text-body-sm text-secondary">Capture essential details to activate access card &amp; record dues</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-secondary hover:text-on-surface hover:bg-surface-container transition-colors"
            type="button"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto py-4 space-y-5 no-scrollbar pr-1">
          {/* Section 1: Demographics */}
          <div>
            <div className="flex items-center gap-2 font-headline-sm text-sm text-primary font-bold uppercase tracking-wider mb-2">
              <span className="material-symbols-outlined text-[18px]">badge</span>
              <span>1. Athlete Personal Details</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-label-sm text-label-sm text-secondary uppercase mb-1">
                  Full Name <span className="text-error">*</span>
                </label>
                <input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full name"
                  required
                  className="w-full h-10 px-3 bg-surface-container-low text-on-surface rounded-lg font-body-md text-body-md focus:outline-none focus:ring-2 focus:ring-primary/20 border border-surface-container"
                  type="text"
                />
              </div>
              <div>
                <label className="block font-label-sm text-label-sm text-secondary uppercase mb-1">
                  Mobile Number (+91) <span className="text-error">*</span>
                </label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  required
                  className="w-full h-10 px-3 bg-surface-container-low text-on-surface rounded-lg font-body-md text-body-md focus:outline-none focus:ring-2 focus:ring-primary/20 border border-surface-container"
                  type="tel"
                />
              </div>
              <div>
                <label className="block font-label-sm text-label-sm text-secondary uppercase mb-1">Email Address</label>
                <input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com (optional)"
                  className="w-full h-10 px-3 bg-surface-container-low text-on-surface rounded-lg font-body-md text-body-md focus:outline-none focus:ring-2 focus:ring-primary/20 border border-surface-container"
                  type="email"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-label-sm text-label-sm text-secondary uppercase mb-1">Age</label>
                  <input
                    value={age}
                    onChange={(e) => setAge(e.target.value ? Number(e.target.value) : '')}
                    className="w-full h-10 px-3 bg-surface-container-low text-on-surface rounded-lg font-body-md text-body-md focus:outline-none focus:ring-2 focus:ring-primary/20 border border-surface-container"
                    type="number"
                    min="14"
                    max="80"
                  />
                </div>
                <div>
                  <label className="block font-label-sm text-label-sm text-secondary uppercase mb-1">Gender</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as any)}
                    className="w-full h-10 px-2 bg-surface-container-low text-on-surface rounded-lg font-body-md text-body-md focus:outline-none focus:ring-2 focus:ring-primary/20 border border-surface-container"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-label-sm text-label-sm text-secondary uppercase mb-1">Residential Address</label>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Street, area, city"
                  className="w-full h-10 px-3 bg-surface-container-low text-on-surface rounded-lg font-body-md text-body-md focus:outline-none focus:ring-2 focus:ring-primary/20 border border-surface-container"
                  type="text"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Membership Plan Selection */}
          <div>
            <div className="flex items-center justify-between font-headline-sm text-sm text-primary font-bold uppercase tracking-wider mb-2">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px]">card_membership</span>
                <span>2. Select Membership Package</span>
              </div>
              <span className="text-xs normal-case text-tertiary bg-emerald-50 px-2 py-0.5 rounded font-semibold">
                Includes All Gym Zones
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {availablePlans.map((plan) => {
                const isSelected = selectedPlanId === plan.id;
                return (
                  <div
                    key={plan.id}
                    onClick={() => setSelectedPlanId(plan.id)}
                    className={`p-3 rounded-xl cursor-pointer transition-all border ${isSelected
                        ? 'bg-primary-fixed/40 border-primary text-on-surface ring-1 ring-primary'
                        : 'bg-surface-container-low border-surface-container hover:bg-surface-container text-on-surface'
                      }`}
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="font-semibold text-sm flex items-center gap-1.5">
                          <span>{plan.name}</span>
                          {plan.popularBadge && (
                            <span className="text-[10px] bg-primary text-on-primary px-1.5 py-0.2 rounded-full font-bold">
                              {plan.popularBadge}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-secondary mt-0.5">{plan.durationMonths} Month(s) Validity</div>
                      </div>
                      <div className={`w-4 h-4 rounded-full flex items-center justify-center ${isSelected ? 'bg-primary text-on-primary' : 'border border-secondary'
                        }`}>
                        {isSelected && <span className="material-symbols-outlined text-[12px]">check</span>}
                      </div>
                    </div>
                    <div className="font-headline-md text-headline-md text-primary font-bold mt-2">
                      ₹{plan.price.toLocaleString('en-IN')}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3 bg-surface-container-low p-3 rounded-xl border border-surface-container">
              <div>
                <label className="block font-label-sm text-label-sm text-secondary uppercase mb-1">Start Date</label>
                <input
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-10 px-3 bg-surface-container-lowest text-on-surface font-body-sm text-body-sm rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 border border-surface-container"
                  type="date"
                />
              </div>
              <div>
                <label className="block font-label-sm text-label-sm text-secondary uppercase mb-1">Calculated Expiry</label>
                <div className="h-10 px-3 bg-surface-container text-on-surface font-semibold text-sm rounded-lg flex items-center justify-between border border-surface-container">
                  <span>{formattedExpiry}</span>
                  <span className="material-symbols-outlined text-tertiary text-[18px]">verified</span>
                </div>
              </div>
            </div>
          </div>

          {/* Section 3: RFID Badge & Desk Payment */}
          <div>
            <div className="flex items-center gap-2 font-headline-sm text-sm text-primary font-bold uppercase tracking-wider mb-2">
              <span className="material-symbols-outlined text-[18px]">payments</span>
              <span>3. Badge &amp; Dues Settlement</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-label-sm text-label-sm text-secondary uppercase mb-1">RFID Access Badge ID</label>
                <div className="flex gap-2">
                  <input
                    value={rfidTag}
                    onChange={(e) => setRfidTag(e.target.value)}
                    placeholder="Badge number (optional)"
                    className="flex-1 h-10 px-3 bg-surface-container-low text-on-surface rounded-lg font-body-sm text-body-sm focus:outline-none focus:ring-2 focus:ring-primary/20 border border-surface-container"
                  />
                </div>
              </div>

              <div>
                <label className="block font-label-sm text-label-sm text-secondary uppercase mb-1">Payment Mode</label>
                <select
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value as any)}
                  className="w-full h-10 px-3 bg-surface-container-low text-on-surface rounded-lg font-body-md text-body-md focus:outline-none focus:ring-2 focus:ring-primary/20 border border-surface-container"
                >
                  <option value="UPI">UPI / QR Code (PhonePe, GPay)</option>
                  <option value="CASH">Cash at Desk Counter</option>
                  <option value="CARD">Debit / Credit Card (POS Terminal)</option>
                  <option value="NETBANKING">Direct Bank Transfer</option>
                </select>
              </div>
            </div>

            <div className="mt-3">
              <label className="block font-label-sm text-label-sm text-secondary uppercase mb-1">Desk Remarks / Health Notes</label>
              <input
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Optional notes"
                className="w-full h-10 px-3 bg-surface-container-low text-on-surface rounded-lg font-body-sm text-body-sm focus:outline-none focus:ring-2 focus:ring-primary/20 border border-surface-container"
                type="text"
              />
            </div>

            <div className="flex items-center gap-2 pt-3">
              <input
                id="send-telegram"
                checked={sendTelegram}
                onChange={(e) => setSendTelegram(e.target.checked)}
                className="w-4 h-4 accent-primary rounded cursor-pointer"
                type="checkbox"
              />
              <label htmlFor="send-telegram" className="font-body-sm text-body-sm text-on-surface cursor-pointer">
                Send automated Telegram welcome message &amp; digital invoice
              </label>
            </div>
          </div>

          {/* Footer Submit */}
          <div className="flex items-center justify-between pt-4 border-t border-surface-container">
            <div className="flex flex-col">
              <span className="text-xs text-secondary">Payable Amount:</span>
              <span className="text-xl font-bold text-primary font-kpi-metric">
                ₹{currentPlan.price.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary font-label-md font-bold transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">verified</span>
                <span>{submitting ? 'Saving...' : 'Save Athlete & Issue Badge'}</span>
              </button>
            </div>
          </div>
        </form>

      </div>
    </div>
  );
};

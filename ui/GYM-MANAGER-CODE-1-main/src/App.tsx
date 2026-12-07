import React, { useState, useEffect, useCallback } from 'react';
import {
  AppSettings,
  Member,
  MembershipPlan,
  NavigationTab,
  NotificationLogEntry,
  PaymentInput,
  PaymentTransaction,
  ToastMessage,
} from './types';
import { api } from './services/api';
import { AuthProvider, useAuth } from './auth/AuthContext';
import ErrorBoundary from './components/ErrorBoundary';
import LoginView from './views/LoginView';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { Toast } from './components/Toast';

// Modals
import { AddMemberModal } from './components/modals/AddMemberModal';
import { RecordPaymentModal } from './components/modals/RecordPaymentModal';
import { RenewalDrawer } from './components/modals/RenewalDrawer';
import { MemberProfileModal } from './components/modals/MemberProfileModal';
import { ReceiptModal } from './components/modals/ReceiptModal';
import { ReminderModal } from './components/modals/ReminderModal';

// Views
import { OverviewView } from './views/OverviewView';
import { MembersView } from './views/MembersView';
import { PaymentsView } from './views/PaymentsView';
import { ExpiringView } from './views/ExpiringView';
import { MembershipPlansView } from './views/MembershipPlansView';
import { ReportsView } from './views/ReportsView';
import { SettingsView } from './views/SettingsView';

/** Tabs that only the Owner may see or open (the "Finance" area). */
const FINANCE_TABS: NavigationTab[] = ['payments', 'reports'];

function GymApp() {
  const { role, canViewFinance, logout } = useAuth();
  const [requestedTab, setCurrentTab] = useState<NavigationTab>('overview');
  // Defence in depth: even if state is forced to a finance tab, an Employee
  // is shown the Overview. (The server also refuses the data with 403.)
  const currentTab: NavigationTab =
    !canViewFinance && FINANCE_TABS.includes(requestedTab) ? 'overview' : requestedTab;
  const [members, setMembers] = useState<Member[]>([]);
  const [payments, setPayments] = useState<PaymentTransaction[]>([]);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [notifications, setNotifications] = useState<NotificationLogEntry[]>([]);
  const [telegramConfigured, setTelegramConfigured] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Modal State
  const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);
  const [isRecordPaymentOpen, setIsRecordPaymentOpen] = useState(false);
  const [prefilledPaymentMember, setPrefilledPaymentMember] = useState<Member | null>(null);
  const [prefilledPaymentAmount, setPrefilledPaymentAmount] = useState<number | undefined>(undefined);
  const [selectedMemberForRenewal, setSelectedMemberForRenewal] = useState<Member | null>(null);
  const [selectedMemberForProfile, setSelectedMemberForProfile] = useState<Member | null>(null);
  const [selectedMemberForReminder, setSelectedMemberForReminder] = useState<Member | null>(null);
  const [selectedPaymentForReceipt, setSelectedPaymentForReceipt] = useState<PaymentTransaction | null>(null);

  const showToast = useCallback(
    (message: string, title?: string, type: 'success' | 'info' | 'warning' | 'error' = 'info') => {
      const id = `toast-${Date.now()}-${Math.random()}`;
      const newToast: ToastMessage = { id, message, title, type };
      setToasts((prev) => [...prev, newToast]);

      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  const loadFromBackend = useCallback(async () => {
    try {
      setIsLoading(true);
      setBackendError(null);
      const data = await api.bootstrap();
      setMembers(data.members);
      setPayments(data.payments);
      setPlans(data.plans);
      setSettings(data.settings);
      setNotifications(data.notifications);
      setTelegramConfigured(data.telegramConfigured);
    } catch (err: any) {
      const msg = err?.message || 'Unable to connect to Python backend API.';
      setBackendError(msg);
      showToast(msg, 'Backend Connection Error', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadFromBackend();
  }, [loadFromBackend]);

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Add Member -> Python SQLite + Telegram Welcome
  const handleSaveMember = async (
    newMember: Member,
    newPayment?: PaymentInput,
    sendTelegram: boolean = true
  ) => {
    const res = await api.createMember({
      name: newMember.name,
      email: newMember.email,
      phone: newMember.phone,
      plan: newMember.plan,
      startDate: newMember.startDate,
      expiryDate: newMember.expiryDate,
      dateOfBirth: newMember.dateOfBirth,
      age: newMember.age,
      gender: newMember.gender,
      address: newMember.address,
      rfidTag: newMember.rfidTag,
      notes: newMember.notes,
      payment: newPayment,
      sendTelegram,
    });

    setMembers((prev) => [res.member, ...prev]);
    if (res.payment) {
      setPayments((prev) => [res.payment!, ...prev]);
    }

    if (sendTelegram) {
      if (res.telegram.sent) {
        showToast(`Enrolled ${res.member.name} (#${res.member.id}) & sent Telegram welcome message!`, 'Success', 'success');
      } else {
        showToast(`Enrolled ${res.member.name} (#${res.member.id}). Telegram: ${res.telegram.detail}`, 'Saved (Telegram Info)', 'warning');
      }
    } else {
      showToast(`Enrolled ${res.member.name} (#${res.member.id}) in SQLite database!`, 'Success', 'success');
    }
  };

  // Record Payment -> Python SQLite + Telegram Receipt
  const handleSavePayment = async (
    payment: PaymentInput,
    sendTelegram: boolean = true
  ): Promise<PaymentTransaction> => {
    const res = await api.createPayment({ payment, sendTelegram });
    setPayments((prev) => [res.payment, ...prev]);
    setMembers((prev) => prev.map((m) => (m.id === res.member.id ? res.member : m)));

    if (sendTelegram && res.telegram.sent) {
      showToast(
        `Recorded ₹${res.payment.amount.toLocaleString('en-IN')} & sent Telegram receipt!`,
        'Payment Logged',
        'success'
      );
    } else if (sendTelegram && !res.telegram.sent) {
      showToast(
        `Recorded ₹${res.payment.amount.toLocaleString('en-IN')}. Telegram: ${res.telegram.detail}`,
        'Payment Logged',
        'warning'
      );
    } else {
      showToast(
        `Recorded payment of ₹${res.payment.amount.toLocaleString('en-IN')} for ${res.payment.memberName}!`,
        'Payment Logged',
        'success'
      );
    }
    return res.payment;          // the receipt must show the SERVER-assigned receipt number
  };

  // Renew Membership -> Python SQLite + Telegram Renewal Notice
  const handleConfirmRenewal = async (
    updatedMember: Member,
    newPayment: PaymentInput,
    sendTelegram: boolean = true
  ) => {
    const res = await api.renewMember(updatedMember.id, {
      plan: updatedMember.plan,
      expiryDate: updatedMember.expiryDate,
      payment: newPayment,
      sendTelegram,
    });

    setMembers((prev) => prev.map((m) => (m.id === res.member.id ? res.member : m)));
    if (res.payment) {
      setPayments((prev) => [res.payment!, ...prev]);
    }

    if (sendTelegram && res.telegram.sent) {
      showToast(`Membership renewed for ${res.member.name} & Telegram receipt sent!`, 'Renewed', 'success');
    } else if (sendTelegram) {
      showToast(`Membership renewed for ${res.member.name}. Telegram: ${res.telegram.detail}`, 'Renewed', 'warning');
    } else {
      showToast(`Membership renewed for ${res.member.name}!`, 'Renewed', 'success');
    }
  };

  // Delete Member -> Python SQLite
  const handleDeleteMember = async (member: Member) => {
    try {
      await api.deleteMember(member.id);
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      setSelectedMemberForProfile(null);
      showToast(`Deleted member ${member.name} (#${member.id}).`, 'Member Deleted', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to delete member', 'Error', 'error');
      throw err;
    }
  };

  // Process Refund Reversal
  const handleRefundPayment = async (paymentId: string) => {
    try {
      const res = await api.refundPayment(paymentId);
      setPayments(res.payments);
      showToast(`Refund reversal processed for #${paymentId}.`, 'Refunded', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to process refund', 'Error', 'error');
    }
  };

  // Update Plans
  const handleUpdatePlans = async (newPlans: MembershipPlan[]) => {
    try {
      const res = await api.savePlans(newPlans);
      setPlans(res.plans);
    } catch (err: any) {
      showToast(err?.message || 'Failed to save membership plans', 'Error', 'error');
    }
  };

  // Save Settings
  const handleSaveSettings = async (nextSettings: Partial<AppSettings>) => {
    try {
      const res = await api.saveSettings(nextSettings);
      setSettings(res.settings);
      showToast('System settings & Telegram configuration saved!', 'Settings Saved', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save settings', 'Error', 'error');
    }
  };

  // Send Custom Telegram Message or Receipt
  const handleSendTelegram = async (payload: {
    memberId?: string;
    message?: string;
    type?: 'custom' | 'receipt';
    paymentId?: string;
  }) => {
    try {
      const res = await api.sendTelegramNotification(payload);
      showToast(res.detail || 'Telegram message sent!', 'Telegram Bot', 'success');
      return true;
    } catch (err: any) {
      showToast(err?.message || 'Failed to send Telegram message', 'Telegram Error', 'error');
      return false;
    }
  };

  // Trigger Expiry Check / Batch Telegram Reminders
  const handleRunExpiryCheck = async (mode: 'scheduler' | 'expiring_pool' = 'expiring_pool') => {
    try {
      const res = await api.runExpiryCheck({ mode });   // respects the duplicate log (no re-spamming)
      showToast(res.detail, 'Telegram Scheduler', res.sentCount > 0 ? 'success' : 'info');
      await loadFromBackend();
    } catch (err: any) {
      showToast(err?.message || 'Failed to run Telegram expiry check', 'Telegram Error', 'error');
    }
  };

  const openRenewWithMember = (memberOrName?: any) => {
    if (memberOrName && typeof memberOrName === 'object' && memberOrName.id) {
      const fullMember = members.find((m) => m.id === memberOrName.id) || memberOrName;
      setSelectedMemberForRenewal(fullMember);
    } else if (members.length > 0) {
      const expiringOne = members.find((m) => m.status === 'EXPIRING' || m.status === 'EXPIRED') || members[0];
      setSelectedMemberForRenewal(expiringOne);
    } else {
      showToast('No members available to renew yet. Enroll a member first.', 'Info', 'info');
    }
  };

  const openRecordPaymentWithMember = (member?: Member, amount?: number) => {
    setPrefilledPaymentMember(member || null);
    setPrefilledPaymentAmount(amount);
    setIsRecordPaymentOpen(true);
  };

  const expiringCount = members.filter((m) => m.status === 'EXPIRING' || m.status === 'EXPIRED').length;

  return (
    <div className="bg-surface font-body-md text-on-surface antialiased min-h-screen">
      {/* Sidebar Navigation */}
      <Sidebar
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        canViewFinance={canViewFinance}
        gymName={settings?.gymName || 'Gym Manager'}
        role={role}
        onLogout={() => { void logout(); }}
        expiringCount={expiringCount}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      {/* Main Container */}
      <div className="lg:pl-64 min-h-screen flex flex-col">
        {/* Top Header */}
        <Header
          onOpenMobileNav={() => setMobileNavOpen(true)}
          role={role}
          canViewFinance={canViewFinance}
          onLogout={() => { void logout(); }}
          members={members}
          notifications={notifications}
          telegramConfigured={telegramConfigured}
          onSelectMember={(m) => setSelectedMemberForProfile(m)}
          onOpenAddMember={() => setIsAddMemberOpen(true)}
          onOpenRecordPayment={() => openRecordPaymentWithMember()}
          onShowToast={showToast}
        />

        {/* Content View Area */}
        <main className="w-full flex-1 pt-16 bg-surface pb-12">
          {backendError && (
            <div className="max-w-[1600px] mx-auto px-space-md lg:px-space-xl pt-4">
              <div className="p-3 rounded-xl bg-error-container text-on-error-container flex items-center justify-between gap-3 text-sm">
                <span>
                  <strong>Backend Offline:</strong> {backendError}. Start the Python server with{' '}
                  <code className="font-mono font-bold">python server.py</code>.
                </span>
                <button
                  onClick={loadFromBackend}
                  type="button"
                  className="px-3 py-1 rounded-lg bg-surface-container-lowest text-on-surface font-semibold text-xs cursor-pointer"
                >
                  Retry
                </button>
              </div>
            </div>
          )}

          {isLoading && members.length === 0 ? (
            <div className="flex items-center justify-center py-24 text-secondary text-sm">
              Loading gym data...
            </div>
          ) : (
            <>
              {currentTab === 'overview' && (
                <OverviewView
                  members={members}
                  payments={payments}
                  canViewFinance={canViewFinance}
                  telegramConfigured={telegramConfigured}
                  onNavigate={setCurrentTab}
                  onOpenAddMember={() => setIsAddMemberOpen(true)}
                  onOpenRecordPayment={() => openRecordPaymentWithMember()}
                  onOpenRenewModal={openRenewWithMember}
                  onOpenReminderModal={(m) => setSelectedMemberForReminder(m)}
                  onSendBulkTelegram={() => handleRunExpiryCheck('expiring_pool')}
                  onShowReceipt={(p) => setSelectedPaymentForReceipt(p)}
                  onShowToast={showToast}
                />
              )}

              {currentTab === 'members' && (
                <MembersView
                  members={members}
                  plans={plans}
                  onOpenAddMember={() => setIsAddMemberOpen(true)}
                  onOpenRenewModal={openRenewWithMember}
                  onOpenProfile={(m) => setSelectedMemberForProfile(m)}
                  onSendBulkTelegram={() => handleRunExpiryCheck('expiring_pool')}
                  onShowToast={showToast}
                />
              )}

              {canViewFinance && currentTab === 'payments' && (
                <PaymentsView
                  payments={payments}
                  onOpenRecordPayment={() => openRecordPaymentWithMember()}
                  onOpenRenewModal={openRenewWithMember}
                  onShowReceipt={(p) => setSelectedPaymentForReceipt(p)}
                  onRefundPayment={handleRefundPayment}
                  onShowToast={showToast}
                />
              )}

              {currentTab === 'expiring-memberships' && (
                <ExpiringView
                  members={members}
                  plans={plans}
                  canViewFinance={canViewFinance}
                  telegramConfigured={telegramConfigured}
                  onOpenRenewModal={openRenewWithMember}
                  onOpenReminderModal={(m) => setSelectedMemberForReminder(m)}
                  onSendTelegram={(memberId, message) =>
                    handleSendTelegram({ memberId, message, type: 'custom' })
                  }
                  onRunExpiryCheck={(mode) => handleRunExpiryCheck(mode)}
                  onShowToast={showToast}
                />
              )}

              {currentTab === 'membership-plans' && (
                <MembershipPlansView
                  plans={plans}
                  members={members}
                  canEdit={canViewFinance}
                  onUpdatePlans={handleUpdatePlans}
                  onShowToast={showToast}
                />
              )}

              {canViewFinance && currentTab === 'reports' && (
                <ReportsView
                  payments={payments}
                  members={members}
                  onShowToast={showToast}
                />
              )}

              {currentTab === 'settings' && (
                <SettingsView
                  settings={settings}
                  isOwner={canViewFinance}
                  telegramConfigured={telegramConfigured}
                  onSaveSettings={handleSaveSettings}
                  onTestTelegram={() =>
                    handleSendTelegram({
                      message: 'Test alert from Gym Manager: Telegram Bot connected!',
                      type: 'custom',
                    })
                  }
                  onRunExpiryCheck={() => handleRunExpiryCheck('scheduler')}
                  onReloadData={loadFromBackend}
                  onShowToast={showToast}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Global Modals & Drawers */}
      <AddMemberModal
        isOpen={isAddMemberOpen}
        plans={plans}
        onClose={() => setIsAddMemberOpen(false)}
        onSaveMember={handleSaveMember}
        onShowToast={showToast}
      />

      <RecordPaymentModal
        isOpen={isRecordPaymentOpen}
        plans={plans}
        onClose={() => {
          setIsRecordPaymentOpen(false);
          setPrefilledPaymentMember(null);
        }}
        members={members}
        prefilledMember={prefilledPaymentMember}
        prefilledAmount={prefilledPaymentAmount}
        onSavePayment={handleSavePayment}
        onShowToast={showToast}
        onPrintReceipt={(p) => setSelectedPaymentForReceipt(p)}
      />

      <RenewalDrawer
        isOpen={Boolean(selectedMemberForRenewal)}
        member={selectedMemberForRenewal}
        plans={plans}
        onClose={() => setSelectedMemberForRenewal(null)}
        onConfirmRenewal={handleConfirmRenewal}
        onShowToast={showToast}
      />

      <MemberProfileModal
        isOpen={Boolean(selectedMemberForProfile)}
        member={selectedMemberForProfile}
        canViewFinance={canViewFinance}
        onClose={() => setSelectedMemberForProfile(null)}
        onRenew={(m) => openRenewWithMember(m)}
        onDelete={handleDeleteMember}
        onShowToast={showToast}
      />

      <ReceiptModal
        isOpen={Boolean(selectedPaymentForReceipt)}
        payment={selectedPaymentForReceipt}
        settings={settings}
        onClose={() => setSelectedPaymentForReceipt(null)}
        onSendTelegramReceipt={(payment) =>
          handleSendTelegram({ type: 'receipt', paymentId: payment.id, memberId: payment.memberId })
        }
        onShowToast={showToast}
      />

      <ReminderModal
        isOpen={Boolean(selectedMemberForReminder)}
        member={selectedMemberForReminder}
        onClose={() => setSelectedMemberForReminder(null)}
        onSendTelegram={(memberId, message) =>
          handleSendTelegram({ memberId, message, type: 'custom' })
        }
        onShowToast={showToast}
      />

      {/* Toast Messenger */}
      <Toast toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

/** Shows the login screen unless there is a valid session. */
function AuthGate() {
  const { status } = useAuth();
  if (status === 'checking') {
    return <div className="min-h-screen flex items-center justify-center text-on-surface-variant">Loading…</div>;
  }
  return status === 'signedIn' ? <GymApp /> : <LoginView />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AuthGate />
      </AuthProvider>
    </ErrorBoundary>
  );
}

export type NavigationTab =
  | 'overview'
  | 'members'
  | 'membership-plans'
  | 'payments'
  | 'expiring-memberships'
  | 'reports'
  | 'settings';

export type MemberStatus = 'ACTIVE' | 'EXPIRING' | 'EXPIRED';

export interface Member {
  id: string; // e.g. "1"
  name: string;
  email: string;
  phone: string;
  plan: string;
  startDate: string; // "YYYY-MM-DD"
  expiryDate: string; // "YYYY-MM-DD"
  dateOfBirth?: string; // "YYYY-MM-DD"
  status: MemberStatus;
  daysLeft: number;
  relativeNote: string;
  avatarUrl?: string;
  gender?: 'Male' | 'Female' | 'Other';
  age?: number;
  address?: string;
  rfidTag?: string;
  isVIP?: boolean;
  ltv?: number; // Total spent in INR. Only sent to the Owner.
  renewalsCount?: number;
  lastCheckIn?: string; // e.g. "Yesterday, 6:30 PM"
  checkInStreak?: string; // e.g. "5 d/wk"
  notes?: string;
}

export type PaymentMethod = 'UPI' | 'CASH' | 'CARD' | 'NETBANKING';
export type PaymentStatus = 'COMPLETED' | 'REFUNDED' | 'PENDING';

export interface PaymentTransaction {
  id: string; // e.g. "REC-2026-884"
  memberId: string;
  memberName: string;
  memberPhone: string;
  planDescription: string;
  amount: number;
  date: string; // "YYYY-MM-DD"
  time: string; // "11:42 AM"
  method: PaymentMethod;
  subMethodDetails?: string; // e.g. "PhonePe", "HDFC (4012)", "Cash Counter"
  status: PaymentStatus;
  invoiceUrl?: string;
  notes?: string;
}

/** What the client may send when recording money. The server assigns the
 *  receipt id, date, time and status, and looks up the member's name/phone. */
export interface PaymentInput {
  memberId?: string;
  amount: number;
  method: PaymentMethod;
  planDescription: string;
  subMethodDetails?: string;
  notes?: string;
}

export type Role = 'owner' | 'employee';

export interface MembershipPlan {
  id: string;
  name: string;
  durationMonths: number;
  price: number;
  popularBadge?: string;
  features: string[];
  activeSubscribers: number;
}

export interface AppSettings {
  gymName: string;
  branch: string;
  gstin: string;
  upiId: string;
  turnstileIp: string;
  autoSyncInterval: string;
  telegramActive: boolean;
  turnstileStrictLock: boolean;
}

export interface NotificationLogEntry {
  id: number;
  member_id: number;
  member_name: string;
  member_phone: string;
  days_before: number;
  expiry_date: string;
  sent_at: string;
}

export interface ToastMessage {
  id: string;
  title?: string;
  message: string;
  type?: 'success' | 'info' | 'warning' | 'error';
}

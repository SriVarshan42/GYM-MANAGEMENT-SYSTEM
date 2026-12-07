import {
  AppSettings, Member, MembershipPlan, NotificationLogEntry, PaymentInput, PaymentTransaction, Role,
} from '../types';

export interface BootstrapResponse {
  members: Member[];
  payments: PaymentTransaction[];
  plans: MembershipPlan[];
  settings: AppSettings;
  notifications: NotificationLogEntry[];
  telegramConfigured: boolean;
}

export interface TelegramSendResult {
  sent: boolean;
  detail: string;
}

export interface SessionInfo {
  role: Role;
  canViewFinance: boolean;
  expiresAt: number;
  idleMinutes: number;
  token?: string;
}

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code = '') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// ---- session token: sessionStorage = cleared when the tab/browser is closed ----
const TOKEN_KEY = 'gym.session';
export const tokenStore = {
  get(): string | null {
    try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  set(token: string): void {
    try { sessionStorage.setItem(TOKEN_KEY, token); } catch { /* private mode */ }
  },
  clear(): void {
    try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
  },
};

/** Called when the server says the session is no longer valid (401). */
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null): void {
  onUnauthorized = fn;
}

async function request<T>(url: string, options: RequestInit = {}, opts: { auth?: boolean } = {}): Promise<T> {
  const { auth = true } = opts;
  const headers: Record<string, string> = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...((options.headers as Record<string, string>) || {}),   // (the old code let `...options` overwrite this)
  };
  const token = tokenStore.get();
  if (auth && token) headers.Authorization = `Bearer ${token}`;

  let resp: Response;
  try {
    resp = await fetch(url, { ...options, headers });
  } catch {
    throw new ApiError('Cannot reach the server. Is the Gym Manager server running?', 0, 'network');
  }

  const text = await resp.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: resp.ok ? '' : `Server error (${resp.status})` };
  }

  if (!resp.ok) {
    if (resp.status === 401 && auth) {
      tokenStore.clear();
      onUnauthorized?.();
    }
    throw new ApiError(data?.error || data?.detail || `Request failed (${resp.status})`, resp.status, data?.code);
  }
  return data as T;
}

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const api = {
  // ---- auth ----
  login(role: Role, password: string): Promise<SessionInfo> {
    return request<SessionInfo>('/api/auth/login', json('POST', { role, password }), { auth: false });
  },
  me(): Promise<SessionInfo> {
    return request<SessionInfo>('/api/auth/me');
  },
  logout(): Promise<{ ok: boolean }> {
    return request('/api/auth/logout', json('POST', {}));
  },
  changePassword(payload: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
    target?: Role;
  }): Promise<{ ok: boolean; message: string }> {
    return request('/api/auth/change-password', json('POST', payload));
  },

  // ---- data ----
  bootstrap(): Promise<BootstrapResponse> {
    return request<BootstrapResponse>('/api/bootstrap');
  },

  createMember(payload: {
    name: string;
    email?: string;
    phone: string;
    plan: string;
    startDate: string;
    expiryDate: string;
    dateOfBirth?: string;
    age?: number;
    gender?: string;
    address?: string;
    rfidTag?: string;
    notes?: string;
    payment?: PaymentInput;
    sendTelegram?: boolean;
  }): Promise<{ member: Member; payment: PaymentTransaction | null; telegram: TelegramSendResult }> {
    return request('/api/members', json('POST', payload));
  },

  deleteMember(memberId: string): Promise<{ deleted: boolean }> {
    return request(`/api/members/${encodeURIComponent(memberId)}`, { method: 'DELETE' });
  },

  renewMember(
    memberId: string,
    payload: { plan: string; expiryDate: string; payment: PaymentInput; sendTelegram: boolean }
  ): Promise<{ member: Member; payment: PaymentTransaction | null; telegram: TelegramSendResult }> {
    return request(`/api/members/${encodeURIComponent(memberId)}/renew`, json('POST', payload));
  },

  createPayment(payload: {
    payment: PaymentInput;
    sendTelegram: boolean;
  }): Promise<{ payment: PaymentTransaction; member: Member; telegram: TelegramSendResult }> {
    return request('/api/payments', json('POST', payload));
  },

  refundPayment(paymentId: string): Promise<{ ok: boolean; payments: PaymentTransaction[] }> {
    return request(`/api/payments/${encodeURIComponent(paymentId)}/refund`, json('POST', {}));
  },

  savePlans(plans: MembershipPlan[]): Promise<{ plans: MembershipPlan[] }> {
    return request('/api/plans', json('PUT', { plans }));
  },

  saveSettings(settings: Partial<AppSettings>): Promise<{ settings: AppSettings }> {
    return request('/api/settings', json('PUT', settings));
  },

  sendTelegramNotification(payload: {
    memberId?: string;
    message?: string;
    type?: 'custom' | 'receipt';
    paymentId?: string;
  }): Promise<{ ok: boolean; detail: string }> {
    return request('/api/notifications/send', json('POST', payload));
  },

  runExpiryCheck(payload: {
    mode?: 'scheduler' | 'expiring_pool';
    force?: boolean;
  }): Promise<{ ok: boolean; sentCount: number; detail: string }> {
    return request('/api/notifications/expiry-check', json('POST', payload));
  },

  getBackup(): Promise<Record<string, unknown>> {
    return request('/api/backup');
  },
};

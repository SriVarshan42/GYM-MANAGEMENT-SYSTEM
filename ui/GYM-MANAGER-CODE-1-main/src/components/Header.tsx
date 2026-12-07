import React, { useState, useEffect, useRef } from 'react';
import { Member, NotificationLogEntry, Role } from '../types';
import { formatLongDate } from '../utils/dates';

interface HeaderProps {
  onOpenMobileNav: () => void;
  role: Role | null;
  canViewFinance: boolean;
  onLogout: () => void;
  members: Member[];
  notifications?: NotificationLogEntry[];
  telegramConfigured?: boolean;
  onSelectMember: (member: Member) => void;
  onOpenAddMember: () => void;
  onOpenRecordPayment: () => void;
  onShowToast: (msg: string, title?: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenMobileNav,
  role,
  canViewFinance,
  onLogout,
  members,
  notifications = [],
  telegramConfigured = false,
  onSelectMember,
  onOpenAddMember,
  onOpenRecordPayment,
  onShowToast
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Global Cmd+K / Ctrl+K listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotificationsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const searchResults = searchQuery.trim()
    ? members.filter(m => 
        m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.phone.includes(searchQuery) ||
        m.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.plan.toLowerCase().includes(searchQuery.toLowerCase())
      ).slice(0, 5)
    : [];

  return (
    <header className="fixed top-0 left-0 lg:left-64 right-0 z-40 bg-surface/85 backdrop-blur-md shadow-[0_1px_8px_rgba(0,0,0,0.04)] border-b border-surface-container/60">
      <div className="h-16 w-full px-space-md lg:px-space-lg flex items-center justify-between gap-space-md">
        
        {/* Left Section: Mobile Menu + Search */}
        <div className="flex items-center gap-space-md flex-1 max-w-xl">
          <button
            onClick={onOpenMobileNav}
            className="lg:hidden p-2 rounded-lg text-secondary hover:bg-surface-container transition-colors"
            type="button"
            aria-label="Open navigation menu"
          >
            <span className="material-symbols-outlined text-[24px]">menu</span>
          </button>

          <div className="relative w-full max-w-sm">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]">
              search
            </span>
            <input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              onFocus={() => setSearchOpen(true)}
              className="w-full pl-9 pr-12 py-1.5 bg-surface-container-lowest text-on-surface placeholder:text-secondary font-body-sm text-body-sm rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 shadow-xs border border-surface-container"
              placeholder="Search members, phone, ID..."
              type="text"
            />
            <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-label-sm font-semibold text-secondary bg-surface-container rounded pointer-events-none">
              ⌘K
            </kbd>

            {/* Quick Search Autocomplete Results Dropdown */}
            {searchOpen && searchQuery.trim().length > 0 && (
              <>
                <div 
                  className="fixed inset-0 z-20" 
                  onClick={() => setSearchOpen(false)} 
                />
                <div className="absolute top-full left-0 right-0 mt-2 bg-surface-container-lowest rounded-xl shadow-xl border border-surface-container overflow-hidden z-30">
                  <div className="p-2 text-[11px] font-label-sm text-secondary uppercase tracking-wider bg-surface-container-low border-b border-surface-container">
                    Matching Athletes ({searchResults.length})
                  </div>
                  {searchResults.length > 0 ? (
                    <div className="divide-y divide-surface-container-low">
                      {searchResults.map((m) => (
                        <div
                          key={m.id}
                          onClick={() => {
                            onSelectMember(m);
                            setSearchOpen(false);
                            setSearchQuery('');
                          }}
                          className="p-3 hover:bg-surface-container-low cursor-pointer flex items-center justify-between transition-colors"
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center font-bold text-xs text-primary">
                              {m.name.slice(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <div className="font-semibold text-sm text-on-surface">{m.name}</div>
                              <div className="text-xs text-secondary">{m.id} • {m.phone}</div>
                            </div>
                          </div>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            m.status === 'ACTIVE' 
                              ? 'bg-emerald-50 text-emerald-800'
                              : m.status === 'EXPIRING'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-rose-100 text-rose-900'
                          }`}>
                            {m.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-4 text-center text-sm text-secondary">
                      No members found matching &quot;{searchQuery}&quot;
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Demo status tag */}
          <span className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label-sm text-label-sm font-semibold shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
            {role === 'owner' ? 'Owner access' : 'Staff access'}
          </span>
        </div>

        {/* Right Section: Date, Notifications & Owner Profile */}
        <div className="flex items-center gap-space-md shrink-0">
          <div className="hidden md:flex items-center gap-1.5 text-on-surface-variant font-label-md text-label-md">
            <span className="material-symbols-outlined text-[18px]">calendar_today</span>
            <span>{formatLongDate()}</span>
          </div>

          {/* Quick Action Pill on Header */}
          <div className="hidden sm:flex items-center gap-1.5">
            <button
              onClick={onOpenAddMember}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary text-on-primary font-label-sm text-label-sm font-semibold hover:bg-primary-container shadow-xs transition-colors"
              type="button"
            >
              <span className="material-symbols-outlined text-[16px]">person_add</span>
              <span>+ Add</span>
            </button>
            <button
              onClick={onOpenRecordPayment}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-surface-container text-on-surface font-label-sm text-label-sm font-semibold hover:bg-surface-container-high transition-colors"
              type="button"
            >
              <span className="material-symbols-outlined text-[16px]">add_card</span>
              <span>Pay Dues</span>
            </button>
          </div>

          {/* Notifications Dropdown */}
          <div className="relative">
            <button
              aria-label="Notifications"
              onClick={() => setNotificationsOpen(!notificationsOpen)}
              className="relative p-2 rounded-lg text-on-surface-variant hover:bg-surface-container-high transition-colors"
              type="button"
            >
              <span className="material-symbols-outlined text-[22px]">notifications</span>
              {notifications.length > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-primary"></span>
              )}
            </button>

            {notificationsOpen && (
              <>
                <div 
                  className="fixed inset-0 z-20" 
                  onClick={() => setNotificationsOpen(false)} 
                />
                <div className="absolute right-0 mt-2 w-80 bg-surface-container-lowest rounded-xl shadow-xl border border-surface-container p-3 z-30">
                  <div className="flex items-center justify-between pb-2 border-b border-surface-container">
                    <span className="font-headline-sm text-sm font-bold text-on-surface">Reminder Activity</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary-fixed text-on-primary-fixed font-bold">
                      {telegramConfigured ? 'Bot ready' : 'Needs .env'}
                    </span>
                  </div>
                  <div className="py-1 max-h-72 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="p-3 text-xs text-on-surface-variant">
                        No reminders sent yet. Expiry reminders go out automatically at 30, 7, 5 and 1 days.
                      </p>
                    ) : (
                      notifications.slice(0, 8).map((n) => (
                        <div key={n.id} className="p-2 rounded-lg hover:bg-surface-container-low">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-on-surface">{n.member_name}</span>
                            <span className="text-on-surface-variant">{n.days_before}d reminder</span>
                          </div>
                          <p className="text-[11px] text-on-surface-variant">Expires {n.expiry_date} · sent {n.sent_at}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Signed-in user */}
          <div className="flex items-center gap-space-sm pl-space-xs">
            <div className="w-8 h-8 rounded-full bg-primary-fixed text-on-primary-fixed flex items-center justify-center ring-2 ring-primary/20">
              <span className="material-symbols-outlined text-[18px]">{canViewFinance ? 'admin_panel_settings' : 'badge'}</span>
            </div>
            <div className="hidden sm:flex flex-col text-left leading-tight">
              <span className="font-label-md text-label-md text-on-surface font-semibold">
                {role === 'owner' ? 'Owner' : 'Employee'}
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="font-label-sm text-label-sm text-on-surface-variant hover:text-primary text-left"
              >
                Sign out
              </button>
            </div>
          </div>

        </div>

      </div>
    </header>
  );
};

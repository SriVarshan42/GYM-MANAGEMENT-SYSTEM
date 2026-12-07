import React from 'react';
import { NavigationTab, Role } from '../types';

interface SidebarProps {
  currentTab: NavigationTab;
  onSelectTab: (tab: NavigationTab) => void;
  /** Finance tabs (Payments, Reports) exist ONLY in the Owner's menu. */
  canViewFinance: boolean;
  /** Club name from Settings (no hard-coded brand). */
  gymName: string;
  role: Role | null;
  onLogout: () => void;
  expiringCount?: number;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  canViewFinance,
  gymName,
  role,
  onLogout,
  expiringCount = 0,
  mobileOpen = false,
  onCloseMobile
}) => {
  const allNavItems: { id: NavigationTab; label: string; icon: string; badge?: number; finance?: boolean }[] = [
    { id: 'overview', label: 'Overview', icon: 'dashboard' },
    { id: 'members', label: 'Members', icon: 'group' },
    { id: 'membership-plans', label: 'Membership Plans', icon: 'card_membership' },
    { id: 'payments', label: 'Payments', icon: 'payments', finance: true },
    { id: 'expiring-memberships', label: 'Expiring Memberships', icon: 'notification_important', badge: expiringCount },
    { id: 'reports', label: 'Reports', icon: 'bar_chart', finance: true },
    { id: 'settings', label: 'Settings', icon: 'settings' },
  ];

  const navItems = allNavItems.filter((item) => canViewFinance || !item.finance);

  const handleNavClick = (tab: NavigationTab) => {
    onSelectTab(tab);
    if (onCloseMobile) onCloseMobile();
  };

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-40 lg:hidden backdrop-blur-xs transition-opacity"
          onClick={onCloseMobile}
        />
      )}

      <aside className={`fixed left-0 top-0 h-screen w-64 bg-inverse-surface text-inverse-on-surface z-50 flex flex-col justify-between shadow-[0_1px_8px_rgba(0,0,0,0.04)] transition-transform duration-200 lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="flex flex-col flex-1 min-h-0">
          {/* Header Brand */}
          <div className="h-16 px-space-md flex items-center gap-space-sm bg-inverse-surface border-b border-surface-variant/10">
            <div 
              className="flex flex-col min-w-0 leading-none cursor-pointer"
              onClick={() => handleNavClick('overview')}
            >
              <span className="font-headline-sm text-headline-sm tracking-tight text-surface-container-lowest uppercase truncate">
                {gymName}
              </span>
              <span className="font-label-sm text-label-sm text-secondary-fixed-dim uppercase tracking-wider mt-0.5">
                {role === 'employee' ? 'Staff Portal' : 'Owner Portal'}
              </span>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="flex-1 px-space-sm py-space-md space-y-1 overflow-y-auto no-scrollbar">
            {navItems.map((item) => {
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNavClick(item.id)}
                  className={`w-full flex items-center justify-between px-space-md py-2.5 rounded-lg transition-all text-left ${
                    isActive
                      ? 'bg-primary text-on-primary font-bold shadow-sm'
                      : 'text-secondary-fixed-dim hover:bg-surface-variant/20 hover:text-inverse-on-surface font-label-md text-label-md'
                  }`}
                  type="button"
                >
                  <div className="flex items-center gap-space-sm">
                    <span className="material-symbols-outlined text-[20px]">{item.icon}</span>
                    <span>{item.label}</span>
                  </div>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      isActive 
                        ? 'bg-on-primary text-primary' 
                        : 'bg-primary/20 text-primary-fixed'
                    }`}>
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Footer Actions */}
        <div className="p-space-sm pb-space-md bg-inverse-surface border-t border-surface-variant/10 flex flex-col gap-2">
          <div className="px-3 py-2 rounded-lg bg-surface-variant/10 flex items-center justify-between">
            <span className="text-[11px] text-secondary-fixed-dim">Signed in as</span>
            <span className="text-[10px] text-emerald-300 font-semibold uppercase">{role ?? ''}</span>
          </div>

          <button
            onClick={onLogout}
            className="flex items-center gap-space-sm px-space-md py-2.5 rounded-lg text-secondary-fixed-dim hover:bg-error-container hover:text-on-error-container transition-colors font-label-md text-label-md text-left"
            type="button"
          >
            <span className="material-symbols-outlined text-[20px]">logout</span>
            <span>Sign Out</span>
          </button>
        </div>
      </aside>
    </>
  );
};

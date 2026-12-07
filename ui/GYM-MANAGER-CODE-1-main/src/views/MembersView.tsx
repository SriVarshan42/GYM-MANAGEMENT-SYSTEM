import React, { useState, useMemo, useEffect } from 'react';
import { Member, MemberStatus, MembershipPlan } from '../types';
import { downloadCsv } from '../utils/csv';
import { todayISO } from '../utils/dates';

interface MembersViewProps {
  members: Member[];
  plans: MembershipPlan[];
  onOpenAddMember: () => void;
  onOpenRenewModal: (member: Member) => void;
  onOpenProfile: (member: Member) => void;
  onSendBulkTelegram: () => Promise<void>;
  onShowToast: (msg: string, title?: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const MembersView: React.FC<MembersViewProps> = ({
  members,
  plans,
  onOpenAddMember,
  onOpenRenewModal,
  onOpenProfile,
  onSendBulkTelegram,
  onShowToast
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | MemberStatus>('ALL');
  const [planFilter, setPlanFilter] = useState('ALL');
  const [sortKey, setSortKey] = useState<'expiry_asc' | 'expiry_desc' | 'name_asc' | 'id_desc'>('expiry_asc');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // Plan filter options come from the real plans, plus any older plan name that members still carry.
  const planOptions = useMemo(() => {
    const names = new Set<string>(plans.map((p) => p.name));
    members.forEach((m) => { if (m.plan) names.add(m.plan); });
    return Array.from(names).sort();
  }, [plans, members]);

  // Back to page 1 whenever the filters change (otherwise you can be left on an empty page 3).
  useEffect(() => { setCurrentPage(1); }, [statusFilter, planFilter, searchQuery, sortKey]);

  // Filter & Sort
  const filteredMembers = useMemo(() => {
    return members
      .filter((m) => {
        if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
        if (planFilter !== 'ALL' && !m.plan.toLowerCase().includes(planFilter.toLowerCase())) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchName = m.name.toLowerCase().includes(q);
          const matchPhone = m.phone.includes(q);
          const matchId = m.id.toLowerCase().includes(q);
          const matchEmail = m.email.toLowerCase().includes(q);
          if (!matchName && !matchPhone && !matchId && !matchEmail) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortKey === 'expiry_asc') {
          return new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime();
        } else if (sortKey === 'expiry_desc') {
          return new Date(b.expiryDate).getTime() - new Date(a.expiryDate).getTime();
        } else if (sortKey === 'name_asc') {
          return a.name.localeCompare(b.name);
        } else {
          return Number(b.id) - Number(a.id);          // ids are numeric: localeCompare put '9' after '10'
        }
      });
  }, [members, statusFilter, planFilter, searchQuery, sortKey]);

  const totalPages = Math.max(1, Math.ceil(filteredMembers.length / pageSize));
  const paginatedMembers = filteredMembers.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const totalCount = members.length;
  const activeCount = useMemo(() => members.filter((m) => m.status === 'ACTIVE').length, [members]);
  const expiringCount = useMemo(() => members.filter((m) => m.status === 'EXPIRING').length, [members]);
  const expiredCount = useMemo(() => members.filter((m) => m.status === 'EXPIRED').length, [members]);
  const expiring7DaysCount = useMemo(
    () => members.filter((m) => m.daysLeft >= 0 && m.daysLeft <= 7).length,
    [members]
  );
  const currentMonthPrefix = todayISO().slice(0, 7);
  const joinedThisMonthCount = useMemo(
    () => members.filter((m) => m.startDate && m.startDate.startsWith(currentMonthPrefix)).length,
    [members, currentMonthPrefix]
  );
  const activePct = totalCount > 0 ? Math.round((activeCount / totalCount) * 100) : 0;

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedIds(paginatedMembers.map(m => m.id));
    } else {
      setSelectedIds([]);
    }
  };

  const toggleSelectMember = (id: string) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleExportCsv = () => {
    downloadCsv(
      `Members_${todayISO()}.csv`,
      ['Member ID', 'Name', 'Email', 'Phone', 'Plan', 'Start Date', 'Expiry Date', 'Status'],
      members.map((m) => [m.id, m.name, m.email, m.phone, m.plan, m.startDate, m.expiryDate, m.status]),
    );
    onShowToast(`Exported ${members.length} members to CSV.`);
  };

  const handleBulkReminders = () => {
    void onSendBulkTelegram();
  };

  return (
    <div className="flex flex-col w-full">
      <div className="relative w-full overflow-hidden px-space-md lg:px-space-xl py-space-md max-w-[1600px] mx-auto space-y-space-md">
        
        {/* Subtle background glow */}
        <div className="absolute -top-24 right-1/4 w-96 h-96 bg-primary/5 rounded-full blur-3xl pointer-events-none"></div>

        {/* Top Action Bar & Directory Title */}
        <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-space-md">
          <div className="flex flex-col">
            <div className="flex items-center gap-space-sm">
              <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-primary-container text-on-primary-container">
                <span className="material-symbols-outlined text-[18px]">group</span>
              </span>
              <div className="flex items-baseline gap-space-xs">
                <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">Members Directory</h1>
                <span className="font-headline-sm text-headline-sm text-primary font-bold">({members.length})</span>
              </div>
            </div>
            <p className="font-body-sm text-body-sm text-secondary mt-1">
              Member directory, renewals and membership status.
            </p>
          </div>

          {/* Quick Action Utilities */}
          <div className="flex flex-wrap items-center gap-space-sm">
            <button
              onClick={handleExportCsv}
              className="inline-flex items-center gap-space-xs px-3.5 py-2 rounded-lg bg-surface-container-lowest text-on-surface shadow-xs hover:bg-surface-container transition-all font-label-md text-label-md border border-surface-container cursor-pointer"
              type="button"
            >
              <span className="material-symbols-outlined text-[18px] text-secondary">download</span>
              <span>Export CSV</span>
            </button>

            <button
              onClick={handleBulkReminders}
              className="inline-flex items-center gap-space-xs px-3.5 py-2 rounded-lg bg-surface-container text-on-secondary-container hover:bg-surface-container-high transition-all font-label-md text-label-md border border-surface-container cursor-pointer"
              type="button"
            >
              <span className="material-symbols-outlined text-[18px]">send_time_extension</span>
              <span>Send Reminders</span>
            </button>

            <button
              onClick={onOpenAddMember}
              className="inline-flex items-center gap-space-xs px-4 py-2 rounded-lg bg-primary text-on-primary shadow-md hover:bg-primary-container transition-all font-label-md text-label-md transform active:scale-95 cursor-pointer"
              type="button"
            >
              <span className="material-symbols-outlined text-[20px]">person_add</span>
              <span className="tracking-wide">+ Add Member</span>
            </button>
          </div>
        </div>

        {/* KPI Pulse Banner with SVG Visualizations */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
          {/* Active Athletes */}
          <div className="p-space-md rounded-xl bg-surface-container-lowest shadow-xs flex items-center justify-between border border-surface-container/60">
            <div>
              <div className="font-label-sm text-label-sm uppercase tracking-wider text-secondary font-semibold">Active Athletes</div>
              <div className="font-kpi-metric text-kpi-metric text-on-surface mt-0.5">{activeCount}</div>
              <div className="flex items-center gap-1 font-label-sm text-label-sm text-tertiary mt-1 font-semibold">
                <span className="material-symbols-outlined text-[14px]">group</span>
                <span>{totalCount} total enrolled</span>
              </div>
            </div>
            <div className="w-14 h-12 flex items-center justify-center">
              <svg className="w-full h-full text-tertiary" fill="none" viewBox="0 0 60 40">
                <path d="M2 32 L14 26 L26 29 L38 18 L50 14 L58 6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5"></path>
                <path d="M2 32 L14 26 L26 29 L38 18 L50 14 L58 6 V 38 H 2 Z" fill="currentColor" fillOpacity="0.12"></path>
              </svg>
            </div>
          </div>

          {/* Expiring (7 Days) */}
          <div className="p-space-md rounded-xl bg-surface-container-lowest shadow-xs flex items-center justify-between border border-surface-container/60">
            <div>
              <div className="font-label-sm text-label-sm uppercase tracking-wider text-secondary font-semibold">Expiring (7 Days)</div>
              <div className="font-kpi-metric text-kpi-metric text-primary mt-0.5">{expiring7DaysCount}</div>
              <div className="flex items-center gap-1 font-label-sm text-label-sm text-primary mt-1 font-semibold">
                <span className="material-symbols-outlined text-[14px]">notification_important</span>
                <span>{expiring7DaysCount > 0 ? 'Action Required' : 'All Clear'}</span>
              </div>
            </div>
            <div className="w-12 h-12 rounded-full bg-primary-fixed flex items-center justify-center">
              <span className="material-symbols-outlined text-primary text-[24px]">alarm_on</span>
            </div>
          </div>

          {/* Expired Dues */}
          <div className="p-space-md rounded-xl bg-surface-container-lowest shadow-xs flex items-center justify-between border border-surface-container/60">
            <div>
              <div className="font-label-sm text-label-sm uppercase tracking-wider text-secondary font-semibold">Expired Dues</div>
              <div className="font-kpi-metric text-kpi-metric text-error mt-0.5">{expiredCount}</div>
              <div className="flex items-center gap-1 font-label-sm text-label-sm text-error mt-1 font-semibold">
                <span className="material-symbols-outlined text-[14px]">lock_person</span>
                <span>{expiredCount > 0 ? 'Needs Renewal' : 'None Expired'}</span>
              </div>
            </div>
            <div className="w-12 h-12 rounded-full bg-error-container flex items-center justify-center">
              <span className="material-symbols-outlined text-error text-[24px]">cancel</span>
            </div>
          </div>

          {/* Joined This Month */}
          <div className="p-space-md rounded-xl bg-surface-container-lowest shadow-xs flex items-center justify-between border border-surface-container/60">
            <div>
              <div className="font-label-sm text-label-sm uppercase tracking-wider text-secondary font-semibold">Joined This Month</div>
              <div className="font-kpi-metric text-kpi-metric text-on-surface mt-0.5">
                {joinedThisMonthCount} <span className="font-label-sm text-label-sm text-secondary font-normal">/ {totalCount}</span>
              </div>
              <div className="flex items-center gap-1 font-label-sm text-label-sm text-secondary font-medium mt-1">
                <span className="w-2 h-2 rounded-full bg-tertiary"></span>
                <span>{activePct}% active rate</span>
              </div>
            </div>
            <div className="relative w-12 h-12">
              <svg className="w-12 h-12 transform -rotate-90" viewBox="0 0 36 36">
                <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" opacity="0.3" stroke="#e2bfb2" strokeWidth="3.5"></path>
                <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="#cc4900" strokeDasharray={`${activePct}, 100`} strokeLinecap="round" strokeWidth="3.5"></path>
              </svg>
              <span className="absolute inset-0 flex items-center justify-center font-label-sm text-[10px] font-bold text-on-surface">{activePct}%</span>
            </div>
          </div>
        </div>

        {/* Search, Filter Tabs & Plan Selectors */}
        <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-xs space-y-space-md border border-surface-container/60">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-space-md">
            
            {/* Search Input */}
            <div className="relative flex-1 max-w-lg">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-secondary text-[20px]">search</span>
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, phone (+91), or member ID..."
                type="text"
                className="w-full pl-10 pr-10 py-2.5 bg-surface-container-low text-on-surface placeholder:text-secondary font-body-sm text-body-sm rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/25 transition-all border border-surface-container"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-secondary hover:text-on-surface"
                  type="button"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              )}
            </div>

            {/* Quick Filters */}
            <div className="flex flex-wrap items-center gap-space-sm">
              <div className="flex items-center gap-2 bg-surface-container-low px-3 py-1.5 rounded-lg border border-surface-container">
                <span className="material-symbols-outlined text-secondary text-[18px]">fitness_center</span>
                <select
                  value={planFilter}
                  onChange={(e) => setPlanFilter(e.target.value)}
                  className="bg-transparent font-label-md text-label-md text-on-surface focus:outline-none cursor-pointer"
                >
                  <option value="ALL">All Membership Plans</option>
                  {planOptions.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 bg-surface-container-low px-3 py-1.5 rounded-lg border border-surface-container">
                <span className="material-symbols-outlined text-secondary text-[18px]">sort</span>
                <select
                  value={sortKey}
                  onChange={(e) => setSortKey(e.target.value as any)}
                  className="bg-transparent font-label-md text-label-md text-on-surface focus:outline-none cursor-pointer"
                >
                  <option value="expiry_asc">Expiry: Urgent First</option>
                  <option value="expiry_desc">Expiry: Furthest First</option>
                  <option value="name_asc">Name: A to Z</option>
                  <option value="id_desc">Member ID: Newest First</option>
                </select>
              </div>
            </div>
          </div>

          {/* Segmented Status Tabs */}
          <div className="flex items-center gap-space-xs overflow-x-auto pb-1 no-scrollbar">
            <button
              onClick={() => setStatusFilter('ALL')}
              className={`px-3.5 py-1.5 rounded-lg font-label-md text-label-md transition-all flex items-center gap-1.5 cursor-pointer ${
                statusFilter === 'ALL'
                  ? 'bg-primary text-on-primary font-bold shadow-xs'
                  : 'bg-surface-container-low text-secondary hover:text-on-surface'
              }`}
              type="button"
            >
              <span>All Members</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-on-primary/20 text-on-primary">{totalCount}</span>
            </button>

            <button
              onClick={() => setStatusFilter('ACTIVE')}
              className={`px-3.5 py-1.5 rounded-lg font-label-md text-label-md transition-all flex items-center gap-1.5 cursor-pointer ${
                statusFilter === 'ACTIVE'
                  ? 'bg-primary text-on-primary font-bold shadow-xs'
                  : 'bg-surface-container-low text-secondary hover:text-on-surface'
              }`}
              type="button"
            >
              <span className="w-2 h-2 rounded-full bg-tertiary"></span>
              <span>Active</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-surface-container text-on-secondary-container">{activeCount}</span>
            </button>

            <button
              onClick={() => setStatusFilter('EXPIRING')}
              className={`px-3.5 py-1.5 rounded-lg font-label-md text-label-md transition-all flex items-center gap-1.5 cursor-pointer ${
                statusFilter === 'EXPIRING'
                  ? 'bg-primary text-on-primary font-bold shadow-xs'
                  : 'bg-surface-container-low text-secondary hover:text-on-surface'
              }`}
              type="button"
            >
              <span className="w-2 h-2 rounded-full bg-primary"></span>
              <span>Expiring Soon</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-primary-fixed text-on-primary-fixed">{expiringCount}</span>
            </button>

            <button
              onClick={() => setStatusFilter('EXPIRED')}
              className={`px-3.5 py-1.5 rounded-lg font-label-md text-label-md transition-all flex items-center gap-1.5 cursor-pointer ${
                statusFilter === 'EXPIRED'
                  ? 'bg-primary text-on-primary font-bold shadow-xs'
                  : 'bg-surface-container-low text-secondary hover:text-on-surface'
              }`}
              type="button"
            >
              <span className="w-2 h-2 rounded-full bg-error"></span>
              <span>Expired</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-error-container text-on-error-container">{expiredCount}</span>
            </button>
          </div>
        </div>

        {/* Main Member Data Table */}
        <div className="bg-surface-container-lowest rounded-xl shadow-xs overflow-hidden flex flex-col border border-surface-container/60">
          <div className="overflow-x-auto min-h-[460px]">
            <table className="w-full text-left table-auto">
              <thead>
                <tr className="bg-surface-container-low text-secondary font-label-sm text-label-sm uppercase tracking-wider border-b border-surface-container">
                  <th className="py-3.5 px-space-md w-12 text-center" scope="col">
                    <input
                      checked={selectedIds.length === paginatedMembers.length && paginatedMembers.length > 0}
                      onChange={handleSelectAll}
                      className="w-4 h-4 rounded text-primary focus:ring-0 cursor-pointer accent-primary"
                      type="checkbox"
                    />
                  </th>
                  <th className="py-3.5 px-space-md" scope="col">Member ID</th>
                  <th className="py-3.5 px-space-md" scope="col">Athlete Profile</th>
                  <th className="py-3.5 px-space-md" scope="col">Phone</th>
                  <th className="py-3.5 px-space-md" scope="col">Current Plan</th>
                  <th className="py-3.5 px-space-md" scope="col">Enrolled On</th>
                  <th className="py-3.5 px-space-md" scope="col">Validity &amp; Expiry</th>
                  <th className="py-3.5 px-space-md" scope="col">Status</th>
                  <th className="py-3.5 px-space-md text-right" scope="col">Actions</th>
                </tr>
              </thead>
              <tbody className="font-body-md text-body-md text-on-surface divide-y divide-surface-container-high/40">
                {paginatedMembers.map((member) => {
                  const initials = member.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
                  const isUrgent = member.status === 'EXPIRING' || member.status === 'EXPIRED';
                  const isChecked = selectedIds.includes(member.id);

                  return (
                    <tr
                      key={member.id}
                      className="hover:bg-surface-container-low transition-colors duration-150 group"
                    >
                      <td className="py-3 px-space-md text-center">
                        <input
                          checked={isChecked}
                          onChange={() => toggleSelectMember(member.id)}
                          className="w-4 h-4 rounded text-primary focus:ring-0 cursor-pointer accent-primary"
                          type="checkbox"
                        />
                      </td>

                      <td className="py-3 px-space-md">
                        <span className="font-label-md text-label-md font-semibold text-primary">#{member.id}</span>
                      </td>

                      <td className="py-3 px-space-md">
                        <div
                          onClick={() => onOpenProfile(member)}
                          className="flex items-center gap-space-sm cursor-pointer"
                        >
                          {member.avatarUrl ? (
                            <img src={member.avatarUrl} alt={member.name} className="w-9 h-9 rounded-xl object-cover shrink-0 ring-1 ring-surface-container" />
                          ) : (
                            <div className="w-9 h-9 rounded-xl bg-surface-container flex items-center justify-center font-label-md text-label-md font-bold text-on-surface-variant shrink-0">
                              {initials}
                            </div>
                          )}
                          <div className="flex flex-col min-w-0">
                            <span className="font-headline-sm text-headline-sm text-on-surface font-semibold truncate group-hover:text-primary transition-colors">
                              {member.name}
                            </span>
                            <span className="font-body-sm text-body-sm text-secondary truncate">{member.email}</span>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-space-md font-currency-value text-currency-value text-on-surface">
                        {member.phone}
                      </td>

                      <td className="py-3 px-space-md">
                        <span className="inline-flex items-center gap-1.5 font-label-md text-label-md text-on-surface">
                          <span className="w-1.5 h-1.5 rounded-full bg-secondary"></span>
                          <span>{member.plan}</span>
                        </span>
                      </td>

                      <td className="py-3 px-space-md font-body-sm text-body-sm text-secondary">
                        {member.startDate}
                      </td>

                      <td className="py-3 px-space-md">
                        <div className="flex flex-col">
                          <span className={`font-body-sm text-body-sm font-medium ${
                            member.status === 'EXPIRED' ? 'text-error line-through' : 'text-on-surface'
                          }`}>
                            {member.expiryDate}
                          </span>
                          <span className={`font-label-sm text-label-sm ${isUrgent ? 'text-primary font-bold' : 'text-secondary'}`}>
                            {member.relativeNote}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-space-md">
                        {member.status === 'ACTIVE' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-label-sm font-semibold bg-tertiary/10 text-tertiary">
                            <span className="w-1.5 h-1.5 rounded-full bg-tertiary"></span>
                            Active
                          </span>
                        )}
                        {member.status === 'EXPIRING' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-label-sm font-semibold bg-primary-fixed text-on-primary-fixed">
                            <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                            Expiring Soon
                          </span>
                        )}
                        {member.status === 'EXPIRED' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-label-sm font-semibold bg-error-container text-on-error-container">
                            <span className="w-1.5 h-1.5 rounded-full bg-error"></span>
                            Expired
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-space-md text-right">
                        <div className="inline-flex items-center gap-1">
                          {member.status !== 'ACTIVE' ? (
                            <button
                              onClick={() => onOpenRenewModal(member)}
                              className="px-2.5 py-1 rounded-md bg-primary/10 text-primary hover:bg-primary hover:text-on-primary transition-all font-label-sm text-label-sm font-semibold flex items-center gap-1 cursor-pointer"
                              type="button"
                            >
                              <span className="material-symbols-outlined text-[14px]">autorenew</span>
                              <span>Renew</span>
                            </button>
                          ) : (
                            <button
                              onClick={() => onOpenProfile(member)}
                              className="px-2.5 py-1 rounded-md bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors font-label-sm text-label-sm font-medium cursor-pointer"
                              type="button"
                            >
                              View
                            </button>
                          )}
                          <button
                            onClick={() => onOpenProfile(member)}
                            className="p-1.5 rounded-md text-secondary hover:text-on-surface hover:bg-surface-container transition-colors"
                            title="Edit athlete profile"
                            type="button"
                          >
                            <span className="material-symbols-outlined text-[18px]">edit</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* No results fallback */}
          {paginatedMembers.length === 0 && (
            <div className="flex flex-col items-center justify-center py-16 px-space-md text-center">
              <div className="w-14 h-14 rounded-full bg-surface-container flex items-center justify-center text-secondary mb-space-sm">
                <span className="material-symbols-outlined text-[32px]">person_search</span>
              </div>
              <div className="font-headline-md text-headline-md text-on-surface">No Members Found</div>
              <p className="font-body-sm text-body-sm text-secondary mt-1 max-w-sm">
                No gym athletes matched your filter or search query. Try broadening your terms or reset filters.
              </p>
              <button
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('ALL');
                  setPlanFilter('ALL');
                }}
                className="mt-4 px-4 py-1.5 rounded-lg bg-surface-container text-on-surface font-label-md text-label-md hover:bg-surface-container-high transition-colors cursor-pointer"
                type="button"
              >
                Clear All Filters
              </button>
            </div>
          )}

          {/* Pagination and LocalStorage Sync Bar */}
          <div className="px-space-md py-3.5 bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-space-sm border-t border-surface-container">
            <div className="flex items-center gap-space-sm">
              <span className="font-body-sm text-body-sm text-secondary">
                Showing <strong className="text-on-surface font-semibold">{filteredMembers.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}</strong> to{' '}
                <strong className="text-on-surface font-semibold">{Math.min(currentPage * pageSize, filteredMembers.length)}</strong> of{' '}
                <strong className="text-on-surface font-semibold">{filteredMembers.length}</strong> members
              </span>
            </div>

            <div className="flex items-center gap-space-xs">
              <button
                onClick={() => setCurrentPage(1)}
                disabled={currentPage === 1}
                className="p-1.5 rounded-lg bg-surface-container-lowest text-secondary hover:text-on-surface hover:bg-surface-container disabled:opacity-40 transition-colors border border-surface-container"
                type="button"
              >
                <span className="material-symbols-outlined text-[18px]">keyboard_double_arrow_left</span>
              </button>

              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="p-1.5 rounded-lg bg-surface-container-lowest text-secondary hover:text-on-surface hover:bg-surface-container disabled:opacity-40 transition-colors border border-surface-container"
                type="button"
              >
                <span className="material-symbols-outlined text-[18px]">chevron_left</span>
              </button>

              <span className="flex items-center gap-1 px-1">
                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => i + 1).map((num) => (
                  <button
                    key={num}
                    onClick={() => setCurrentPage(num)}
                    className={`w-8 h-8 rounded-lg font-label-md text-label-md transition-colors ${
                      currentPage === num
                        ? 'bg-primary text-on-primary font-bold shadow-xs'
                        : 'bg-surface-container-lowest text-secondary hover:text-on-surface border border-surface-container'
                    }`}
                    type="button"
                  >
                    {num}
                  </button>
                ))}
              </span>

              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="p-1.5 rounded-lg bg-surface-container-lowest text-secondary hover:text-on-surface hover:bg-surface-container disabled:opacity-40 transition-colors border border-surface-container"
                type="button"
              >
                <span className="material-symbols-outlined text-[18px]">chevron_right</span>
              </button>

              <button
                onClick={() => setCurrentPage(totalPages)}
                disabled={currentPage === totalPages}
                className="p-1.5 rounded-lg bg-surface-container-lowest text-secondary hover:text-on-surface hover:bg-surface-container disabled:opacity-40 transition-colors border border-surface-container"
                type="button"
              >
                <span className="material-symbols-outlined text-[18px]">keyboard_double_arrow_right</span>
              </button>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};

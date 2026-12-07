import React, { useState } from 'react';
import { Member, MembershipPlan } from '../types';

interface MembershipPlansViewProps {
  plans: MembershipPlan[];
  members: Member[];
  /** Owner only: tariffs are the Owner's decision. Employees get a read-only view. */
  canEdit: boolean;
  onUpdatePlans: (plans: MembershipPlan[]) => void;
  onShowToast: (msg: string) => void;
}

export const MembershipPlansView: React.FC<MembershipPlansViewProps> = ({
  plans,
  members,
  canEdit,
  onUpdatePlans,
  onShowToast
}) => {
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [editPrice, setEditPrice] = useState<number>(0);
  const [perkDrafts, setPerkDrafts] = useState<Record<string, string>>({});   // per plan; no longer hijacks the price editor
  const [showAddPlanModal, setShowAddPlanModal] = useState(false);

  // New Plan State
  const [newPlanName, setNewPlanName] = useState('');
  const [newPlanMonths, setNewPlanMonths] = useState(3);
  const [newPlanPrice, setNewPlanPrice] = useState(4500);

  const startEdit = (plan: MembershipPlan) => {
    setEditingPlanId(plan.id);
    setEditPrice(plan.price);
  };

  const saveEdit = (planId: string) => {
    if (!Number.isInteger(editPrice) || editPrice < 0 || editPrice > 10_000_000) {
      onShowToast('Enter a valid price (a whole number of rupees, 0 or more).');
      return;
    }
    const updated = plans.map(p => {
      if (p.id === planId) {
        return { ...p, price: editPrice };
      }
      return p;
    });
    onUpdatePlans(updated);
    setEditingPlanId(null);
    onShowToast('Membership plan pricing updated successfully!');
  };

  const handleAddFeature = (planId: string) => {
    const text = (perkDrafts[planId] || '').trim();
    if (!text) return;
    const updated = plans.map(p => {
      if (p.id === planId) {
        return { ...p, features: [...p.features, text] };
      }
      return p;
    });
    onUpdatePlans(updated);
    setPerkDrafts((d) => ({ ...d, [planId]: '' }));
    onShowToast('Benefit added to plan!');
  };

  const handleCreatePlan = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newPlanName.trim();
    if (!name) return;
    const months = Number(newPlanMonths);
    const price = Number(newPlanPrice);
    if (!Number.isInteger(months) || months < 1 || months > 120) {
      onShowToast('Duration must be a whole number of months between 1 and 120.');
      return;
    }
    if (!Number.isInteger(price) || price < 0 || price > 10_000_000) {
      onShowToast('Enter a valid price (a whole number of rupees, 0 or more).');
      return;
    }
    if (plans.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      onShowToast(`A plan named "${name}" already exists.`);
      return;
    }

    const newPlan: MembershipPlan = {
      id: `p-${Date.now()}`,
      name,
      durationMonths: months,
      price,
      features: ['Full Gym & Weight Floor Access', 'Cardio Deck Usage', 'Day Locker Access'],
      activeSubscribers: 0
    };

    onUpdatePlans([...plans, newPlan]);
    setShowAddPlanModal(false);
    setNewPlanName('');
    onShowToast(`Created package "${newPlan.name}" (₹${newPlan.price.toLocaleString('en-IN')})`);
  };

  return (
    <div className="flex flex-col w-full">
      <div className="w-full max-w-[1600px] mx-auto px-space-md lg:px-space-xl py-space-lg space-y-space-lg">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-space-md">
          <div>
            <div className="flex items-center gap-space-xs text-secondary font-label-sm uppercase tracking-wider mb-1">
              <span>Club Architecture</span>
              <span>/</span>
              <span className="text-primary font-semibold">Tiers &amp; Access Rights</span>
            </div>
            <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">Membership Plans</h1>
            <p className="font-body-md text-secondary mt-0.5">
              Subscription tariffs and perks.
            </p>
          </div>

          {canEdit && (
          <button
            onClick={() => setShowAddPlanModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-on-primary font-label-md text-label-md shadow-xs hover:bg-primary-container transition-all cursor-pointer"
            type="button"
          >
            <span className="material-symbols-outlined text-[20px]">add</span>
            <span>+ Create Custom Package</span>
          </button>
          )}
        </div>

        {plans.length === 0 && (
          <div className="rounded-xl border border-dashed border-outline-variant bg-surface-container-lowest p-8 text-center">
            <p className="font-headline-sm text-headline-sm text-on-surface mb-1">No membership plans yet</p>
            <p className="text-secondary text-sm">
              {canEdit
                ? 'Click "Create Custom Package" to add your first plan. Members can be enrolled once a plan exists.'
                : 'The Owner needs to create membership plans before members can be enrolled.'}
            </p>
          </div>
        )}

        {/* Plan Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-space-md">
          {plans.map((plan) => {
            const isEditing = editingPlanId === plan.id;
            return (
              <div
                key={plan.id}
                className="bg-surface-container-lowest rounded-2xl p-6 shadow-xs border border-surface-container/60 flex flex-col justify-between relative overflow-hidden transition-all hover:shadow-md"
              >
                {plan.popularBadge && (
                  <div className="absolute top-0 right-0 bg-primary text-on-primary text-[10px] font-bold px-3 py-1 rounded-bl-xl uppercase tracking-wider">
                    {plan.popularBadge}
                  </div>
                )}

                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="material-symbols-outlined text-primary text-[20px]">fitness_center</span>
                    <h3 className="font-headline-md text-headline-md text-on-surface font-bold truncate">
                      {plan.name}
                    </h3>
                  </div>
                  <div className="text-xs text-secondary mb-4">
                    {plan.durationMonths} Month(s) Validity • {members.filter((m) => m.plan === plan.name && m.status !== 'EXPIRED').length} Active Members
                  </div>

                  <div className="my-3 p-3 bg-surface-container-low rounded-xl border border-surface-container">
                    <span className="text-xs text-secondary uppercase font-semibold block mb-0.5">Standard Tariff</span>
                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-bold">₹</span>
                        <input
                          value={editPrice}
                          onChange={(e) => setEditPrice(Number(e.target.value))}
                          type="number"
                          className="w-full px-2 py-1 bg-surface-container-lowest rounded border border-primary font-kpi-metric text-lg text-primary"
                        />
                        <button
                          onClick={() => saveEdit(plan.id)}
                          className="px-2 py-1 rounded bg-primary text-on-primary text-xs font-bold"
                          type="button"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-baseline justify-between">
                        <div className="font-kpi-metric text-2xl font-bold text-primary">
                          ₹{plan.price.toLocaleString('en-IN')}
                        </div>
                        {canEdit && (
                        <button
                          onClick={() => startEdit(plan)}
                          className="text-xs text-secondary hover:text-primary transition-colors flex items-center gap-0.5"
                          type="button"
                        >
                          <span className="material-symbols-outlined text-[14px]">edit</span>
                          <span>Adjust</span>
                        </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Included Perks */}
                  <div className="space-y-2 mt-4">
                    <span className="font-label-sm text-label-sm text-secondary uppercase font-bold block">
                      Included Privileges
                    </span>
                    <ul className="space-y-1.5 text-xs text-on-surface">
                      {plan.features.map((feat, i) => (
                        <li key={i} className="flex items-center gap-2">
                          <span className="material-symbols-outlined text-tertiary text-[16px] shrink-0">check_circle</span>
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {canEdit && (
                <>
                {/* Add Quick Perk Input */}
                <div className="mt-6 pt-4 border-t border-surface-container">
                  <div className="flex gap-1.5">
                    <input
                      placeholder="+ Add perk..."
                      value={perkDrafts[plan.id] || ''}
                      onChange={(e) => setPerkDrafts((d) => ({ ...d, [plan.id]: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddFeature(plan.id);
                      }}
                      className="flex-1 px-2.5 py-1 text-xs rounded bg-surface-container-low border border-surface-container text-on-surface focus:outline-none"
                    />
                    <button
                      onClick={() => handleAddFeature(plan.id)}
                      className="px-2 py-1 rounded bg-surface-container text-xs hover:bg-surface-container-high font-semibold text-on-surface"
                      type="button"
                    >
                      Add
                    </button>
                  </div>
                </div>

                </>
                )}
              </div>
            );
          })}
        </div>

        {/* Add Plan Modal */}
        {showAddPlanModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/60 backdrop-blur-sm">
            <div className="bg-surface-container-lowest rounded-2xl max-w-md w-full p-6 shadow-2xl border border-surface-container">
              <div className="flex items-center justify-between pb-3 border-b border-surface-container">
                <h3 className="font-headline-sm text-headline-sm font-bold text-on-surface">Create Membership Tier</h3>
                <button onClick={() => setShowAddPlanModal(false)} className="text-secondary hover:text-on-surface" type="button">
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>

              <form onSubmit={handleCreatePlan} className="space-y-4 pt-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-secondary mb-1">Package Name</label>
                  <input
                    value={newPlanName}
                    onChange={(e) => setNewPlanName(e.target.value)}
                    placeholder="e.g. Couples Powerlifting Pass"
                    required
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-on-surface border border-surface-container text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold uppercase text-secondary mb-1">Duration (Months)</label>
                    <input
                      value={newPlanMonths}
                      onChange={(e) => setNewPlanMonths(Number(e.target.value))}
                      type="number"
                      min="1"
                      max="36"
                      required
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-on-surface border border-surface-container text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase text-secondary mb-1">Tariff (₹)</label>
                    <input
                      value={newPlanPrice}
                      onChange={(e) => setNewPlanPrice(Number(e.target.value))}
                      type="number"
                      min="500"
                      required
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-on-surface border border-surface-container text-sm font-bold text-primary"
                    />
                  </div>
                </div>

                <div className="pt-3 flex justify-end gap-2 border-t border-surface-container">
                  <button
                    type="button"
                    onClick={() => setShowAddPlanModal(false)}
                    className="px-4 py-2 rounded-lg bg-surface-container text-on-surface text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-lg bg-primary text-on-primary text-sm font-bold shadow hover:bg-primary-container"
                  >
                    Publish Package
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};

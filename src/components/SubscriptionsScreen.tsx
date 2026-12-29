import React, { useMemo, useState } from 'react';
import { ArrowLeft, Pause, Play, Plus, Trash2, XCircle } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import type { BillingFrequency, Subscription } from '../types/vault';
import {
  annualEquivalentCents,
  computeSubscriptionTotals,
  detectRecurringSuggestions,
  formatMoney,
  monthlyEquivalentCents,
  parseCurrencyToCents,
  toISODate,
} from '../engine/ledger';
import { createSubscriptionAction } from '../engine/actions';
import { SilverAsset } from './SilverAsset';
import { BottomSheet } from './BottomSheet';

export const SubscriptionsScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { state, commit, notify } = useVault();
  const wsId = state.activeWorkspaceId;
  const currency = state.user.currency || 'USD';
  const hide = state.theme.hideBalances;
  const todayISO = toISODate(new Date());

  const [openAdd, setOpenAdd] = useState(false);
  const [name, setName] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [frequency, setFrequency] = useState<BillingFrequency>('monthly');
  const [nextRenewalDate, setNextRenewalDate] = useState(todayISO);
  const [envelopeId, setEnvelopeId] = useState('');
  const [reminderDays, setReminderDays] = useState('3');

  const subs = useMemo(
    () => state.subscriptions.filter((s) => s.workspaceId === wsId),
    [state.subscriptions, wsId]
  );

  const totals = computeSubscriptionTotals(subs, wsId);
  const suggestions = useMemo(
    () => detectRecurringSuggestions(state.transactions, subs, wsId),
    [state.transactions, subs, wsId]
  );
  const activeEnvelopes = useMemo(
    () => state.envelopes.filter((e) => e.workspaceId === wsId && !e.archived),
    [state.envelopes, wsId]
  );
  const envMap = useMemo(() => new Map(activeEnvelopes.map((e) => [e.id, e.name])), [activeEnvelopes]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const amountCents = parseCurrencyToCents(amountStr);
    const billingDay = parseInt(nextRenewalDate.slice(8, 10), 10) || 1;
    const res = createSubscriptionAction(state, {
      name,
      amountCents,
      frequency,
      billingDay,
      nextRenewalDate,
      envelopeId: envelopeId || undefined,
      status: 'active',
      reminderDaysBefore: parseInt(reminderDays, 10) || 3,
    });
    if (res.error) {
      notify(res.error, 'negative');
      return;
    }
    commit(() => res.state, `Added ${name.trim()} to subscription tracking`);
    setOpenAdd(false);
    setName('');
    setAmountStr('');
  };

  const updateStatus = (sub: Subscription, status: Subscription['status']) => {
    commit(
      (prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.map((s) => (s.id === sub.id ? { ...s, status } : s)),
      }),
      status === 'cancelled'
        ? `Marked "${sub.name}" cancelled locally (cancel with the provider separately).`
        : status === 'paused'
        ? `Paused tracking for ${sub.name}`
        : `Resumed tracking for ${sub.name}`
    );
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-2 -ml-2 inline-flex items-center gap-1.5 text-sm font-medium cursor-pointer"
        >
          <ArrowLeft size={18} /> Back
        </button>
        <button
          type="button"
          onClick={() => setOpenAdd(true)}
          className="min-h-[44px] px-4 rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus size={15} /> Add Subscription
        </button>
      </div>

      {/* Summary Card */}
      <div className="titanium-card rounded-[22px] p-5 flex items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] opacity-75">
            Subscriptions Center
          </div>
          <div className="mt-1 text-[30px] font-semibold tabular-nums leading-tight">
            {formatMoney(totals.monthlyCents, currency, hide)}
            <span className="text-sm font-normal opacity-75"> / mo</span>
          </div>
          <div className="mt-1 text-xs opacity-75 tabular-nums">
            {formatMoney(totals.annualCents, currency, hide)} yearly · {totals.activeCount} active
          </div>
        </div>
        <SilverAsset id="subscriptions" size={76} tilt />
      </div>

      {/* Detected Recurring Suggestions */}
      {suggestions.length > 0 && (
        <section className="vault-card rounded-[20px] p-4 space-y-3">
          <div className="text-xs font-semibold text-[var(--v-text-muted)]">
            Detected Recurring Payments From History
          </div>
          {suggestions.map((sg) => (
            <div key={sg.merchant} className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium">{sg.merchant}</div>
                <div className="text-xs text-[var(--v-text-muted)] tabular-nums">
                  {formatMoney(sg.amountCents, currency, hide)} · seen {sg.count} times
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setName(sg.merchant);
                  setAmountStr((sg.amountCents / 100).toFixed(2));
                  setOpenAdd(true);
                }}
                className="px-3.5 min-h-[36px] rounded-xl bg-[var(--v-surface-2)] text-xs font-semibold cursor-pointer"
              >
                Track
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Subscriptions List */}
      {subs.length === 0 ? (
        <div className="vault-card rounded-[24px] p-8 text-center flex flex-col items-center">
          <SilverAsset id="subscriptions" size={100} />
          <h2 className="mt-4 text-lg font-semibold">No subscriptions tracked yet</h2>
          <p className="mt-1 text-sm text-[var(--v-text-muted)] max-w-sm">
            Add services like streaming, cloud storage, gym memberships, or internet to monitor monthly & annual costs.
          </p>
          <button
            type="button"
            onClick={() => setOpenAdd(true)}
            className="mt-5 px-5 min-h-[46px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold cursor-pointer"
          >
            Add First Subscription
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {subs.map((sub) => (
            <div key={sub.id} className="vault-card rounded-[20px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">{sub.name}</span>
                  <span className="text-xs text-[var(--v-text-muted)] capitalize">· {sub.status}</span>
                </div>
                <div className="text-xs text-[var(--v-text-muted)] tabular-nums">
                  {formatMoney(monthlyEquivalentCents(sub.amountCents, sub.frequency), currency, hide)}/mo ·{' '}
                  {formatMoney(annualEquivalentCents(sub.amountCents, sub.frequency), currency, hide)}/yr · Renews {sub.nextRenewalDate}
                  {sub.envelopeId && envMap.get(sub.envelopeId) ? ` · ${envMap.get(sub.envelopeId)}` : ''}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tabular-nums mr-2">
                  {formatMoney(sub.amountCents, currency, hide)}
                </span>
                {sub.status === 'active' ? (
                  <button
                    type="button"
                    onClick={() => updateStatus(sub, 'paused')}
                    aria-label={`Pause ${sub.name}`}
                    className="min-h-[38px] px-2.5 rounded-xl bg-[var(--v-surface-2)] text-xs inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Pause size={13} /> Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => updateStatus(sub, 'active')}
                    aria-label={`Resume ${sub.name}`}
                    className="min-h-[38px] px-2.5 rounded-xl bg-[var(--v-surface-2)] text-xs inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Play size={13} /> Resume
                  </button>
                )}
                {sub.status !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={() => updateStatus(sub, 'cancelled')}
                    aria-label={`Mark ${sub.name} cancelled`}
                    className="min-h-[38px] px-2.5 rounded-xl bg-[var(--v-surface-2)] text-xs text-[var(--v-warning)] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <XCircle size={13} /> Mark Cancelled
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Delete ${sub.name}`}
                  onClick={() =>
                    commit(
                      (prev) => ({
                        ...prev,
                        subscriptions: prev.subscriptions.filter((s) => s.id !== sub.id),
                      }),
                      `Removed ${sub.name}`,
                      true
                    )
                  }
                  className="min-h-[38px] min-w-[38px] rounded-xl bg-[var(--v-surface-2)] text-[var(--v-text-muted)] hover:text-[var(--v-negative)] inline-flex items-center justify-center cursor-pointer"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <p className="text-[11px] text-[var(--v-text-muted)] px-1">
        Note: Changing a subscription status in VAULT updates local budget tracking only. To stop billing, cancel directly with the service provider.
      </p>

      <BottomSheet open={openAdd} onClose={() => setOpenAdd(false)} title="Track Subscription">
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Service name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Spotify, Internet, Gym Membership"
              className="w-full min-h-[46px] px-4 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Cost ({currency})</label>
              <input
                type="text"
                inputMode="decimal"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="14.99"
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Frequency</label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as BillingFrequency)}
                className="w-full min-h-[44px] px-3 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              >
                <option value="weekly">Weekly</option>
                <option value="biweekly">Biweekly</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="annual">Annual</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Next renewal</label>
              <input
                type="date"
                value={nextRenewalDate}
                onChange={(e) => setNextRenewalDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Reminder lead time</label>
              <select
                value={reminderDays}
                onChange={(e) => setReminderDays(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              >
                <option value="7">7 days before</option>
                <option value="3">3 days before</option>
                <option value="1">1 day before</option>
                <option value="0">On due date</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Associated envelope</label>
            <select
              value={envelopeId}
              onChange={(e) => setEnvelopeId(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
            >
              <option value="">None</option>
              {activeEnvelopes.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-sm font-semibold cursor-pointer"
          >
            Save Subscription
          </button>
        </form>
      </BottomSheet>
    </div>
  );
};

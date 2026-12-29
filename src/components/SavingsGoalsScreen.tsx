import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, Minus, Plus, Trash2 } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import type { AssetId, SavingsGoal } from '../types/vault';
import {
  addDaysISO,
  computeSavingsGoalMetrics,
  formatMoney,
  parseCurrencyToCents,
  toISODate,
} from '../engine/ledger';
import {
  contributeToGoalAction,
  createSavingsGoalAction,
  withdrawFromGoalAction,
} from '../engine/actions';
import { SilverAsset } from './SilverAsset';
import { CircularProgressRing } from './CircularProgressRing';
import { BottomSheet } from './BottomSheet';

const GOAL_ICONS: Array<{ id: AssetId; label: string }> = [
  { id: 'emergency', label: 'Emergency Fund' },
  { id: 'car', label: 'New Car' },
  { id: 'travel', label: 'Vacation' },
  { id: 'housing', label: 'First Home' },
  { id: 'savings', label: 'Personal Savings' },
  { id: 'goal', label: 'Custom Goal' },
];

export const SavingsGoalsScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { state, commit, notify } = useVault();
  const wsId = state.activeWorkspaceId;
  const currency = state.user.currency || 'USD';
  const hide = state.theme.hideBalances;
  const todayISO = toISODate(new Date());

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<AssetId>('emergency');
  const [targetStr, setTargetStr] = useState('');
  const [currentStr, setCurrentStr] = useState('');
  const [targetDate, setTargetDate] = useState(addDaysISO(todayISO, 180));
  const [linkedEnvelopeId, setLinkedEnvelopeId] = useState('');

  const [actionGoal, setActionGoal] = useState<{ goal: SavingsGoal; kind: 'contribute' | 'withdraw' } | null>(null);
  const [deltaStr, setDeltaStr] = useState('');
  const [withdrawReason, setWithdrawReason] = useState('');
  const [celebratingGoal, setCelebratingGoal] = useState<string | null>(null);

  const goals = useMemo(
    () => state.savingsGoals.filter((g) => g.workspaceId === wsId),
    [state.savingsGoals, wsId]
  );

  const savingsEnvelopes = useMemo(
    () => state.envelopes.filter((e) => e.workspaceId === wsId && e.group === 'savings' && !e.archived),
    [state.envelopes, wsId]
  );

  const totalSaved = goals.reduce((s, g) => s + g.currentCents, 0);
  const totalTarget = goals.reduce((s, g) => s + g.targetCents, 0);

  const handleCreateGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const targetCents = parseCurrencyToCents(targetStr);
    const currentCents = Math.max(0, parseCurrencyToCents(currentStr || '0'));
    const res = createSavingsGoalAction(state, {
      name,
      icon,
      envelopeId: linkedEnvelopeId || undefined,
      targetCents,
      currentCents,
      targetDate,
      contributionFrequency: state.user.payFrequency,
    });
    if (res.error) {
      notify(res.error, 'negative');
      return;
    }
    commit(() => res.state, `Created savings goal "${name.trim()}"`);
    setCreateOpen(false);
    setName('');
    setTargetStr('');
    setCurrentStr('');
  };

  const handleGoalDelta = (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionGoal) return;
    const cents = parseCurrencyToCents(deltaStr);
    if (actionGoal.kind === 'contribute') {
      const res = contributeToGoalAction(state, actionGoal.goal.id, cents, todayISO);
      if (res.error) {
        notify(res.error, 'negative');
        return;
      }
      const reachedNow =
        actionGoal.goal.currentCents < actionGoal.goal.targetCents &&
        actionGoal.goal.currentCents + cents >= actionGoal.goal.targetCents;
      commit(() => res.state, `Contributed ${formatMoney(cents, currency)} to ${actionGoal.goal.name}`, true);
      if (reachedNow) {
        setCelebratingGoal(actionGoal.goal.name);
        window.setTimeout(() => setCelebratingGoal(null), 3200);
      }
    } else {
      const res = withdrawFromGoalAction(state, actionGoal.goal.id, cents, withdrawReason, todayISO);
      if (res.error) {
        notify(res.error, 'negative');
        return;
      }
      commit(() => res.state, `Withdrew ${formatMoney(cents, currency)} from ${actionGoal.goal.name}`, true);
    }
    setActionGoal(null);
    setDeltaStr('');
    setWithdrawReason('');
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
          onClick={() => setCreateOpen(true)}
          className="min-h-[44px] px-4 rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus size={15} /> New Goal
        </button>
      </div>

      <div className="titanium-card rounded-[22px] p-5 flex items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] opacity-75">Savings Goals</div>
          <div className="mt-1 text-[30px] font-semibold tabular-nums leading-tight">
            {formatMoney(totalSaved, currency, hide)}
          </div>
          <div className="mt-1 text-xs opacity-75 tabular-nums">
            of {formatMoney(totalTarget, currency, hide)} combined target · {goals.length} goal(s)
          </div>
        </div>
        <SilverAsset id="goal" size={78} tilt />
      </div>

      {celebratingGoal && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="vault-card rounded-[20px] p-4 flex items-center gap-4 border-[var(--v-positive)]"
        >
          <SilverAsset id="complete" size={56} />
          <div>
            <div className="text-sm font-semibold">Goal reached: {celebratingGoal}</div>
            <div className="text-xs text-[var(--v-text-muted)]">
              100% funded. Precision discipline pays off.
            </div>
          </div>
        </motion.div>
      )}

      {goals.length === 0 ? (
        <div className="vault-card rounded-[24px] p-8 text-center flex flex-col items-center">
          <SilverAsset id="savings" size={110} />
          <h2 className="mt-4 text-lg font-semibold">Set your first savings target</h2>
          <p className="mt-1 text-sm text-[var(--v-text-muted)] max-w-sm">
            Track an Emergency Fund, New Car, Vacation, or Home Down Payment with automatic per-payday contribution guidance.
          </p>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="mt-5 px-5 min-h-[46px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold cursor-pointer"
          >
            Create Savings Goal
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.map((goal) => {
            const metrics = computeSavingsGoalMetrics(goal, state.user.payFrequency, todayISO);
            const complete = metrics.percentComplete >= 100;
            return (
              <div key={goal.id} className="vault-card rounded-[22px] p-5 flex flex-col justify-between gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <SilverAsset id={complete ? 'complete' : goal.icon} size={56} tilt />
                    <div>
                      <h3 className="text-[16px] font-semibold">{goal.name}</h3>
                      <div className="text-xs text-[var(--v-text-muted)]">
                        Target date: {goal.targetDate}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete ${goal.name}`}
                    onClick={() =>
                      commit(
                        (prev) => ({
                          ...prev,
                          savingsGoals: prev.savingsGoals.filter((g) => g.id !== goal.id),
                        }),
                        `Deleted goal "${goal.name}"`,
                        true
                      )
                    }
                    className="p-2 text-[var(--v-text-muted)] hover:text-[var(--v-negative)] cursor-pointer"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>

                <div className="flex items-center gap-5">
                  <CircularProgressRing percent={metrics.percentComplete} size={104} strokeWidth={7}>
                    <div className="text-base font-semibold tabular-nums">{metrics.percentComplete}%</div>
                  </CircularProgressRing>
                  <div className="space-y-1 text-xs flex-1">
                    <div className="text-base font-semibold tabular-nums">
                      {formatMoney(goal.currentCents, currency, hide)}
                    </div>
                    <div className="text-[var(--v-text-muted)] tabular-nums">
                      of {formatMoney(goal.targetCents, currency, hide)}
                    </div>
                    <div className="pt-1 text-[var(--v-text-muted)] tabular-nums">
                      {complete
                        ? 'Target achieved'
                        : `${formatMoney(metrics.requiredPerPaydayCents, currency, hide)} / payday needed`}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActionGoal({ goal, kind: 'contribute' });
                      setDeltaStr('');
                    }}
                    className="min-h-[42px] rounded-xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus size={14} /> Contribute
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActionGoal({ goal, kind: 'withdraw' });
                      setDeltaStr('');
                      setWithdrawReason('');
                    }}
                    className="min-h-[42px] rounded-xl bg-[var(--v-surface-2)] text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Minus size={14} /> Withdraw
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Goal Sheet */}
      <BottomSheet open={createOpen} onClose={() => setCreateOpen(false)} title="Create Savings Goal">
        <form onSubmit={handleCreateGoal} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Goal name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Emergency Fund, New Car, Vacation"
              className="w-full min-h-[46px] px-4 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
            />
          </div>
          <div>
            <span className="block text-xs font-medium text-[var(--v-text-muted)] mb-1.5">3D Asset</span>
            <div className="grid grid-cols-3 gap-2">
              {GOAL_ICONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setIcon(opt.id)}
                  className={`p-2.5 rounded-2xl border flex flex-col items-center gap-1 cursor-pointer ${
                    icon === opt.id ? 'bg-[var(--v-surface-2)] border-[var(--v-action)]' : 'border-[var(--v-border)]'
                  }`}
                >
                  <SilverAsset id={opt.id} size={36} shadow={false} />
                  <span className="text-[11px]">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Target amount</label>
              <input
                type="text"
                inputMode="decimal"
                value={targetStr}
                onChange={(e) => setTargetStr(e.target.value)}
                placeholder="5000.00"
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Starting saved</label>
              <input
                type="text"
                inputMode="decimal"
                value={currentStr}
                onChange={(e) => setCurrentStr(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Target date</label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Link envelope (optional)</label>
              <select
                value={linkedEnvelopeId}
                onChange={(e) => setLinkedEnvelopeId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              >
                <option value="">Standalone goal</option>
                {savingsEnvelopes.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-sm font-semibold cursor-pointer"
          >
            Create Goal
          </button>
        </form>
      </BottomSheet>

      {/* Contribute / Withdraw Sheet */}
      <BottomSheet
        open={Boolean(actionGoal)}
        onClose={() => setActionGoal(null)}
        title={actionGoal?.kind === 'contribute' ? `Contribute to ${actionGoal.goal.name}` : `Withdraw from ${actionGoal?.goal.name}`}
      >
        <form onSubmit={handleGoalDelta} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Amount ({currency})</label>
            <input
              type="text"
              inputMode="decimal"
              value={deltaStr}
              onChange={(e) => setDeltaStr(e.target.value)}
              placeholder="0.00"
              autoFocus
              className="w-full min-h-[48px] px-4 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-lg font-semibold tabular-nums"
            />
          </div>
          {actionGoal?.kind === 'withdraw' && (
            <div>
              <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
                Reason for withdrawal
              </label>
              <input
                type="text"
                value={withdrawReason}
                onChange={(e) => setWithdrawReason(e.target.value)}
                placeholder="e.g. Car repair, unexpected medical bill"
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              />
            </div>
          )}
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-sm font-semibold cursor-pointer"
          >
            {actionGoal?.kind === 'contribute' ? 'Confirm Contribution' : 'Confirm Withdrawal'}
          </button>
        </form>
      </BottomSheet>
    </div>
  );
};

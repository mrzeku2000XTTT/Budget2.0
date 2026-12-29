import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Sparkles } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import {
  computeAvailableToBudget,
  computeEnvelopeBalance,
  computeSmartAllocation,
  formatMoney,
  parseCurrencyToCents,
  toISODate,
} from '../engine/ledger';
import { applyAllocationsAction } from '../engine/actions';
import { BottomSheet } from './BottomSheet';
import { SilverAsset } from './SilverAsset';

interface PaydayAllocationModalProps {
  open: boolean;
  receivedCents?: number;
  onClose: () => void;
}

export const PaydayAllocationModal: React.FC<PaydayAllocationModalProps> = ({
  open,
  receivedCents,
  onClose,
}) => {
  const { state, commit, notify } = useVault();
  const wsId = state.activeWorkspaceId;
  const currency = state.user.currency || 'USD';
  const hide = state.theme.hideBalances;
  const todayISO = toISODate(new Date());

  const available = computeAvailableToBudget(state, wsId);
  const poolCents = Math.max(0, available);

  const activeEnvelopes = useMemo(
    () =>
      state.envelopes
        .filter((e) => e.workspaceId === wsId && !e.archived)
        .sort((a, b) => a.order - b.order),
    [state.envelopes, wsId]
  );

  const [mode, setMode] = useState<'choice' | 'manual' | 'smart'>('choice');
  const [drafts, setDrafts] = useState<Record<string, number>>({});
  const [assignedSuccess, setAssignedSuccess] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAssignedSuccess(false);
    setMode(receivedCents ? 'choice' : 'manual');
    setDrafts({});
  }, [open, receivedCents]);

  const smartSuggestions = useMemo(
    () => computeSmartAllocation(state, poolCents, todayISO, wsId),
    [state, poolCents, todayISO, wsId]
  );

  const totalDrafted = Object.values(drafts).reduce((sum, c) => sum + c, 0);
  const remaining = poolCents - totalDrafted;

  const applyPreviousBudget = () => {
    const latestDate = state.allocations.find((a) => a.workspaceId === wsId && a.amountCents > 0)?.date;
    if (!latestDate) {
      notify('No previous allocation history found yet — switching to manual.', 'warning');
      setMode('manual');
      return;
    }
    const lastBatch = state.allocations.filter(
      (a) => a.workspaceId === wsId && a.date === latestDate && a.amountCents > 0
    );
    let left = poolCents;
    const next: Record<string, number> = {};
    for (const a of lastBatch) {
      if (left <= 0) break;
      const amt = Math.min(left, a.amountCents);
      next[a.envelopeId] = (next[a.envelopeId] ?? 0) + amt;
      left -= amt;
    }
    setDrafts(next);
    setMode('manual');
  };

  const applySmartToDrafts = () => {
    const next: Record<string, number> = {};
    for (const s of smartSuggestions) {
      next[s.envelopeId] = s.suggestedCents;
    }
    setDrafts(next);
    setMode('smart');
  };

  const handleConfirm = () => {
    const entries = Object.entries(drafts)
      .filter(([, amt]) => amt > 0)
      .map(([envelopeId, amountCents]) => ({ envelopeId, amountCents }));

    if (entries.length === 0) {
      notify('Assign funds to at least one envelope before confirming.', 'warning');
      return;
    }
    if (totalDrafted > poolCents) {
      notify('Assigned total exceeds available cash.', 'negative');
      return;
    }

    const res = applyAllocationsAction(state, entries, todayISO, 'Payday Cash Stuffing');
    if (res.error) {
      notify(res.error, 'negative');
      return;
    }

    commit(
      () => res.state,
      remaining === 0
        ? 'Every dollar has a purpose.'
        : `Allocated ${formatMoney(totalDrafted, currency)} across ${entries.length} envelopes`,
      true
    );

    if (remaining === 0) {
      setAssignedSuccess(true);
      window.setTimeout(() => {
        onClose();
      }, 1100);
    } else {
      onClose();
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Payday & Allocation"
      subtitle={`Available to budget: ${formatMoney(poolCents, currency, hide)}`}
      maxWidthClass="max-w-xl"
    >
      {assignedSuccess ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          className="py-10 text-center flex flex-col items-center"
        >
          <SilverAsset id="complete" size={120} />
          <h3 className="mt-4 text-[22px] font-semibold tracking-tight">Every dollar has a purpose.</h3>
          <p className="mt-1 text-sm text-[var(--v-text-muted)]">
            Your envelopes have been funded cleanly.
          </p>
        </motion.div>
      ) : mode === 'choice' ? (
        <div className="space-y-5 py-2 text-center">
          <div className="flex justify-center">
            <SilverAsset id="funded" size={104} tilt />
          </div>
          <div>
            <h3 className="text-[22px] font-semibold tracking-tight tabular-nums">
              You&apos;ve received {formatMoney(receivedCents || poolCents, currency, hide)}
            </h3>
            <p className="mt-1 text-sm text-[var(--v-text-muted)]">
              How would you like to distribute it?
            </p>
          </div>
          <div className="space-y-2.5 text-left">
            <button
              type="button"
              onClick={() => setMode('manual')}
              className="w-full p-4 rounded-2xl bg-[var(--v-surface-2)] hover:bg-[var(--v-border)]/70 transition-colors cursor-pointer"
            >
              <div className="text-sm font-semibold">Allocate manually</div>
              <div className="text-xs text-[var(--v-text-muted)] mt-0.5">
                Assign exact dollar amounts or slide funds into each envelope.
              </div>
            </button>
            <button
              type="button"
              onClick={applyPreviousBudget}
              className="w-full p-4 rounded-2xl bg-[var(--v-surface-2)] hover:bg-[var(--v-border)]/70 transition-colors cursor-pointer"
            >
              <div className="text-sm font-semibold">Use previous budget</div>
              <div className="text-xs text-[var(--v-text-muted)] mt-0.5">
                Repeat your most recent payday allocation template.
              </div>
            </button>
            <button
              type="button"
              onClick={applySmartToDrafts}
              className="w-full p-4 rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] transition-opacity hover:opacity-95 cursor-pointer"
            >
              <div className="text-sm font-semibold flex items-center gap-1.5">
                <Sparkles size={15} /> Smart allocation
              </div>
              <div className="text-xs opacity-80 mt-0.5">
                Prioritize upcoming bills, low buffers, and savings targets automatically.
              </div>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Sticky Remaining Counter */}
          <div className="sticky top-0 z-10 -mx-5 px-5 py-3 bg-[var(--v-surface)]/95 backdrop-blur border-b border-[var(--v-border)] flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-[var(--v-text-muted)] uppercase tracking-wider font-semibold">
                Remaining to assign
              </div>
              <div
                className={`text-[22px] font-semibold tabular-nums ${
                  remaining < 0
                    ? 'text-[var(--v-negative)]'
                    : remaining === 0 && totalDrafted > 0
                    ? 'text-[var(--v-positive)]'
                    : 'text-[var(--v-text)]'
                }`}
              >
                {formatMoney(remaining, currency, hide)}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={applySmartToDrafts}
                className="min-h-[38px] px-3 rounded-xl bg-[var(--v-surface-2)] text-xs font-semibold cursor-pointer"
              >
                Smart Fill
              </button>
              <button
                type="button"
                onClick={() => setDrafts({})}
                className="min-h-[38px] px-3 rounded-xl bg-[var(--v-surface-2)] text-xs font-medium text-[var(--v-text-muted)] cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>

          {activeEnvelopes.length === 0 ? (
            <p className="text-sm text-[var(--v-text-muted)] text-center py-6">
              Create envelopes first to allocate your funds.
            </p>
          ) : (
            <div className="space-y-3">
              {activeEnvelopes.map((env) => {
                const currentBal = computeEnvelopeBalance(env, state.transactions, state.allocations, state.transfers);
                const assigned = drafts[env.id] || 0;
                const suggestion = smartSuggestions.find((s) => s.envelopeId === env.id);
                const maxSlider = Math.max(assigned, assigned + Math.max(0, remaining));

                return (
                  <div
                    key={env.id}
                    className="p-3.5 rounded-2xl bg-[var(--v-surface-2)] border border-[var(--v-border)] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <SilverAsset id={env.icon} size={40} shadow={false} />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{env.name}</div>
                          <div className="text-[11px] text-[var(--v-text-muted)] tabular-nums">
                            Balance {formatMoney(currentBal, currency, hide)}
                            {env.targetCents > 0 ? ` · Target ${formatMoney(env.targetCents, currency, hide)}` : ''}
                          </div>
                        </div>
                      </div>

                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Allocate to ${env.name}`}
                        value={assigned ? (assigned / 100).toFixed(2) : ''}
                        onChange={(e) => {
                          const c = Math.max(0, parseCurrencyToCents(e.target.value));
                          setDrafts((prev) => ({ ...prev, [env.id]: c }));
                        }}
                        placeholder="0.00"
                        className="w-28 min-h-[40px] px-3 rounded-xl bg-[var(--v-surface)] border border-[var(--v-border)] text-right text-sm font-semibold tabular-nums"
                      />
                    </div>

                    {poolCents > 0 && (
                      <input
                        type="range"
                        min={0}
                        max={maxSlider}
                        step={500}
                        value={assigned}
                        aria-label={`Allocation slider for ${env.name}`}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          setDrafts((prev) => ({ ...prev, [env.id]: val }));
                        }}
                        className="w-full accent-[var(--v-action)]"
                      />
                    )}

                    {mode === 'smart' && suggestion && (
                      <div className="text-[11px] text-[var(--v-text-muted)]">
                        Recommendation: {suggestion.reason}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={handleConfirm}
            disabled={totalDrafted <= 0 || remaining < 0}
            className="w-full min-h-[50px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-40 active:scale-[0.97] transition-transform cursor-pointer"
          >
            <Check size={16} />
            {remaining === 0 && totalDrafted > 0
              ? 'Confirm Allocation — Every Dollar Assigned'
              : `Confirm ${formatMoney(totalDrafted, currency, hide)} Allocation`}
          </button>
        </div>
      )}
    </BottomSheet>
  );
};

import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Archive,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Edit3,
  GripVertical,
  LayoutGrid,
  List,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import type { Envelope, EnvelopeGroupType, Transaction } from '../types/vault';
import {
  computeAvailableToBudget,
  computeEnvelopeBalance,
  computeEnvelopeSpentInPeriod,
  formatMoney,
  getEnvelopeVisualState,
  getYearMonth,
  parseCurrencyToCents,
  toISODate,
} from '../engine/ledger';
import {
  applyAllocationsAction,
  performMonthRolloverAction,
  reorderEnvelopeInGroup,
} from '../engine/actions';
import { SilverAsset } from './SilverAsset';
import { CircularProgressRing } from './CircularProgressRing';

interface EnvelopesScreenProps {
  selectedEnvelopeId: string | null;
  onSelectEnvelope: (env: Envelope | null) => void;
  onOpenNewEnvelope: () => void;
  onOpenAllocate: () => void;
  onOpenExpenseForEnvelope: (envelopeId: string) => void;
  onOpenTransferFromEnvelope: (envelopeId: string) => void;
  onEditEnvelope: (env: Envelope) => void;
  onSelectTransaction: (tx: Transaction) => void;
}

export const EnvelopesScreen: React.FC<EnvelopesScreenProps> = ({
  selectedEnvelopeId,
  onSelectEnvelope,
  onOpenNewEnvelope,
  onOpenAllocate,
  onOpenExpenseForEnvelope,
  onOpenTransferFromEnvelope,
  onEditEnvelope,
  onSelectTransaction,
}) => {
  const { state, commit, notify } = useVault();
  const [showArchived, setShowArchived] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [quickFundAmount, setQuickFundAmount] = useState('');
  const [fundingCoinAnim, setFundingCoinAnim] = useState(false);
  const [showQuickFund, setShowQuickFund] = useState(false);

  const wsId = state.activeWorkspaceId;
  const currency = state.user.currency || 'USD';
  const hide = state.theme.hideBalances;
  const todayISO = toISODate(new Date());
  const currentYM = getYearMonth(todayISO);

  const available = computeAvailableToBudget(state, wsId);

  const selectedEnvelope = useMemo(
    () => state.envelopes.find((e) => e.id === selectedEnvelopeId) || null,
    [state.envelopes, selectedEnvelopeId]
  );

  const toggleGroupCollapse = (groupId: EnvelopeGroupType) => {
    commit((prev) => ({
      ...prev,
      envelopeGroups: prev.envelopeGroups.map((g) =>
        g.id === groupId ? { ...g, collapsed: !g.collapsed } : g
      ),
    }));
  };

  const setLayout = (layout: 'grid' | 'list') => {
    commit((prev) => ({
      ...prev,
      theme: { ...prev.theme, envelopeLayout: layout },
    }));
  };

  const handleQuickFundSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEnvelope) return;
    const cents = parseCurrencyToCents(quickFundAmount);
    if (cents <= 0) {
      notify('Enter an amount greater than zero.', 'warning');
      return;
    }
    setFundingCoinAnim(true);
    window.setTimeout(() => {
      commit(
        (prev) =>
          applyAllocationsAction(
            prev,
            [{ envelopeId: selectedEnvelope.id, amountCents: cents }],
            todayISO,
            `Funded ${selectedEnvelope.name}`
          ).state,
        `Added ${formatMoney(cents, currency)} to ${selectedEnvelope.name}`,
        true
      );
      setQuickFundAmount('');
      setShowQuickFund(false);
      window.setTimeout(() => setFundingCoinAnim(false), 320);
    }, 480);
  };

  const handleArchiveToggle = (env: Envelope) => {
    commit(
      (prev) => ({
        ...prev,
        envelopes: prev.envelopes.map((item) =>
          item.id === env.id ? { ...item, archived: !item.archived } : item
        ),
      }),
      env.archived ? `Restored ${env.name}` : `Archived ${env.name}`
    );
    if (!env.archived) onSelectEnvelope(null);
  };

  const handleMonthRollover = () => {
    const [y, m] = currentYM.split('-').map((n) => parseInt(n, 10));
    const nextMonth = m === 12 ? 1 : m + 1;
    const nextYear = m === 12 ? y + 1 : y;
    const nextYM = `${nextYear}-${String(nextMonth).padStart(2, '0')}`;
    commit(
      (prev) => performMonthRolloverAction(prev, nextYM).state,
      `Month rollover applied for ${nextYM}`,
      true
    );
  };

  // Interactive Envelope Detail Screen
  if (selectedEnvelope) {
    const balance = computeEnvelopeBalance(
      selectedEnvelope,
      state.transactions,
      state.allocations,
      state.transfers
    );
    const spent = computeEnvelopeSpentInPeriod(selectedEnvelope.id, state.transactions, currentYM);
    const target = selectedEnvelope.targetCents;
    const pct =
      target > 0
        ? Math.max(0, Math.min(100, Math.round((Math.max(0, balance) / target) * 100)))
        : balance > 0
        ? 100
        : 0;
    const visualState = getEnvelopeVisualState(selectedEnvelope, balance);
    const envTxs = state.transactions
      .filter(
        (t) =>
          t.workspaceId === wsId &&
          (t.envelopeId === selectedEnvelope.id || t.toEnvelopeId === selectedEnvelope.id)
      )
      .sort((a, b) => b.date.localeCompare(a.date));

    return (
      <motion.div
        key={`detail-${selectedEnvelope.id}`}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        className="space-y-6 pb-8"
      >
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => onSelectEnvelope(null)}
            className="min-h-[44px] px-3 -ml-2 rounded-2xl inline-flex items-center gap-1.5 text-sm font-medium text-[var(--v-text)] hover:bg-[var(--v-surface)] cursor-pointer"
          >
            <ArrowLeft size={18} />
            Envelopes
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onEditEnvelope(selectedEnvelope)}
              className="min-h-[44px] px-3.5 rounded-2xl vault-card text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 size={14} /> Edit
            </button>
            <button
              type="button"
              onClick={() => handleArchiveToggle(selectedEnvelope)}
              aria-label={selectedEnvelope.archived ? 'Restore envelope' : 'Archive envelope'}
              className="min-h-[44px] min-w-[44px] rounded-2xl vault-card inline-flex items-center justify-center text-[var(--v-text-muted)] hover:text-[var(--v-text)] cursor-pointer"
            >
              <Archive size={16} />
            </button>
          </div>
        </div>

        {/* Hero Detail Card with Circular Progress Ring & Coin Funding Animation */}
        <div className="vault-card rounded-[24px] p-6 sm:p-8 flex flex-col items-center text-center relative overflow-hidden">
          <AnimatePresence>
            {fundingCoinAnim && (
              <motion.div
                initial={{ y: -90, opacity: 0, scale: 0.65 }}
                animate={{ y: 24, opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.5 }}
                transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                className="absolute top-6 z-20 pointer-events-none"
              >
                <SilverAsset id="coins" size={48} />
              </motion.div>
            )}
          </AnimatePresence>

          <motion.div
            animate={fundingCoinAnim ? { y: -6, scale: 1.04 } : { y: 0, scale: 1 }}
            transition={{ duration: 0.35 }}
            className="flex items-center gap-3"
          >
            <SilverAsset id={selectedEnvelope.icon} customUrl={selectedEnvelope.customIconUrl} size={84} tilt />
            <SilverAsset id={visualState} size={46} shadow={false} />
          </motion.div>

          <h1 className="mt-4 text-[26px] font-semibold tracking-tight">{selectedEnvelope.name}</h1>
          <div className="mt-1 text-xs text-[var(--v-text-muted)]">
            <span className="capitalize">{selectedEnvelope.group}</span>
            <span aria-hidden="true"> · </span>
            <span>{selectedEnvelope.rollover ? 'Rolls over monthly' : 'Resets monthly'}</span>
            {selectedEnvelope.dueDayOfMonth ? (
              <>
                <span aria-hidden="true"> · </span>
                <span>Due day {selectedEnvelope.dueDayOfMonth}</span>
              </>
            ) : null}
          </div>

          <div className="mt-6">
            <CircularProgressRing percent={pct} size={172} strokeWidth={10} overspent={balance < 0}>
              <div
                className={`text-[24px] font-semibold tabular-nums leading-tight ${
                  balance < 0 ? 'text-[var(--v-negative)]' : 'text-[var(--v-text)]'
                }`}
              >
                {formatMoney(balance, currency, hide)}
              </div>
              <div className="text-[11px] text-[var(--v-text-muted)] mt-0.5">
                {balance < 0 ? 'overspent' : 'remaining'}
              </div>
            </CircularProgressRing>
          </div>

          <p className="mt-4 text-sm text-[var(--v-text-muted)] tabular-nums">
            {formatMoney(spent, currency, hide)} spent this month
            {target > 0 ? ` of ${formatMoney(target, currency, hide)} target` : ''}
          </p>

          {selectedEnvelope.notes && (
            <p className="mt-2 text-xs text-[var(--v-text-muted)] max-w-md">{selectedEnvelope.notes}</p>
          )}

          {/* Action Row */}
          <div className="mt-6 grid grid-cols-3 gap-2.5 w-full max-w-md">
            <button
              type="button"
              onClick={() => setShowQuickFund((v) => !v)}
              className="min-h-[46px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.97] transition-transform cursor-pointer"
            >
              <Plus size={15} /> Add Funds
            </button>
            <button
              type="button"
              onClick={() => onOpenExpenseForEnvelope(selectedEnvelope.id)}
              className="min-h-[46px] rounded-2xl bg-[var(--v-surface-2)] text-[var(--v-text)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.97] transition-transform cursor-pointer"
            >
              <ArrowUpRight size={15} /> Expense
            </button>
            <button
              type="button"
              onClick={() => onOpenTransferFromEnvelope(selectedEnvelope.id)}
              className="min-h-[46px] rounded-2xl bg-[var(--v-surface-2)] text-[var(--v-text)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.97] transition-transform cursor-pointer"
            >
              <ArrowLeftRight size={15} /> Transfer
            </button>
          </div>

          {/* Inline Quick Fund Form */}
          <AnimatePresence>
            {showQuickFund && (
              <motion.form
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                onSubmit={handleQuickFundSubmit}
                className="w-full max-w-md mt-4 pt-4 border-t border-[var(--v-border)] text-left space-y-3 overflow-hidden"
              >
                <div className="flex items-center justify-between text-xs text-[var(--v-text-muted)]">
                  <span>Available to budget</span>
                  <span className="font-semibold tabular-nums text-[var(--v-text)]">
                    {formatMoney(available, currency, hide)}
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={quickFundAmount}
                    onChange={(e) => setQuickFundAmount(e.target.value)}
                    placeholder="Amount to fund"
                    aria-label="Amount to add to envelope"
                    className="flex-1 min-h-[46px] px-4 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm font-semibold tabular-nums"
                  />
                  <button
                    type="submit"
                    className="px-5 min-h-[46px] rounded-[14px] bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold cursor-pointer"
                  >
                    Fund
                  </button>
                </div>
              </motion.form>
            )}
          </AnimatePresence>
        </div>

        {/* Envelope Transaction History */}
        <section className="vault-card rounded-[20px] p-5">
          <h2 className="text-[17px] font-semibold mb-3">Envelope Activity</h2>
          {envTxs.length === 0 ? (
            <p className="text-sm text-[var(--v-text-muted)] py-4 text-center">
              No expenses or transfers recorded for {selectedEnvelope.name} yet.
            </p>
          ) : (
            <div className="divide-y divide-[var(--v-border)]">
              {envTxs.map((tx) => {
                const isIn =
                  tx.type === 'refund' ||
                  (tx.type === 'envelope_transfer' && tx.toEnvelopeId === selectedEnvelope.id);
                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => onSelectTransaction(tx)}
                    className="w-full py-3 flex items-center justify-between gap-3 text-left hover:opacity-80 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{tx.merchant}</div>
                      <div className="text-xs text-[var(--v-text-muted)]">
                        {tx.date} · {tx.type.replace('_', ' ')}
                      </div>
                    </div>
                    <div
                      className={`text-sm font-semibold tabular-nums ${
                        isIn ? 'text-[var(--v-positive)]' : 'text-[var(--v-text)]'
                      }`}
                    >
                      {formatMoney(isIn ? tx.amountCents : -tx.amountCents, currency, hide, { signed: isIn })}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </motion.div>
    );
  }

  // Envelopes Directory Screen
  const archivedCount = state.envelopes.filter((e) => e.workspaceId === wsId && e.archived).length;

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Envelopes</h1>
          <p className="text-xs text-[var(--v-text-muted)] mt-0.5 tabular-nums">
            Available to assign: <span className="font-semibold text-[var(--v-text)]">{formatMoney(available, currency, hide)}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-[var(--v-surface)] border border-[var(--v-border)]">
            <button
              type="button"
              onClick={() => setLayout('grid')}
              aria-label="Grid view"
              className={`min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center cursor-pointer ${
                state.theme.envelopeLayout === 'grid'
                  ? 'bg-[var(--v-surface-2)] text-[var(--v-text)]'
                  : 'text-[var(--v-text-muted)]'
              }`}
            >
              <LayoutGrid size={16} />
            </button>
            <button
              type="button"
              onClick={() => setLayout('list')}
              aria-label="List view"
              className={`min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center cursor-pointer ${
                state.theme.envelopeLayout === 'list'
                  ? 'bg-[var(--v-surface-2)] text-[var(--v-text)]'
                  : 'text-[var(--v-text-muted)]'
              }`}
            >
              <List size={16} />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenAllocate}
            className="min-h-[44px] px-4 rounded-2xl bg-[var(--v-surface)] border border-[var(--v-border)] text-xs font-semibold text-[var(--v-text)] active:scale-[0.97] transition-transform cursor-pointer"
          >
            Allocate
          </button>

          <button
            type="button"
            onClick={onOpenNewEnvelope}
            className="min-h-[44px] px-4 rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold inline-flex items-center gap-1.5 active:scale-[0.97] transition-transform cursor-pointer"
          >
            <Plus size={15} /> New
          </button>
        </div>
      </div>

      {/* Collapsible Envelope Groups */}
      <div className="space-y-6">
        {state.envelopeGroups.map((group) => {
          const items = state.envelopes
            .filter((e) => e.workspaceId === wsId && e.group === group.id && !e.archived)
            .sort((a, b) => a.order - b.order);

          const groupTotal = items.reduce(
            (sum, env) => sum + computeEnvelopeBalance(env, state.transactions, state.allocations, state.transfers),
            0
          );

          return (
            <section key={group.id} className="space-y-3">
              <button
                type="button"
                onClick={() => toggleGroupCollapse(group.id)}
                className="w-full flex items-center justify-between py-1 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <h2 className="text-[15px] font-semibold tracking-tight">{group.label}</h2>
                  <span className="text-xs text-[var(--v-text-muted)] tabular-nums">({items.length})</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold tabular-nums">
                    {formatMoney(groupTotal, currency, hide)}
                  </span>
                  {group.collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                </div>
              </button>

              {!group.collapsed && (
                items.length === 0 ? (
                  <div className="vault-card rounded-2xl p-4 text-xs text-[var(--v-text-muted)] flex items-center justify-between">
                    <span>No envelopes in {group.label}.</span>
                    <button
                      type="button"
                      onClick={onOpenNewEnvelope}
                      className="font-semibold text-[var(--v-text)] cursor-pointer"
                    >
                      Add envelope
                    </button>
                  </div>
                ) : state.theme.envelopeLayout === 'grid' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {items.map((env) => {
                      const bal = computeEnvelopeBalance(env, state.transactions, state.allocations, state.transfers);
                      const pct =
                        env.targetCents > 0
                          ? Math.max(0, Math.min(100, Math.round((Math.max(0, bal) / env.targetCents) * 100)))
                          : bal > 0
                          ? 100
                          : 0;
                      return (
                        <div
                          key={env.id}
                          draggable
                          onDragStart={() => setDraggedId(env.id)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => {
                            if (draggedId && draggedId !== env.id) {
                              commit((prev) => ({
                                ...prev,
                                envelopes: reorderEnvelopeInGroup(prev.envelopes, wsId, group.id, draggedId, env.id),
                              }));
                            }
                            setDraggedId(null);
                          }}
                          className="vault-card rounded-[20px] p-4 flex flex-col justify-between transition-transform hover:-translate-y-0.5"
                        >
                          <div className="flex items-start justify-between">
                            <button
                              type="button"
                              onClick={() => onSelectEnvelope(env)}
                              className="cursor-pointer"
                              aria-label={`Open ${env.name}`}
                            >
                              <SilverAsset id={env.icon} customUrl={env.customIconUrl} size={48} />
                            </button>
                            <span
                              className="text-[var(--v-text-muted)] opacity-45 cursor-grab"
                              title="Drag to reorder"
                            >
                              <GripVertical size={15} />
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => onSelectEnvelope(env)}
                            className="mt-3 text-left w-full cursor-pointer"
                          >
                            <div className="text-xs font-medium text-[var(--v-text-muted)] truncate">{env.name}</div>
                            <div
                              className={`mt-0.5 text-[16px] font-semibold tabular-nums ${
                                bal < 0 ? 'text-[var(--v-negative)]' : 'text-[var(--v-text)]'
                              }`}
                            >
                              {formatMoney(bal, currency, hide)}
                            </div>
                            <div className="text-[11px] text-[var(--v-text-muted)] tabular-nums">
                              {env.targetCents > 0 ? `of ${formatMoney(env.targetCents, currency, hide)}` : 'no target'}
                            </div>
                            <div className="mt-2.5 h-1 w-full rounded-full bg-[var(--v-surface-2)] overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${
                                  bal < 0
                                    ? 'bg-[var(--v-negative)]'
                                    : group.id === 'savings'
                                    ? 'bg-[var(--v-positive)]'
                                    : 'bg-[var(--v-graphite)]'
                                }`}
                                style={{ width: `${bal < 0 ? 100 : pct}%` }}
                              />
                            </div>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="vault-card rounded-[20px] divide-y divide-[var(--v-border)]">
                    {items.map((env) => {
                      const bal = computeEnvelopeBalance(env, state.transactions, state.allocations, state.transfers);
                      return (
                        <div
                          key={env.id}
                          draggable
                          onDragStart={() => setDraggedId(env.id)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => {
                            if (draggedId && draggedId !== env.id) {
                              commit((prev) => ({
                                ...prev,
                                envelopes: reorderEnvelopeInGroup(prev.envelopes, wsId, group.id, draggedId, env.id),
                              }));
                            }
                            setDraggedId(null);
                          }}
                          className="px-4 py-3 flex items-center gap-3"
                        >
                          <GripVertical size={15} className="text-[var(--v-text-muted)] opacity-45 shrink-0 cursor-grab" />
                          <button
                            type="button"
                            onClick={() => onSelectEnvelope(env)}
                            className="flex-1 flex items-center justify-between gap-3 text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <SilverAsset id={env.icon} customUrl={env.customIconUrl} size={40} shadow={false} />
                              <div className="min-w-0">
                                <div className="text-sm font-medium truncate">{env.name}</div>
                                <div className="text-xs text-[var(--v-text-muted)] tabular-nums">
                                  Target {formatMoney(env.targetCents, currency, hide)}
                                  {env.dueDayOfMonth ? ` · Due ${env.dueDayOfMonth}` : ''}
                                </div>
                              </div>
                            </div>
                            <div
                              className={`text-sm font-semibold tabular-nums ${
                                bal < 0 ? 'text-[var(--v-negative)]' : 'text-[var(--v-text)]'
                              }`}
                            >
                              {formatMoney(bal, currency, hide)}
                            </div>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )
              )}
            </section>
          );
        })}
      </div>

      {/* Footer Actions: Month Rollover & Archived */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--v-border)]">
        <button
          type="button"
          onClick={handleMonthRollover}
          className="min-h-[42px] px-3.5 rounded-xl bg-[var(--v-surface)] border border-[var(--v-border)] text-xs font-medium text-[var(--v-text-muted)] hover:text-[var(--v-text)] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw size={14} /> Run Month Rollover
        </button>

        {archivedCount > 0 && (
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="min-h-[42px] px-3.5 rounded-xl text-xs font-medium text-[var(--v-text-muted)] hover:text-[var(--v-text)] cursor-pointer"
          >
            {showArchived ? 'Hide' : 'Show'} archived ({archivedCount})
          </button>
        )}
      </div>

      {showArchived && archivedCount > 0 && (
        <div className="vault-card rounded-[20px] p-4 space-y-2">
          <div className="text-xs font-semibold text-[var(--v-text-muted)]">Archived Envelopes</div>
          {state.envelopes
            .filter((e) => e.workspaceId === wsId && e.archived)
            .map((env) => (
              <div key={env.id} className="flex items-center justify-between py-2">
                <div className="flex items-center gap-3">
                  <SilverAsset id="sealed" size={34} shadow={false} />
                  <span className="text-sm font-medium">{env.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleArchiveToggle(env)}
                  className="text-xs font-semibold text-[var(--v-text)] px-3 py-1.5 rounded-lg bg-[var(--v-surface-2)] cursor-pointer"
                >
                  Restore
                </button>
              </div>
            ))}
        </div>
      )}
    </div>
  );
};

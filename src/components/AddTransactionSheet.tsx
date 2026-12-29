import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CalendarClock,
  Delete,
  Layers,
  Paperclip,
  Plus,
  Repeat,
  RotateCcw,
  Target,
  Trash2,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import type { AssetId, BillingFrequency, Envelope, EnvelopeGroupType, Transaction } from '../types/vault';
import { ENVELOPE_ICON_OPTIONS } from '../assets/registry';
import {
  computeAccountBalance,
  computeEnvelopeBalance,
  formatMoney,
  parseCurrencyToCents,
  toISODate,
} from '../engine/ledger';
import {
  createEnvelopeAction,
  deleteTransactionAction,
  editTransactionAction,
  makeId,
  recordAccountTransferAction,
  recordEnvelopeTransferAction,
  recordExpenseAction,
  recordIncomeAction,
  recordRefundAction,
  reverseTransactionAction,
} from '../engine/actions';
import { BottomSheet } from './BottomSheet';
import { SilverAsset } from './SilverAsset';

export type SheetMode =
  | 'menu'
  | 'expense'
  | 'income'
  | 'transfer'
  | 'envelope_form'
  | 'tx_detail';

interface AddTransactionSheetProps {
  open: boolean;
  mode: SheetMode;
  initialEnvelopeId?: string;
  editingEnvelope?: Envelope | null;
  selectedTransaction?: Transaction | null;
  onClose: () => void;
  onChangeMode: (mode: SheetMode) => void;
  onOpenPaydayAllocate: (receivedCents?: number) => void;
  onOpenFeature: (feature: 'goals' | 'subscriptions' | 'calendar') => void;
}

export const AddTransactionSheet: React.FC<AddTransactionSheetProps> = ({
  open,
  mode,
  initialEnvelopeId,
  editingEnvelope,
  selectedTransaction,
  onClose,
  onChangeMode,
  onOpenPaydayAllocate,
  onOpenFeature,
}) => {
  const { state, commit, notify } = useVault();
  const wsId = state.activeWorkspaceId;
  const currency = state.user.currency || 'USD';
  const hide = state.theme.hideBalances;
  const todayISO = toISODate(new Date());

  const activeEnvelopes = useMemo(
    () => state.envelopes.filter((e) => e.workspaceId === wsId && !e.archived),
    [state.envelopes, wsId]
  );
  const activeAccounts = useMemo(
    () => state.accounts.filter((a) => a.workspaceId === wsId && !a.archived),
    [state.accounts, wsId]
  );

  // Expense / Income / Transfer state
  const [amountStr, setAmountStr] = useState('');
  const [merchant, setMerchant] = useState('');
  const [date, setDate] = useState(todayISO);
  const [accountId, setAccountId] = useState(activeAccounts[0]?.id || '');
  const [toAccountId, setToAccountId] = useState(activeAccounts[1]?.id || activeAccounts[0]?.id || '');
  const [envelopeId, setEnvelopeId] = useState(initialEnvelopeId || activeEnvelopes[0]?.id || '');
  const [toEnvelopeId, setToEnvelopeId] = useState(activeEnvelopes[1]?.id || activeEnvelopes[0]?.id || '');
  const [note, setNote] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | undefined>(undefined);
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurringFreq, setRecurringFreq] = useState<BillingFrequency>('monthly');
  const [allocateImmediately, setAllocateImmediately] = useState(true);
  const [transferKind, setTransferKind] = useState<'envelope' | 'account'>('envelope');
  const [overspendWarning, setOverspendWarning] = useState(false);
  const [formError, setFormError] = useState('');

  // Envelope form state
  const [envName, setEnvName] = useState('');
  const [envIcon, setEnvIcon] = useState<AssetId>('housing');
  const [envGroup, setEnvGroup] = useState<EnvelopeGroupType>('variable');
  const [envTarget, setEnvTarget] = useState('');
  const [envMin, setEnvMin] = useState('');
  const [envDueDay, setEnvDueDay] = useState('');
  const [envRollover, setEnvRollover] = useState(true);
  const [envNotes, setEnvNotes] = useState('');

  // Tx detail / refund edit state
  const [txEditMerchant, setTxEditMerchant] = useState('');
  const [txEditAmount, setTxEditAmount] = useState('');
  const [txEditDate, setTxEditDate] = useState('');
  const [txEditEnvId, setTxEditEnvId] = useState('');
  const [refundAmountStr, setRefundAmountStr] = useState('');
  const [showRefundInput, setShowRefundInput] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFormError('');
    setOverspendWarning(false);
    setShowRefundInput(false);
    setRefundAmountStr('');
    setReceiptDataUrl(undefined);
    setDate(todayISO);
    setAccountId(activeAccounts[0]?.id || '');
    setToAccountId(activeAccounts[1]?.id || activeAccounts[0]?.id || '');

    if (mode === 'expense' || mode === 'income' || mode === 'transfer') {
      setAmountStr('');
      setMerchant('');
      setNote('');
      setIsRecurring(false);
      const startEnv = initialEnvelopeId || activeEnvelopes[0]?.id || '';
      setEnvelopeId(startEnv);
      const otherEnv = activeEnvelopes.find((e) => e.id !== startEnv)?.id || startEnv;
      setToEnvelopeId(otherEnv);
    }

    if (mode === 'envelope_form') {
      if (editingEnvelope) {
        setEnvName(editingEnvelope.name);
        setEnvIcon(editingEnvelope.icon);
        setEnvGroup(editingEnvelope.group);
        setEnvTarget(editingEnvelope.targetCents ? (editingEnvelope.targetCents / 100).toFixed(2) : '');
        setEnvMin(editingEnvelope.minimumBalanceCents ? (editingEnvelope.minimumBalanceCents / 100).toFixed(2) : '');
        setEnvDueDay(editingEnvelope.dueDayOfMonth ? String(editingEnvelope.dueDayOfMonth) : '');
        setEnvRollover(editingEnvelope.rollover);
        setEnvNotes(editingEnvelope.notes || '');
      } else {
        setEnvName('');
        setEnvIcon('shopping');
        setEnvGroup('variable');
        setEnvTarget('');
        setEnvMin('');
        setEnvDueDay('');
        setEnvRollover(true);
        setEnvNotes('');
      }
    }

    if (mode === 'tx_detail' && selectedTransaction) {
      setTxEditMerchant(selectedTransaction.merchant);
      setTxEditAmount((selectedTransaction.amountCents / 100).toFixed(2));
      setTxEditDate(selectedTransaction.date);
      setTxEditEnvId(selectedTransaction.envelopeId || '');
    }
  }, [open, mode, initialEnvelopeId, editingEnvelope, selectedTransaction, activeAccounts, activeEnvelopes, todayISO]);

  const amountCents = parseCurrencyToCents(amountStr);
  const selectedEnv = activeEnvelopes.find((e) => e.id === envelopeId);
  const targetEnv = activeEnvelopes.find((e) => e.id === toEnvelopeId);

  const selectedEnvBalance = selectedEnv
    ? computeEnvelopeBalance(selectedEnv, state.transactions, state.allocations, state.transfers)
    : 0;
  const targetEnvBalance = targetEnv
    ? computeEnvelopeBalance(targetEnv, state.transactions, state.allocations, state.transfers)
    : 0;

  const tapKeypad = (key: string) => {
    setFormError('');
    setOverspendWarning(false);
    if (key === 'del') {
      setAmountStr((prev) => prev.slice(0, -1));
      return;
    }
    if (key === '.' && amountStr.includes('.')) return;
    if (amountStr.includes('.') && amountStr.split('.')[1].length >= 2) return;
    if (amountStr.length >= 10) return;
    setAmountStr((prev) => (prev === '0' && key !== '.' ? key : prev + key));
  };

  const handleReceiptUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setFormError('Receipt image must be under 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setReceiptDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const submitExpense = (forceOverspend = false) => {
    setFormError('');
    if (amountCents <= 0) {
      setFormError('Enter an expense amount.');
      return;
    }
    if (!merchant.trim()) {
      setFormError('Enter a merchant or description.');
      return;
    }
    if (!accountId) {
      setFormError('Create an account in Profile before recording expenses.');
      return;
    }
    // Check overspend before committing
    if (selectedEnv && amountCents > selectedEnvBalance && !forceOverspend) {
      setOverspendWarning(true);
      return;
    }

    const res = recordExpenseAction(state, {
      amountCents,
      merchant: merchant.trim(),
      date,
      accountId,
      envelopeId: envelopeId || undefined,
      note,
      receiptDataUrl,
    });
    if (res.error) {
      setFormError(res.error);
      return;
    }

    let nextState = res.state;
    if (isRecurring) {
      nextState = {
        ...nextState,
        recurringPayments: [
          {
            id: makeId('bill'),
            workspaceId: wsId,
            name: merchant.trim(),
            amountCents,
            frequency: recurringFreq,
            nextDueDate: date,
            envelopeId: envelopeId || undefined,
            accountId,
            reminderDaysBefore: 3,
            active: true,
            createdAt: new Date().toISOString(),
          },
          ...nextState.recurringPayments,
        ],
      };
    }

    commit(() => nextState, `Recorded ${formatMoney(amountCents, currency)} at ${merchant.trim()}`, true);
    onClose();
  };

  const submitIncome = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (amountCents <= 0) {
      setFormError('Enter an income amount.');
      return;
    }
    if (!accountId) {
      setFormError('Select a receiving account.');
      return;
    }
    const sourceName = merchant.trim() || 'Paycheck';
    const res = recordIncomeAction(state, {
      amountCents,
      merchant: sourceName,
      date,
      accountId,
      note,
    });
    if (res.error) {
      setFormError(res.error);
      return;
    }
    let nextState = res.state;
    if (isRecurring) {
      nextState = {
        ...nextState,
        incomeSources: [
          {
            id: makeId('inc'),
            workspaceId: wsId,
            name: sourceName,
            expectedAmountCents: amountCents,
            frequency: state.user.payFrequency,
            nextPayday: date,
            accountId,
            active: true,
          },
          ...nextState.incomeSources,
        ],
      };
    }

    commit(() => nextState, `Recorded ${formatMoney(amountCents, currency)} income`, true);
    onClose();
    if (allocateImmediately) {
      onOpenPaydayAllocate(amountCents);
    }
  };

  const submitTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (amountCents <= 0) {
      setFormError('Enter a transfer amount.');
      return;
    }
    if (transferKind === 'envelope') {
      const res = recordEnvelopeTransferAction(state, {
        fromEnvelopeId: envelopeId,
        toEnvelopeId,
        amountCents,
        date,
        note,
      });
      if (res.error) {
        setFormError(res.error);
        return;
      }
      commit(() => res.state, `Transferred ${formatMoney(amountCents, currency)} between envelopes`, true);
    } else {
      const res = recordAccountTransferAction(state, {
        fromAccountId: accountId,
        toAccountId,
        amountCents,
        date,
        note,
      });
      if (res.error) {
        setFormError(res.error);
        return;
      }
      commit(() => res.state, `Transferred ${formatMoney(amountCents, currency)} between accounts`, true);
    }
    onClose();
  };

  const submitEnvelopeForm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const targetCents = Math.max(0, parseCurrencyToCents(envTarget || '0'));
    const minimumBalanceCents = Math.max(0, parseCurrencyToCents(envMin || '0'));
    const dueNum = envDueDay ? Math.min(31, Math.max(1, parseInt(envDueDay, 10))) : undefined;

    if (!envName.trim()) {
      setFormError('Envelope name is required.');
      return;
    }

    if (editingEnvelope) {
      commit(
        (prev) => ({
          ...prev,
          envelopes: prev.envelopes.map((item) =>
            item.id === editingEnvelope.id
              ? {
                  ...item,
                  name: envName.trim(),
                  icon: envIcon,
                  group: envGroup,
                  targetCents,
                  minimumBalanceCents,
                  dueDayOfMonth: dueNum,
                  rollover: envRollover,
                  notes: envNotes.trim(),
                }
              : item
          ),
        }),
        `Updated ${envName.trim()}`
      );
      onClose();
      return;
    }

    const res = createEnvelopeAction(state, {
      name: envName.trim(),
      icon: envIcon,
      group: envGroup,
      openingAllocationCents: 0,
      targetCents,
      minimumBalanceCents,
      fundingFrequency: 'monthly',
      dueDayOfMonth: dueNum,
      rollover: envRollover,
      notes: envNotes.trim(),
    });
    if (res.error) {
      setFormError(res.error);
      return;
    }
    commit(() => res.state, `Created envelope "${envName.trim()}"`);
    onClose();
  };

  const titleByMode: Record<SheetMode, string> = {
    menu: 'Quick Action',
    expense: 'Record Expense',
    income: 'Add Income',
    transfer: 'Transfer Funds',
    envelope_form: editingEnvelope ? `Edit ${editingEnvelope.name}` : 'Create Envelope',
    tx_detail: 'Transaction Details',
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={titleByMode[mode]}>
      {mode === 'menu' && (
        <div className="grid grid-cols-1 gap-2">
          {[
            { label: 'Record expense', desc: 'Log spending from an envelope', Icon: ArrowUpRight, action: () => onChangeMode('expense') },
            { label: 'Add income', desc: 'Record paycheck or deposit', Icon: ArrowDownLeft, action: () => onChangeMode('income') },
            { label: 'Transfer between envelopes', desc: 'Move assigned cash cleanly', Icon: ArrowLeftRight, action: () => onChangeMode('transfer') },
            {
              label: 'Allocate funds',
              desc: 'Distribute available money into envelopes',
              Icon: Layers,
              action: () => {
                onClose();
                onOpenPaydayAllocate();
              },
            },
            { label: 'Create envelope', desc: 'Add a custom fixed, flexible, or savings category', Icon: Plus, action: () => onChangeMode('envelope_form') },
            {
              label: 'Create savings goal',
              desc: 'Set a target date and payday contribution plan',
              Icon: Target,
              action: () => {
                onClose();
                onOpenFeature('goals');
              },
            },
            {
              label: 'Add recurring payment',
              desc: 'Track a monthly bill or subscription renewal',
              Icon: Repeat,
              action: () => {
                onClose();
                onOpenFeature('subscriptions');
              },
            },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={item.action}
              className="w-full min-h-[56px] px-4 py-3 rounded-2xl bg-[var(--v-surface-2)] hover:bg-[var(--v-border)]/60 flex items-center gap-3.5 text-left active:scale-[0.98] transition-all cursor-pointer"
            >
              <div className="w-10 h-10 rounded-full bg-[var(--v-surface)] border border-[var(--v-border)] flex items-center justify-center shrink-0">
                <item.Icon size={18} />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold">{item.label}</div>
                <div className="text-xs text-[var(--v-text-muted)]">{item.desc}</div>
              </div>
            </button>
          ))}
        </div>
      )}

      {mode === 'expense' && (
        <div className="space-y-4">
          {/* Amount Display + Direct Input */}
          <div className="text-center py-2">
            <input
              type="text"
              inputMode="decimal"
              aria-label="Expense amount"
              value={amountStr}
              onChange={(e) => {
                setAmountStr(e.target.value.replace(/[^0-9.]/g, ''));
                setOverspendWarning(false);
              }}
              placeholder="0.00"
              className="w-full text-center text-[36px] font-semibold tracking-tight tabular-nums bg-transparent focus:outline-none"
            />
            {selectedEnv && (
              <div className="mt-1 text-xs text-[var(--v-text-muted)] tabular-nums">
                {selectedEnv.name}: {formatMoney(selectedEnvBalance, currency, hide)} →{' '}
                <span
                  className={
                    selectedEnvBalance - amountCents < 0
                      ? 'text-[var(--v-negative)] font-semibold'
                      : 'text-[var(--v-text)] font-semibold'
                  }
                >
                  {formatMoney(selectedEnvBalance - amountCents, currency, hide)}
                </span>
              </div>
            )}
          </div>

          {/* Overspend Explicit Guard */}
          {overspendWarning && selectedEnv && (
            <div className="p-4 rounded-2xl bg-[var(--v-surface-2)] border border-[var(--v-negative)]/40 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={18} className="text-[var(--v-negative)] shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed">
                  <div className="font-semibold text-[var(--v-text)]">
                    Exceeds {selectedEnv.name} balance by {formatMoney(amountCents - selectedEnvBalance, currency)}
                  </div>
                  <p className="text-[var(--v-text-muted)] mt-0.5">
                    VAULT never silently moves money from other envelopes. Choose how to proceed:
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onChangeMode('transfer')}
                  className="flex-1 min-h-[40px] px-3 rounded-xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold cursor-pointer"
                >
                  Transfer Funds First
                </button>
                <button
                  type="button"
                  onClick={() => submitExpense(true)}
                  className="flex-1 min-h-[40px] px-3 rounded-xl bg-[var(--v-surface)] border border-[var(--v-negative)] text-[var(--v-negative)] text-xs font-semibold cursor-pointer"
                >
                  Record Overspent
                </button>
                <button
                  type="button"
                  onClick={() => setOverspendWarning(false)}
                  className="min-h-[40px] px-3 rounded-xl bg-[var(--v-surface)] border border-[var(--v-border)] text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Envelope Selector Strip */}
          <div>
            <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1.5">Envelope</label>
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              {activeEnvelopes.map((env) => {
                const active = env.id === envelopeId;
                return (
                  <button
                    key={env.id}
                    type="button"
                    onClick={() => {
                      setEnvelopeId(env.id);
                      setOverspendWarning(false);
                    }}
                    className={`shrink-0 px-3 py-2 rounded-2xl border flex items-center gap-2 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--v-action)] text-[var(--v-action-fg)] border-[var(--v-action)]'
                        : 'bg-[var(--v-surface-2)] text-[var(--v-text)] border-[var(--v-border)]'
                    }`}
                  >
                    <SilverAsset id={env.icon} alt="" size={24} shadow={false} />
                    <span className="text-xs font-medium whitespace-nowrap">{env.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="exp-merchant" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
                Merchant
              </label>
              <input
                id="exp-merchant"
                type="text"
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                placeholder="e.g. Trader Joe's"
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              />
            </div>
            <div>
              <label htmlFor="exp-date" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
                Date
              </label>
              <input
                id="exp-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="exp-account" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
                Payment account
              </label>
              <select
                id="exp-account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              >
                {activeAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="exp-note" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
                Note (optional)
              </label>
              <input
                id="exp-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Details..."
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              />
            </div>
          </div>

          {/* Receipt & Recurring toggles */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--v-text-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={isRecurring}
                onChange={(e) => setIsRecurring(e.target.checked)}
                className="rounded"
              />
              <CalendarClock size={14} /> Recurring expense
            </label>

            {isRecurring && (
              <select
                aria-label="Recurring frequency"
                value={recurringFreq}
                onChange={(e) => setRecurringFreq(e.target.value as BillingFrequency)}
                className="min-h-[34px] px-2.5 rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] text-xs"
              >
                <option value="weekly">Weekly</option>
                <option value="biweekly">Biweekly</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="annual">Annual</option>
              </select>
            )}

            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--v-text-muted)] hover:text-[var(--v-text)] cursor-pointer">
              <Paperclip size={14} />
              <span>{receiptDataUrl ? 'Receipt attached' : 'Attach receipt'}</span>
              <input type="file" accept="image/*" onChange={handleReceiptUpload} className="sr-only" />
            </label>
          </div>

          {/* Tactile Currency Keypad */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => tapKeypad(k)}
                aria-label={k === 'del' ? 'Backspace' : `Digit ${k}`}
                className="min-h-[44px] rounded-2xl bg-[var(--v-surface-2)] text-base font-semibold tabular-nums flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
              >
                {k === 'del' ? <Delete size={18} /> : k}
              </button>
            ))}
          </div>

          {formError && <p className="text-xs text-[var(--v-negative)]">{formError}</p>}

          <button
            type="button"
            onClick={() => submitExpense(false)}
            className="w-full min-h-[50px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] font-semibold text-sm active:scale-[0.97] transition-transform cursor-pointer"
          >
            Save Expense
          </button>
        </div>
      )}

      {mode === 'income' && (
        <form onSubmit={submitIncome} className="space-y-4">
          <div className="flex flex-col items-center py-2">
            <SilverAsset id="coins" size={58} />
            <input
              type="text"
              inputMode="decimal"
              aria-label="Income amount"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value.replace(/[^0-9.]/g, ''))}
              placeholder="0.00"
              autoFocus
              className="mt-2 w-full text-center text-[36px] font-semibold tracking-tight tabular-nums bg-transparent focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="inc-source" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
              Income source
            </label>
            <input
              id="inc-source"
              type="text"
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              placeholder="e.g. Employer Payroll, Freelance"
              className="w-full min-h-[46px] px-4 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="inc-date" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
                Payment date
              </label>
              <input
                id="inc-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              />
            </div>
            <div>
              <label htmlFor="inc-account" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
                Receiving account
              </label>
              <select
                id="inc-account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              >
                {activeAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-center justify-between p-3 rounded-2xl bg-[var(--v-surface-2)] cursor-pointer">
              <span className="text-xs font-medium">Allocate immediately after saving</span>
              <input
                type="checkbox"
                checked={allocateImmediately}
                onChange={(e) => setAllocateImmediately(e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between p-3 rounded-2xl bg-[var(--v-surface-2)] cursor-pointer">
              <span className="text-xs font-medium">Save as recurring income source</span>
              <input
                type="checkbox"
                checked={isRecurring}
                onChange={(e) => setIsRecurring(e.target.checked)}
              />
            </label>
          </div>

          {formError && <p className="text-xs text-[var(--v-negative)]">{formError}</p>}

          <button
            type="submit"
            className="w-full min-h-[50px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] font-semibold text-sm active:scale-[0.97] transition-transform cursor-pointer"
          >
            Record Income
          </button>
        </form>
      )}

      {mode === 'transfer' && (
        <form onSubmit={submitTransfer} className="space-y-4">
          {/* Segmented mode switcher */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--v-surface-2)]">
            <button
              type="button"
              onClick={() => setTransferKind('envelope')}
              className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer ${
                transferKind === 'envelope'
                  ? 'bg-[var(--v-surface)] text-[var(--v-text)] shadow-sm'
                  : 'text-[var(--v-text-muted)]'
              }`}
            >
              Between Envelopes
            </button>
            <button
              type="button"
              onClick={() => setTransferKind('account')}
              className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer ${
                transferKind === 'account'
                  ? 'bg-[var(--v-surface)] text-[var(--v-text)] shadow-sm'
                  : 'text-[var(--v-text-muted)]'
              }`}
            >
              Between Accounts
            </button>
          </div>

          {/* Animated silver envelope transfer visual */}
          <div className="flex items-center justify-center gap-5 py-3">
            <SilverAsset
              id={transferKind === 'envelope' ? selectedEnv?.icon || 'funded' : 'coins'}
              size={54}
            />
            <motion.div
              animate={{ x: [0, 6, 0] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
              className="text-[var(--v-text-muted)]"
            >
              <ArrowLeftRight size={20} />
            </motion.div>
            <SilverAsset
              id={transferKind === 'envelope' ? targetEnv?.icon || 'funded' : 'savings'}
              size={54}
            />
          </div>

          <div>
            <label htmlFor="trf-amount" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
              Amount ({currency})
            </label>
            <input
              id="trf-amount"
              type="text"
              inputMode="decimal"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value.replace(/[^0-9.]/g, ''))}
              placeholder="0.00"
              className="w-full min-h-[48px] px-4 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-lg font-semibold tabular-nums"
            />
          </div>

          {transferKind === 'envelope' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="trf-from-env" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
                  From envelope
                </label>
                <select
                  id="trf-from-env"
                  value={envelopeId}
                  onChange={(e) => setEnvelopeId(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
                >
                  {activeEnvelopes.map((env) => (
                    <option key={env.id} value={env.id}>
                      {env.name}
                    </option>
                  ))}
                </select>
                {selectedEnv && (
                  <p className="mt-1 text-[11px] text-[var(--v-text-muted)] tabular-nums">
                    {formatMoney(selectedEnvBalance, currency, hide)} →{' '}
                    {formatMoney(selectedEnvBalance - amountCents, currency, hide)}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="trf-to-env" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
                  To envelope
                </label>
                <select
                  id="trf-to-env"
                  value={toEnvelopeId}
                  onChange={(e) => setToEnvelopeId(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
                >
                  {activeEnvelopes.map((env) => (
                    <option key={env.id} value={env.id}>
                      {env.name}
                    </option>
                  ))}
                </select>
                {targetEnv && (
                  <p className="mt-1 text-[11px] text-[var(--v-text-muted)] tabular-nums">
                    {formatMoney(targetEnvBalance, currency, hide)} →{' '}
                    {formatMoney(targetEnvBalance + amountCents, currency, hide)}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="trf-from-acc" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
                  From account
                </label>
                <select
                  id="trf-from-acc"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
                >
                  {activeAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({formatMoney(computeAccountBalance(acc, state.transactions), currency, hide)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="trf-to-acc" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
                  To account
                </label>
                <select
                  id="trf-to-acc"
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
                >
                  {activeAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({formatMoney(computeAccountBalance(acc, state.transactions), currency, hide)})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="trf-note" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
              Note (optional)
            </label>
            <input
              id="trf-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Reason for transfer"
              className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
            />
          </div>

          {formError && <p className="text-xs text-[var(--v-negative)]">{formError}</p>}

          <button
            type="submit"
            className="w-full min-h-[50px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] font-semibold text-sm active:scale-[0.97] transition-transform cursor-pointer"
          >
            Confirm Transfer
          </button>
        </form>
      )}

      {mode === 'envelope_form' && (
        <form onSubmit={submitEnvelopeForm} className="space-y-4">
          <div>
            <label htmlFor="env-name" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
              Envelope name
            </label>
            <input
              id="env-name"
              type="text"
              value={envName}
              onChange={(e) => setEnvName(e.target.value)}
              placeholder="e.g. Groceries, Rent, Emergency Fund"
              className="w-full min-h-[46px] px-4 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-[var(--v-text-muted)] mb-1.5">3D Silver Icon</span>
            <div className="grid grid-cols-5 gap-2">
              {ENVELOPE_ICON_OPTIONS.map((icon) => (
                <button
                  key={icon}
                  type="button"
                  onClick={() => setEnvIcon(icon)}
                  aria-label={`Select ${icon} icon`}
                  className={`p-2 rounded-2xl border flex items-center justify-center cursor-pointer ${
                    envIcon === icon
                      ? 'bg-[var(--v-surface-2)] border-[var(--v-action)]'
                      : 'border-[var(--v-border)] hover:bg-[var(--v-surface-2)]'
                  }`}
                >
                  <SilverAsset id={icon} size={36} shadow={false} />
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="env-group" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
                Group
              </label>
              <select
                id="env-group"
                value={envGroup}
                onChange={(e) => setEnvGroup(e.target.value as EnvelopeGroupType)}
                className="w-full min-h-[46px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              >
                <option value="fixed">Fixed Expenses</option>
                <option value="variable">Variable Expenses</option>
                <option value="savings">Savings</option>
              </select>
            </div>
            <div>
              <label htmlFor="env-target" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
                Target amount ({currency})
              </label>
              <input
                id="env-target"
                type="text"
                inputMode="decimal"
                value={envTarget}
                onChange={(e) => setEnvTarget(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[46px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="env-min" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
                Minimum buffer (optional)
              </label>
              <input
                id="env-min"
                type="text"
                inputMode="decimal"
                value={envMin}
                onChange={(e) => setEnvMin(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="env-due" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
                Due day of month (1-31)
              </label>
              <input
                id="env-due"
                type="number"
                min={1}
                max={31}
                value={envDueDay}
                onChange={(e) => setEnvDueDay(e.target.value)}
                placeholder="Optional"
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm tabular-nums"
              />
            </div>
          </div>

          <label className="flex items-center justify-between p-3 rounded-2xl bg-[var(--v-surface-2)] cursor-pointer">
            <div>
              <div className="text-xs font-medium">Roll over unused balance</div>
              <div className="text-[11px] text-[var(--v-text-muted)]">Keep remaining funds next month</div>
            </div>
            <input
              type="checkbox"
              checked={envRollover}
              onChange={(e) => setEnvRollover(e.target.checked)}
            />
          </label>

          <div>
            <label htmlFor="env-notes" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">
              Notes
            </label>
            <input
              id="env-notes"
              type="text"
              value={envNotes}
              onChange={(e) => setEnvNotes(e.target.value)}
              placeholder="Optional guidance or account reference"
              className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
            />
          </div>

          {formError && <p className="text-xs text-[var(--v-negative)]">{formError}</p>}

          <button
            type="submit"
            className="w-full min-h-[50px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] font-semibold text-sm active:scale-[0.97] transition-transform cursor-pointer"
          >
            {editingEnvelope ? 'Save Changes' : 'Create Envelope'}
          </button>
        </form>
      )}

      {mode === 'tx_detail' && selectedTransaction && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Merchant</label>
              <input
                type="text"
                value={txEditMerchant}
                onChange={(e) => setTxEditMerchant(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Amount</label>
              <input
                type="text"
                inputMode="decimal"
                value={txEditAmount}
                onChange={(e) => setTxEditAmount(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm font-semibold tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Date</label>
              <input
                type="date"
                value={txEditDate}
                onChange={(e) => setTxEditDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--v-text-muted)] mb-1">Envelope</label>
              <select
                value={txEditEnvId}
                onChange={(e) => setTxEditEnvId(e.target.value)}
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
          </div>

          {selectedTransaction.receiptDataUrl && (
            <div>
              <div className="text-xs font-medium text-[var(--v-text-muted)] mb-1.5">Attached Receipt</div>
              <img
                src={selectedTransaction.receiptDataUrl}
                alt="Transaction receipt"
                className="max-h-48 rounded-2xl border border-[var(--v-border)] object-contain"
              />
            </div>
          )}

          {selectedTransaction.type === 'expense' && (
            <div className="pt-1">
              {!showRefundInput ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowRefundInput(true);
                    setRefundAmountStr((selectedTransaction.amountCents / 100).toFixed(2));
                  }}
                  className="w-full min-h-[42px] rounded-xl bg-[var(--v-surface-2)] text-xs font-semibold text-[var(--v-text)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw size={14} /> Record Full or Partial Refund
                </button>
              ) : (
                <div className="p-3.5 rounded-2xl bg-[var(--v-surface-2)] space-y-2.5">
                  <div className="text-xs font-semibold">Refund Amount ({currency})</div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={refundAmountStr}
                      onChange={(e) => setRefundAmountStr(e.target.value)}
                      className="flex-1 min-h-[42px] px-3 rounded-xl bg-[var(--v-surface)] border border-[var(--v-border)] text-sm font-semibold tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const rCents = parseCurrencyToCents(refundAmountStr);
                        const res = recordRefundAction(state, {
                          amountCents: rCents,
                          merchant: `Refund: ${selectedTransaction.merchant}`,
                          date: todayISO,
                          accountId: selectedTransaction.accountId || activeAccounts[0]?.id || '',
                          envelopeId: selectedTransaction.envelopeId,
                          parentTransactionId: selectedTransaction.id,
                        });
                        if (res.error) {
                          notify(res.error, 'negative');
                          return;
                        }
                        commit(() => res.state, `Refunded ${formatMoney(rCents, currency)}`, true);
                        onClose();
                      }}
                      className="px-4 min-h-[42px] rounded-xl bg-[var(--v-positive)] text-white text-xs font-semibold cursor-pointer"
                    >
                      Apply Refund
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                const updatedCents = parseCurrencyToCents(txEditAmount);
                const res = editTransactionAction(state, selectedTransaction.id, {
                  merchant: txEditMerchant.trim(),
                  amountCents: updatedCents,
                  date: txEditDate,
                  envelopeId: txEditEnvId || undefined,
                });
                if (res.error) {
                  notify(res.error, 'negative');
                  return;
                }
                commit(() => res.state, 'Transaction updated', true);
                onClose();
              }}
              className="flex-1 min-h-[46px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold cursor-pointer"
            >
              Save Changes
            </button>
            {selectedTransaction.type === 'expense' && (
              <button
                type="button"
                onClick={() => {
                  const res = reverseTransactionAction(state, selectedTransaction.id, todayISO);
                  if (res.error) {
                    notify(res.error, 'negative');
                    return;
                  }
                  commit(() => res.state, 'Transaction reversed', true);
                  onClose();
                }}
                className="px-3.5 min-h-[46px] rounded-2xl bg-[var(--v-surface-2)] text-xs font-semibold cursor-pointer"
              >
                Reverse
              </button>
            )}
            <button
              type="button"
              aria-label="Delete transaction"
              onClick={() => {
                const res = deleteTransactionAction(state, selectedTransaction.id);
                commit(() => res.state, 'Transaction deleted', true);
                onClose();
              }}
              className="min-h-[46px] min-w-[46px] rounded-2xl bg-[var(--v-surface-2)] text-[var(--v-negative)] inline-flex items-center justify-center cursor-pointer"
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      )}
    </BottomSheet>
  );
};

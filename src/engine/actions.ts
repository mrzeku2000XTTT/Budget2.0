import type {
  Account,
  Allocation,
  AuditEvent,
  Envelope,
  EnvelopeGroupType,
  RecurringPayment,
  SavingsGoal,
  Subscription,
  Transaction,
  Transfer,
  VaultState,
} from '../types/vault';
import {
  advanceDateByFrequency,
  computeEnvelopeBalance,
  getYearMonth,
  isDuplicateTransaction,
  toISODate,
} from './ledger';

export function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function appendAudit(state: VaultState, action: string, summary: string): AuditEvent[] {
  const entry: AuditEvent = {
    id: makeId('aud'),
    workspaceId: state.activeWorkspaceId,
    action,
    summary,
    timestamp: new Date().toISOString(),
  };
  return [entry, ...state.auditLog].slice(0, 200);
}

export function createEmptyVaultState(firstName = ''): VaultState {
  const now = new Date();
  const todayISO = toISODate(now);
  const nextPay = advanceDateByFrequency(todayISO, 'biweekly');
  const workspaceId = 'ws_personal';

  return {
    schemaVersion: 1,
    activeWorkspaceId: workspaceId,
    user: {
      id: 'usr_local',
      firstName,
      currency: 'USD',
      region: 'United States',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      payFrequency: 'biweekly',
      nextPayday: nextPay,
      typicalPaycheckCents: 0,
      priorities: [],
      onboardingComplete: false,
      createdAt: now.toISOString(),
    },
    workspaces: [
      {
        id: workspaceId,
        name: 'Personal Vault',
        type: 'personal',
        members: [
          {
            id: 'mem_owner',
            name: firstName || 'You',
            role: 'owner',
            splitPercent: 100,
            joinedAt: now.toISOString(),
          },
        ],
        createdAt: now.toISOString(),
      },
    ],
    accounts: [],
    envelopeGroups: [
      { id: 'fixed', label: 'Fixed Expenses', collapsed: false, order: 0 },
      { id: 'variable', label: 'Variable Expenses', collapsed: false, order: 1 },
      { id: 'savings', label: 'Savings', collapsed: false, order: 2 },
    ],
    envelopes: [],
    transactions: [],
    allocations: [],
    transfers: [],
    incomeSources: [],
    recurringPayments: [],
    subscriptions: [],
    savingsGoals: [],
    reminders: [],
    budgetPeriods: [{ yearMonth: getYearMonth(todayISO) }],
    notifications: [],
    theme: {
      themeId: 'titanium-silver',
      appearance: 'light',
      cardDensity: 'comfortable',
      envelopeLayout: 'grid',
      hideBalances: false,
      accentColor: '#191B20',
      reducedMotion: false,
      hapticsEnabled: true,
      aiDataConsent: true,
      dashboardSections: ['overview', 'envelopes', 'activity', 'insight'],
    },
    auditLog: [],
    challenges: [],
    checkIns: [],
  };
}

export interface ActionResult {
  state: VaultState;
  error?: string;
  createdId?: string;
}

export function recordIncomeAction(
  state: VaultState,
  input: {
    amountCents: number;
    merchant: string;
    date: string;
    accountId: string;
    note?: string;
    allowDuplicate?: boolean;
  }
): ActionResult {
  if (input.amountCents <= 0) {
    return { state, error: 'Income amount must be greater than zero.' };
  }
  const candidate = {
    workspaceId: state.activeWorkspaceId,
    type: 'income' as const,
    amountCents: Math.round(input.amountCents),
    date: input.date,
    merchant: input.merchant.trim() || 'Income',
  };
  if (!input.allowDuplicate && isDuplicateTransaction(state.transactions, candidate)) {
    return { state, error: 'A matching income transaction already exists on this date.' };
  }
  const now = new Date().toISOString();
  const tx: Transaction = {
    id: makeId('tx'),
    ...candidate,
    accountId: input.accountId,
    note: input.note?.trim() || undefined,
    createdAt: now,
    updatedAt: now,
  };
  return {
    createdId: tx.id,
    state: {
      ...state,
      transactions: [tx, ...state.transactions],
      auditLog: appendAudit(state, 'income_recorded', `Recorded income "${tx.merchant}" (${tx.amountCents}c)`),
    },
  };
}

export function recordExpenseAction(
  state: VaultState,
  input: {
    amountCents: number;
    merchant: string;
    date: string;
    accountId: string;
    envelopeId?: string;
    note?: string;
    receiptDataUrl?: string;
    billPeriodKey?: string;
    subscriptionId?: string;
    memberId?: string;
    allowDuplicate?: boolean;
  }
): ActionResult {
  if (input.amountCents <= 0) {
    return { state, error: 'Expense amount must be greater than zero.' };
  }
  const candidate = {
    workspaceId: state.activeWorkspaceId,
    type: 'expense' as const,
    amountCents: Math.round(input.amountCents),
    date: input.date,
    merchant: input.merchant.trim() || 'Expense',
    billPeriodKey: input.billPeriodKey,
  };
  if (!input.allowDuplicate && isDuplicateTransaction(state.transactions, candidate)) {
    return { state, error: 'A duplicate expense with the same merchant, amount, and date already exists.' };
  }
  const now = new Date().toISOString();
  const tx: Transaction = {
    id: makeId('tx'),
    ...candidate,
    accountId: input.accountId,
    envelopeId: input.envelopeId || undefined,
    note: input.note?.trim() || undefined,
    receiptDataUrl: input.receiptDataUrl,
    subscriptionId: input.subscriptionId,
    memberId: input.memberId,
    createdAt: now,
    updatedAt: now,
  };
  return {
    createdId: tx.id,
    state: {
      ...state,
      transactions: [tx, ...state.transactions],
      auditLog: appendAudit(state, 'expense_recorded', `Recorded expense "${tx.merchant}" (${tx.amountCents}c)`),
    },
  };
}

export function recordRefundAction(
  state: VaultState,
  input: {
    amountCents: number;
    merchant: string;
    date: string;
    accountId: string;
    envelopeId?: string;
    parentTransactionId?: string;
    note?: string;
  }
): ActionResult {
  if (input.amountCents <= 0) {
    return { state, error: 'Refund amount must be greater than zero.' };
  }
  if (input.parentTransactionId) {
    const parent = state.transactions.find((t) => t.id === input.parentTransactionId);
    if (parent) {
      const priorRefunds = state.transactions
        .filter((t) => t.type === 'refund' && t.parentTransactionId === parent.id)
        .reduce((sum, r) => sum + r.amountCents, 0);
      if (priorRefunds + input.amountCents > parent.amountCents) {
        return { state, error: 'Refund total cannot exceed original expense amount.' };
      }
    }
  }
  const now = new Date().toISOString();
  const tx: Transaction = {
    id: makeId('tx'),
    workspaceId: state.activeWorkspaceId,
    type: 'refund',
    amountCents: Math.round(input.amountCents),
    date: input.date,
    merchant: input.merchant.trim() || 'Refund',
    accountId: input.accountId,
    envelopeId: input.envelopeId || undefined,
    parentTransactionId: input.parentTransactionId,
    note: input.note?.trim() || undefined,
    createdAt: now,
    updatedAt: now,
  };
  return {
    createdId: tx.id,
    state: {
      ...state,
      transactions: [tx, ...state.transactions],
      auditLog: appendAudit(state, 'refund_recorded', `Recorded refund "${tx.merchant}" (${tx.amountCents}c)`),
    },
  };
}

export function applyAllocationsAction(
  state: VaultState,
  entries: Array<{ envelopeId: string; amountCents: number }>,
  date: string,
  note?: string
): ActionResult {
  const valid = entries.filter((e) => e.amountCents !== 0);
  if (valid.length === 0) {
    return { state, error: 'Enter at least one allocation amount.' };
  }
  const now = new Date().toISOString();
  const newAllocations: Allocation[] = valid.map((e) => ({
    id: makeId('alloc'),
    workspaceId: state.activeWorkspaceId,
    envelopeId: e.envelopeId,
    amountCents: Math.round(e.amountCents),
    date,
    note,
    createdAt: now,
  }));

  // Also sync savings goals linked to those envelopes
  const updatedGoals = state.savingsGoals.map((goal) => {
    if (!goal.envelopeId) return goal;
    const matched = valid.find((e) => e.envelopeId === goal.envelopeId);
    if (!matched) return goal;
    const nextCurrent = Math.max(0, goal.currentCents + matched.amountCents);
    return {
      ...goal,
      currentCents: nextCurrent,
      completedAt: nextCurrent >= goal.targetCents ? goal.completedAt ?? now : undefined,
    };
  });

  const totalAssigned = valid.reduce((sum, e) => sum + e.amountCents, 0);
  return {
    state: {
      ...state,
      allocations: [...newAllocations, ...state.allocations],
      savingsGoals: updatedGoals,
      auditLog: appendAudit(state, 'allocations_applied', `Allocated ${totalAssigned}c across ${valid.length} envelope(s)`),
    },
  };
}

export function recordEnvelopeTransferAction(
  state: VaultState,
  input: {
    fromEnvelopeId: string;
    toEnvelopeId: string;
    amountCents: number;
    date: string;
    note?: string;
  }
): ActionResult {
  if (input.amountCents <= 0) {
    return { state, error: 'Transfer amount must be greater than zero.' };
  }
  if (input.fromEnvelopeId === input.toEnvelopeId) {
    return { state, error: 'Source and destination envelopes must be different.' };
  }
  const now = new Date().toISOString();
  const transfer: Transfer = {
    id: makeId('trf'),
    workspaceId: state.activeWorkspaceId,
    kind: 'envelope',
    fromId: input.fromEnvelopeId,
    toId: input.toEnvelopeId,
    amountCents: Math.round(input.amountCents),
    date: input.date,
    note: input.note?.trim() || undefined,
    createdAt: now,
  };
  const fromEnv = state.envelopes.find((e) => e.id === input.fromEnvelopeId);
  const toEnv = state.envelopes.find((e) => e.id === input.toEnvelopeId);
  const ledgerEntry: Transaction = {
    id: makeId('tx'),
    workspaceId: state.activeWorkspaceId,
    type: 'envelope_transfer',
    amountCents: transfer.amountCents,
    date: input.date,
    merchant: `${fromEnv?.name ?? 'Envelope'} → ${toEnv?.name ?? 'Envelope'}`,
    envelopeId: input.fromEnvelopeId,
    toEnvelopeId: input.toEnvelopeId,
    note: transfer.note,
    createdAt: now,
    updatedAt: now,
  };
  return {
    createdId: transfer.id,
    state: {
      ...state,
      transfers: [transfer, ...state.transfers],
      transactions: [ledgerEntry, ...state.transactions],
      auditLog: appendAudit(
        state,
        'envelope_transfer',
        `Transferred ${transfer.amountCents}c from ${fromEnv?.name ?? input.fromEnvelopeId} to ${toEnv?.name ?? input.toEnvelopeId}`
      ),
    },
  };
}

export function recordAccountTransferAction(
  state: VaultState,
  input: {
    fromAccountId: string;
    toAccountId: string;
    amountCents: number;
    date: string;
    note?: string;
  }
): ActionResult {
  if (input.amountCents <= 0) {
    return { state, error: 'Transfer amount must be greater than zero.' };
  }
  if (input.fromAccountId === input.toAccountId) {
    return { state, error: 'Source and destination accounts must be different.' };
  }
  const now = new Date().toISOString();
  const fromAcc = state.accounts.find((a) => a.id === input.fromAccountId);
  const toAcc = state.accounts.find((a) => a.id === input.toAccountId);
  const transfer: Transfer = {
    id: makeId('trf'),
    workspaceId: state.activeWorkspaceId,
    kind: 'account',
    fromId: input.fromAccountId,
    toId: input.toAccountId,
    amountCents: Math.round(input.amountCents),
    date: input.date,
    note: input.note?.trim() || undefined,
    createdAt: now,
  };
  const tx: Transaction = {
    id: makeId('tx'),
    workspaceId: state.activeWorkspaceId,
    type: 'account_transfer',
    amountCents: transfer.amountCents,
    date: input.date,
    merchant: `${fromAcc?.name ?? 'Account'} → ${toAcc?.name ?? 'Account'}`,
    accountId: input.fromAccountId,
    toAccountId: input.toAccountId,
    note: transfer.note,
    createdAt: now,
    updatedAt: now,
  };
  return {
    createdId: tx.id,
    state: {
      ...state,
      transfers: [transfer, ...state.transfers],
      transactions: [tx, ...state.transactions],
      auditLog: appendAudit(state, 'account_transfer', `Transferred ${tx.amountCents}c between accounts`),
    },
  };
}

export function editTransactionAction(
  state: VaultState,
  txId: string,
  updates: Partial<Pick<Transaction, 'amountCents' | 'merchant' | 'date' | 'envelopeId' | 'accountId' | 'note'>>
): ActionResult {
  const existing = state.transactions.find((t) => t.id === txId);
  if (!existing) return { state, error: 'Transaction not found.' };
  if (updates.amountCents !== undefined && updates.amountCents <= 0) {
    return { state, error: 'Amount must be greater than zero.' };
  }
  const now = new Date().toISOString();
  const updated: Transaction = {
    ...existing,
    ...updates,
    amountCents: updates.amountCents !== undefined ? Math.round(updates.amountCents) : existing.amountCents,
    updatedAt: now,
  };
  return {
    state: {
      ...state,
      transactions: state.transactions.map((t) => (t.id === txId ? updated : t)),
      auditLog: appendAudit(state, 'transaction_edited', `Updated transaction "${updated.merchant}"`),
    },
  };
}

export function deleteTransactionAction(state: VaultState, txId: string): ActionResult {
  const existing = state.transactions.find((t) => t.id === txId);
  if (!existing) return { state, error: 'Transaction not found.' };
  let transfers = state.transfers;
  if (existing.type === 'envelope_transfer' || existing.type === 'account_transfer') {
    transfers = transfers.filter(
      (tr) =>
        !(
          tr.createdAt === existing.createdAt &&
          tr.amountCents === existing.amountCents &&
          tr.date === existing.date
        )
    );
  }
  return {
    state: {
      ...state,
      transactions: state.transactions.filter((t) => t.id !== txId),
      transfers,
      auditLog: appendAudit(state, 'transaction_deleted', `Deleted transaction "${existing.merchant}"`),
    },
  };
}

export function reverseTransactionAction(state: VaultState, txId: string, date: string): ActionResult {
  const existing = state.transactions.find((t) => t.id === txId);
  if (!existing) return { state, error: 'Transaction not found.' };
  if (existing.type === 'expense') {
    return recordRefundAction(state, {
      amountCents: existing.amountCents,
      merchant: `Reversal: ${existing.merchant}`,
      date,
      accountId: existing.accountId || state.accounts[0]?.id || '',
      envelopeId: existing.envelopeId,
      parentTransactionId: existing.id,
      note: 'Full transaction reversal',
    });
  }
  return deleteTransactionAction(state, txId);
}

export function markBillPaidAction(
  state: VaultState,
  billId: string,
  paidDate: string
): ActionResult {
  const bill = state.recurringPayments.find((b) => b.id === billId);
  if (!bill) return { state, error: 'Recurring bill not found.' };
  const periodKey = `${bill.id}:${getYearMonth(bill.nextDueDate)}`;
  if (bill.lastPaidPeriodKey === periodKey) {
    return { state, error: 'This bill period has already been marked paid.' };
  }
  const accountId = bill.accountId || state.accounts.find((a) => a.workspaceId === state.activeWorkspaceId)?.id || '';
  const expRes = recordExpenseAction(state, {
    amountCents: bill.amountCents,
    merchant: bill.name,
    date: paidDate,
    accountId,
    envelopeId: bill.envelopeId,
    billPeriodKey: periodKey,
    note: 'Paid from Bill Calendar',
  });
  if (expRes.error) return expRes;

  const nextDue = advanceDateByFrequency(bill.nextDueDate, bill.frequency);
  const updatedBills: RecurringPayment[] = expRes.state.recurringPayments.map((b) =>
    b.id === bill.id ? { ...b, lastPaidPeriodKey: periodKey, nextDueDate: nextDue } : b
  );
  return {
    createdId: expRes.createdId,
    state: {
      ...expRes.state,
      recurringPayments: updatedBills,
      auditLog: appendAudit(expRes.state, 'bill_paid', `Marked "${bill.name}" paid; next due ${nextDue}`),
    },
  };
}

export function performMonthRolloverAction(
  state: VaultState,
  targetYearMonth: string
): ActionResult {
  if (state.budgetPeriods.some((p) => p.yearMonth === targetYearMonth)) {
    return { state };
  }
  const now = new Date().toISOString();
  const dateISO = `${targetYearMonth}-01`;
  const wsEnvs = state.envelopes.filter((e) => e.workspaceId === state.activeWorkspaceId && !e.archived);
  const releaseAllocations: Allocation[] = [];

  for (const env of wsEnvs) {
    if (!env.rollover) {
      const bal = computeEnvelopeBalance(env, state.transactions, state.allocations, state.transfers);
      if (bal > 0) {
        releaseAllocations.push({
          id: makeId('alloc'),
          workspaceId: state.activeWorkspaceId,
          envelopeId: env.id,
          amountCents: -bal,
          date: dateISO,
          note: `Month rollover reset for ${targetYearMonth}`,
          createdAt: now,
        });
      }
    }
  }

  return {
    state: {
      ...state,
      allocations: [...releaseAllocations, ...state.allocations],
      budgetPeriods: [...state.budgetPeriods, { yearMonth: targetYearMonth, rolledOverAt: now }],
      auditLog: appendAudit(
        state,
        'month_rollover',
        `Rolled over budget to ${targetYearMonth} (${releaseAllocations.length} non-rollover envelopes reset)`
      ),
    },
  };
}

export function contributeToGoalAction(
  state: VaultState,
  goalId: string,
  amountCents: number,
  date: string
): ActionResult {
  if (amountCents <= 0) return { state, error: 'Contribution must be greater than zero.' };
  const goal = state.savingsGoals.find((g) => g.id === goalId);
  if (!goal) return { state, error: 'Savings goal not found.' };
  const now = new Date().toISOString();

  let nextState = state;
  if (goal.envelopeId) {
    const allocRes = applyAllocationsAction(
      state,
      [{ envelopeId: goal.envelopeId, amountCents }],
      date,
      `Contribution to ${goal.name}`
    );
    nextState = allocRes.state;
  } else {
    const nextCurrent = goal.currentCents + Math.round(amountCents);
    nextState = {
      ...state,
      savingsGoals: state.savingsGoals.map((g) =>
        g.id === goalId
          ? {
              ...g,
              currentCents: nextCurrent,
              completedAt: nextCurrent >= g.targetCents ? g.completedAt ?? now : undefined,
            }
          : g
      ),
      auditLog: appendAudit(state, 'goal_contribution', `Added ${amountCents}c to goal "${goal.name}"`),
    };
  }
  return { state: nextState };
}

export function withdrawFromGoalAction(
  state: VaultState,
  goalId: string,
  amountCents: number,
  reason: string,
  date: string
): ActionResult {
  if (amountCents <= 0) return { state, error: 'Withdrawal must be greater than zero.' };
  const goal = state.savingsGoals.find((g) => g.id === goalId);
  if (!goal) return { state, error: 'Savings goal not found.' };
  if (amountCents > goal.currentCents) {
    return { state, error: 'Withdrawal cannot exceed current saved balance.' };
  }
  const cleanReason = reason.trim() || 'Manual savings withdrawal';
  let nextState = state;
  if (goal.envelopeId) {
    const allocRes = applyAllocationsAction(
      state,
      [{ envelopeId: goal.envelopeId, amountCents: -Math.round(amountCents) }],
      date,
      `Withdrawal from ${goal.name}: ${cleanReason}`
    );
    nextState = allocRes.state;
  } else {
    nextState = {
      ...state,
      savingsGoals: state.savingsGoals.map((g) =>
        g.id === goalId
          ? { ...g, currentCents: Math.max(0, g.currentCents - Math.round(amountCents)), completedAt: undefined }
          : g
      ),
      auditLog: appendAudit(state, 'goal_withdrawal', `Withdrew ${amountCents}c from "${goal.name}" (${cleanReason})`),
    };
  }
  return { state: nextState };
}

export function createEnvelopeAction(
  state: VaultState,
  input: Omit<Envelope, 'id' | 'workspaceId' | 'createdAt' | 'order' | 'archived'>
): ActionResult {
  const name = input.name.trim();
  if (!name) return { state, error: 'Envelope name is required.' };
  const wsEnvs = state.envelopes.filter((e) => e.workspaceId === state.activeWorkspaceId && e.group === input.group);
  const env: Envelope = {
    ...input,
    id: makeId('env'),
    workspaceId: state.activeWorkspaceId,
    name,
    archived: false,
    order: wsEnvs.length,
    createdAt: new Date().toISOString(),
  };
  return {
    createdId: env.id,
    state: {
      ...state,
      envelopes: [...state.envelopes, env],
      auditLog: appendAudit(state, 'envelope_created', `Created envelope "${env.name}"`),
    },
  };
}

export function createAccountAction(
  state: VaultState,
  input: Omit<Account, 'id' | 'workspaceId' | 'createdAt'>
): ActionResult {
  const name = input.name.trim();
  if (!name) return { state, error: 'Account name is required.' };
  const acc: Account = {
    ...input,
    id: makeId('acc'),
    workspaceId: state.activeWorkspaceId,
    name,
    createdAt: new Date().toISOString(),
  };
  return {
    createdId: acc.id,
    state: {
      ...state,
      accounts: [...state.accounts, acc],
      auditLog: appendAudit(state, 'account_created', `Added account "${acc.name}"`),
    },
  };
}

export function createSubscriptionAction(
  state: VaultState,
  input: Omit<Subscription, 'id' | 'workspaceId' | 'createdAt'>
): ActionResult {
  if (!input.name.trim()) return { state, error: 'Service name is required.' };
  if (input.amountCents <= 0) return { state, error: 'Subscription cost must be greater than zero.' };
  const sub: Subscription = {
    ...input,
    id: makeId('sub'),
    workspaceId: state.activeWorkspaceId,
    name: input.name.trim(),
    createdAt: new Date().toISOString(),
  };
  return {
    createdId: sub.id,
    state: {
      ...state,
      subscriptions: [sub, ...state.subscriptions],
      auditLog: appendAudit(state, 'subscription_created', `Tracked subscription "${sub.name}"`),
    },
  };
}

export function createSavingsGoalAction(
  state: VaultState,
  input: Omit<SavingsGoal, 'id' | 'workspaceId' | 'createdAt'>
): ActionResult {
  if (!input.name.trim()) return { state, error: 'Goal name is required.' };
  if (input.targetCents <= 0) return { state, error: 'Target amount must be greater than zero.' };
  const goal: SavingsGoal = {
    ...input,
    id: makeId('goal'),
    workspaceId: state.activeWorkspaceId,
    name: input.name.trim(),
    createdAt: new Date().toISOString(),
  };
  return {
    createdId: goal.id,
    state: {
      ...state,
      savingsGoals: [goal, ...state.savingsGoals],
      auditLog: appendAudit(state, 'goal_created', `Created savings goal "${goal.name}"`),
    },
  };
}

export function reorderEnvelopeInGroup(
  envelopes: Envelope[],
  workspaceId: string,
  group: EnvelopeGroupType,
  draggedId: string,
  targetId: string
): Envelope[] {
  const groupItems = envelopes
    .filter((e) => e.workspaceId === workspaceId && e.group === group && !e.archived)
    .sort((a, b) => a.order - b.order);
  const fromIdx = groupItems.findIndex((e) => e.id === draggedId);
  const toIdx = groupItems.findIndex((e) => e.id === targetId);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return envelopes;
  const reordered = [...groupItems];
  const [moved] = reordered.splice(fromIdx, 1);
  reordered.splice(toIdx, 0, moved);
  const orderMap = new Map(reordered.map((e, idx) => [e.id, idx]));
  return envelopes.map((e) => (orderMap.has(e.id) ? { ...e, order: orderMap.get(e.id)! } : e));
}

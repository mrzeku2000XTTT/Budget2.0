import type {
  Account,
  Allocation,
  BillingFrequency,
  Envelope,
  EnvelopeGroupType,
  FinancialInsight,
  Forecast,
  ForecastPoint,
  PayFrequency,
  RecurringPayment,
  SavingsGoal,
  SmartAllocationSuggestion,
  Subscription,
  Transaction,
  Transfer,
  VaultState,
  WhatIfScenario,
} from '../types/vault';

// ============================================================
// CURRENCY & DATE UTILITIES (INTEGER MINOR UNITS ONLY)
// ============================================================

export function parseCurrencyToCents(raw: string | number): number {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return 0;
    return Math.round(raw * 100);
  }
  const cleaned = raw.replace(/[^0-9.-]/g, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '.') return 0;
  const negative = cleaned.startsWith('-');
  const unsigned = cleaned.replace(/-/g, '');
  const parts = unsigned.split('.');
  const whole = parseInt(parts[0] || '0', 10);
  const fracRaw = (parts[1] || '').padEnd(2, '0');
  const frac = parseInt(fracRaw.slice(0, 2), 10);
  const thirdDigit = fracRaw.length > 2 ? parseInt(fracRaw[2], 10) : 0;
  if (Number.isNaN(whole) || Number.isNaN(frac)) return 0;
  let cents = whole * 100 + frac + (thirdDigit >= 5 ? 1 : 0);
  return negative ? -cents : cents;
}

export function formatMoney(
  cents: number,
  currency = 'USD',
  hideBalances = false,
  options?: { signed?: boolean; compact?: boolean }
): string {
  if (hideBalances) return '•••••';
  const safeCents = Math.round(cents);
  const negative = safeCents < 0;
  const absMajor = Math.abs(safeCents) / 100;

  try {
    const formatted = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: options?.compact && Math.abs(safeCents) % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(absMajor);

    if (negative) return `-${formatted}`;
    if (options?.signed && safeCents > 0) return `+${formatted}`;
    return formatted;
  } catch {
    const fixed = absMajor.toFixed(2);
    const sign = negative ? '-' : options?.signed && safeCents > 0 ? '+' : '';
    return `${sign}$${fixed}`;
  }
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map((n) => parseInt(n, 10));
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDaysISO(iso: string, days: number): string {
  const dt = parseISODate(iso);
  dt.setDate(dt.getDate() + days);
  return toISODate(dt);
}

export function daysBetweenISO(fromISO: string, toISO: string): number {
  const a = parseISODate(fromISO);
  const b = parseISODate(toISO);
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

export function daysInMonth(year: number, month1Based: number): number {
  return new Date(year, month1Based, 0).getDate();
}

export function advanceDateByFrequency(
  dateISO: string,
  frequency: PayFrequency | BillingFrequency
): string {
  const [y, m, d] = dateISO.split('-').map((n) => parseInt(n, 10));
  switch (frequency) {
    case 'weekly':
      return addDaysISO(dateISO, 7);
    case 'biweekly':
      return addDaysISO(dateISO, 14);
    case 'semimonthly': {
      if (d < 15) {
        return `${y}-${String(m).padStart(2, '0')}-15`;
      }
      const nextMonth = m === 12 ? 1 : m + 1;
      const nextYear = m === 12 ? y + 1 : y;
      return `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`;
    }
    case 'monthly': {
      const nextMonth = m === 12 ? 1 : m + 1;
      const nextYear = m === 12 ? y + 1 : y;
      const clampedDay = Math.min(d, daysInMonth(nextYear, nextMonth));
      return `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
    }
    case 'quarterly': {
      const totalMonths = (m - 1) + 3;
      const nextYear = y + Math.floor(totalMonths / 12);
      const nextMonth = (totalMonths % 12) + 1;
      const clampedDay = Math.min(d, daysInMonth(nextYear, nextMonth));
      return `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
    }
    case 'annual': {
      const nextYear = y + 1;
      const clampedDay = Math.min(d, daysInMonth(nextYear, m));
      return `${nextYear}-${String(m).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
    }
    case 'irregular':
    default:
      return addDaysISO(dateISO, 30);
  }
}

export function getYearMonth(isoDate: string): string {
  return isoDate.slice(0, 7);
}

// ============================================================
// CORE LEDGER CALCULATIONS (STRICT DOUBLE-CHECKED INVARIANTS)
// ============================================================

export function filterByWorkspace<T extends { workspaceId: string }>(
  items: T[],
  workspaceId: string
): T[] {
  return items.filter((i) => i.workspaceId === workspaceId);
}

/**
 * Account balance = openingBalance + income - expenses + refunds + adjustments
 *                   + account transfers in - account transfers out
 */
export function computeAccountBalance(
  account: Account,
  transactions: Transaction[],
  transfers: Transfer[] = []
): number {
  let balance = account.openingBalanceCents;
  for (const tx of transactions) {
    if (tx.workspaceId !== account.workspaceId) continue;
    if (tx.type === 'income' && tx.accountId === account.id) {
      balance += tx.amountCents;
    } else if (tx.type === 'expense' && tx.accountId === account.id) {
      balance -= tx.amountCents;
    } else if (tx.type === 'refund' && tx.accountId === account.id) {
      balance += tx.amountCents;
    } else if (tx.type === 'adjustment' && tx.accountId === account.id) {
      // Adjustments can carry signed amountCents or positive; treat note/amount cleanly
      balance += tx.amountCents;
    } else if (tx.type === 'account_transfer') {
      if (tx.accountId === account.id) balance -= tx.amountCents;
      if (tx.toAccountId === account.id) balance += tx.amountCents;
    }
  }
  // If account transfers were recorded only in transfers array (not mirrored as tx), avoid double-counting:
  // Our actions store account_transfer as a Transaction; transfers array is an index/view.
  void transfers;
  return balance;
}

/**
 * Total tracked cash balance = Opening balances + income - expenses + refunds + external adjustments.
 * Internal envelope transfers and allocations NEVER change total tracked cash.
 * Account-to-account transfers preserve the combined balance.
 */
export function computeTotalTrackedBalance(
  accounts: Account[],
  transactions: Transaction[],
  workspaceId?: string
): number {
  const scopedAccounts = workspaceId
    ? accounts.filter((a) => a.workspaceId === workspaceId && !a.archived)
    : accounts.filter((a) => !a.archived);

  return scopedAccounts.reduce(
    (sum, acc) => sum + computeAccountBalance(acc, transactions),
    0
  );
}

/**
 * Envelope balance = openingAllocation + allocations received + transfers in
 *                    - transfers out - expenses + refunds - released allocations
 */
export function computeEnvelopeBalance(
  envelope: Envelope,
  transactions: Transaction[],
  allocations: Allocation[],
  transfers: Transfer[] = []
): number {
  let balance = envelope.openingAllocationCents;

  for (const alloc of allocations) {
    if (alloc.workspaceId !== envelope.workspaceId) continue;
    if (alloc.envelopeId === envelope.id) {
      balance += alloc.amountCents; // negative amountCents represents released allocation
    }
  }

  for (const tr of transfers) {
    if (tr.workspaceId !== envelope.workspaceId || tr.kind !== 'envelope') continue;
    if (tr.toId === envelope.id) balance += tr.amountCents;
    if (tr.fromId === envelope.id) balance -= tr.amountCents;
  }

  for (const tx of transactions) {
    if (tx.workspaceId !== envelope.workspaceId) continue;
    if (tx.type === 'expense' && tx.envelopeId === envelope.id) {
      balance -= tx.amountCents;
    } else if (tx.type === 'refund' && tx.envelopeId === envelope.id) {
      balance += tx.amountCents;
    }
  }

  return balance;
}

export function computeEnvelopeSpentInPeriod(
  envelopeId: string,
  transactions: Transaction[],
  yearMonth: string
): number {
  let spent = 0;
  for (const tx of transactions) {
    if (tx.envelopeId !== envelopeId) continue;
    if (getYearMonth(tx.date) !== yearMonth) continue;
    if (tx.type === 'expense') spent += tx.amountCents;
    else if (tx.type === 'refund') spent -= tx.amountCents;
  }
  return Math.max(0, spent);
}

export function computeTotalAllocated(state: VaultState, workspaceId = state.activeWorkspaceId): number {
  const envs = state.envelopes.filter((e) => e.workspaceId === workspaceId && !e.archived);
  return envs.reduce(
    (sum, env) => sum + computeEnvelopeBalance(env, state.transactions, state.allocations, state.transfers),
    0
  );
}

/**
 * Available to budget = Total tracked cash balance - total envelope balances
 */
export function computeAvailableToBudget(state: VaultState, workspaceId = state.activeWorkspaceId): number {
  const totalCash = computeTotalTrackedBalance(state.accounts, state.transactions, workspaceId);
  const totalAllocated = computeTotalAllocated(state, workspaceId);
  return totalCash - totalAllocated;
}

export function computeMonthlySpending(
  transactions: Transaction[],
  yearMonth: string,
  workspaceId?: string
): number {
  let total = 0;
  for (const tx of transactions) {
    if (workspaceId && tx.workspaceId !== workspaceId) continue;
    if (getYearMonth(tx.date) !== yearMonth) continue;
    if (tx.type === 'expense') total += tx.amountCents;
    else if (tx.type === 'refund') total -= tx.amountCents;
  }
  return Math.max(0, total);
}

export function computeMonthlyIncome(
  transactions: Transaction[],
  yearMonth: string,
  workspaceId?: string
): number {
  let total = 0;
  for (const tx of transactions) {
    if (workspaceId && tx.workspaceId !== workspaceId) continue;
    if (getYearMonth(tx.date) !== yearMonth) continue;
    if (tx.type === 'income') total += tx.amountCents;
  }
  return total;
}

export function computeGroupTotals(
  state: VaultState,
  workspaceId = state.activeWorkspaceId
): Record<EnvelopeGroupType, number> & { unallocated: number; totalAllocated: number; totalCash: number } {
  const totals: Record<EnvelopeGroupType, number> = {
    fixed: 0,
    variable: 0,
    savings: 0,
  };
  const envs = state.envelopes.filter((e) => e.workspaceId === workspaceId && !e.archived);
  for (const env of envs) {
    const bal = computeEnvelopeBalance(env, state.transactions, state.allocations, state.transfers);
    totals[env.group] += bal;
  }
  const totalAllocated = totals.fixed + totals.variable + totals.savings;
  const totalCash = computeTotalTrackedBalance(state.accounts, state.transactions, workspaceId);
  const unallocated = totalCash - totalAllocated;
  return { ...totals, unallocated, totalAllocated, totalCash };
}

export function getEnvelopeVisualState(
  envelope: Envelope,
  balanceCents: number
): 'sealed' | 'empty' | 'funded' | 'complete' {
  if (envelope.archived) return 'sealed';
  if (balanceCents <= 0) return 'empty';
  if (envelope.targetCents > 0 && balanceCents >= envelope.targetCents) return 'complete';
  return 'funded';
}

// ============================================================
// SUBSCRIPTIONS & RECURRING CALCULATIONS
// ============================================================

export function monthlyEquivalentCents(amountCents: number, frequency: BillingFrequency): number {
  switch (frequency) {
    case 'weekly':
      return Math.round((amountCents * 52) / 12);
    case 'biweekly':
      return Math.round((amountCents * 26) / 12);
    case 'monthly':
      return amountCents;
    case 'quarterly':
      return Math.round(amountCents / 3);
    case 'annual':
      return Math.round(amountCents / 12);
  }
}

export function annualEquivalentCents(amountCents: number, frequency: BillingFrequency): number {
  switch (frequency) {
    case 'weekly':
      return amountCents * 52;
    case 'biweekly':
      return amountCents * 26;
    case 'monthly':
      return amountCents * 12;
    case 'quarterly':
      return amountCents * 4;
    case 'annual':
      return amountCents;
  }
}

export function computeSubscriptionTotals(
  subscriptions: Subscription[],
  workspaceId?: string
): { monthlyCents: number; annualCents: number; activeCount: number } {
  const active = subscriptions.filter(
    (s) => (!workspaceId || s.workspaceId === workspaceId) && s.status === 'active'
  );
  const monthlyCents = active.reduce(
    (sum, s) => sum + monthlyEquivalentCents(s.amountCents, s.frequency),
    0
  );
  const annualCents = active.reduce(
    (sum, s) => sum + annualEquivalentCents(s.amountCents, s.frequency),
    0
  );
  return { monthlyCents, annualCents, activeCount: active.length };
}

export function detectRecurringSuggestions(
  transactions: Transaction[],
  existingSubscriptions: Subscription[],
  workspaceId: string
): Array<{ merchant: string; amountCents: number; count: number; lastDate: string }> {
  const existingNames = new Set(
    existingSubscriptions
      .filter((s) => s.workspaceId === workspaceId)
      .map((s) => s.name.toLowerCase().trim())
  );

  const grouped = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    if (tx.workspaceId !== workspaceId || tx.type !== 'expense') continue;
    const key = tx.merchant.toLowerCase().trim();
    if (!key || existingNames.has(key)) continue;
    const list = grouped.get(key) ?? [];
    list.push(tx);
    grouped.set(key, list);
  }

  const suggestions: Array<{ merchant: string; amountCents: number; count: number; lastDate: string }> = [];
  for (const [, list] of grouped.entries()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const last = sorted[sorted.length - 1];
    const prev = sorted[sorted.length - 2];
    const deltaDays = Math.abs(daysBetweenISO(prev.date, last.date));
    const sameAmount = Math.abs(last.amountCents - prev.amountCents) <= Math.max(100, Math.round(last.amountCents * 0.05));
    if (sameAmount && deltaDays >= 6 && deltaDays <= 35) {
      suggestions.push({
        merchant: last.merchant,
        amountCents: last.amountCents,
        count: list.length,
        lastDate: last.date,
      });
    }
  }
  return suggestions;
}

// ============================================================
// SAVINGS GOALS
// ============================================================

export function computeSavingsGoalMetrics(
  goal: SavingsGoal,
  payFrequency: PayFrequency,
  todayISO: string
): {
  percentComplete: number;
  remainingCents: number;
  requiredPerPaydayCents: number;
  estimatedCompletionDate: string;
  paydaysRemaining: number;
} {
  const target = Math.max(1, goal.targetCents);
  const current = Math.max(0, goal.currentCents);
  const remainingCents = Math.max(0, target - current);
  const percentComplete = Math.min(100, Math.round((current / target) * 100));

  const daysUntilTarget = Math.max(1, daysBetweenISO(todayISO, goal.targetDate));
  const daysPerPay =
    payFrequency === 'weekly'
      ? 7
      : payFrequency === 'biweekly'
      ? 14
      : payFrequency === 'semimonthly'
      ? 15
      : 30;

  const paydaysRemaining = Math.max(1, Math.ceil(daysUntilTarget / daysPerPay));
  const requiredPerPaydayCents = remainingCents === 0 ? 0 : Math.ceil(remainingCents / paydaysRemaining);

  return {
    percentComplete,
    remainingCents,
    requiredPerPaydayCents,
    estimatedCompletionDate: remainingCents === 0 ? todayISO : goal.targetDate,
    paydaysRemaining,
  };
}

// ============================================================
// SAFE-TO-SPEND & SMART ALLOCATION
// ============================================================

export function computeSafeToSpend(
  state: VaultState,
  todayISO: string,
  workspaceId = state.activeWorkspaceId
): {
  safeToSpendCents: number;
  totalCashCents: number;
  upcomingBillsCents: number;
  protectedSavingsCents: number;
  daysUntilPayday: number;
  dailySafeCents: number;
} {
  const totalCashCents = computeTotalTrackedBalance(state.accounts, state.transactions, workspaceId);
  const nextPayday = state.user.nextPayday || addDaysISO(todayISO, 14);
  const daysUntilPayday = Math.max(1, daysBetweenISO(todayISO, nextPayday));

  // Sum unpaid recurring bills & active subscriptions due before next payday
  let upcomingBillsCents = 0;
  for (const bill of state.recurringPayments) {
    if (bill.workspaceId !== workspaceId || !bill.active) continue;
    const daysAway = daysBetweenISO(todayISO, bill.nextDueDate);
    if (daysAway >= 0 && daysAway <= daysUntilPayday) {
      const periodKey = `${bill.id}:${getYearMonth(bill.nextDueDate)}`;
      if (bill.lastPaidPeriodKey !== periodKey) {
        upcomingBillsCents += bill.amountCents;
      }
    }
  }
  for (const sub of state.subscriptions) {
    if (sub.workspaceId !== workspaceId || sub.status !== 'active') continue;
    const daysAway = daysBetweenISO(todayISO, sub.nextRenewalDate);
    if (daysAway >= 0 && daysAway <= daysUntilPayday) {
      upcomingBillsCents += sub.amountCents;
    }
  }

  const groupTotals = computeGroupTotals(state, workspaceId);
  const protectedSavingsCents = Math.max(0, groupTotals.savings);

  const safeToSpendCents = totalCashCents - upcomingBillsCents - protectedSavingsCents;
  const dailySafeCents = Math.floor(Math.max(0, safeToSpendCents) / daysUntilPayday);

  return {
    safeToSpendCents,
    totalCashCents,
    upcomingBillsCents,
    protectedSavingsCents,
    daysUntilPayday,
    dailySafeCents,
  };
}

export function computeSmartAllocation(
  state: VaultState,
  availableCents: number,
  todayISO: string,
  workspaceId = state.activeWorkspaceId
): SmartAllocationSuggestion[] {
  if (availableCents <= 0) return [];
  const envs = state.envelopes
    .filter((e) => e.workspaceId === workspaceId && !e.archived)
    .map((env) => ({
      env,
      currentBalance: computeEnvelopeBalance(env, state.transactions, state.allocations, state.transfers),
    }));

  const currentDay = parseISODate(todayISO).getDate();

  // Score each envelope by priority
  const ranked = envs
    .map(({ env, currentBalance }) => {
      const deficitToMin = Math.max(0, env.minimumBalanceCents - currentBalance);
      const deficitToTarget = Math.max(0, env.targetCents - currentBalance);
      const negativeDeficit = currentBalance < 0 ? Math.abs(currentBalance) : 0;

      let priority = 30;
      let reason = 'Maintain planned envelope target';

      if (negativeDeficit > 0) {
        priority = 100;
        reason = 'Cover overspent balance first';
      } else if (env.group === 'fixed') {
        const dueSoon =
          env.dueDayOfMonth !== undefined &&
          ((env.dueDayOfMonth >= currentDay && env.dueDayOfMonth - currentDay <= 14) ||
            (env.dueDayOfMonth < currentDay && env.dueDayOfMonth + 30 - currentDay <= 14));
        priority = dueSoon ? 95 : 85;
        reason = dueSoon
          ? `Fixed obligation due around day ${env.dueDayOfMonth}`
          : 'Required fixed expense target';
      } else if (deficitToMin > 0) {
        priority = 75;
        reason = 'Restore user-defined minimum buffer';
      } else if (env.group === 'variable') {
        priority = 60;
        reason = 'Everyday flexible spending allowance';
      } else if (env.group === 'savings') {
        priority = 45;
        reason = 'Planned savings & goal contribution';
      }

      const desired = Math.max(negativeDeficit, deficitToMin, deficitToTarget);
      return { env, desired, priority, reason };
    })
    .filter((item) => item.desired > 0)
    .sort((a, b) => b.priority - a.priority || a.env.order - b.env.order);

  let remaining = availableCents;
  const results: SmartAllocationSuggestion[] = [];

  for (const item of ranked) {
    if (remaining <= 0) break;
    const alloc = Math.min(remaining, item.desired);
    if (alloc > 0) {
      results.push({
        envelopeId: item.env.id,
        envelopeName: item.env.name,
        suggestedCents: alloc,
        reason: item.reason,
        priority: item.priority,
      });
      remaining -= alloc;
    }
  }

  return results;
}

// ============================================================
// CASH FLOW FORECASTING + WHAT-IF ENGINE
// ============================================================

export function computeCashFlowForecast(
  state: VaultState,
  days: number,
  todayISO: string,
  whatIfScenarios: WhatIfScenario[] = [],
  workspaceId = state.activeWorkspaceId
): Forecast {
  const startingBalance = computeTotalTrackedBalance(state.accounts, state.transactions, workspaceId);
  const activeScenarios = whatIfScenarios.filter((s) => s.enabled);

  // Compute income multiplier from What-If scenarios
  let incomePercentDelta = 0;
  for (const sc of activeScenarios) {
    if (sc.kind === 'income_change_percent' && sc.percentChange) {
      incomePercentDelta += sc.percentChange;
    }
  }

  // Estimate daily variable spend from last 30 days of variable-envelope expenses
  const variableIds = new Set(
    state.envelopes
      .filter((e) => e.workspaceId === workspaceId && e.group === 'variable')
      .map((e) => e.id)
  );
  let last30VarSpend = 0;
  for (const tx of state.transactions) {
    if (tx.workspaceId !== workspaceId || tx.type !== 'expense') continue;
    const age = daysBetweenISO(tx.date, todayISO);
    if (age >= 0 && age <= 30 && tx.envelopeId && variableIds.has(tx.envelopeId)) {
      last30VarSpend += tx.amountCents;
    }
  }
  const estimatedDailyVarSpend = Math.round(last30VarSpend / 30);

  // Build recurring schedule dates over [today, today + days]
  const endISO = addDaysISO(todayISO, days);
  const eventsByDate = new Map<
    string,
    Array<{ title: string; amountCents: number; estimated: boolean; whatIfOnly?: boolean }>
  >();

  const pushEvent = (
    date: string,
    ev: { title: string; amountCents: number; estimated: boolean; whatIfOnly?: boolean }
  ) => {
    const arr = eventsByDate.get(date) ?? [];
    arr.push(ev);
    eventsByDate.set(date, arr);
  };

  // Scheduled paydays
  const sources = state.incomeSources.filter((s) => s.workspaceId === workspaceId && s.active);
  const effectiveSources =
    sources.length > 0
      ? sources
      : state.user.typicalPaycheckCents > 0 && state.user.nextPayday
      ? [
          {
            id: 'default-pay',
            workspaceId,
            name: 'Scheduled Payday',
            expectedAmountCents: state.user.typicalPaycheckCents,
            frequency: state.user.payFrequency,
            nextPayday: state.user.nextPayday,
            accountId: state.accounts[0]?.id ?? '',
            active: true,
          },
        ]
      : [];

  for (const src of effectiveSources) {
    let cur = src.nextPayday;
    let guard = 0;
    while (cur < todayISO && guard < 60) {
      cur = advanceDateByFrequency(cur, src.frequency);
      guard++;
    }
    while (cur <= endISO && guard < 120) {
      pushEvent(cur, {
        title: src.name,
        amountCents: src.expectedAmountCents,
        estimated: true,
      });
      if (src.frequency === 'irregular') break;
      cur = advanceDateByFrequency(cur, src.frequency);
      guard++;
    }
  }

  // Recurring bills
  for (const bill of state.recurringPayments) {
    if (bill.workspaceId !== workspaceId || !bill.active) continue;
    let cur = bill.nextDueDate;
    let guard = 0;
    while (cur < todayISO && guard < 60) {
      cur = advanceDateByFrequency(cur, bill.frequency);
      guard++;
    }
    while (cur <= endISO && guard < 120) {
      pushEvent(cur, {
        title: bill.name,
        amountCents: -bill.amountCents,
        estimated: false,
      });
      cur = advanceDateByFrequency(cur, bill.frequency);
      guard++;
    }
  }

  // Subscriptions
  for (const sub of state.subscriptions) {
    if (sub.workspaceId !== workspaceId || sub.status !== 'active') continue;
    let cur = sub.nextRenewalDate;
    let guard = 0;
    while (cur < todayISO && guard < 60) {
      cur = advanceDateByFrequency(cur, sub.frequency);
      guard++;
    }
    while (cur <= endISO && guard < 120) {
      pushEvent(cur, {
        title: `${sub.name} (Sub)`,
        amountCents: -sub.amountCents,
        estimated: false,
      });
      cur = advanceDateByFrequency(cur, sub.frequency);
      guard++;
    }
  }

  // What-If scenarios
  for (const sc of activeScenarios) {
    if (sc.kind === 'one_time_expense' && sc.amountCents) {
      const dt = sc.startDate && sc.startDate >= todayISO ? sc.startDate : addDaysISO(todayISO, 3);
      if (dt <= endISO) {
        pushEvent(dt, {
          title: `What-If: ${sc.label}`,
          amountCents: -Math.abs(sc.amountCents),
          estimated: true,
          whatIfOnly: true,
        });
      }
    } else if ((sc.kind === 'monthly_expense' || sc.kind === 'monthly_savings') && sc.amountCents) {
      let cur = sc.startDate && sc.startDate >= todayISO ? sc.startDate : addDaysISO(todayISO, 5);
      let guard = 0;
      while (cur <= endISO && guard < 12) {
        pushEvent(cur, {
          title: `What-If: ${sc.label}`,
          amountCents: -Math.abs(sc.amountCents),
          estimated: true,
          whatIfOnly: true,
        });
        cur = advanceDateByFrequency(cur, 'monthly');
        guard++;
      }
    }
  }

  const points: ForecastPoint[] = [];
  let baseline = startingBalance;
  let projected = startingBalance;
  let lowestBalanceCents = startingBalance;
  let lowestBalanceDate = todayISO;
  const shortfallDates: string[] = [];

  for (let i = 0; i <= days; i++) {
    const date = addDaysISO(todayISO, i);
    const dayEvents = eventsByDate.get(date) ?? [];
    const displayEvents: ForecastPoint['events'] = [];

    for (const ev of dayEvents) {
      if (ev.whatIfOnly) {
        projected += ev.amountCents;
        displayEvents.push({ title: ev.title, amountCents: ev.amountCents, estimated: true });
      } else {
        baseline += ev.amountCents;
        const adjustedAmount =
          ev.amountCents > 0 && incomePercentDelta !== 0
            ? Math.round(ev.amountCents * (1 + incomePercentDelta / 100))
            : ev.amountCents;
        projected += adjustedAmount;
        displayEvents.push({ title: ev.title, amountCents: adjustedAmount, estimated: ev.estimated });
      }
    }

    if (i > 0 && estimatedDailyVarSpend > 0) {
      baseline -= estimatedDailyVarSpend;
      projected -= estimatedDailyVarSpend;
    }

    if (projected < lowestBalanceCents) {
      lowestBalanceCents = projected;
      lowestBalanceDate = date;
    }
    if (projected < 0) {
      shortfallDates.push(date);
    }

    const dtObj = parseISODate(date);
    const label = dtObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    points.push({
      date,
      label,
      projectedBalanceCents: projected,
      baselineBalanceCents: baseline,
      events: displayEvents,
    });
  }

  return {
    days,
    points,
    lowestBalanceCents,
    lowestBalanceDate,
    shortfallDates,
    endingBalanceCents: projected,
  };
}

// ============================================================
// DUPLICATE PREVENTION & RULE-BASED INSIGHTS
// ============================================================

export function isDuplicateTransaction(
  existing: Transaction[],
  candidate: Pick<Transaction, 'workspaceId' | 'type' | 'amountCents' | 'date' | 'merchant' | 'billPeriodKey'>
): boolean {
  return existing.some((tx) => {
    if (tx.workspaceId !== candidate.workspaceId) return false;
    if (candidate.billPeriodKey && tx.billPeriodKey === candidate.billPeriodKey) return true;
    return (
      tx.type === candidate.type &&
      tx.amountCents === candidate.amountCents &&
      tx.date === candidate.date &&
      tx.merchant.toLowerCase().trim() === candidate.merchant.toLowerCase().trim()
    );
  });
}

export function generateRuleBasedInsights(
  state: VaultState,
  todayISO: string,
  workspaceId = state.activeWorkspaceId
): FinancialInsight[] {
  const insights: FinancialInsight[] = [];
  const currency = state.user.currency || 'USD';
  const hide = state.theme.hideBalances;
  const wsTxs = state.transactions.filter((t) => t.workspaceId === workspaceId);
  const wsEnvs = state.envelopes.filter((e) => e.workspaceId === workspaceId && !e.archived);

  if (wsTxs.length === 0 && wsEnvs.length === 0) return [];

  const available = computeAvailableToBudget(state, workspaceId);
  if (available > 0) {
    insights.push({
      id: 'unallocated-cash',
      title: 'Unassigned cash ready to allocate',
      body: `You have ${formatMoney(available, currency, hide)} sitting unassigned. Giving every dollar an envelope keeps spending intentional.`,
      severity: 'neutral',
      metricLabel: formatMoney(available, currency, hide),
    });
  } else if (available < 0) {
    insights.push({
      id: 'over-allocated',
      title: 'Envelopes exceed tracked cash',
      body: `Your envelopes are over-allocated by ${formatMoney(Math.abs(available), currency, hide)}. Release funds from a flexible envelope to rebalance.`,
      severity: 'warning',
      metricLabel: formatMoney(available, currency, hide),
    });
  }

  // Check overspent or low variable envelopes
  const daysToPay = Math.max(1, daysBetweenISO(todayISO, state.user.nextPayday || addDaysISO(todayISO, 14)));
  for (const env of wsEnvs) {
    const bal = computeEnvelopeBalance(env, state.transactions, state.allocations, state.transfers);
    if (bal < 0) {
      insights.push({
        id: `overspent-${env.id}`,
        title: `${env.name} is overspent`,
        body: `${env.name} is ${formatMoney(Math.abs(bal), currency, hide)} below zero. Transfer funds from another envelope to restore balance.`,
        severity: 'negative',
        envelopeId: env.id,
      });
    } else if (
      env.group === 'variable' &&
      env.targetCents > 0 &&
      bal > 0 &&
      bal / env.targetCents <= 0.25
    ) {
      insights.push({
        id: `pacing-${env.id}`,
        title: `${env.name} is running ahead of schedule`,
        body: `You have ${formatMoney(bal, currency, hide)} remaining in ${env.name} with ${daysToPay} ${daysToPay === 1 ? 'day' : 'days'} until your next payday.`,
        severity: 'warning',
        envelopeId: env.id,
      });
    }
  }

  // Forecast shortfall alert
  const forecast30 = computeCashFlowForecast(state, 30, todayISO, [], workspaceId);
  if (forecast30.shortfallDates.length > 0) {
    insights.push({
      id: 'forecast-shortfall',
      title: 'Projected cash shortfall in 30 days',
      body: `Based on scheduled bills and spending pace, your balance could dip to ${formatMoney(forecast30.lowestBalanceCents, currency, hide)} around ${forecast30.lowestBalanceDate}.`,
      severity: 'negative',
    });
  }

  // Subscription insight
  const subTotals = computeSubscriptionTotals(state.subscriptions, workspaceId);
  if (subTotals.activeCount >= 2) {
    insights.push({
      id: 'subscriptions-summary',
      title: 'Recurring subscriptions overview',
      body: `${subTotals.activeCount} active subscriptions total ${formatMoney(subTotals.monthlyCents, currency, hide)}/month (${formatMoney(subTotals.annualCents, currency, hide)}/year).`,
      severity: 'neutral',
    });
  }

  return insights.slice(0, 4);
}

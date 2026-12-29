import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceDateByFrequency,
  computeAccountBalance,
  computeAvailableToBudget,
  computeCashFlowForecast,
  computeEnvelopeBalance,
  computeMonthlySpending,
  computeSavingsGoalMetrics,
  computeSmartAllocation,
  computeSubscriptionTotals,
  computeTotalTrackedBalance,
  formatMoney,
  parseCurrencyToCents,
} from './ledger';
import {
  applyAllocationsAction,
  createAccountAction,
  createEmptyVaultState,
  createEnvelopeAction,
  createSavingsGoalAction,
  createSubscriptionAction,
  deleteTransactionAction,
  editTransactionAction,
  markBillPaidAction,
  performMonthRolloverAction,
  recordAccountTransferAction,
  recordEnvelopeTransferAction,
  recordExpenseAction,
  recordIncomeAction,
  recordRefundAction,
} from './actions';
import { exportTransactionsToCSV, mapCsvRowsToCandidates, parseCSV } from '../persistence/db';

function setupBaseState() {
  let state = createEmptyVaultState('Alex');
  state.user.onboardingComplete = true;
  state.user.nextPayday = '2026-03-15';
  state.user.typicalPaycheckCents = 250000;

  const chk = createAccountAction(state, {
    name: 'Checking',
    type: 'checking',
    openingBalanceCents: 100000, // $1,000.00
  });
  state = chk.state;
  const sav = createAccountAction(state, {
    name: 'High-Yield Savings',
    type: 'savings',
    openingBalanceCents: 50000, // $500.00
  });
  state = sav.state;

  const rent = createEnvelopeAction(state, {
    name: 'Housing',
    icon: 'housing',
    group: 'fixed',
    openingAllocationCents: 0,
    targetCents: 120000,
    minimumBalanceCents: 120000,
    fundingFrequency: 'monthly',
    dueDayOfMonth: 1,
    rollover: true,
    notes: '',
  });
  state = rent.state;

  const groceries = createEnvelopeAction(state, {
    name: 'Groceries',
    icon: 'groceries',
    group: 'variable',
    openingAllocationCents: 0,
    targetCents: 40000,
    minimumBalanceCents: 10000,
    fundingFrequency: 'monthly',
    rollover: false,
    notes: '',
  });
  state = groceries.state;

  const emergency = createEnvelopeAction(state, {
    name: 'Emergency Fund',
    icon: 'emergency',
    group: 'savings',
    openingAllocationCents: 0,
    targetCents: 100000,
    minimumBalanceCents: 0,
    fundingFrequency: 'monthly',
    rollover: true,
    notes: '',
  });
  state = emergency.state;

  return {
    state,
    checkingId: chk.createdId!,
    savingsId: sav.createdId!,
    rentId: rent.createdId!,
    groceriesId: groceries.createdId!,
    emergencyId: emergency.createdId!,
  };
}

test('currency parsing and rounding avoids floating point drift', () => {
  assert.equal(parseCurrencyToCents('19.99'), 1999);
  assert.equal(parseCurrencyToCents('$1,240.00'), 124000);
  assert.equal(parseCurrencyToCents('10.005'), 1001);
  assert.equal(parseCurrencyToCents('0.1') + parseCurrencyToCents('0.2'), 30);
  assert.equal(formatMoney(124000, 'USD'), '$1,240.00');
  assert.equal(formatMoney(-4550, 'USD'), '-$45.50');
  assert.equal(formatMoney(124000, 'USD', true), '•••••');
});

test('income recording and envelope allocation preserve total tracked cash invariant', () => {
  const ctx = setupBaseState();
  let state = ctx.state;

  assert.equal(computeTotalTrackedBalance(state.accounts, state.transactions), 150000);
  assert.equal(computeAvailableToBudget(state), 150000);

  const inc = recordIncomeAction(state, {
    amountCents: 300000,
    merchant: 'Payroll',
    date: '2026-03-01',
    accountId: ctx.checkingId,
  });
  assert.equal(inc.error, undefined);
  state = inc.state;

  assert.equal(computeTotalTrackedBalance(state.accounts, state.transactions), 450000);
  assert.equal(computeAvailableToBudget(state), 450000);

  // Allocate $1,200 Housing + $400 Groceries + $500 Emergency
  const alloc = applyAllocationsAction(
    state,
    [
      { envelopeId: ctx.rentId, amountCents: 120000 },
      { envelopeId: ctx.groceriesId, amountCents: 40000 },
      { envelopeId: ctx.emergencyId, amountCents: 50000 },
    ],
    '2026-03-01'
  );
  state = alloc.state;

  // Allocating MUST NOT reduce total tracked cash
  assert.equal(computeTotalTrackedBalance(state.accounts, state.transactions), 450000);
  // Available to budget = 4500 - 2100 = 2400
  assert.equal(computeAvailableToBudget(state), 240000);
});

test('expenses, partial refunds, negative balances, editing, and deletion stay consistent', () => {
  const ctx = setupBaseState();
  let state = applyAllocationsAction(
    ctx.state,
    [{ envelopeId: ctx.groceriesId, amountCents: 10000 }], // $100
    '2026-03-01'
  ).state;

  // Overspend groceries by $25 ($125 expense)
  const exp = recordExpenseAction(state, {
    amountCents: 12500,
    merchant: 'Whole Foods',
    date: '2026-03-05',
    accountId: ctx.checkingId,
    envelopeId: ctx.groceriesId,
  });
  state = exp.state;

  const groceriesEnv = state.envelopes.find((e) => e.id === ctx.groceriesId)!;
  assert.equal(computeEnvelopeBalance(groceriesEnv, state.transactions, state.allocations, state.transfers), -2500);
  assert.equal(computeMonthlySpending(state.transactions, '2026-03'), 12500);

  // Partial refund of $25
  const ref = recordRefundAction(state, {
    amountCents: 2500,
    merchant: 'Whole Foods Refund',
    date: '2026-03-06',
    accountId: ctx.checkingId,
    envelopeId: ctx.groceriesId,
    parentTransactionId: exp.createdId,
  });
  assert.equal(ref.error, undefined);
  state = ref.state;

  assert.equal(computeEnvelopeBalance(groceriesEnv, state.transactions, state.allocations, state.transfers), 0);
  assert.equal(computeMonthlySpending(state.transactions, '2026-03'), 10000);

  // Edit expense to $80 -> balance becomes +$20 + $25 refund = +$45
  state = editTransactionAction(state, exp.createdId!, { amountCents: 8000 }).state;
  assert.equal(computeEnvelopeBalance(groceriesEnv, state.transactions, state.allocations, state.transfers), 4500);

  // Delete refund -> balance becomes +$20
  state = deleteTransactionAction(state, ref.createdId!).state;
  assert.equal(computeEnvelopeBalance(groceriesEnv, state.transactions, state.allocations, state.transfers), 2000);
});

test('envelope transfers and account transfers never distort total cash or monthly spending', () => {
  const ctx = setupBaseState();
  let state = applyAllocationsAction(
    ctx.state,
    [
      { envelopeId: ctx.rentId, amountCents: 50000 },
      { envelopeId: ctx.groceriesId, amountCents: 20000 },
    ],
    '2026-03-01'
  ).state;

  const cashBefore = computeTotalTrackedBalance(state.accounts, state.transactions);

  // Envelope transfer: $100 from Rent -> Groceries
  const trEnv = recordEnvelopeTransferAction(state, {
    fromEnvelopeId: ctx.rentId,
    toEnvelopeId: ctx.groceriesId,
    amountCents: 10000,
    date: '2026-03-02',
  });
  state = trEnv.state;

  assert.equal(computeTotalTrackedBalance(state.accounts, state.transactions), cashBefore);
  assert.equal(computeMonthlySpending(state.transactions, '2026-03'), 0);
  const rentEnv = state.envelopes.find((e) => e.id === ctx.rentId)!;
  const grocEnv = state.envelopes.find((e) => e.id === ctx.groceriesId)!;
  assert.equal(computeEnvelopeBalance(rentEnv, state.transactions, state.allocations, state.transfers), 40000);
  assert.equal(computeEnvelopeBalance(grocEnv, state.transactions, state.allocations, state.transfers), 30000);

  // Account transfer: $200 from Checking -> Savings
  const trAcc = recordAccountTransferAction(state, {
    fromAccountId: ctx.checkingId,
    toAccountId: ctx.savingsId,
    amountCents: 20000,
    date: '2026-03-03',
  });
  state = trAcc.state;

  assert.equal(computeTotalTrackedBalance(state.accounts, state.transactions), cashBefore);
  const checking = state.accounts.find((a) => a.id === ctx.checkingId)!;
  const savings = state.accounts.find((a) => a.id === ctx.savingsId)!;
  assert.equal(computeAccountBalance(checking, state.transactions), 80000);
  assert.equal(computeAccountBalance(savings, state.transactions), 70000);
});

test('duplicate prevention and mark-bill-paid guard prevent double entries', () => {
  const ctx = setupBaseState();
  let state = ctx.state;

  const first = recordExpenseAction(state, {
    amountCents: 1599,
    merchant: 'Netflix',
    date: '2026-03-10',
    accountId: ctx.checkingId,
  });
  state = first.state;

  const dup = recordExpenseAction(state, {
    amountCents: 1599,
    merchant: 'netflix',
    date: '2026-03-10',
    accountId: ctx.checkingId,
  });
  assert.ok(dup.error, 'Duplicate expense should be blocked');

  // Add recurring bill & mark paid
  state = {
    ...state,
    recurringPayments: [
      {
        id: 'bill_1',
        workspaceId: state.activeWorkspaceId,
        name: 'Electric',
        amountCents: 9500,
        frequency: 'monthly',
        nextDueDate: '2026-03-20',
        accountId: ctx.checkingId,
        envelopeId: ctx.rentId,
        reminderDaysBefore: 3,
        active: true,
        createdAt: new Date().toISOString(),
      },
    ],
  };

  const paid1 = markBillPaidAction(state, 'bill_1', '2026-03-19');
  assert.equal(paid1.error, undefined);
  state = paid1.state;
  assert.equal(state.recurringPayments[0].nextDueDate, '2026-04-20');
});

test('month rollover resets non-rollover envelopes and preserves rollover envelopes', () => {
  const ctx = setupBaseState();
  let state = applyAllocationsAction(
    ctx.state,
    [
      { envelopeId: ctx.rentId, amountCents: 50000 }, // rollover: true
      { envelopeId: ctx.groceriesId, amountCents: 20000 }, // rollover: false
    ],
    '2026-03-01'
  ).state;

  const rolled = performMonthRolloverAction(state, '2026-04');
  state = rolled.state;

  const rentEnv = state.envelopes.find((e) => e.id === ctx.rentId)!;
  const grocEnv = state.envelopes.find((e) => e.id === ctx.groceriesId)!;
  assert.equal(computeEnvelopeBalance(rentEnv, state.transactions, state.allocations, state.transfers), 50000);
  assert.equal(computeEnvelopeBalance(grocEnv, state.transactions, state.allocations, state.transfers), 0);
  // Released $200 returns to Available to Budget
  assert.equal(computeAvailableToBudget(state), 100000);
});

test('leap year date advancement, subscriptions, savings goals, smart allocation, and forecasting', () => {
  // Leap year check: 2028 is a leap year
  assert.equal(advanceDateByFrequency('2028-01-31', 'monthly'), '2028-02-29');
  assert.equal(advanceDateByFrequency('2026-01-31', 'monthly'), '2026-02-28');
  assert.equal(advanceDateByFrequency('2024-02-29', 'annual'), '2025-02-28');

  const ctx = setupBaseState();
  let state = ctx.state;

  // Smart allocation never exceeds available funds and prioritizes fixed expenses
  const suggestions = computeSmartAllocation(state, 130000, '2026-03-01');
  const sumSuggested = suggestions.reduce((s, x) => s + x.suggestedCents, 0);
  assert.ok(sumSuggested <= 130000);
  assert.equal(suggestions[0].envelopeName, 'Housing');
  assert.equal(suggestions[0].suggestedCents, 120000);

  // Subscriptions
  state = createSubscriptionAction(state, {
    name: 'Spotify',
    amountCents: 1199,
    frequency: 'monthly',
    billingDay: 12,
    nextRenewalDate: '2026-03-12',
    status: 'active',
    reminderDaysBefore: 3,
  }).state;
  const subTotals = computeSubscriptionTotals(state.subscriptions);
  assert.equal(subTotals.monthlyCents, 1199);
  assert.equal(subTotals.annualCents, 14388);

  // Savings goal
  const goalRes = createSavingsGoalAction(state, {
    name: 'Emergency',
    icon: 'emergency',
    targetCents: 100000,
    currentCents: 25000,
    targetDate: '2026-05-01',
    contributionFrequency: 'biweekly',
  });
  state = goalRes.state;
  const metrics = computeSavingsGoalMetrics(state.savingsGoals[0], 'biweekly', '2026-03-01');
  assert.equal(metrics.percentComplete, 25);
  assert.equal(metrics.remainingCents, 75000);
  assert.ok(metrics.requiredPerPaydayCents > 0);

  // Forecast + What-If non-destructive simulation
  const baseForecast = computeCashFlowForecast(state, 30, '2026-03-01', []);
  const whatIfForecast = computeCashFlowForecast(state, 30, '2026-03-01', [
    {
      id: 'wi_1',
      label: 'New Laptop',
      kind: 'one_time_expense',
      amountCents: 200000,
      startDate: '2026-03-05',
      enabled: true,
    },
  ]);
  assert.equal(whatIfForecast.endingBalanceCents, baseForecast.endingBalanceCents - 200000);
  // Original state cash is untouched
  assert.equal(computeTotalTrackedBalance(state.accounts, state.transactions), 150000);
});

test('CSV export and validated CSV import with duplicate detection', () => {
  const ctx = setupBaseState();
  const exp = recordExpenseAction(ctx.state, {
    amountCents: 4525,
    merchant: 'Trader Joes',
    date: '2026-03-04',
    accountId: ctx.checkingId,
    envelopeId: ctx.groceriesId,
  });
  const csv = exportTransactionsToCSV(exp.state);
  const parsed = parseCSV(csv);
  assert.equal(parsed.rows.length, 1);

  const candidates = mapCsvRowsToCandidates(
    parsed,
    { dateCol: 0, typeCol: 1, merchantCol: 2, amountCol: 3 },
    exp.state.transactions,
    exp.state.activeWorkspaceId
  );
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].possibleDuplicate, true);
  assert.equal(candidates[0].selected, false);
});

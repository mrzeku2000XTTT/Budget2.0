import type { VaultState } from '../types/vault';
import {
  computeAvailableToBudget,
  computeCashFlowForecast,
  computeEnvelopeBalance,
  computeGroupTotals,
  computeMonthlyIncome,
  computeMonthlySpending,
  computeSafeToSpend,
  computeSmartAllocation,
  computeSubscriptionTotals,
  computeTotalTrackedBalance,
  formatMoney,
  getYearMonth,
  parseCurrencyToCents,
  toISODate,
} from '../engine/ledger';

export interface AtlasResponse {
  answer: string;
  assumptions: string[];
  suggestedActions: Array<{
    label: string;
    actionType: 'open_allocate' | 'open_transfer' | 'open_forecast' | 'open_subscriptions' | 'open_goals';
  }>;
  source: 'gemini' | 'local';
  notice?: string;
}

export function buildMinimalFinancialSnapshot(state: VaultState, todayISO: string) {
  const wsId = state.activeWorkspaceId;
  const currency = state.user.currency || 'USD';
  const ym = getYearMonth(todayISO);
  const totalCash = computeTotalTrackedBalance(state.accounts, state.transactions, wsId);
  const available = computeAvailableToBudget(state, wsId);
  const safe = computeSafeToSpend(state, todayISO, wsId);
  const groups = computeGroupTotals(state, wsId);
  const monthSpend = computeMonthlySpending(state.transactions, ym, wsId);
  const monthIncome = computeMonthlyIncome(state.transactions, ym, wsId);
  const subs = computeSubscriptionTotals(state.subscriptions, wsId);

  const envelopes = state.envelopes
    .filter((e) => e.workspaceId === wsId && !e.archived)
    .map((e) => ({
      name: e.name,
      group: e.group,
      balance: formatMoney(computeEnvelopeBalance(e, state.transactions, state.allocations, state.transfers), currency),
      target: formatMoney(e.targetCents, currency),
    }));

  return {
    currency,
    totalTrackedCash: formatMoney(totalCash, currency),
    availableToBudget: formatMoney(available, currency),
    safeToSpend: formatMoney(safe.safeToSpendCents, currency),
    dailySafeToSpend: formatMoney(safe.dailySafeCents, currency),
    daysUntilPayday: safe.daysUntilPayday,
    upcomingBillsBeforePayday: formatMoney(safe.upcomingBillsCents, currency),
    protectedSavings: formatMoney(safe.protectedSavingsCents, currency),
    monthlyIncome: formatMoney(monthIncome, currency),
    monthlySpending: formatMoney(monthSpend, currency),
    groupBalances: {
      fixed: formatMoney(groups.fixed, currency),
      variable: formatMoney(groups.variable, currency),
      savings: formatMoney(groups.savings, currency),
    },
    activeSubscriptionsMonthly: formatMoney(subs.monthlyCents, currency),
    activeSubscriptionsAnnual: formatMoney(subs.annualCents, currency),
    envelopes,
  };
}

export function runLocalAtlasEngine(question: string, state: VaultState, todayISO: string): AtlasResponse {
  const q = question.toLowerCase();
  const wsId = state.activeWorkspaceId;
  const currency = state.user.currency || 'USD';
  const ym = getYearMonth(todayISO);

  const totalCash = computeTotalTrackedBalance(state.accounts, state.transactions, wsId);
  const available = computeAvailableToBudget(state, wsId);
  const safe = computeSafeToSpend(state, todayISO, wsId);
  const monthSpend = computeMonthlySpending(state.transactions, ym, wsId);
  const monthIncome = computeMonthlyIncome(state.transactions, ym, wsId);
  const subs = computeSubscriptionTotals(state.subscriptions, wsId);

  const assumptions = [
    `Total tracked balance: ${formatMoney(totalCash, currency)}`,
    `Upcoming bills before payday (${safe.daysUntilPayday}d): ${formatMoney(safe.upcomingBillsCents, currency)}`,
    `Protected savings envelopes: ${formatMoney(safe.protectedSavingsCents, currency)}`,
  ];

  // 1. Affordability question ("Can I afford a $350 purchase?")
  const dollarMatch = question.match(/\$?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/);
  if ((q.includes('afford') || q.includes('buy') || q.includes('purchase')) && dollarMatch) {
    const requestedCents = parseCurrencyToCents(dollarMatch[1]);
    const diff = safe.safeToSpendCents - requestedCents;
    if (diff >= 0) {
      return {
        answer: `Yes — based on your current ledger, you have ${formatMoney(safe.safeToSpendCents, currency)} safe to spend after upcoming bills and protected savings. A ${formatMoney(requestedCents, currency)} purchase would leave ${formatMoney(diff, currency)} remaining until your next payday.`,
        assumptions,
        suggestedActions: [
          { label: 'Review Cash Flow Forecast', actionType: 'open_forecast' },
          { label: 'Adjust Envelope Allocations', actionType: 'open_allocate' },
        ],
        source: 'local',
      };
    }
    return {
      answer: `You have ${formatMoney(safe.safeToSpendCents, currency)} safe to spend after upcoming bills and protected savings. A ${formatMoney(requestedCents, currency)} purchase would leave you ${formatMoney(Math.abs(diff), currency)} short.\n\nOptions to consider:\n• Reduce discretionary spending in variable envelopes\n• Wait ${safe.daysUntilPayday} days until your next payday\n• Rebalance a flexible envelope or savings contribution`,
      assumptions,
      suggestedActions: [
        { label: 'Transfer Between Envelopes', actionType: 'open_transfer' },
        { label: 'Simulate in What-If Forecast', actionType: 'open_forecast' },
      ],
      source: 'local',
    };
  }

  // 2. Spend today
  if (q.includes('today') || q.includes('daily') || q.includes('safe to spend')) {
    return {
      answer: `You can safely spend up to ${formatMoney(safe.dailySafeCents, currency)} per day for the next ${safe.daysUntilPayday} days without touching upcoming bills or protected savings envelopes. Total safe-to-spend pool: ${formatMoney(safe.safeToSpendCents, currency)}.`,
      assumptions,
      suggestedActions: [{ label: 'Open Cash Flow Forecast', actionType: 'open_forecast' }],
      source: 'local',
    };
  }

  // 3. Subscriptions
  if (q.includes('subscription') || q.includes('recurring')) {
    const activeSubs = state.subscriptions.filter((s) => s.workspaceId === wsId && s.status === 'active');
    if (activeSubs.length === 0) {
      return {
        answer: 'You currently have no active subscriptions tracked in VAULT. Add recurring services in the Subscriptions center to track monthly and annual impact.',
        assumptions: ['0 active subscriptions in current workspace'],
        suggestedActions: [{ label: 'Open Subscriptions Center', actionType: 'open_subscriptions' }],
        source: 'local',
      };
    }
    const listText = activeSubs.map((s) => `• ${s.name}: ${formatMoney(s.amountCents, currency)} (${s.frequency})`).join('\n');
    return {
      answer: `You are tracking ${activeSubs.length} active subscription(s) totaling ${formatMoney(subs.monthlyCents, currency)}/month (${formatMoney(subs.annualCents, currency)}/year):\n\n${listText}`,
      assumptions: ['Includes only subscriptions marked Active in VAULT'],
      suggestedActions: [{ label: 'Manage Subscriptions', actionType: 'open_subscriptions' }],
      source: 'local',
    };
  }

  // 4. Income drop / stress test
  const percentMatch = question.match(/([0-9]{1,2})\s*%/);
  if (q.includes('drop') || q.includes('income') || q.includes('what if')) {
    const pct = percentMatch ? parseInt(percentMatch[1], 10) : 20;
    const base90 = computeCashFlowForecast(state, 90, todayISO, [], wsId);
    const stressed90 = computeCashFlowForecast(
      state,
      90,
      todayISO,
      [{ id: 'atlas_drop', label: `Income -${pct}%`, kind: 'income_change_percent', percentChange: -pct, enabled: true }],
      wsId
    );
    const delta = stressed90.endingBalanceCents - base90.endingBalanceCents;
    return {
      answer: `If your scheduled income dropped by ${pct}%, your projected 90-day balance would shift from ${formatMoney(base90.endingBalanceCents, currency)} to ${formatMoney(stressed90.endingBalanceCents, currency)} (a ${formatMoney(delta, currency, false, { signed: true })} difference). Lowest projected balance: ${formatMoney(stressed90.lowestBalanceCents, currency)} on ${stressed90.lowestBalanceDate}.`,
      assumptions: [
        'Simulated over 90 days using scheduled income, bills, and 30-day variable spending pace',
        'No actual account or budget records were modified',
      ],
      suggestedActions: [{ label: 'Open Interactive What-If Mode', actionType: 'open_forecast' }],
      source: 'local',
    };
  }

  // 5. Payday allocation
  if (q.includes('allocate') || q.includes('payday') || q.includes('distribute')) {
    const pool = available > 0 ? available : state.user.typicalPaycheckCents;
    const suggestions = computeSmartAllocation(state, pool, todayISO, wsId);
    if (suggestions.length === 0) {
      return {
        answer: `You currently have ${formatMoney(available, currency)} available to budget and no underfunded envelope targets. Create or set targets on your envelopes to get prioritized payday recommendations.`,
        assumptions,
        suggestedActions: [{ label: 'Open Allocation Flow', actionType: 'open_allocate' }],
        source: 'local',
      };
    }
    const lines = suggestions
      .slice(0, 6)
      .map((s) => `• ${s.envelopeName}: ${formatMoney(s.suggestedCents, currency)} — ${s.reason}`)
      .join('\n');
    return {
      answer: `Based on ${formatMoney(pool, currency)} to distribute, here is the prioritized allocation order:\n\n${lines}\n\nNothing is applied until you review and confirm.`,
      assumptions: [`Pool evaluated: ${formatMoney(pool, currency)}`, 'Fixed obligations and low buffers prioritized first'],
      suggestedActions: [{ label: 'Review & Confirm Allocation', actionType: 'open_allocate' }],
      source: 'local',
    };
  }

  // 6. Save goal calculation
  if (q.includes('save') && dollarMatch) {
    const goalCents = parseCurrencyToCents(dollarMatch[1]);
    const monthsLeft = Math.max(1, 12 - new Date().getMonth());
    const perMonth = Math.ceil(goalCents / monthsLeft);
    return {
      answer: `To save ${formatMoney(goalCents, currency)} over the next ${monthsLeft} month(s), you would need to set aside approximately ${formatMoney(perMonth, currency)} per month. You currently have ${formatMoney(available, currency)} unassigned cash available to start.`,
      assumptions: [`Calculated over ${monthsLeft} remaining month(s) in the year`, `Current unassigned cash: ${formatMoney(available, currency)}`],
      suggestedActions: [{ label: 'Create Savings Goal', actionType: 'open_goals' }],
      source: 'local',
    };
  }

  // 7. Where did my money go this month / default summary
  const byEnvelope = new Map<string, number>();
  for (const tx of state.transactions) {
    if (tx.workspaceId !== wsId || getYearMonth(tx.date) !== ym) continue;
    if (tx.type === 'expense') {
      const key = tx.envelopeId || 'unassigned';
      byEnvelope.set(key, (byEnvelope.get(key) ?? 0) + tx.amountCents);
    } else if (tx.type === 'refund') {
      const key = tx.envelopeId || 'unassigned';
      byEnvelope.set(key, Math.max(0, (byEnvelope.get(key) ?? 0) - tx.amountCents));
    }
  }
  const envNameMap = new Map(state.envelopes.map((e) => [e.id, e.name]));
  const top = [...byEnvelope.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([id, cents]) => `• ${id === 'unassigned' ? 'Unassigned' : envNameMap.get(id) ?? 'Envelope'}: ${formatMoney(cents, currency)}`)
    .join('\n');

  return {
    answer: `This month you have recorded ${formatMoney(monthIncome, currency)} in income and ${formatMoney(monthSpend, currency)} in net expenses. You have ${formatMoney(available, currency)} available to budget and ${formatMoney(safe.safeToSpendCents, currency)} safe to spend.\n\n${top ? `Top spending envelopes:\n${top}` : 'Record expenses in envelopes to see your category breakdown.'}`,
    assumptions,
    suggestedActions: [
      { label: 'Allocate Available Cash', actionType: 'open_allocate' },
      { label: 'Inspect 30-Day Forecast', actionType: 'open_forecast' },
    ],
    source: 'local',
  };
}

export async function askAtlas(question: string, state: VaultState): Promise<AtlasResponse> {
  const todayISO = toISODate(new Date());
  const localResult = runLocalAtlasEngine(question, state, todayISO);

  if (!state.theme.aiDataConsent) {
    return {
      ...localResult,
      notice: 'AI cloud sharing is paused in Privacy Settings — answered locally using VAULT calculations.',
    };
  }

  try {
    const snapshot = buildMinimalFinancialSnapshot(state, todayISO);
    const res = await fetch('/api/atlas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question,
        financialSummary: snapshot,
        deterministicAnalysis: localResult.answer,
      }),
    });

    const data = (await res.json()) as { answer?: string; error?: string; code?: string };
    if (!res.ok || !data.answer) {
      return {
        ...localResult,
        notice:
          data.code === 'AI_UNAVAILABLE'
            ? 'Answered locally with VAULT calculation engine (Gemini API key not configured).'
            : `Answered locally (${data.error || 'Gemini temporarily unavailable'}).`,
      };
    }

    return {
      ...localResult,
      answer: data.answer,
      source: 'gemini',
    };
  } catch {
    return {
      ...localResult,
      notice: 'Offline or server unreachable — answered locally with VAULT calculation engine.',
    };
  }
}

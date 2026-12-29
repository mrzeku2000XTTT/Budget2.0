import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Plus, Sliders, Trash2 } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import type { WhatIfScenario } from '../types/vault';
import {
  addDaysISO,
  computeCashFlowForecast,
  computeSafeToSpend,
  computeSubscriptionTotals,
  computeTotalTrackedBalance,
  formatMoney,
  getYearMonth,
  parseCurrencyToCents,
  toISODate,
} from '../engine/ledger';
import { SilverAsset } from './SilverAsset';

type PeriodKey = 'week' | 'month' | '3m' | '6m' | 'year' | 'custom';

const DONUT_COLORS = ['#191B20', '#4A505A', '#767D89', '#A0A7B3', '#C4C9D2', '#187B58'];

interface InsightsScreenProps {
  initialSection?: 'analytics' | 'forecast';
  onOpenTransactionsForEnvelope: (envelopeId?: string) => void;
  onOpenSubscriptions: () => void;
}

export const InsightsScreen: React.FC<InsightsScreenProps> = ({
  initialSection = 'analytics',
  onOpenTransactionsForEnvelope,
  onOpenSubscriptions,
}) => {
  const { state } = useVault();
  const wsId = state.activeWorkspaceId;
  const currency = state.user.currency || 'USD';
  const hide = state.theme.hideBalances;
  const todayISO = toISODate(new Date());

  const [section, setSection] = useState<'analytics' | 'forecast'>(initialSection);
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [customStart, setCustomStart] = useState(addDaysISO(todayISO, -30));
  const [customEnd, setCustomEnd] = useState(todayISO);

  // Forecast & What-If state (non-destructive!)
  const [forecastDays, setForecastDays] = useState<7 | 14 | 30 | 90>(30);
  const [scenarios, setScenarios] = useState<WhatIfScenario[]>([]);
  const [wiLabel, setWiLabel] = useState('');
  const [wiKind, setWiKind] = useState<WhatIfScenario['kind']>('one_time_expense');
  const [wiValue, setWiValue] = useState('');

  const { startISO, endISO } = useMemo(() => {
    if (period === 'custom') return { startISO: customStart, endISO: customEnd };
    const map: Record<Exclude<PeriodKey, 'custom'>, number> = {
      week: 7,
      month: 30,
      '3m': 90,
      '6m': 180,
      year: 365,
    };
    return { startISO: addDaysISO(todayISO, -map[period]), endISO: todayISO };
  }, [period, customStart, customEnd, todayISO]);

  const scopedTxs = useMemo(
    () =>
      state.transactions.filter(
        (t) => t.workspaceId === wsId && t.date >= startISO && t.date <= endISO
      ),
    [state.transactions, wsId, startISO, endISO]
  );

  const envMap = useMemo(() => new Map(state.envelopes.map((e) => [e.id, e])), [state.envelopes]);

  // Income vs Expenses grouped by month (or day if week)
  const incomeVsExpenseData = useMemo(() => {
    const buckets = new Map<string, { label: string; income: number; expenses: number }>();
    for (const tx of scopedTxs) {
      const key = period === 'week' ? tx.date.slice(5) : getYearMonth(tx.date);
      const entry = buckets.get(key) ?? { label: key, income: 0, expenses: 0 };
      if (tx.type === 'income') entry.income += tx.amountCents / 100;
      else if (tx.type === 'expense') entry.expenses += tx.amountCents / 100;
      else if (tx.type === 'refund') entry.expenses = Math.max(0, entry.expenses - tx.amountCents / 100);
      buckets.set(key, entry);
    }
    return [...buckets.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([, v]) => ({
        ...v,
        income: Number(v.income.toFixed(2)),
        expenses: Number(v.expenses.toFixed(2)),
      }));
  }, [scopedTxs, period]);

  // Spending Breakdown by Envelope
  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, number>();
    for (const tx of scopedTxs) {
      if (tx.type === 'expense') {
        const key = tx.envelopeId || 'unassigned';
        totals.set(key, (totals.get(key) ?? 0) + tx.amountCents);
      } else if (tx.type === 'refund') {
        const key = tx.envelopeId || 'unassigned';
        totals.set(key, Math.max(0, (totals.get(key) ?? 0) - tx.amountCents));
      }
    }
    return [...totals.entries()]
      .filter(([, c]) => c > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([id, cents]) => ({
        id,
        name: id === 'unassigned' ? 'Unassigned' : envMap.get(id)?.name ?? 'Other',
        cents,
        value: Number((cents / 100).toFixed(2)),
      }));
  }, [scopedTxs, envMap]);

  const totalPeriodIncomeCents = scopedTxs
    .filter((t) => t.type === 'income')
    .reduce((s, t) => s + t.amountCents, 0);
  const totalPeriodExpenseCents = Math.max(
    0,
    scopedTxs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amountCents, 0) -
      scopedTxs.filter((t) => t.type === 'refund').reduce((s, t) => s + t.amountCents, 0)
  );
  const savingsRate =
    totalPeriodIncomeCents > 0
      ? Math.round(((totalPeriodIncomeCents - totalPeriodExpenseCents) / totalPeriodIncomeCents) * 100)
      : 0;

  // Historical Cash Flow Balance Trend
  const cashFlowHistory = useMemo(() => {
    const currentTotal = computeTotalTrackedBalance(state.accounts, state.transactions, wsId);
    const ordered = [...scopedTxs].sort((a, b) => b.date.localeCompare(a.date));
    const byDate = new Map<string, number>();
    let running = currentTotal;
    byDate.set(endISO, running);
    for (const tx of ordered) {
      if (tx.type === 'income' || tx.type === 'refund') running -= tx.amountCents;
      else if (tx.type === 'expense') running += tx.amountCents;
      byDate.set(tx.date, running);
    }
    return [...byDate.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, cents]) => ({
        date: date.slice(5),
        balance: Number((cents / 100).toFixed(2)),
      }));
  }, [state.accounts, state.transactions, wsId, scopedTxs, endISO]);

  const safeStats = computeSafeToSpend(state, todayISO, wsId);
  const subTotals = computeSubscriptionTotals(state.subscriptions, wsId);

  // Cash flow forecast
  const forecast = useMemo(
    () => computeCashFlowForecast(state, forecastDays, todayISO, scenarios, wsId),
    [state, forecastDays, todayISO, scenarios, wsId]
  );

  const forecastChartData = useMemo(
    () =>
      forecast.points.map((pt) => ({
        label: pt.label,
        date: pt.date,
        baseline: Number((pt.baselineBalanceCents / 100).toFixed(2)),
        projected: Number((pt.projectedBalanceCents / 100).toFixed(2)),
      })),
    [forecast]
  );

  const addScenario = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wiLabel.trim() || !wiValue.trim()) return;
    const sc: WhatIfScenario =
      wiKind === 'income_change_percent'
        ? {
            id: `wi_${Date.now()}`,
            label: wiLabel.trim(),
            kind: wiKind,
            percentChange: parseFloat(wiValue) || -20,
            enabled: true,
          }
        : {
            id: `wi_${Date.now()}`,
            label: wiLabel.trim(),
            kind: wiKind,
            amountCents: Math.abs(parseCurrencyToCents(wiValue)),
            enabled: true,
          };
    setScenarios((prev) => [...prev, sc]);
    setWiLabel('');
    setWiValue('');
  };

  const addPresetScenario = (preset: Omit<WhatIfScenario, 'id' | 'enabled'>) => {
    setScenarios((prev) => [...prev, { ...preset, id: `wi_${Date.now()}`, enabled: true }]);
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header + Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Insights</h1>
          <p className="text-xs text-[var(--v-text-muted)]">
            Financial intelligence, safe-to-spend, and cash flow projections
          </p>
        </div>

        <div className="inline-flex p-1 rounded-2xl bg-[var(--v-surface)] border border-[var(--v-border)]">
          <button
            type="button"
            onClick={() => setSection('analytics')}
            className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
              section === 'analytics'
                ? 'bg-[var(--v-action)] text-[var(--v-action-fg)]'
                : 'text-[var(--v-text-muted)]'
            }`}
          >
            Analytics
          </button>
          <button
            type="button"
            onClick={() => setSection('forecast')}
            className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
              section === 'forecast'
                ? 'bg-[var(--v-action)] text-[var(--v-action-fg)]'
                : 'text-[var(--v-text-muted)]'
            }`}
          >
            Forecast & What-If
          </button>
        </div>
      </div>

      {section === 'analytics' ? (
        <>
          {/* Period Selector */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-[var(--v-surface)] border border-[var(--v-border)] w-fit">
            {(
              [
                ['week', 'Week'],
                ['month', 'Month'],
                ['3m', '3M'],
                ['6m', '6M'],
                ['year', 'Year'],
                ['custom', 'Custom'],
              ] as Array<[PeriodKey, string]>
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPeriod(k)}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                  period === k
                    ? 'bg-[var(--v-surface-2)] text-[var(--v-text)] font-semibold'
                    : 'text-[var(--v-text-muted)] hover:text-[var(--v-text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {period === 'custom' && (
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="date"
                aria-label="Start date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl bg-[var(--v-surface)] border border-[var(--v-border)] text-xs"
              />
              <span className="text-xs text-[var(--v-text-muted)]">to</span>
              <input
                type="date"
                aria-label="End date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl bg-[var(--v-surface)] border border-[var(--v-border)] text-xs"
              />
            </div>
          )}

          {/* KPI Strip: Safe-to-Spend, Savings Rate, Subscriptions */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="vault-card rounded-[20px] p-5">
              <div className="text-xs text-[var(--v-text-muted)]">Safe to spend</div>
              <div className="mt-1 text-[24px] font-semibold tabular-nums">
                {formatMoney(safeStats.safeToSpendCents, currency, hide)}
              </div>
              <div className="mt-2 text-[11px] text-[var(--v-text-muted)] tabular-nums">
                {formatMoney(safeStats.dailySafeCents, currency, hide)}/day · after{' '}
                {formatMoney(safeStats.upcomingBillsCents, currency, hide)} bills &{' '}
                {formatMoney(safeStats.protectedSavingsCents, currency, hide)} savings
              </div>
            </div>

            <div className="vault-card rounded-[20px] p-5">
              <div className="text-xs text-[var(--v-text-muted)]">Period savings rate</div>
              <div
                className={`mt-1 text-[24px] font-semibold tabular-nums ${
                  savingsRate >= 20
                    ? 'text-[var(--v-positive)]'
                    : savingsRate < 0
                    ? 'text-[var(--v-negative)]'
                    : ''
                }`}
              >
                {savingsRate}%
              </div>
              <div className="mt-2 text-[11px] text-[var(--v-text-muted)] tabular-nums">
                In: {formatMoney(totalPeriodIncomeCents, currency, hide)} · Out:{' '}
                {formatMoney(totalPeriodExpenseCents, currency, hide)}
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenSubscriptions}
              className="vault-card rounded-[20px] p-5 text-left hover:border-[var(--v-titanium)] transition-colors cursor-pointer"
            >
              <div className="text-xs text-[var(--v-text-muted)]">Subscription cost</div>
              <div className="mt-1 text-[24px] font-semibold tabular-nums">
                {formatMoney(subTotals.monthlyCents, currency, hide)}
                <span className="text-xs font-normal text-[var(--v-text-muted)]">/mo</span>
              </div>
              <div className="mt-2 text-[11px] text-[var(--v-text-muted)] tabular-nums">
                {formatMoney(subTotals.annualCents, currency, hide)}/yr · {subTotals.activeCount} active
              </div>
            </button>
          </div>

          {/* Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Income vs Expenses */}
            <section className="vault-card rounded-[22px] p-5 space-y-3">
              <div>
                <h2 className="text-[16px] font-semibold">Income vs Expenses</h2>
                <p className="text-xs text-[var(--v-text-muted)]">Net inflows compared with spending</p>
              </div>
              {incomeVsExpenseData.length === 0 ? (
                <div className="h-[220px] flex items-center justify-center text-xs text-[var(--v-text-muted)]">
                  Record income or expenses in this period to populate chart.
                </div>
              ) : (
                <div className="h-[230px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={incomeVsExpenseData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--v-border)" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--v-text-muted)' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: 'var(--v-text-muted)' }} axisLine={false} tickLine={false} width={52} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--v-surface)',
                          borderColor: 'var(--v-border)',
                          borderRadius: '14px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="income" name="Income" fill="#187B58" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="expenses" name="Expenses" fill="#5A616C" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            {/* Spending Breakdown Donut */}
            <section className="vault-card rounded-[22px] p-5 space-y-3">
              <div>
                <h2 className="text-[16px] font-semibold">Spending Breakdown</h2>
                <p className="text-xs text-[var(--v-text-muted)]">Tap any category to inspect transactions</p>
              </div>
              {categoryBreakdown.length === 0 ? (
                <div className="h-[220px] flex items-center justify-center text-xs text-[var(--v-text-muted)]">
                  No expenses recorded during this period.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                  <div className="h-[210px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={categoryBreakdown}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={54}
                          outerRadius={84}
                          paddingAngle={2}
                          onClick={(_entry, idx) => {
                            const item = categoryBreakdown[idx];
                            if (item) {
                              onOpenTransactionsForEnvelope(item.id === 'unassigned' ? undefined : item.id);
                            }
                          }}
                        >
                          {categoryBreakdown.map((item, idx) => (
                            <Cell key={item.id} fill={DONUT_COLORS[idx % DONUT_COLORS.length]} cursor="pointer" />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(val: unknown) => formatMoney(Math.round(Number(val) * 100), currency, hide)}
                          contentStyle={{
                            backgroundColor: 'var(--v-surface)',
                            borderColor: 'var(--v-border)',
                            borderRadius: '14px',
                            fontSize: '12px',
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="space-y-2">
                    {categoryBreakdown.slice(0, 6).map((cat, idx) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => onOpenTransactionsForEnvelope(cat.id === 'unassigned' ? undefined : cat.id)}
                        className="w-full flex items-center justify-between text-xs py-1 hover:opacity-80 cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length] }}
                          />
                          <span className="truncate">{cat.name}</span>
                        </span>
                        <span className="font-semibold tabular-nums shrink-0 ml-2">
                          {formatMoney(cat.cents, currency, hide)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Cash Flow Balance History */}
          <section className="vault-card rounded-[22px] p-5 space-y-3">
            <div>
              <h2 className="text-[16px] font-semibold">Cash Flow Balance Trend</h2>
              <p className="text-xs text-[var(--v-text-muted)]">Tracked net cash trajectory across the selected window</p>
            </div>
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={cashFlowHistory}>
                  <defs>
                    <linearGradient id="cashflowSilver" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#656B74" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#656B74" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--v-border)" vertical={false} />
                  <XAxis dataKey="date" interval="preserveStartEnd" minTickGap={28} tick={{ fontSize: 11, fill: 'var(--v-text-muted)' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--v-text-muted)' }} axisLine={false} tickLine={false} width={56} />
                  <Tooltip
                    formatter={(val: unknown) => formatMoney(Math.round(Number(val) * 100), currency, hide)}
                    contentStyle={{
                      backgroundColor: 'var(--v-surface)',
                      borderColor: 'var(--v-border)',
                      borderRadius: '14px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="balance"
                    name="Balance"
                    stroke="var(--v-graphite)"
                    strokeWidth={2}
                    fill="url(#cashflowSilver)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>
        </>
      ) : (
        /* CASH FLOW FORECAST + WHAT-IF MODE */
        <div className="space-y-6">
          <div className="titanium-card rounded-[22px] p-5 flex items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] opacity-75">
                {forecastDays}-Day Cash Flow Projection
              </div>
              <div className="mt-1 text-[30px] font-semibold tabular-nums leading-tight">
                {formatMoney(forecast.endingBalanceCents, currency, hide)}
              </div>
              <div className="mt-1 text-xs opacity-75 tabular-nums">
                Projected low: {formatMoney(forecast.lowestBalanceCents, currency, hide)} on {forecast.lowestBalanceDate}
              </div>
            </div>
            <SilverAsset id="forecast" size={76} tilt />
          </div>

          {forecast.shortfallDates.length > 0 && (
            <div className="vault-card rounded-[20px] p-4 border-[var(--v-negative)] flex items-start gap-3">
              <AlertTriangle size={18} className="text-[var(--v-negative)] shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <div className="font-semibold text-[var(--v-negative)]">Potential Shortfall Detected</div>
                <p className="text-[var(--v-text-muted)] mt-0.5">
                  Balance is projected below zero on {forecast.shortfallDates[0]} ({forecast.shortfallDates.length} day(s) affected). Adjust upcoming expenses or scenarios to stay positive.
                </p>
              </div>
            </div>
          )}

          {/* Horizon Selector */}
          <div className="inline-flex p-1 rounded-2xl bg-[var(--v-surface)] border border-[var(--v-border)]">
            {([7, 14, 30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setForecastDays(d)}
                className={`min-h-[36px] px-4 rounded-xl text-xs font-semibold cursor-pointer ${
                  forecastDays === d
                    ? 'bg-[var(--v-action)] text-[var(--v-action-fg)]'
                    : 'text-[var(--v-text-muted)]'
                }`}
              >
                {d} days
              </button>
            ))}
          </div>

          {/* Silver Forecast Chart */}
          <section className="vault-card rounded-[22px] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[16px] font-semibold">Projected Cash Balance</h2>
                <p className="text-xs text-[var(--v-text-muted)]">
                  Estimated curve uses scheduled income, bills, subscriptions, and 30-day variable pace
                </p>
              </div>
            </div>
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={forecastChartData}>
                  <defs>
                    <linearGradient id="projGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#187B58" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#187B58" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--v-border)" vertical={false} />
                  <XAxis dataKey="label" interval="preserveStartEnd" minTickGap={28} tick={{ fontSize: 11, fill: 'var(--v-text-muted)' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--v-text-muted)' }} axisLine={false} tickLine={false} width={58} />
                  <Tooltip
                    formatter={(val: unknown) => formatMoney(Math.round(Number(val) * 100), currency, hide)}
                    contentStyle={{
                      backgroundColor: 'var(--v-surface)',
                      borderColor: 'var(--v-border)',
                      borderRadius: '14px',
                      fontSize: '12px',
                    }}
                  />
                  {scenarios.some((s) => s.enabled) && (
                    <Area
                      type="monotone"
                      dataKey="baseline"
                      name="Baseline (Confirmed)"
                      stroke="#9DA4B0"
                      strokeDasharray="4 4"
                      fill="none"
                      strokeWidth={1.75}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="projected"
                    name={scenarios.some((s) => s.enabled) ? 'What-If Projection' : 'Projected Balance'}
                    stroke="#187B58"
                    strokeWidth={2.2}
                    fill="url(#projGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* What-If Simulator */}
          <section className="vault-card rounded-[22px] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Sliders size={16} />
              <div>
                <h2 className="text-[16px] font-semibold">What-If Simulator</h2>
                <p className="text-xs text-[var(--v-text-muted)]">
                  Simulate life changes safely without altering your real financial records.
                </p>
              </div>
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap gap-2">
              {[
                { label: 'Income -20%', kind: 'income_change_percent' as const, percentChange: -20 },
                { label: 'New Vehicle (+$450/mo)', kind: 'monthly_expense' as const, amountCents: 45000 },
                { label: 'Rent +$200/mo', kind: 'monthly_expense' as const, amountCents: 20000 },
                { label: 'Vacation ($1,500)', kind: 'one_time_expense' as const, amountCents: 150000 },
                { label: 'Extra Savings (+$300/mo)', kind: 'monthly_savings' as const, amountCents: 30000 },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => addPresetScenario(p)}
                  className="min-h-[36px] px-3 rounded-xl bg-[var(--v-surface-2)] text-xs font-medium hover:bg-[var(--v-border)] cursor-pointer"
                >
                  + {p.label}
                </button>
              ))}
            </div>

            {/* Active What-If list */}
            {scenarios.length > 0 && (
              <div className="space-y-2">
                {scenarios.map((sc) => (
                  <div
                    key={sc.id}
                    className="px-3.5 py-2.5 rounded-2xl bg-[var(--v-surface-2)] flex items-center justify-between gap-3"
                  >
                    <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sc.enabled}
                        onChange={(e) =>
                          setScenarios((prev) =>
                            prev.map((item) => (item.id === sc.id ? { ...item, enabled: e.target.checked } : item))
                          )
                        }
                      />
                      <span>{sc.label}</span>
                    </label>
                    <button
                      type="button"
                      aria-label={`Remove ${sc.label}`}
                      onClick={() => setScenarios((prev) => prev.filter((item) => item.id !== sc.id))}
                      className="text-[var(--v-text-muted)] hover:text-[var(--v-negative)] cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Custom Scenario Form */}
            <form onSubmit={addScenario} className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
              <input
                type="text"
                value={wiLabel}
                onChange={(e) => setWiLabel(e.target.value)}
                placeholder="Scenario label..."
                className="min-h-[42px] px-3 rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] text-xs"
              />
              <select
                value={wiKind}
                onChange={(e) => setWiKind(e.target.value as WhatIfScenario['kind'])}
                className="min-h-[42px] px-2.5 rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] text-xs"
              >
                <option value="one_time_expense">One-time purchase ($)</option>
                <option value="monthly_expense">Monthly expense ($)</option>
                <option value="monthly_savings">Monthly savings ($)</option>
                <option value="income_change_percent">Income change (%)</option>
              </select>
              <input
                type="text"
                inputMode="decimal"
                value={wiValue}
                onChange={(e) => setWiValue(e.target.value)}
                placeholder={wiKind === 'income_change_percent' ? '-15' : '500.00'}
                className="min-h-[42px] px-3 rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] text-xs tabular-nums"
              />
              <button
                type="submit"
                className="min-h-[42px] px-3 rounded-xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus size={14} /> Simulate
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  Calendar,
  ChevronRight,
  Eye,
  EyeOff,
  Layers,
  Repeat,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import {
  computeAvailableToBudget,
  computeEnvelopeBalance,
  computeGroupTotals,
  computeMonthlySpending,
  computeSafeToSpend,
  computeTotalTrackedBalance,
  daysBetweenISO,
  formatMoney,
  generateRuleBasedInsights,
  getYearMonth,
  parseISODate,
  toISODate,
} from '../engine/ledger';
import { SilverAsset } from './SilverAsset';
import type { Envelope, Transaction } from '../types/vault';

interface HomeScreenProps {
  onOpenQuickAction: (action: 'income' | 'expense' | 'transfer' | 'allocate') => void;
  onSelectEnvelope: (envelope: Envelope) => void;
  onSelectTransaction: (tx: Transaction) => void;
  onNavigateTab: (tab: 'envelopes' | 'insights' | 'profile') => void;
  onOpenFeature: (
    feature: 'atlas' | 'calendar' | 'subscriptions' | 'goals' | 'forecast' | 'transactions' | 'notifications' | 'breakdown'
  ) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onOpenQuickAction,
  onSelectEnvelope,
  onSelectTransaction,
  onNavigateTab,
  onOpenFeature,
}) => {
  const { state, commit } = useVault();
  const [heroExpanded, setHeroExpanded] = useState(false);

  const wsId = state.activeWorkspaceId;
  const currency = state.user.currency || 'USD';
  const hide = state.theme.hideBalances;
  const todayISO = toISODate(new Date());
  const currentYM = getYearMonth(todayISO);

  const greeting = useMemo(() => {
    const hr = new Date().getHours();
    if (hr < 12) return 'Good morning';
    if (hr < 18) return 'Good afternoon';
    return 'Good evening';
  }, []);

  const totalCash = computeTotalTrackedBalance(state.accounts, state.transactions, wsId);
  const available = computeAvailableToBudget(state, wsId);
  const groupTotals = computeGroupTotals(state, wsId);
  const spentThisMonth = computeMonthlySpending(state.transactions, currentYM, wsId);
  const safeStats = computeSafeToSpend(state, todayISO, wsId);

  const activeEnvelopes = useMemo(
    () =>
      state.envelopes
        .filter((e) => e.workspaceId === wsId && !e.archived)
        .sort((a, b) => a.order - b.order),
    [state.envelopes, wsId]
  );

  const recentTxs = useMemo(
    () =>
      state.transactions
        .filter((t) => t.workspaceId === wsId)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        .slice(0, 5),
    [state.transactions, wsId]
  );

  const insights = useMemo(() => generateRuleBasedInsights(state, todayISO, wsId), [state, todayISO, wsId]);
  const primaryInsight = insights[0];

  const envMap = useMemo(() => new Map(state.envelopes.map((e) => [e.id, e])), [state.envelopes]);

  const totalMonthlyTargets = activeEnvelopes.reduce((sum, e) => sum + e.targetCents, 0);
  const budgetBase = Math.max(totalMonthlyTargets, groupTotals.totalAllocated, 1);
  const spentPct = Math.min(100, Math.round((spentThisMonth / budgetBase) * 100));
  const remainingBudget = Math.max(0, groupTotals.fixed + groupTotals.variable);

  // Allocation bar proportions
  const positiveSum =
    Math.max(0, groupTotals.fixed) +
    Math.max(0, groupTotals.variable) +
    Math.max(0, groupTotals.savings) +
    Math.max(0, groupTotals.unallocated);
  const barBase = Math.max(1, positiveSum);
  const segFixed = (Math.max(0, groupTotals.fixed) / barBase) * 100;
  const segVariable = (Math.max(0, groupTotals.variable) / barBase) * 100;
  const segSavings = (Math.max(0, groupTotals.savings) / barBase) * 100;
  const segUnallocated = (Math.max(0, groupTotals.unallocated) / barBase) * 100;

  const formattedPayday = state.user.nextPayday
    ? parseISODate(state.user.nextPayday).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
    : 'Not scheduled';

  const daysUntilPayday = state.user.nextPayday ? Math.max(0, daysBetweenISO(todayISO, state.user.nextPayday)) : 0;

  const unreadCount = state.notifications.filter((n) => !n.read).length;

  const togglePrivacy = (e: React.MouseEvent) => {
    e.stopPropagation();
    commit((prev) => ({
      ...prev,
      theme: { ...prev.theme, hideBalances: !prev.theme.hideBalances },
    }));
  };

  const initials = (state.user.firstName || 'V').slice(0, 1).toUpperCase();

  return (
    <div className="space-y-6 pb-8">
      {/* Top Header */}
      <header className="flex items-center justify-between pt-1">
        <div>
          <div className="lg:hidden text-[19px] font-extrabold italic tracking-[0.14em] uppercase leading-none text-[var(--v-text)]">
            VAULT
          </div>
          <h1 className="mt-1 lg:mt-0 text-sm lg:text-[26px] lg:font-semibold lg:tracking-tight text-[var(--v-text-muted)] lg:text-[var(--v-text)]">
            {greeting}, {state.user.firstName || 'there'}
          </h1>
          <p className="hidden lg:block text-xs text-[var(--v-text-muted)] mt-0.5">
            Every dollar. Under control.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onOpenFeature('notifications')}
            aria-label="Open notifications and reminders"
            className="relative min-h-[44px] min-w-[44px] rounded-full bg-[var(--v-surface)] border border-[var(--v-border)] inline-flex items-center justify-center text-[var(--v-text)] active:scale-95 transition-transform cursor-pointer"
          >
            <Bell size={18} />
            {unreadCount > 0 && (
              <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-[var(--v-negative)]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('profile')}
            aria-label="Open profile and settings"
            className="min-h-[44px] min-w-[44px] rounded-full bg-[var(--v-action)] text-[var(--v-action-fg)] font-semibold text-sm inline-flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
          >
            {initials}
          </button>
        </div>
      </header>

      {/* Main Responsive Grid: Single column on mobile, balanced 12-col workspace on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Primary Column (8 cols on desktop) */}
        <div className="lg:col-span-8 space-y-6">
          {/* Hero Balance Card */}
          <motion.div
            whileTap={{ scale: 0.99 }}
            transition={{ duration: 0.14 }}
            onClick={() => {
              setHeroExpanded(true);
              onOpenFeature('breakdown');
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onOpenFeature('breakdown');
              }
            }}
            aria-label="Available to budget card — open balance breakdown"
            data-testid="hero-balance-card"
            className="titanium-card rounded-[22px] p-5 sm:p-6 min-h-[188px] flex flex-col justify-between cursor-pointer select-none overflow-hidden"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold tracking-[0.12em] uppercase opacity-75">
                    Available to budget
                  </span>
                  <button
                    type="button"
                    onClick={togglePrivacy}
                    aria-label={hide ? 'Show balances' : 'Hide balances'}
                    className="p-1.5 -m-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    {hide ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>

                <div
                  data-testid="available-to-budget-value"
                  className="mt-1 text-[34px] sm:text-[40px] font-semibold tracking-tight leading-tight tabular-nums"
                >
                  {formatMoney(available, currency, hide)}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
                  <div>
                    <span className="opacity-70">Total balance</span>
                    <div data-testid="total-balance-value" className="font-semibold tabular-nums text-[13px] mt-0.5">
                      {formatMoney(totalCash, currency, hide)}
                    </div>
                  </div>
                  <div>
                    <span className="opacity-70">Next payday</span>
                    <div className="font-semibold text-[13px] mt-0.5">{formattedPayday}</div>
                  </div>
                </div>
              </div>

              <div className="shrink-0 -mr-1 -mt-1">
                <SilverAsset id="funded" alt="" size={96} tilt />
              </div>
            </div>

            {/* Segmented Allocation Bar */}
            <div className="mt-5">
              <div className="h-2 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden flex gap-[2px]">
                {segFixed > 0 && (
                  <div
                    className="h-full bg-[#191B20] dark:bg-[#F5F6F8] transition-all duration-500"
                    style={{ width: `${segFixed}%` }}
                    title={`Fixed: ${formatMoney(groupTotals.fixed, currency, hide)}`}
                  />
                )}
                {segVariable > 0 && (
                  <div
                    className="h-full bg-[#59606C] dark:bg-[#AEB5BF] transition-all duration-500"
                    style={{ width: `${segVariable}%` }}
                    title={`Flexible: ${formatMoney(groupTotals.variable, currency, hide)}`}
                  />
                )}
                {segSavings > 0 && (
                  <div
                    className="h-full bg-[#187B58] dark:bg-[#34B384] transition-all duration-500"
                    style={{ width: `${segSavings}%` }}
                    title={`Savings: ${formatMoney(groupTotals.savings, currency, hide)}`}
                  />
                )}
                {segUnallocated > 0 && (
                  <div
                    className="h-full bg-white/75 dark:bg-white/25 transition-all duration-500"
                    style={{ width: `${segUnallocated}%` }}
                    title={`Unallocated: ${formatMoney(groupTotals.unallocated, currency, hide)}`}
                  />
                )}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] opacity-75">
                <span>Fixed · Flexible · Savings · Unallocated</span>
                <span className="inline-flex items-center gap-0.5 font-medium">
                  Breakdown <ChevronRight size={12} />
                </span>
              </div>
            </div>
          </motion.div>

          {/* Quick Actions (4 compact circular machined metal buttons) */}
          <div className="grid grid-cols-4 gap-3">
            {[
              { id: 'income' as const, label: 'Add Income', Icon: ArrowDownLeft },
              { id: 'expense' as const, label: 'Expense', Icon: ArrowUpRight },
              { id: 'transfer' as const, label: 'Transfer', Icon: ArrowLeftRight },
              { id: 'allocate' as const, label: 'Allocate', Icon: Layers },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onOpenQuickAction(id)}
                className="flex flex-col items-center gap-2 group cursor-pointer active:scale-[0.97] transition-transform"
              >
                <div className="w-[54px] h-[54px] rounded-full vault-card flex items-center justify-center text-[var(--v-text)] group-hover:border-[var(--v-titanium)] transition-colors">
                  <Icon size={20} strokeWidth={2} />
                </div>
                <span className="text-[12px] font-medium text-[var(--v-text)] whitespace-nowrap">{label}</span>
              </button>
            ))}
          </div>

          {/* Monthly Overview */}
          <section className="vault-card rounded-[20px] p-4 sm:p-5">
            <div className="grid grid-cols-3 gap-2 sm:gap-3 divide-x divide-[var(--v-border)]">
              <div className="pr-2 flex flex-col justify-between">
                <div className="text-[11px] text-[var(--v-text-muted)] whitespace-nowrap truncate">Spent month</div>
                <div className="mt-1.5 text-[15px] sm:text-[16px] font-semibold tabular-nums">
                  {formatMoney(spentThisMonth, currency, hide)}
                </div>
              </div>
              <div className="px-2 sm:px-3 flex flex-col justify-between">
                <div className="text-[11px] text-[var(--v-text-muted)] whitespace-nowrap truncate">Remaining</div>
                <div className="mt-1.5 text-[15px] sm:text-[16px] font-semibold tabular-nums">
                  {formatMoney(remainingBudget, currency, hide)}
                </div>
              </div>
              <div className="pl-2 sm:pl-3 flex flex-col justify-between">
                <div className="text-[11px] text-[var(--v-text-muted)] whitespace-nowrap truncate">Next payday</div>
                <div className="mt-1.5 text-[15px] sm:text-[16px] font-semibold tabular-nums">
                  {daysUntilPayday} {daysUntilPayday === 1 ? 'day' : 'days'}
                </div>
              </div>
            </div>
            <div className="mt-4">
              <div className="h-1.5 w-full rounded-full bg-[var(--v-surface-2)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--v-graphite)] transition-all duration-500"
                  style={{ width: `${spentPct}%` }}
                />
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--v-text-muted)]">
                <span>Safe to spend: {formatMoney(safeStats.safeToSpendCents, currency, hide)}</span>
                <span className="tabular-nums">{spentPct}% of monthly plan</span>
              </div>
            </div>
          </section>

          {/* My Envelopes */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[17px] font-semibold tracking-tight">My Envelopes</h2>
              <button
                type="button"
                onClick={() => onNavigateTab('envelopes')}
                className="text-xs font-medium text-[var(--v-text-muted)] hover:text-[var(--v-text)] inline-flex items-center gap-0.5 min-h-[36px] px-1 cursor-pointer"
              >
                See all <ChevronRight size={14} />
              </button>
            </div>

            {activeEnvelopes.length === 0 ? (
              <div className="vault-card rounded-[20px] p-6 text-center flex flex-col items-center">
                <SilverAsset id="empty" size={76} />
                <p className="mt-3 text-sm font-medium">No envelopes created yet</p>
                <p className="mt-1 text-xs text-[var(--v-text-muted)] max-w-xs">
                  Create digital envelopes for housing, groceries, and savings goals to assign your cash.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateTab('envelopes')}
                  className="mt-4 px-4 min-h-[42px] rounded-xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold cursor-pointer"
                >
                  Create First Envelope
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {activeEnvelopes.slice(0, 6).map((env) => {
                  const balance = computeEnvelopeBalance(env, state.transactions, state.allocations, state.transfers);
                  const pct =
                    env.targetCents > 0
                      ? Math.max(0, Math.min(100, Math.round((Math.max(0, balance) / env.targetCents) * 100)))
                      : balance > 0
                      ? 100
                      : 0;
                  const overspent = balance < 0;

                  return (
                    <motion.button
                      key={env.id}
                      type="button"
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.98 }}
                      transition={{ duration: 0.16 }}
                      onClick={() => onSelectEnvelope(env)}
                      className={`vault-card rounded-[20px] text-left flex flex-col justify-between cursor-pointer ${
                        state.theme.cardDensity === 'compact' ? 'p-3.5' : 'p-4'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <SilverAsset id={env.icon} customUrl={env.customIconUrl} size={46} />
                        {env.dueDayOfMonth ? (
                          <span className="text-[11px] text-[var(--v-text-muted)] tabular-nums">
                            Due {env.dueDayOfMonth}
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-3">
                        <div className="text-xs font-medium text-[var(--v-text-muted)] truncate">{env.name}</div>
                        <div
                          className={`mt-0.5 text-[16px] font-semibold tabular-nums ${
                            overspent ? 'text-[var(--v-negative)]' : 'text-[var(--v-text)]'
                          }`}
                        >
                          {formatMoney(balance, currency, hide)}
                        </div>
                        <div className="text-[11px] text-[var(--v-text-muted)]">
                          {overspent ? 'overspent' : 'remaining'}
                        </div>
                      </div>

                      <div className="mt-3 h-1 w-full rounded-full bg-[var(--v-surface-2)] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            overspent
                              ? 'bg-[var(--v-negative)]'
                              : env.group === 'savings'
                              ? 'bg-[var(--v-positive)]'
                              : 'bg-[var(--v-graphite)]'
                          }`}
                          style={{ width: `${overspent ? 100 : pct}%` }}
                        />
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Secondary Column (4 cols on desktop) */}
        <div className="lg:col-span-4 space-y-6">
          {/* AI Insight Card (ATLAS) — hidden when insufficient data */}
          {primaryInsight && (
            <button
              type="button"
              onClick={() => onOpenFeature('atlas')}
              className="w-full text-left vault-card rounded-[20px] p-4 flex items-start gap-3.5 hover:border-[var(--v-titanium)] active:scale-[0.99] transition-all cursor-pointer"
            >
              <SilverAsset id="assistant" size={50} tilt />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--v-text-muted)]">
                    ATLAS Insight
                  </span>
                  <ChevronRight size={14} className="text-[var(--v-text-muted)] shrink-0" />
                </div>
                <p className="mt-1 text-sm font-medium text-[var(--v-text)] leading-snug">
                  {primaryInsight.body}
                </p>
              </div>
            </button>
          )}

          {/* Planning Tools Quick Grid */}
          <section className="vault-card rounded-[20px] p-4 space-y-2">
            <div className="text-xs font-semibold text-[var(--v-text-muted)] px-1 pb-1">Financial Instruments</div>
            {[
              { id: 'atlas' as const, title: 'ATLAS Assistant', sub: 'Ask affordability & budget questions', asset: 'assistant' as const, Icon: ChevronRight },
              { id: 'forecast' as const, title: 'Cash Flow Forecast', sub: '7–90 day projection & What-If mode', asset: 'forecast' as const, Icon: TrendingUp },
              { id: 'goals' as const, title: 'Savings Goals', sub: `${state.savingsGoals.filter((g) => g.workspaceId === wsId).length} active targets`, asset: 'goal' as const, Icon: Target },
              { id: 'subscriptions' as const, title: 'Subscriptions', sub: `${state.subscriptions.filter((s) => s.workspaceId === wsId && s.status === 'active').length} active recurring`, asset: 'subscriptions' as const, Icon: Repeat },
              { id: 'calendar' as const, title: 'Bill Calendar', sub: 'Paydays, bills & reminders', asset: 'payday' as const, Icon: Calendar },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenFeature(item.id)}
                className="w-full min-h-[54px] px-2.5 py-2 rounded-2xl hover:bg-[var(--v-surface-2)] flex items-center gap-3 text-left transition-colors cursor-pointer"
              >
                <SilverAsset id={item.asset} size={38} shadow={false} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{item.title}</div>
                  <div className="text-xs text-[var(--v-text-muted)] truncate">{item.sub}</div>
                </div>
                <ChevronRight size={15} className="text-[var(--v-text-muted)] shrink-0" />
              </button>
            ))}
          </section>

          {/* Recent Activity */}
          <section className="vault-card rounded-[20px] p-4 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[17px] font-semibold tracking-tight">Recent Activity</h2>
              <button
                type="button"
                onClick={() => onOpenFeature('transactions')}
                className="text-xs font-medium text-[var(--v-text-muted)] hover:text-[var(--v-text)] inline-flex items-center gap-0.5 cursor-pointer"
              >
                History <ChevronRight size={14} />
              </button>
            </div>

            {recentTxs.length === 0 ? (
              <div className="py-6 text-center">
                <p className="text-sm font-medium text-[var(--v-text)]">No transactions yet</p>
                <p className="mt-1 text-xs text-[var(--v-text-muted)]">
                  Tap Add Income or Expense to record your first entry.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--v-border)]">
                {recentTxs.map((tx) => {
                  const env = tx.envelopeId ? envMap.get(tx.envelopeId) : undefined;
                  const iconId =
                    tx.type === 'income'
                      ? 'coins'
                      : tx.type === 'envelope_transfer' || tx.type === 'account_transfer'
                      ? 'funded'
                      : env?.icon || 'shopping';
                  const isPositive = tx.type === 'income' || tx.type === 'refund';
                  const isTransfer = tx.type === 'envelope_transfer' || tx.type === 'account_transfer';

                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => onSelectTransaction(tx)}
                      className="w-full py-3 first:pt-1 last:pb-1 flex items-center gap-3 text-left hover:opacity-80 transition-opacity cursor-pointer"
                    >
                      <SilverAsset id={iconId} size={38} shadow={false} />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium truncate">{tx.merchant}</div>
                        <div className="text-xs text-[var(--v-text-muted)] truncate">
                          {tx.date}
                          {env ? ` · ${env.name}` : isTransfer ? ' · Transfer' : ''}
                        </div>
                      </div>
                      <div
                        className={`text-sm font-semibold tabular-nums shrink-0 ${
                          isPositive
                            ? 'text-[var(--v-positive)]'
                            : isTransfer
                            ? 'text-[var(--v-text-muted)]'
                            : 'text-[var(--v-text)]'
                        }`}
                      >
                        {isTransfer
                          ? formatMoney(tx.amountCents, currency, hide)
                          : formatMoney(isPositive ? tx.amountCents : -tx.amountCents, currency, hide, {
                              signed: isPositive,
                            })}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Silent ref to avoid unused warning */}
      {heroExpanded ? null : null}
    </div>
  );
};

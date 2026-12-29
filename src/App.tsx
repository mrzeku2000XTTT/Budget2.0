import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  BarChart3,
  Calendar,
  Home,
  Layers,
  MessageSquare,
  Plus,
  Repeat,
  RotateCcw,
  Target,
  User,
  X,
} from 'lucide-react';
import { VaultProvider, useVault } from './context/VaultContext';
import type { Envelope, Transaction } from './types/vault';
import { OnboardingFlow } from './components/OnboardingFlow';
import { HomeScreen } from './components/HomeScreen';
import { EnvelopesScreen } from './components/EnvelopesScreen';
import { InsightsScreen } from './components/InsightsScreen';
import { ProfileSettingsScreen } from './components/ProfileSettingsScreen';
import { AddTransactionSheet, type SheetMode } from './components/AddTransactionSheet';
import { PaydayAllocationModal } from './components/PaydayAllocationModal';
import { SavingsGoalsScreen } from './components/SavingsGoalsScreen';
import { SubscriptionsScreen } from './components/SubscriptionsScreen';
import { BillCalendarScreen } from './components/BillCalendarScreen';
import { AtlasAssistantScreen } from './components/AtlasAssistantScreen';
import { TransactionsHistoryScreen } from './components/TransactionsHistoryScreen';
import { BottomSheet } from './components/BottomSheet';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { SilverAsset } from './components/SilverAsset';
import {
  computeAccountBalance,
  computeGroupTotals,
  formatMoney,
  toISODate,
} from './engine/ledger';

type MainTab = 'home' | 'envelopes' | 'insights' | 'profile';
type SubScreen = null | 'atlas' | 'calendar' | 'subscriptions' | 'goals' | 'transactions';

const VaultAppShell: React.FC = () => {
  const { state, ready, toast, dismissToast, undo, canUndo } = useVault();

  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [subScreen, setSubScreen] = useState<SubScreen>(null);
  const [insightsInitial, setInsightsInitial] = useState<'analytics' | 'forecast'>('analytics');
  const [selectedEnvelopeId, setSelectedEnvelopeId] = useState<string | null>(null);
  const [txFilterEnvelopeId, setTxFilterEnvelopeId] = useState<string | undefined>(undefined);

  // Sheets & Modals
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetMode, setSheetMode] = useState<SheetMode>('menu');
  const [sheetEnvelopeId, setSheetEnvelopeId] = useState<string | undefined>(undefined);
  const [editingEnvelope, setEditingEnvelope] = useState<Envelope | null>(null);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);

  const [paydayOpen, setPaydayOpen] = useState(false);
  const [paydayReceivedCents, setPaydayReceivedCents] = useState<number | undefined>(undefined);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  if (!ready) {
    return (
      <div className="min-h-dvh bg-[var(--v-bg)] flex flex-col items-center justify-center gap-4">
        <SilverAsset id="funded" size={88} />
        <div className="text-sm font-bold italic tracking-[0.2em] uppercase text-[var(--v-text-muted)]">
          VAULT
        </div>
      </div>
    );
  }

  if (!state.user.onboardingComplete) {
    return <OnboardingFlow />;
  }

  const wsId = state.activeWorkspaceId;
  const currency = state.user.currency || 'USD';
  const hide = state.theme.hideBalances;
  const groupTotals = computeGroupTotals(state, wsId);
  const wsAccounts = state.accounts.filter((a) => a.workspaceId === wsId && !a.archived);
  const activeWorkspace = state.workspaces.find((w) => w.id === wsId);
  const todayISO = toISODate(new Date());

  const openSheet = (mode: SheetMode, opts?: { envelopeId?: string; editing?: Envelope; tx?: Transaction }) => {
    setSheetMode(mode);
    setSheetEnvelopeId(opts?.envelopeId);
    setEditingEnvelope(opts?.editing || null);
    setSelectedTx(opts?.tx || null);
    setSheetOpen(true);
  };

  const navigateTab = (tab: MainTab) => {
    setSubScreen(null);
    setSelectedEnvelopeId(null);
    setActiveTab(tab);
  };

  const openFeature = (
    feature: 'atlas' | 'calendar' | 'subscriptions' | 'goals' | 'forecast' | 'transactions' | 'notifications' | 'breakdown'
  ) => {
    if (feature === 'breakdown') {
      setBreakdownOpen(true);
      return;
    }
    if (feature === 'notifications') {
      setNotificationsOpen(true);
      return;
    }
    if (feature === 'forecast') {
      setSubScreen(null);
      setInsightsInitial('forecast');
      setActiveTab('insights');
      return;
    }
    setTxFilterEnvelopeId(undefined);
    setSubScreen(feature);
  };

  // Upcoming reminders for Notification Center
  const upcomingReminders = [
    ...state.recurringPayments
      .filter((b) => b.workspaceId === wsId && b.active)
      .map((b) => ({
        id: b.id,
        title: `${b.name} bill due`,
        detail: `${formatMoney(b.amountCents, currency, hide)} due on ${b.nextDueDate}`,
        date: b.nextDueDate,
      })),
    ...state.subscriptions
      .filter((s) => s.workspaceId === wsId && s.status === 'active')
      .map((s) => ({
        id: s.id,
        title: `${s.name} renewal`,
        detail: `${formatMoney(s.amountCents, currency, hide)} renews ${s.nextRenewalDate}`,
        date: s.nextRenewalDate,
      })),
  ]
    .filter((item) => item.date >= todayISO)
    .sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="min-h-dvh bg-[var(--v-bg)] text-[var(--v-text)] flex">
      <OfflineIndicator />

      {/* Desktop Left Sidebar (>= lg) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-[var(--v-surface)] border-r border-[var(--v-border)] px-4 py-6 justify-between z-30">
        <div className="space-y-6">
          <div className="px-2">
            <div className="text-[22px] font-extrabold italic tracking-[0.16em] uppercase leading-none">
              VAULT
            </div>
            <div className="mt-1.5 text-xs text-[var(--v-text-muted)]">
              {activeWorkspace?.name || 'Personal Vault'}
            </div>
          </div>

          <button
            type="button"
            onClick={() => openSheet('menu')}
            className="w-full min-h-[48px] rounded-2xl machined-silver-btn font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.97] transition-transform cursor-pointer"
          >
            <Plus size={18} strokeWidth={2.4} />
            Quick Action
          </button>

          <nav aria-label="Primary navigation" className="space-y-1">
            {[
              { id: 'home' as const, label: 'Home', Icon: Home },
              { id: 'envelopes' as const, label: 'Envelopes', Icon: Layers },
              { id: 'insights' as const, label: 'Insights & Forecast', Icon: BarChart3 },
              { id: 'profile' as const, label: 'Profile & Settings', Icon: User },
            ].map(({ id, label, Icon }) => {
              const active = !subScreen && activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (id === 'insights') setInsightsInitial('analytics');
                    navigateTab(id);
                  }}
                  className={`w-full min-h-[44px] px-3.5 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--v-surface-2)] text-[var(--v-text)] font-semibold'
                      : 'text-[var(--v-text-muted)] hover:text-[var(--v-text)] hover:bg-[var(--v-surface-2)]/60'
                  }`}
                >
                  <Icon size={18} />
                  {label}
                </button>
              );
            })}
          </nav>

          <div className="pt-4 border-t border-[var(--v-border)] space-y-1">
            <div className="px-3 text-[11px] font-semibold text-[var(--v-text-muted)] uppercase tracking-wider mb-1">
              Instruments
            </div>
            {[
              { id: 'atlas' as const, label: 'ATLAS Assistant', Icon: MessageSquare },
              { id: 'goals' as const, label: 'Savings Goals', Icon: Target },
              { id: 'subscriptions' as const, label: 'Subscriptions', Icon: Repeat },
              { id: 'calendar' as const, label: 'Bill Calendar', Icon: Calendar },
            ].map(({ id, label, Icon }) => {
              const active = subScreen === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => openFeature(id)}
                  className={`w-full min-h-[42px] px-3.5 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--v-surface-2)] text-[var(--v-text)] font-semibold'
                      : 'text-[var(--v-text-muted)] hover:text-[var(--v-text)] hover:bg-[var(--v-surface-2)]/60'
                  }`}
                >
                  <Icon size={17} />
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-3">
          <PWAInstallButton />
          <div className="px-2 text-[11px] text-[var(--v-text-muted)]">
            Every dollar. Under control.
          </div>
        </div>
      </aside>

      {/* Main Content Container */}
      <main className="flex-1 lg:pl-64 min-w-0">
        <div className="max-w-6xl mx-auto px-5 pt-4 pb-28 lg:py-8 lg:px-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${subScreen || activeTab}-${selectedEnvelopeId || ''}`}
              initial={{ opacity: 0, x: 6 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              {subScreen === 'atlas' ? (
                <AtlasAssistantScreen
                  onBack={() => setSubScreen(null)}
                  onAction={(act) => {
                    if (act === 'open_allocate') {
                      setPaydayReceivedCents(undefined);
                      setPaydayOpen(true);
                    } else if (act === 'open_transfer') {
                      openSheet('transfer');
                    } else if (act === 'open_forecast') {
                      openFeature('forecast');
                    } else if (act === 'open_subscriptions') {
                      setSubScreen('subscriptions');
                    } else if (act === 'open_goals') {
                      setSubScreen('goals');
                    }
                  }}
                />
              ) : subScreen === 'goals' ? (
                <SavingsGoalsScreen onBack={() => setSubScreen(null)} />
              ) : subScreen === 'subscriptions' ? (
                <SubscriptionsScreen onBack={() => setSubScreen(null)} />
              ) : subScreen === 'calendar' ? (
                <BillCalendarScreen onBack={() => setSubScreen(null)} />
              ) : subScreen === 'transactions' ? (
                <TransactionsHistoryScreen
                  initialEnvelopeId={txFilterEnvelopeId}
                  onBack={() => setSubScreen(null)}
                  onSelectTransaction={(tx) => openSheet('tx_detail', { tx })}
                />
              ) : activeTab === 'home' ? (
                <HomeScreen
                  onOpenQuickAction={(act) => {
                    if (act === 'allocate') {
                      setPaydayReceivedCents(undefined);
                      setPaydayOpen(true);
                    } else {
                      openSheet(act);
                    }
                  }}
                  onSelectEnvelope={(env) => {
                    setSelectedEnvelopeId(env.id);
                    setActiveTab('envelopes');
                  }}
                  onSelectTransaction={(tx) => openSheet('tx_detail', { tx })}
                  onNavigateTab={(t) => navigateTab(t)}
                  onOpenFeature={openFeature}
                />
              ) : activeTab === 'envelopes' ? (
                <EnvelopesScreen
                  selectedEnvelopeId={selectedEnvelopeId}
                  onSelectEnvelope={(env) => setSelectedEnvelopeId(env?.id || null)}
                  onOpenNewEnvelope={() => openSheet('envelope_form')}
                  onOpenAllocate={() => {
                    setPaydayReceivedCents(undefined);
                    setPaydayOpen(true);
                  }}
                  onOpenExpenseForEnvelope={(envId) => openSheet('expense', { envelopeId: envId })}
                  onOpenTransferFromEnvelope={(envId) => openSheet('transfer', { envelopeId: envId })}
                  onEditEnvelope={(env) => openSheet('envelope_form', { editing: env })}
                  onSelectTransaction={(tx) => openSheet('tx_detail', { tx })}
                />
              ) : activeTab === 'insights' ? (
                <InsightsScreen
                  key={insightsInitial}
                  initialSection={insightsInitial}
                  onOpenTransactionsForEnvelope={(envId) => {
                    setTxFilterEnvelopeId(envId);
                    setSubScreen('transactions');
                  }}
                  onOpenSubscriptions={() => setSubScreen('subscriptions')}
                />
              ) : (
                <ProfileSettingsScreen />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* Mobile Floating Bottom Navigation Dock (< lg) */}
      <nav
        aria-label="Bottom navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 px-4 pb-safe pointer-events-none"
      >
        <div className="max-w-md mx-auto mb-2 h-[66px] rounded-[24px] bg-[var(--v-surface)]/92 backdrop-blur-md border border-[var(--v-border)] shadow-xl grid grid-cols-5 items-center px-1.5 pointer-events-auto">
          {(
            [
              { id: 'home' as const, label: 'Home', Icon: Home },
              { id: 'envelopes' as const, label: 'Envelopes', Icon: Layers },
            ]
          ).map(({ id, label, Icon }) => {
            const active = !subScreen && activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigateTab(id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  active ? 'text-[var(--v-text)]' : 'text-[var(--v-text-muted)]'
                }`}
              >
                <Icon size={20} strokeWidth={active ? 2.3 : 1.8} />
                <span className="text-[10px] font-medium">{label}</span>
              </button>
            );
          })}

          {/* Central Machined Silver Elevated + Button */}
          <div className="flex items-center justify-center -mt-5">
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={{ duration: 0.14 }}
              onClick={() => openSheet('menu')}
              aria-label="Add transaction or action"
              className="w-[56px] h-[56px] rounded-full machined-silver-btn flex items-center justify-center cursor-pointer"
            >
              <Plus size={24} strokeWidth={2.5} />
            </motion.button>
          </div>

          {(
            [
              { id: 'insights' as const, label: 'Insights', Icon: BarChart3 },
              { id: 'profile' as const, label: 'Profile', Icon: User },
            ]
          ).map(({ id, label, Icon }) => {
            const active = !subScreen && activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (id === 'insights') setInsightsInitial('analytics');
                  navigateTab(id);
                }}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  active ? 'text-[var(--v-text)]' : 'text-[var(--v-text-muted)]'
                }`}
              >
                <Icon size={20} strokeWidth={active ? 2.3 : 1.8} />
                <span className="text-[10px] font-medium">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals & Bottom Sheets */}
      <AddTransactionSheet
        open={sheetOpen}
        mode={sheetMode}
        initialEnvelopeId={sheetEnvelopeId}
        editingEnvelope={editingEnvelope}
        selectedTransaction={selectedTx}
        onClose={() => setSheetOpen(false)}
        onChangeMode={(m) => setSheetMode(m)}
        onOpenPaydayAllocate={(cents) => {
          setPaydayReceivedCents(cents);
          setPaydayOpen(true);
        }}
        onOpenFeature={(feat) => setSubScreen(feat)}
      />

      <PaydayAllocationModal
        open={paydayOpen}
        receivedCents={paydayReceivedCents}
        onClose={() => setPaydayOpen(false)}
      />

      {/* Balance Breakdown Sheet */}
      <BottomSheet
        open={breakdownOpen}
        onClose={() => setBreakdownOpen(false)}
        title="Balance Breakdown"
        subtitle="Calculated directly from your ledger"
      >
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <div className="p-4 rounded-2xl bg-[var(--v-surface-2)]">
              <div className="text-xs text-[var(--v-text-muted)]">Total tracked cash</div>
              <div className="mt-1 text-xl font-semibold tabular-nums">
                {formatMoney(groupTotals.totalCash, currency, hide)}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-[var(--v-surface-2)]">
              <div className="text-xs text-[var(--v-text-muted)]">Available to budget</div>
              <div className="mt-1 text-xl font-semibold tabular-nums">
                {formatMoney(groupTotals.unallocated, currency, hide)}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-[var(--v-text-muted)]">By Envelope Group</div>
            {[
              { label: 'Fixed Expenses', val: groupTotals.fixed },
              { label: 'Flexible Spending', val: groupTotals.variable },
              { label: 'Savings', val: groupTotals.savings },
              { label: 'Unallocated', val: groupTotals.unallocated },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between text-sm py-1.5 border-b border-[var(--v-border)] last:border-0">
                <span>{row.label}</span>
                <span className="font-semibold tabular-nums">{formatMoney(row.val, currency, hide)}</span>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-[var(--v-text-muted)]">Accounts</div>
            {wsAccounts.map((acc) => (
              <div key={acc.id} className="flex items-center justify-between text-sm py-1.5">
                <span>{acc.name}</span>
                <span className="font-semibold tabular-nums">
                  {formatMoney(computeAccountBalance(acc, state.transactions), currency, hide)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </BottomSheet>

      {/* Notification & Reminder Center */}
      <BottomSheet
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        title="Reminders & Alerts"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <SilverAsset id="reminder" size={44} />
            <p className="text-xs text-[var(--v-text-muted)]">
              Upcoming bills, renewals, and scheduled obligations appear here automatically.
            </p>
          </div>
          {upcomingReminders.length === 0 ? (
            <p className="text-sm text-[var(--v-text-muted)] text-center py-6">
              You&apos;re all caught up. Add bills or subscriptions to see reminders here.
            </p>
          ) : (
            <div className="divide-y divide-[var(--v-border)]">
              {upcomingReminders.map((rem) => (
                <div key={rem.id} className="py-3">
                  <div className="text-sm font-medium">{rem.title}</div>
                  <div className="text-xs text-[var(--v-text-muted)] mt-0.5 tabular-nums">{rem.detail}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </BottomSheet>

      {/* Undoable Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            role="status"
            className="fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-md w-[calc(100%-2rem)] px-4 py-3 rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] shadow-2xl flex items-center justify-between gap-3"
          >
            <span className="text-xs font-medium">{toast.message}</span>
            <div className="flex items-center gap-2 shrink-0">
              {toast.canUndo && canUndo && (
                <button
                  type="button"
                  onClick={undo}
                  className="px-2.5 py-1 rounded-lg bg-white/15 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw size={12} /> Undo
                </button>
              )}
              <button
                type="button"
                onClick={dismissToast}
                aria-label="Dismiss notification"
                className="opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default function App() {
  return (
    <VaultProvider>
      <VaultAppShell />
    </VaultProvider>
  );
}

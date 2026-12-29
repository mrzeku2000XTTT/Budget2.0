export type AssetId =
  | 'housing'
  | 'groceries'
  | 'coffee'
  | 'fuel'
  | 'shopping'
  | 'utilities'
  | 'phone'
  | 'car'
  | 'savings'
  | 'travel'
  | 'emergency'
  | 'coins'
  | 'sealed'
  | 'funded'
  | 'empty'
  | 'complete'
  | 'assistant'
  | 'household'
  | 'subscriptions'
  | 'forecast'
  | 'payday'
  | 'reminder'
  | 'goal'
  | 'theme';

export type EnvelopeGroupType = 'fixed' | 'variable' | 'savings';

export type PayFrequency = 'weekly' | 'biweekly' | 'semimonthly' | 'monthly' | 'irregular';

export type BillingFrequency = 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'annual';

export type ThemeId = 'titanium-silver' | 'midnight-graphite' | 'platinum-white' | 'carbon-black';

export type AppearanceMode = 'light' | 'dark' | 'system';

export type WorkspaceRole = 'owner' | 'editor' | 'viewer';

export type TransactionType =
  | 'income'
  | 'expense'
  | 'refund'
  | 'envelope_transfer'
  | 'account_transfer'
  | 'allocation'
  | 'allocation_release'
  | 'adjustment';

export interface User {
  id: string;
  firstName: string;
  email?: string;
  currency: string;
  region: string;
  timezone: string;
  payFrequency: PayFrequency;
  nextPayday: string; // YYYY-MM-DD
  typicalPaycheckCents: number;
  priorities: string[];
  onboardingComplete: boolean;
  createdAt: string;
}

export interface WorkspaceMember {
  id: string;
  name: string;
  email?: string;
  role: WorkspaceRole;
  splitPercent: number;
  joinedAt: string;
}

export interface Workspace {
  id: string;
  name: string;
  type: 'personal' | 'household';
  householdKind?: 'couples' | 'family' | 'roommates';
  members: WorkspaceMember[];
  createdAt: string;
}

export interface Account {
  id: string;
  workspaceId: string;
  name: string;
  type: 'checking' | 'savings' | 'cash' | 'credit';
  openingBalanceCents: number;
  institution?: string;
  archived?: boolean;
  createdAt: string;
}

export interface EnvelopeGroup {
  id: EnvelopeGroupType;
  label: string;
  collapsed: boolean;
  order: number;
}

export interface Envelope {
  id: string;
  workspaceId: string;
  name: string;
  icon: AssetId;
  customIconUrl?: string;
  group: EnvelopeGroupType;
  openingAllocationCents: number;
  targetCents: number;
  minimumBalanceCents: number;
  fundingFrequency: BillingFrequency;
  dueDayOfMonth?: number;
  recurringAmountCents?: number;
  rollover: boolean;
  spendingLimitCents?: number;
  notes: string;
  archived: boolean;
  order: number;
  autoAllocatePercent?: number;
  reminderDaysBefore?: number;
  createdAt: string;
}

export interface Transaction {
  id: string;
  workspaceId: string;
  type: TransactionType;
  amountCents: number; // Always positive integer minor units
  date: string; // YYYY-MM-DD
  merchant: string;
  note?: string;
  accountId?: string;
  toAccountId?: string;
  envelopeId?: string;
  toEnvelopeId?: string;
  memberId?: string; // For shared household attribution
  receiptDataUrl?: string;
  recurringId?: string;
  subscriptionId?: string;
  billPeriodKey?: string; // Prevents duplicate bill-paid expenses (e.g. billId:2026-12)
  reversedTransactionId?: string;
  parentTransactionId?: string; // For refunds / partial refunds
  createdAt: string;
  updatedAt: string;
}

export interface Allocation {
  id: string;
  workspaceId: string;
  envelopeId: string;
  amountCents: number; // Positive = fund, Negative = release back to available
  date: string;
  note?: string;
  sourceTransactionId?: string;
  createdAt: string;
}

export interface Transfer {
  id: string;
  workspaceId: string;
  kind: 'envelope' | 'account';
  fromId: string;
  toId: string;
  amountCents: number;
  date: string;
  note?: string;
  createdAt: string;
}

export interface IncomeSource {
  id: string;
  workspaceId: string;
  name: string;
  expectedAmountCents: number;
  frequency: PayFrequency;
  nextPayday: string;
  accountId: string;
  active: boolean;
}

export interface RecurringPayment {
  id: string;
  workspaceId: string;
  name: string;
  amountCents: number;
  frequency: BillingFrequency;
  nextDueDate: string; // YYYY-MM-DD
  envelopeId?: string;
  accountId?: string;
  reminderDaysBefore: number;
  active: boolean;
  lastPaidPeriodKey?: string;
  splitMode?: 'equal' | 'custom';
  createdAt: string;
}

export interface Subscription {
  id: string;
  workspaceId: string;
  name: string;
  amountCents: number;
  frequency: BillingFrequency;
  billingDay: number;
  nextRenewalDate: string;
  envelopeId?: string;
  accountId?: string;
  status: 'active' | 'paused' | 'cancelled';
  reminderDaysBefore: number;
  notes?: string;
  createdAt: string;
}

export interface SavingsGoal {
  id: string;
  workspaceId: string;
  name: string;
  icon: AssetId;
  envelopeId?: string;
  targetCents: number;
  currentCents: number;
  targetDate: string; // YYYY-MM-DD
  contributionFrequency: PayFrequency;
  notes?: string;
  completedAt?: string;
  createdAt: string;
}

export interface FinancialReminder {
  id: string;
  workspaceId: string;
  title: string;
  dueDate: string;
  amountCents?: number;
  daysBefore: number;
  relatedId?: string;
  relatedType?: 'bill' | 'subscription' | 'payday' | 'goal' | 'review';
  dismissed: boolean;
  createdAt: string;
}

export interface BudgetPeriod {
  yearMonth: string; // YYYY-MM
  rolledOverAt?: string;
}

export interface FinancialInsight {
  id: string;
  title: string;
  body: string;
  severity: 'neutral' | 'positive' | 'warning' | 'negative';
  metricLabel?: string;
  envelopeId?: string;
}

export interface ForecastPoint {
  date: string;
  label: string;
  projectedBalanceCents: number;
  baselineBalanceCents: number;
  events: Array<{
    title: string;
    amountCents: number; // signed
    estimated: boolean;
  }>;
}

export interface Forecast {
  days: number;
  points: ForecastPoint[];
  lowestBalanceCents: number;
  lowestBalanceDate: string;
  shortfallDates: string[];
  endingBalanceCents: number;
}

export interface WhatIfScenario {
  id: string;
  label: string;
  kind: 'one_time_expense' | 'monthly_expense' | 'income_change_percent' | 'monthly_savings';
  amountCents?: number;
  percentChange?: number;
  startDate?: string;
  enabled: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  date: string;
  read: boolean;
  kind: 'bill' | 'subscription' | 'goal' | 'alert' | 'system';
}

export interface ThemePreference {
  themeId: ThemeId;
  appearance: AppearanceMode;
  cardDensity: 'comfortable' | 'compact';
  envelopeLayout: 'grid' | 'list';
  hideBalances: boolean;
  accentColor: string;
  reducedMotion: boolean;
  hapticsEnabled: boolean;
  aiDataConsent: boolean;
  dashboardSections: Array<'overview' | 'envelopes' | 'activity' | 'insight'>;
}

export interface AuditEvent {
  id: string;
  workspaceId: string;
  action: string;
  summary: string;
  timestamp: string;
}

export interface DisciplineChallenge {
  id: string;
  workspaceId: string;
  title: string;
  kind: 'save_amount' | 'no_spend_days' | 'reduce_category' | 'emergency_months';
  targetValue: number;
  currentValue: number;
  envelopeId?: string;
  completed: boolean;
  createdAt: string;
}

export interface CheckInRecord {
  id: string;
  workspaceId: string;
  date: string;
  noSpendDay: boolean;
  note?: string;
}

export interface SmartAllocationSuggestion {
  envelopeId: string;
  envelopeName: string;
  suggestedCents: number;
  reason: string;
  priority: number;
}

export interface VaultState {
  schemaVersion: number;
  activeWorkspaceId: string;
  user: User;
  workspaces: Workspace[];
  accounts: Account[];
  envelopeGroups: EnvelopeGroup[];
  envelopes: Envelope[];
  transactions: Transaction[];
  allocations: Allocation[];
  transfers: Transfer[];
  incomeSources: IncomeSource[];
  recurringPayments: RecurringPayment[];
  subscriptions: Subscription[];
  savingsGoals: SavingsGoal[];
  reminders: FinancialReminder[];
  budgetPeriods: BudgetPeriod[];
  notifications: NotificationItem[];
  theme: ThemePreference;
  auditLog: AuditEvent[];
  challenges: DisciplineChallenge[];
  checkIns: CheckInRecord[];
}

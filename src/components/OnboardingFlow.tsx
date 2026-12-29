import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, Plus, Trash2 } from 'lucide-react';
import type { AppearanceMode, AssetId, EnvelopeGroupType, PayFrequency } from '../types/vault';
import { useVault } from '../context/VaultContext';
import { SilverAsset } from './SilverAsset';
import { makeId } from '../engine/actions';
import { advanceDateByFrequency, parseCurrencyToCents, toISODate } from '../engine/ledger';

interface AccountDraft {
  id: string;
  name: string;
  type: 'checking' | 'savings' | 'cash';
  balanceInput: string;
}

interface EnvelopeDraft {
  id: string;
  name: string;
  icon: AssetId;
  group: EnvelopeGroupType;
  targetInput: string;
  selected: boolean;
}

const CURRENCIES = [
  { code: 'USD', label: 'USD ($)' },
  { code: 'EUR', label: 'EUR (€)' },
  { code: 'GBP', label: 'GBP (£)' },
  { code: 'CAD', label: 'CAD ($)' },
  { code: 'AUD', label: 'AUD ($)' },
];

const PAY_FREQUENCIES: Array<{ id: PayFrequency; label: string; desc: string }> = [
  { id: 'weekly', label: 'Weekly', desc: 'Paid once every 7 days' },
  { id: 'biweekly', label: 'Every two weeks', desc: '26 paychecks per year' },
  { id: 'semimonthly', label: 'Twice monthly', desc: '1st and 15th of each month' },
  { id: 'monthly', label: 'Monthly', desc: 'Once per calendar month' },
  { id: 'irregular', label: 'Irregular income', desc: 'Freelance, commission, or variable' },
];

const PRIORITIES = [
  { id: 'bills', label: 'Pay bills on time' },
  { id: 'spending', label: 'Control spending' },
  { id: 'savings', label: 'Build savings' },
  { id: 'debt', label: 'Reduce debt' },
  { id: 'goal', label: 'Reach a financial goal' },
  { id: 'household', label: 'Manage household finances' },
];

const DEFAULT_ENVELOPE_TEMPLATES: EnvelopeDraft[] = [
  { id: 'tpl_housing', name: 'Housing', icon: 'housing', group: 'fixed', targetInput: '1200', selected: true },
  { id: 'tpl_utilities', name: 'Utilities', icon: 'utilities', group: 'fixed', targetInput: '180', selected: true },
  { id: 'tpl_phone', name: 'Phone & Internet', icon: 'phone', group: 'fixed', targetInput: '90', selected: true },
  { id: 'tpl_groceries', name: 'Groceries', icon: 'groceries', group: 'variable', targetInput: '400', selected: true },
  { id: 'tpl_fuel', name: 'Gas & Fuel', icon: 'fuel', group: 'variable', targetInput: '150', selected: true },
  { id: 'tpl_dining', name: 'Dining & Coffee', icon: 'coffee', group: 'variable', targetInput: '150', selected: true },
  { id: 'tpl_shopping', name: 'Shopping', icon: 'shopping', group: 'variable', targetInput: '150', selected: false },
  { id: 'tpl_emergency', name: 'Emergency Fund', icon: 'emergency', group: 'savings', targetInput: '1000', selected: true },
  { id: 'tpl_savings', name: 'Personal Savings', icon: 'savings', group: 'savings', targetInput: '500', selected: false },
  { id: 'tpl_travel', name: 'Travel', icon: 'travel', group: 'savings', targetInput: '500', selected: false },
];

export const OnboardingFlow: React.FC = () => {
  const { state, commit } = useVault();
  const [step, setStep] = useState(1);

  const [firstName, setFirstName] = useState(state.user.firstName || '');
  const [currency, setCurrency] = useState(state.user.currency || 'USD');
  const [region, setRegion] = useState(state.user.region || 'United States');
  const [appearance, setAppearance] = useState<AppearanceMode>(state.theme.appearance);

  const [payFrequency, setPayFrequency] = useState<PayFrequency>(state.user.payFrequency);
  const [nextPayday, setNextPayday] = useState(
    state.user.nextPayday || advanceDateByFrequency(toISODate(new Date()), 'biweekly')
  );
  const [typicalPaycheck, setTypicalPaycheck] = useState('');

  const [accounts, setAccounts] = useState<AccountDraft[]>([
    { id: 'draft_1', name: 'Primary Checking', type: 'checking', balanceInput: '' },
  ]);

  const [priorities, setPriorities] = useState<string[]>(['bills', 'spending', 'savings']);
  const [envelopes, setEnvelopes] = useState<EnvelopeDraft[]>(DEFAULT_ENVELOPE_TEMPLATES);
  const [customEnvName, setCustomEnvName] = useState('');
  const [customEnvGroup, setCustomEnvGroup] = useState<EnvelopeGroupType>('variable');
  const [customEnvTarget, setCustomEnvTarget] = useState('');
  const [error, setError] = useState('');
  const [finishing, setFinishing] = useState(false);

  const applyAppearanceImmediately = (mode: AppearanceMode) => {
    setAppearance(mode);
    commit((prev) => ({
      ...prev,
      theme: { ...prev.theme, appearance: mode },
    }));
  };

  const addAccountRow = () => {
    setAccounts((prev) => [
      ...prev,
      { id: `draft_${Date.now()}`, name: 'Savings Account', type: 'savings', balanceInput: '' },
    ]);
  };

  const togglePriority = (id: string) => {
    setPriorities((prev) => {
      const next = prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id];
      // Suggest relevant envelopes automatically when toggling priorities
      setEnvelopes((envs) =>
        envs.map((env) => {
          if (id === 'savings' && env.id === 'tpl_savings' && !prev.includes(id)) return { ...env, selected: true };
          if (id === 'goal' && env.id === 'tpl_travel' && !prev.includes(id)) return { ...env, selected: true };
          return env;
        })
      );
      return next;
    });
  };

  const addCustomEnvelope = () => {
    const clean = customEnvName.trim();
    if (!clean) return;
    setEnvelopes((prev) => [
      ...prev,
      {
        id: `custom_${Date.now()}`,
        name: clean,
        icon: customEnvGroup === 'fixed' ? 'utilities' : customEnvGroup === 'savings' ? 'goal' : 'shopping',
        group: customEnvGroup,
        targetInput: customEnvTarget || '200',
        selected: true,
      },
    ]);
    setCustomEnvName('');
    setCustomEnvTarget('');
  };

  const handleNext = () => {
    setError('');
    if (step === 2 && !firstName.trim()) {
      setError('Please enter your first name.');
      return;
    }
    if (step === 3 && !nextPayday) {
      setError('Select your next expected payday.');
      return;
    }
    if (step === 4) {
      const validAccounts = accounts.filter((a) => a.name.trim().length > 0);
      if (validAccounts.length === 0) {
        setError('Add at least one account to track your cash balance.');
        return;
      }
    }
    setStep((s) => Math.min(5, s + 1));
  };

  const handleFinish = () => {
    setFinishing(true);
    const now = new Date().toISOString();
    const validAccounts = accounts
      .filter((a) => a.name.trim().length > 0)
      .map((a) => ({
        id: makeId('acc'),
        workspaceId: state.activeWorkspaceId,
        name: a.name.trim(),
        type: a.type,
        openingBalanceCents: Math.max(0, parseCurrencyToCents(a.balanceInput || '0')),
        createdAt: now,
      }));

    const selectedEnvs = envelopes
      .filter((e) => e.selected)
      .map((e, idx) => ({
        id: makeId('env'),
        workspaceId: state.activeWorkspaceId,
        name: e.name,
        icon: e.icon,
        group: e.group,
        openingAllocationCents: 0,
        targetCents: Math.max(0, parseCurrencyToCents(e.targetInput || '0')),
        minimumBalanceCents: 0,
        fundingFrequency: 'monthly' as const,
        rollover: e.group !== 'variable',
        notes: '',
        archived: false,
        order: idx,
        createdAt: now,
      }));

    const typicalCents = Math.max(0, parseCurrencyToCents(typicalPaycheck || '0'));

    window.setTimeout(() => {
      commit((prev) => ({
        ...prev,
        user: {
          ...prev.user,
          firstName: firstName.trim(),
          currency,
          region: region.trim() || 'United States',
          payFrequency,
          nextPayday,
          typicalPaycheckCents: typicalCents,
          priorities,
          onboardingComplete: true,
        },
        workspaces: prev.workspaces.map((w) =>
          w.id === prev.activeWorkspaceId
            ? {
                ...w,
                members: w.members.map((m) => (m.role === 'owner' ? { ...m, name: firstName.trim() } : m)),
              }
            : w
        ),
        accounts: validAccounts,
        envelopes: selectedEnvs,
        incomeSources:
          typicalCents > 0 && validAccounts[0]
            ? [
                {
                  id: makeId('inc'),
                  workspaceId: prev.activeWorkspaceId,
                  name: 'Primary Paycheck',
                  expectedAmountCents: typicalCents,
                  frequency: payFrequency,
                  nextPayday,
                  accountId: validAccounts[0].id,
                  active: true,
                },
              ]
            : [],
        theme: { ...prev.theme, appearance },
        auditLog: [
          {
            id: makeId('aud'),
            workspaceId: prev.activeWorkspaceId,
            action: 'vault_initialized',
            summary: `Initialized VAULT with ${validAccounts.length} account(s) and ${selectedEnvs.length} envelope(s)`,
            timestamp: now,
          },
          ...prev.auditLog,
        ],
      }));
    }, 650);
  };

  return (
    <div className="min-h-dvh bg-[var(--v-bg)] text-[var(--v-text)] flex flex-col items-center justify-center px-5 py-8">
      <div className="w-full max-w-lg">
        {step > 1 && !finishing && (
          <div className="flex items-center justify-between mb-6">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-2xl bg-[var(--v-surface)] border border-[var(--v-border)] text-[var(--v-text)] active:scale-95 transition-transform"
              aria-label="Previous step"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="flex items-center gap-2" aria-label={`Step ${step} of 5`}>
              {[1, 2, 3, 4, 5].map((n) => (
                <span
                  key={n}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    n <= step ? 'w-7 bg-[var(--v-action)]' : 'w-2 bg-[var(--v-border)]'
                  }`}
                />
              ))}
            </div>
            <span className="text-xs font-medium text-[var(--v-text-muted)] tabular-nums w-11 text-right">
              {step} / 5
            </span>
          </div>
        )}

        <AnimatePresence mode="wait">
          {finishing ? (
            <motion.div
              key="finishing"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="vault-card rounded-[24px] p-10 text-center flex flex-col items-center"
            >
              <motion.div
                initial={{ y: 8, scale: 0.9 }}
                animate={{ y: 0, scale: 1.04 }}
                transition={{ duration: 0.55 }}
              >
                <SilverAsset id="complete" size={140} tilt />
              </motion.div>
              <h1 className="mt-6 text-[26px] font-semibold tracking-tight">Your vault is ready.</h1>
              <p className="mt-2 text-sm text-[var(--v-text-muted)]">
                Opening your personal ledger...
              </p>
            </motion.div>
          ) : step === 1 ? (
            <motion.div
              key="step1"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
              className="vault-card rounded-[24px] p-8 sm:p-10 text-center flex flex-col items-center"
            >
              <div className="mb-2 text-xs font-bold tracking-[0.22em] italic uppercase text-[var(--v-text-muted)]">
                VAULT
              </div>
              <motion.div
                initial={{ y: 6, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                className="my-6"
              >
                <SilverAsset id="funded" size={156} tilt />
              </motion.div>
              <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-tight text-balance">
                Welcome to VAULT.
              </h1>
              <p className="mt-2 text-[15px] text-[var(--v-text-muted)]">
                Every dollar. Under control.
              </p>
              <p className="mt-4 text-xs text-[var(--v-text-muted)] max-w-sm leading-relaxed">
                Digital cash stuffing, real-time envelope discipline, and cash flow clarity — stored privately on your device.
              </p>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="mt-8 w-full min-h-[52px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.97] transition-transform cursor-pointer"
              >
                Get Started
                <ArrowRight size={17} />
              </button>
            </motion.div>
          ) : step === 2 ? (
            <motion.div
              key="step2"
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.22 }}
              className="vault-card rounded-[24px] p-6 sm:p-8 space-y-5"
            >
              <div>
                <h2 className="text-[24px] font-semibold tracking-tight">Personalize your vault</h2>
                <p className="mt-1 text-sm text-[var(--v-text-muted)]">
                  Set your name, currency, and finish.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label htmlFor="onb-name" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1.5">
                    First name
                  </label>
                  <input
                    id="onb-name"
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="e.g. Zeku"
                    autoFocus
                    className="w-full min-h-[48px] px-4 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm text-[var(--v-text)] focus:outline-none focus:ring-2 focus:ring-[var(--v-action)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="onb-currency" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1.5">
                      Currency
                    </label>
                    <select
                      id="onb-currency"
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      className="w-full min-h-[48px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm text-[var(--v-text)]"
                    >
                      {CURRENCIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="onb-region" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1.5">
                      Country or region
                    </label>
                    <input
                      id="onb-region"
                      type="text"
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      className="w-full min-h-[48px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm text-[var(--v-text)]"
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-[var(--v-text-muted)] mb-1.5">
                    Preferred appearance
                  </span>
                  <div className="grid grid-cols-3 gap-2 p-1 rounded-[14px] bg-[var(--v-surface-2)]">
                    {(['light', 'dark', 'system'] as AppearanceMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => applyAppearanceImmediately(mode)}
                        className={`min-h-[40px] rounded-[11px] text-xs font-medium capitalize transition-colors cursor-pointer ${
                          appearance === mode
                            ? 'bg-[var(--v-surface)] text-[var(--v-text)] shadow-sm'
                            : 'text-[var(--v-text-muted)] hover:text-[var(--v-text)]'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {error && <p className="text-xs text-[var(--v-negative)]">{error}</p>}

              <button
                type="button"
                onClick={handleNext}
                className="w-full min-h-[50px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.97] transition-transform cursor-pointer"
              >
                Continue
                <ArrowRight size={17} />
              </button>
            </motion.div>
          ) : step === 3 ? (
            <motion.div
              key="step3"
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.22 }}
              className="vault-card rounded-[24px] p-6 sm:p-8 space-y-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-[24px] font-semibold tracking-tight">How often do you get paid?</h2>
                  <p className="mt-1 text-sm text-[var(--v-text-muted)]">
                    Powers your payday countdown and cash flow forecast.
                  </p>
                </div>
                <SilverAsset id="payday" size={56} />
              </div>

              <div className="space-y-2">
                {PAY_FREQUENCIES.map((freq) => (
                  <button
                    key={freq.id}
                    type="button"
                    onClick={() => setPayFrequency(freq.id)}
                    className={`w-full text-left px-4 py-3 rounded-2xl border transition-colors flex items-center justify-between cursor-pointer ${
                      payFrequency === freq.id
                        ? 'bg-[var(--v-surface-2)] border-[var(--v-action)]'
                        : 'bg-[var(--v-surface)] border-[var(--v-border)] hover:bg-[var(--v-surface-2)]'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-medium">{freq.label}</div>
                      <div className="text-xs text-[var(--v-text-muted)]">{freq.desc}</div>
                    </div>
                    {payFrequency === freq.id && <Check size={17} className="text-[var(--v-text)]" />}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label htmlFor="onb-payday" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1.5">
                    Next payday
                  </label>
                  <input
                    id="onb-payday"
                    type="date"
                    value={nextPayday}
                    onChange={(e) => setNextPayday(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm text-[var(--v-text)]"
                  />
                </div>
                <div>
                  <label htmlFor="onb-paycheck" className="block text-xs font-medium text-[var(--v-text-muted)] mb-1.5">
                    Typical paycheck (optional)
                  </label>
                  <input
                    id="onb-paycheck"
                    type="text"
                    inputMode="decimal"
                    value={typicalPaycheck}
                    onChange={(e) => setTypicalPaycheck(e.target.value)}
                    placeholder="0.00"
                    className="w-full min-h-[46px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm tabular-nums text-[var(--v-text)]"
                  />
                </div>
              </div>

              {error && <p className="text-xs text-[var(--v-negative)]">{error}</p>}

              <button
                type="button"
                onClick={handleNext}
                className="w-full min-h-[50px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.97] transition-transform cursor-pointer"
              >
                Continue
                <ArrowRight size={17} />
              </button>
            </motion.div>
          ) : step === 4 ? (
            <motion.div
              key="step4"
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.22 }}
              className="vault-card rounded-[24px] p-6 sm:p-8 space-y-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-[24px] font-semibold tracking-tight">How much money are you starting with?</h2>
                  <p className="mt-1 text-sm text-[var(--v-text-muted)]">
                    Add your current checking, savings, or cash balances.
                  </p>
                </div>
                <SilverAsset id="coins" size={56} />
              </div>

              <div className="space-y-3">
                {accounts.map((acc, index) => (
                  <div
                    key={acc.id}
                    className="p-3.5 rounded-2xl bg-[var(--v-surface-2)] border border-[var(--v-border)] space-y-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        aria-label={`Account ${index + 1} name`}
                        value={acc.name}
                        onChange={(e) =>
                          setAccounts((prev) =>
                            prev.map((a) => (a.id === acc.id ? { ...a, name: e.target.value } : a))
                          )
                        }
                        placeholder="Account name"
                        className="flex-1 min-h-[42px] px-3 rounded-xl bg-[var(--v-surface)] border border-[var(--v-border)] text-sm text-[var(--v-text)]"
                      />
                      <select
                        aria-label={`Account ${index + 1} type`}
                        value={acc.type}
                        onChange={(e) =>
                          setAccounts((prev) =>
                            prev.map((a) =>
                              a.id === acc.id ? { ...a, type: e.target.value as AccountDraft['type'] } : a
                            )
                          )
                        }
                        className="min-h-[42px] px-2.5 rounded-xl bg-[var(--v-surface)] border border-[var(--v-border)] text-xs text-[var(--v-text)]"
                      >
                        <option value="checking">Checking</option>
                        <option value="savings">Savings</option>
                        <option value="cash">Cash</option>
                      </select>
                      {accounts.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setAccounts((prev) => prev.filter((a) => a.id !== acc.id))}
                          aria-label={`Remove ${acc.name}`}
                          className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl text-[var(--v-text-muted)] hover:text-[var(--v-negative)] cursor-pointer"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--v-text-muted)] mb-1">
                        Current balance ({currency})
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Account ${index + 1} starting balance`}
                        value={acc.balanceInput}
                        onChange={(e) =>
                          setAccounts((prev) =>
                            prev.map((a) => (a.id === acc.id ? { ...a, balanceInput: e.target.value } : a))
                          )
                        }
                        placeholder="0.00"
                        className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--v-surface)] border border-[var(--v-border)] text-base font-semibold tabular-nums text-[var(--v-text)]"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={addAccountRow}
                className="w-full min-h-[44px] rounded-2xl border border-dashed border-[var(--v-border)] text-xs font-medium text-[var(--v-text-muted)] hover:text-[var(--v-text)] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus size={15} />
                Add another account
              </button>

              {error && <p className="text-xs text-[var(--v-negative)]">{error}</p>}

              <button
                type="button"
                onClick={handleNext}
                className="w-full min-h-[50px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.97] transition-transform cursor-pointer"
              >
                Continue
                <ArrowRight size={17} />
              </button>
            </motion.div>
          ) : (
            <motion.div
              key="step5"
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.22 }}
              className="vault-card rounded-[24px] p-6 sm:p-8 space-y-5"
            >
              <div>
                <h2 className="text-[24px] font-semibold tracking-tight">Choose priorities & envelopes</h2>
                <p className="mt-1 text-sm text-[var(--v-text-muted)]">
                  Select your focus areas and customize your starting envelopes.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {PRIORITIES.map((p) => {
                  const active = priorities.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => togglePriority(p.id)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-left text-xs font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                        active
                          ? 'bg-[var(--v-action)] text-[var(--v-action-fg)] border-[var(--v-action)]'
                          : 'bg-[var(--v-surface-2)] text-[var(--v-text)] border-[var(--v-border)]'
                      }`}
                    >
                      <span>{p.label}</span>
                      {active && <Check size={14} className="shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                <div className="text-xs font-semibold text-[var(--v-text-muted)]">Starting envelopes & monthly targets</div>
                {envelopes.map((env) => (
                  <div
                    key={env.id}
                    className={`flex items-center gap-3 p-2.5 rounded-2xl border transition-colors ${
                      env.selected
                        ? 'bg-[var(--v-surface)] border-[var(--v-border)]'
                        : 'bg-[var(--v-surface-2)]/50 border-transparent opacity-60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setEnvelopes((prev) =>
                          prev.map((item) => (item.id === env.id ? { ...item, selected: !item.selected } : item))
                        )
                      }
                      aria-label={`Toggle ${env.name} envelope`}
                      className="flex items-center gap-2.5 flex-1 text-left min-h-[40px] cursor-pointer"
                    >
                      <SilverAsset id={env.icon} size={36} shadow={false} />
                      <div>
                        <div className="text-sm font-medium leading-tight">{env.name}</div>
                        <div className="text-[11px] text-[var(--v-text-muted)] capitalize">{env.group}</div>
                      </div>
                    </button>
                    {env.selected && (
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`${env.name} target amount`}
                        value={env.targetInput}
                        onChange={(e) =>
                          setEnvelopes((prev) =>
                            prev.map((item) =>
                              item.id === env.id ? { ...item, targetInput: e.target.value } : item
                            )
                          )
                        }
                        className="w-24 min-h-[38px] px-2.5 rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] text-right text-xs font-semibold tabular-nums"
                      />
                    )}
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={customEnvName}
                  onChange={(e) => setCustomEnvName(e.target.value)}
                  placeholder="Custom envelope..."
                  className="flex-1 min-h-[42px] px-3 rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] text-xs"
                />
                <select
                  value={customEnvGroup}
                  onChange={(e) => setCustomEnvGroup(e.target.value as EnvelopeGroupType)}
                  className="min-h-[42px] px-2 rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] text-xs"
                >
                  <option value="fixed">Fixed</option>
                  <option value="variable">Variable</option>
                  <option value="savings">Savings</option>
                </select>
                <input
                  type="text"
                  inputMode="decimal"
                  value={customEnvTarget}
                  onChange={(e) => setCustomEnvTarget(e.target.value)}
                  placeholder="Target"
                  className="w-20 min-h-[42px] px-2.5 rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] text-xs tabular-nums"
                />
                <button
                  type="button"
                  onClick={addCustomEnvelope}
                  aria-label="Add custom envelope"
                  className="min-h-[42px] min-w-[42px] rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] inline-flex items-center justify-center cursor-pointer"
                >
                  <Plus size={16} />
                </button>
              </div>

              <button
                type="button"
                onClick={handleFinish}
                className="w-full min-h-[52px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.97] transition-transform cursor-pointer"
              >
                Open My Vault
                <ArrowRight size={17} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

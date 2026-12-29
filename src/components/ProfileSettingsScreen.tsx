import React, { useMemo, useState } from 'react';
import {
  Award,
  Check,
  ChevronRight,
  Download,
  FileUp,
  Plus,
  Shield,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import type {
  AppearanceMode,
  PayFrequency,
  ThemeId,
  VaultState,
  WorkspaceRole,
} from '../types/vault';
import {
  computeAccountBalance,
  formatMoney,
  parseCurrencyToCents,
  toISODate,
} from '../engine/ledger';
import {
  createAccountAction,
  makeId,
  recordExpenseAction,
  recordIncomeAction,
} from '../engine/actions';
import {
  exportTransactionsToCSV,
  mapCsvRowsToCandidates,
  migrateState,
  parseCSV,
  type CsvImportCandidate,
  type ParsedCsvData,
} from '../persistence/db';
import { SilverAsset } from './SilverAsset';
import { BottomSheet } from './BottomSheet';
import { PWAInstallButton } from './PWAInstallButton';

type SettingsTab = 'general' | 'appearance' | 'household' | 'discipline' | 'data';

const THEMES: Array<{ id: ThemeId; label: string; desc: string; swatch: string }> = [
  { id: 'titanium-silver', label: 'Titanium Silver', desc: 'Brushed satin metallic default', swatch: '#D3D8E0' },
  { id: 'midnight-graphite', label: 'Midnight Graphite', desc: 'Deep architectural slate card', swatch: '#2B3038' },
  { id: 'platinum-white', label: 'Platinum White', desc: 'Ultra-bright alabaster precision', swatch: '#F1F3F7' },
  { id: 'carbon-black', label: 'Carbon Black', desc: 'Obsidian anodized titanium', swatch: '#141619' },
];

export const ProfileSettingsScreen: React.FC = () => {
  const { state, commit, replaceAllState, resetAllData, notify } = useVault();
  const [tab, setTab] = useState<SettingsTab>('general');

  // Personal settings
  const [firstName, setFirstName] = useState(state.user.firstName);
  const [currency, setCurrency] = useState(state.user.currency);
  const [payFrequency, setPayFrequency] = useState<PayFrequency>(state.user.payFrequency);
  const [nextPayday, setNextPayday] = useState(state.user.nextPayday);

  // Add account
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<'checking' | 'savings' | 'cash' | 'credit'>('checking');
  const [accBalance, setAccBalance] = useState('');

  // Household workspace
  const [newHouseholdName, setNewHouseholdName] = useState('');
  const [newHouseholdKind, setNewHouseholdKind] = useState<'couples' | 'family' | 'roommates'>('couples');
  const [memberName, setMemberName] = useState('');
  const [memberRole, setMemberRole] = useState<WorkspaceRole>('editor');
  const [memberSplit, setMemberSplit] = useState('50');

  // Discipline check-in & challenge
  const [checkInNote, setCheckInNote] = useState('');
  const [challengeTitle, setChallengeTitle] = useState('');
  const [challengeTarget, setChallengeTarget] = useState('7');

  // CSV Import state
  const [csvParsed, setCsvParsed] = useState<ParsedCsvData | null>(null);
  const [csvMapping, setCsvMapping] = useState({ dateCol: 0, merchantCol: 2, amountCol: 3, typeCol: 1 });
  const [csvCandidates, setCsvCandidates] = useState<CsvImportCandidate[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);

  const wsId = state.activeWorkspaceId;
  const activeWorkspace = state.workspaces.find((w) => w.id === wsId) || state.workspaces[0];
  const activeAccounts = state.accounts.filter((a) => a.workspaceId === wsId && !a.archived);
  const todayISO = toISODate(new Date());

  const saveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    commit(
      (prev) => ({
        ...prev,
        user: {
          ...prev.user,
          firstName: firstName.trim() || prev.user.firstName,
          currency,
          payFrequency,
          nextPayday,
        },
      }),
      'Profile and pay schedule saved'
    );
  };

  const handleAddAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createAccountAction(state, {
      name: accName,
      type: accType,
      openingBalanceCents: parseCurrencyToCents(accBalance || '0'),
    });
    if (res.error) {
      notify(res.error, 'negative');
      return;
    }
    commit(() => res.state, `Added account "${accName.trim()}"`);
    setAddAccountOpen(false);
    setAccName('');
    setAccBalance('');
  };

  const createHouseholdWorkspace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHouseholdName.trim()) return;
    const now = new Date().toISOString();
    const newId = makeId('ws');
    commit(
      (prev) => ({
        ...prev,
        activeWorkspaceId: newId,
        workspaces: [
          ...prev.workspaces,
          {
            id: newId,
            name: newHouseholdName.trim(),
            type: 'household',
            householdKind: newHouseholdKind,
            members: [
              {
                id: makeId('mem'),
                name: prev.user.firstName || 'You',
                role: 'owner',
                splitPercent: 50,
                joinedAt: now,
              },
            ],
            createdAt: now,
          },
        ],
        accounts: [
          ...prev.accounts,
          {
            id: makeId('acc'),
            workspaceId: newId,
            name: 'Shared Household Checking',
            type: 'checking',
            openingBalanceCents: 0,
            createdAt: now,
          },
        ],
      }),
      `Created local household workspace "${newHouseholdName.trim()}"`
    );
    setNewHouseholdName('');
  };

  const addHouseholdMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberName.trim() || !activeWorkspace) return;
    const split = Math.min(100, Math.max(0, parseInt(memberSplit, 10) || 50));
    commit(
      (prev) => ({
        ...prev,
        workspaces: prev.workspaces.map((w) =>
          w.id === activeWorkspace.id
            ? {
                ...w,
                members: [
                  ...w.members,
                  {
                    id: makeId('mem'),
                    name: memberName.trim(),
                    role: memberRole,
                    splitPercent: split,
                    joinedAt: new Date().toISOString(),
                  },
                ],
              }
            : w
        ),
      }),
      `Added ${memberName.trim()} to ${activeWorkspace.name}`
    );
    setMemberName('');
  };

  const noSpendCount = useMemo(
    () => state.checkIns.filter((c) => c.workspaceId === wsId && c.noSpendDay).length,
    [state.checkIns, wsId]
  );

  const handleLogCheckIn = (noSpendDay: boolean) => {
    commit(
      (prev) => ({
        ...prev,
        checkIns: [
          {
            id: makeId('chk'),
            workspaceId: wsId,
            date: todayISO,
            noSpendDay,
            note: checkInNote.trim() || undefined,
          },
          ...prev.checkIns,
        ],
        challenges: prev.challenges.map((ch) => {
          if (ch.workspaceId === wsId && ch.kind === 'no_spend_days' && noSpendDay && !ch.completed) {
            const nextVal = ch.currentValue + 1;
            return { ...ch, currentValue: nextVal, completed: nextVal >= ch.targetValue };
          }
          return ch;
        }),
      }),
      noSpendDay ? 'No-spend day logged' : 'Weekly financial check-in recorded'
    );
    setCheckInNote('');
  };

  const handleExportJSON = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vault-backup-${todayISO}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('JSON backup downloaded');
  };

  const handleExportCSV = () => {
    const csv = exportTransactionsToCSV(state);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vault-transactions-${todayISO}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('CSV exported');
  };

  const handleRestoreJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<VaultState>;
        const migrated = migrateState(parsed);
        replaceAllState(migrated, 'Vault backup restored');
      } catch {
        notify('Invalid JSON backup file.', 'negative');
      }
    };
    reader.readAsText(file);
  };

  const handleSelectCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseCSV(String(reader.result));
      if (parsed.headers.length === 0) {
        notify('CSV file appears empty.', 'warning');
        return;
      }
      const dateCol = Math.max(0, parsed.headers.findIndex((h) => /date/i.test(h)));
      const merchantCol = Math.max(0, parsed.headers.findIndex((h) => /merchant|desc|name|payee/i.test(h)));
      const amountCol = Math.max(0, parsed.headers.findIndex((h) => /amount|total|value/i.test(h)));
      const typeCol = parsed.headers.findIndex((h) => /type/i.test(h));
      const map = { dateCol, merchantCol, amountCol, typeCol };
      setCsvParsed(parsed);
      setCsvMapping(map);
      setCsvCandidates(mapCsvRowsToCandidates(parsed, map, state.transactions, wsId));
    };
    reader.readAsText(file);
  };

  const updateCsvMapping = (nextMap: typeof csvMapping) => {
    setCsvMapping(nextMap);
    if (csvParsed) {
      setCsvCandidates(mapCsvRowsToCandidates(csvParsed, nextMap, state.transactions, wsId));
    }
  };

  const commitCsvImport = () => {
    const selected = csvCandidates.filter((c) => c.selected);
    const defaultAccountId = activeAccounts[0]?.id;
    if (!defaultAccountId) {
      notify('Add at least one account before importing transactions.', 'warning');
      return;
    }
    if (selected.length === 0) {
      notify('Select at least one row to import.', 'warning');
      return;
    }
    let nextState = state;
    let importedCount = 0;
    for (const row of selected) {
      const res =
        row.type === 'income'
          ? recordIncomeAction(nextState, {
              amountCents: row.amountCents,
              merchant: row.merchant,
              date: row.date,
              accountId: defaultAccountId,
              note: row.note,
              allowDuplicate: true,
            })
          : recordExpenseAction(nextState, {
              amountCents: row.amountCents,
              merchant: row.merchant,
              date: row.date,
              accountId: defaultAccountId,
              note: row.note,
              allowDuplicate: true,
            });
      if (!res.error) {
        nextState = res.state;
        importedCount++;
      }
    }
    commit(() => nextState, `Imported ${importedCount} transaction(s) from CSV`, true);
    setCsvParsed(null);
    setCsvCandidates([]);
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="pt-1 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Profile & Settings</h1>
          <p className="text-xs text-[var(--v-text-muted)]">
            {state.user.firstName || 'Local Vault'} · {activeWorkspace?.name}
          </p>
        </div>
        <PWAInstallButton compact />
      </div>

      {/* Section Tabs */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar p-1 rounded-2xl bg-[var(--v-surface)] border border-[var(--v-border)]">
        {(
          [
            ['general', 'General'],
            ['appearance', 'Appearance'],
            ['household', 'Household'],
            ['discipline', 'Discipline'],
            ['data', 'Data & Privacy'],
          ] as Array<[SettingsTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`shrink-0 min-h-[38px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
              tab === id ? 'bg-[var(--v-action)] text-[var(--v-action-fg)]' : 'text-[var(--v-text-muted)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* GENERAL TAB */}
      {tab === 'general' && (
        <div className="space-y-6">
          <form onSubmit={saveProfile} className="vault-card rounded-[22px] p-5 space-y-4">
            <h2 className="text-[16px] font-semibold">Personal Information & Pay Schedule</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="set-name" className="block text-xs text-[var(--v-text-muted)] mb-1">
                  First name
                </label>
                <input
                  id="set-name"
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
                />
              </div>
              <div>
                <label htmlFor="set-currency" className="block text-xs text-[var(--v-text-muted)] mb-1">
                  Currency
                </label>
                <select
                  id="set-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
                >
                  {['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY'].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="set-freq" className="block text-xs text-[var(--v-text-muted)] mb-1">
                  Pay frequency
                </label>
                <select
                  id="set-freq"
                  value={payFrequency}
                  onChange={(e) => setPayFrequency(e.target.value as PayFrequency)}
                  className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
                >
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Every two weeks</option>
                  <option value="semimonthly">Twice monthly</option>
                  <option value="monthly">Monthly</option>
                  <option value="irregular">Irregular</option>
                </select>
              </div>
              <div>
                <label htmlFor="set-payday" className="block text-xs text-[var(--v-text-muted)] mb-1">
                  Next payday
                </label>
                <input
                  id="set-payday"
                  type="date"
                  value={nextPayday}
                  onChange={(e) => setNextPayday(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold cursor-pointer"
            >
              Save Preferences
            </button>
          </form>

          {/* Accounts */}
          <section className="vault-card rounded-[22px] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold">Financial Accounts</h2>
              <button
                type="button"
                onClick={() => setAddAccountOpen(true)}
                className="min-h-[38px] px-3 rounded-xl bg-[var(--v-surface-2)] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus size={14} /> Add Account
              </button>
            </div>
            <div className="divide-y divide-[var(--v-border)]">
              {activeAccounts.map((acc) => (
                <div key={acc.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium">{acc.name}</div>
                    <div className="text-xs text-[var(--v-text-muted)] capitalize">{acc.type}</div>
                  </div>
                  <div className="text-sm font-semibold tabular-nums">
                    {formatMoney(computeAccountBalance(acc, state.transactions), state.user.currency, state.theme.hideBalances)}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* APPEARANCE TAB */}
      {tab === 'appearance' && (
        <div className="space-y-5">
          <div className="vault-card rounded-[22px] p-5 space-y-4">
            <div className="flex items-center gap-3">
              <SilverAsset id="theme" size={44} shadow={false} />
              <div>
                <h2 className="text-[16px] font-semibold">Metallic Finish</h2>
                <p className="text-xs text-[var(--v-text-muted)]">All screens update immediately</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {THEMES.map((t) => {
                const active = state.theme.themeId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      commit((prev) => ({ ...prev, theme: { ...prev.theme, themeId: t.id } }), `Theme set to ${t.label}`)
                    }
                    className={`p-4 rounded-2xl border text-left flex items-center justify-between gap-3 cursor-pointer ${
                      active ? 'border-[var(--v-action)] bg-[var(--v-surface-2)]' : 'border-[var(--v-border)]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="w-8 h-8 rounded-full border border-black/15 shrink-0"
                        style={{ backgroundColor: t.swatch }}
                      />
                      <div>
                        <div className="text-sm font-semibold">{t.label}</div>
                        <div className="text-[11px] text-[var(--v-text-muted)]">{t.desc}</div>
                      </div>
                    </div>
                    {active && <Check size={16} />}
                  </button>
                );
              })}
            </div>

            <div>
              <span className="block text-xs font-medium text-[var(--v-text-muted)] mb-2">Mode</span>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--v-surface-2)]">
                {(['light', 'dark', 'system'] as AppearanceMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => commit((prev) => ({ ...prev, theme: { ...prev.theme, appearance: m } }))}
                    className={`min-h-[40px] rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                      state.theme.appearance === m
                        ? 'bg-[var(--v-surface)] text-[var(--v-text)] shadow-sm'
                        : 'text-[var(--v-text-muted)]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              {[
                {
                  label: 'Compact envelope cards',
                  checked: state.theme.cardDensity === 'compact',
                  toggle: () =>
                    commit((prev) => ({
                      ...prev,
                      theme: {
                        ...prev.theme,
                        cardDensity: prev.theme.cardDensity === 'compact' ? 'comfortable' : 'compact',
                      },
                    })),
                },
                {
                  label: 'Hide balances by default',
                  checked: state.theme.hideBalances,
                  toggle: () =>
                    commit((prev) => ({
                      ...prev,
                      theme: { ...prev.theme, hideBalances: !prev.theme.hideBalances },
                    })),
                },
                {
                  label: 'Reduced motion',
                  checked: state.theme.reducedMotion,
                  toggle: () =>
                    commit((prev) => ({
                      ...prev,
                      theme: { ...prev.theme, reducedMotion: !prev.theme.reducedMotion },
                    })),
                },
                {
                  label: 'Haptic feedback on supported devices',
                  checked: state.theme.hapticsEnabled,
                  toggle: () =>
                    commit((prev) => ({
                      ...prev,
                      theme: { ...prev.theme, hapticsEnabled: !prev.theme.hapticsEnabled },
                    })),
                },
              ].map((item) => (
                <label
                  key={item.label}
                  className="flex items-center justify-between p-3 rounded-2xl bg-[var(--v-surface-2)] cursor-pointer"
                >
                  <span className="text-xs font-medium">{item.label}</span>
                  <input type="checkbox" checked={item.checked} onChange={item.toggle} />
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* HOUSEHOLD TAB */}
      {tab === 'household' && (
        <div className="space-y-5">
          <div className="vault-card rounded-[22px] p-5 space-y-4">
            <div className="flex items-start gap-3.5">
              <SilverAsset id="household" size={52} />
              <div>
                <h2 className="text-[16px] font-semibold">Shared Household Workspaces</h2>
                <p className="text-xs text-[var(--v-text-muted)] mt-0.5 leading-relaxed">
                  Keep personal finances private in your Personal Vault while managing shared bills and split percentages in a separate household workspace. Currently running in local-only mode (multi-device cloud sync is disabled because cloud backend was declined).
                </p>
              </div>
            </div>

            {/* Workspace Switcher */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[var(--v-text-muted)]">Active Workspace</div>
              {state.workspaces.map((ws) => (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() =>
                    commit((prev) => ({ ...prev, activeWorkspaceId: ws.id }), `Switched to ${ws.name}`)
                  }
                  className={`w-full p-3.5 rounded-2xl border flex items-center justify-between cursor-pointer ${
                    ws.id === wsId ? 'border-[var(--v-action)] bg-[var(--v-surface-2)]' : 'border-[var(--v-border)]'
                  }`}
                >
                  <div className="text-left">
                    <div className="text-sm font-semibold">{ws.name}</div>
                    <div className="text-xs text-[var(--v-text-muted)] capitalize">
                      {ws.type === 'household' ? `${ws.householdKind || 'household'} · ` : ''}
                      {ws.members.length} member(s)
                    </div>
                  </div>
                  {ws.id === wsId ? <Check size={16} /> : <ChevronRight size={15} />}
                </button>
              ))}
            </div>

            {/* Current Household Members */}
            {activeWorkspace && activeWorkspace.type === 'household' && (
              <div className="pt-3 border-t border-[var(--v-border)] space-y-3">
                <div className="text-xs font-semibold text-[var(--v-text-muted)]">Members & Bill Split</div>
                {activeWorkspace.members.map((m) => (
                  <div key={m.id} className="flex items-center justify-between text-xs py-1.5">
                    <div>
                      <span className="font-semibold text-sm">{m.name}</span>
                      <span className="text-[var(--v-text-muted)] capitalize"> · {m.role}</span>
                    </div>
                    <span className="font-semibold tabular-nums">{m.splitPercent}% split</span>
                  </div>
                ))}

                <form onSubmit={addHouseholdMember} className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
                  <input
                    type="text"
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    placeholder="Member name"
                    className="min-h-[42px] px-3 rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] text-xs"
                  />
                  <select
                    value={memberRole}
                    onChange={(e) => setMemberRole(e.target.value as WorkspaceRole)}
                    className="min-h-[42px] px-2.5 rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] text-xs"
                  >
                    <option value="owner">Owner</option>
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={memberSplit}
                    onChange={(e) => setMemberSplit(e.target.value)}
                    placeholder="Split %"
                    className="min-h-[42px] px-3 rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] text-xs tabular-nums"
                  />
                  <button
                    type="submit"
                    className="min-h-[42px] rounded-xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold cursor-pointer"
                  >
                    Add Member
                  </button>
                </form>
              </div>
            )}

            {/* Create new household */}
            <form onSubmit={createHouseholdWorkspace} className="pt-3 border-t border-[var(--v-border)] space-y-3">
              <div className="text-xs font-semibold text-[var(--v-text-muted)]">Create Household Budget</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={newHouseholdName}
                  onChange={(e) => setNewHouseholdName(e.target.value)}
                  placeholder="e.g. Home Shared Budget"
                  className="min-h-[42px] px-3 rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] text-xs"
                />
                <select
                  value={newHouseholdKind}
                  onChange={(e) => setNewHouseholdKind(e.target.value as 'couples' | 'family' | 'roommates')}
                  className="min-h-[42px] px-3 rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] text-xs"
                >
                  <option value="couples">Couples</option>
                  <option value="family">Family</option>
                  <option value="roommates">Roommates</option>
                </select>
                <button
                  type="submit"
                  className="min-h-[42px] rounded-xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Users size={14} /> Create Workspace
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DISCIPLINE TAB */}
      {tab === 'discipline' && (
        <div className="space-y-5">
          <div className="vault-card rounded-[22px] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[16px] font-semibold">Financial Discipline & Check-Ins</h2>
                <p className="text-xs text-[var(--v-text-muted)]">
                  No-spend days logged: <strong className="text-[var(--v-text)] tabular-nums">{noSpendCount}</strong>
                </p>
              </div>
              <SilverAsset id="goal" size={46} />
            </div>

            <div className="space-y-2.5">
              <input
                type="text"
                value={checkInNote}
                onChange={(e) => setCheckInNote(e.target.value)}
                placeholder="Optional reflection for today's check-in..."
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-xs"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleLogCheckIn(true)}
                  className="min-h-[44px] rounded-xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold cursor-pointer"
                >
                  Log No-Spend Day
                </button>
                <button
                  type="button"
                  onClick={() => handleLogCheckIn(false)}
                  className="min-h-[44px] rounded-xl bg-[var(--v-surface-2)] text-xs font-semibold cursor-pointer"
                >
                  Log Weekly Check-In
                </button>
              </div>
            </div>
          </div>

          <div className="vault-card rounded-[22px] p-5 space-y-4">
            <h2 className="text-[16px] font-semibold">Personal Challenges</h2>
            <div className="flex flex-wrap gap-2">
              {[
                { title: 'Complete 7 no-spend days', kind: 'no_spend_days' as const, targetValue: 7 },
                { title: 'Save $1,000', kind: 'save_amount' as const, targetValue: 1000 },
                { title: 'Reduce dining by 20%', kind: 'reduce_category' as const, targetValue: 20 },
              ].map((preset) => (
                <button
                  key={preset.title}
                  type="button"
                  onClick={() =>
                    commit(
                      (prev) => ({
                        ...prev,
                        challenges: [
                          {
                            id: makeId('chl'),
                            workspaceId: wsId,
                            title: preset.title,
                            kind: preset.kind,
                            targetValue: preset.targetValue,
                            currentValue: 0,
                            completed: false,
                            createdAt: new Date().toISOString(),
                          },
                          ...prev.challenges,
                        ],
                      }),
                      `Started challenge "${preset.title}"`
                    )
                  }
                  className="min-h-[36px] px-3 rounded-xl bg-[var(--v-surface-2)] text-xs font-medium cursor-pointer"
                >
                  + {preset.title}
                </button>
              ))}
            </div>

            {state.challenges
              .filter((c) => c.workspaceId === wsId)
              .map((ch) => (
                <div key={ch.id} className="p-3.5 rounded-2xl bg-[var(--v-surface-2)] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Award size={18} className={ch.completed ? 'text-[var(--v-positive)]' : 'text-[var(--v-text-muted)]'} />
                    <div>
                      <div className="text-sm font-medium">{ch.title}</div>
                      <div className="text-xs text-[var(--v-text-muted)] tabular-nums">
                        Progress: {ch.currentValue} / {ch.targetValue} {ch.completed ? '· Completed' : ''}
                      </div>
                    </div>
                  </div>
                  {!ch.completed && (
                    <button
                      type="button"
                      onClick={() =>
                        commit((prev) => ({
                          ...prev,
                          challenges: prev.challenges.map((item) =>
                            item.id === ch.id
                              ? {
                                  ...item,
                                  currentValue: Math.min(item.targetValue, item.currentValue + 1),
                                  completed: item.currentValue + 1 >= item.targetValue,
                                }
                              : item
                          ),
                        }))
                      }
                      className="min-h-[34px] px-3 rounded-lg bg-[var(--v-surface)] text-xs font-semibold cursor-pointer"
                    >
                      +1
                    </button>
                  )}
                </div>
              ))}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!challengeTitle.trim()) return;
                commit(
                  (prev) => ({
                    ...prev,
                    challenges: [
                      {
                        id: makeId('chl'),
                        workspaceId: wsId,
                        title: challengeTitle.trim(),
                        kind: 'no_spend_days',
                        targetValue: Math.max(1, parseInt(challengeTarget, 10) || 7),
                        currentValue: 0,
                        completed: false,
                        createdAt: new Date().toISOString(),
                      },
                      ...prev.challenges,
                    ],
                  }),
                  'Custom challenge added'
                );
                setChallengeTitle('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={challengeTitle}
                onChange={(e) => setChallengeTitle(e.target.value)}
                placeholder="Custom challenge..."
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] text-xs"
              />
              <input
                type="number"
                min={1}
                value={challengeTarget}
                onChange={(e) => setChallengeTarget(e.target.value)}
                className="w-20 min-h-[42px] px-2.5 rounded-xl bg-[var(--v-surface-2)] border border-[var(--v-border)] text-xs tabular-nums"
              />
              <button
                type="submit"
                className="px-4 min-h-[42px] rounded-xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold cursor-pointer"
              >
                Add
              </button>
            </form>
          </div>
        </div>
      )}

      {/* DATA & PRIVACY TAB */}
      {tab === 'data' && (
        <div className="space-y-5">
          {/* AI Consent & Security Notice */}
          <div className="vault-card rounded-[22px] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Shield size={17} />
              <h2 className="text-[16px] font-semibold">Privacy & AI Permissions</h2>
            </div>
            <label className="flex items-center justify-between p-3 rounded-2xl bg-[var(--v-surface-2)] cursor-pointer">
              <div>
                <div className="text-xs font-semibold">Share minimal financial summary with ATLAS AI</div>
                <div className="text-[11px] text-[var(--v-text-muted)]">
                  When disabled, ATLAS answers using local calculations only.
                </div>
              </div>
              <input
                type="checkbox"
                checked={state.theme.aiDataConsent}
                onChange={() =>
                  commit((prev) => ({
                    ...prev,
                    theme: { ...prev.theme, aiDataConsent: !prev.theme.aiDataConsent },
                  }))
                }
              />
            </label>
            <p className="text-[11px] text-[var(--v-text-muted)] leading-relaxed">
              VAULT is a personal budgeting and ledger instrument stored locally in your browser&apos;s IndexedDB. It does not custody real funds or initiate bank transfers.
            </p>
          </div>

          {/* Export / Backup / Restore */}
          <div className="vault-card rounded-[22px] p-5 space-y-3">
            <h2 className="text-[16px] font-semibold">Backup, Export & Import</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleExportCSV}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--v-surface-2)] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download size={14} /> Export Transactions (CSV)
              </button>
              <button
                type="button"
                onClick={handleExportJSON}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--v-surface-2)] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download size={14} /> Full Backup (JSON)
              </button>
              <label className="min-h-[44px] px-4 rounded-xl bg-[var(--v-surface-2)] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer">
                <FileUp size={14} /> Import CSV (With Preview)
                <input type="file" accept=".csv,text/csv" onChange={handleSelectCSV} className="sr-only" />
              </label>
              <label className="min-h-[44px] px-4 rounded-xl bg-[var(--v-surface-2)] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer">
                <Upload size={14} /> Restore JSON Backup
                <input type="file" accept=".json,application/json" onChange={handleRestoreJSON} className="sr-only" />
              </label>
            </div>

            {/* Validated CSV Import Preview */}
            {csvParsed && (
              <div className="mt-4 p-4 rounded-2xl bg-[var(--v-surface-2)] space-y-3">
                <div className="text-xs font-semibold">CSV Column Mapping & Duplicate Review</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      ['dateCol', 'Date'],
                      ['merchantCol', 'Merchant'],
                      ['amountCol', 'Amount'],
                      ['typeCol', 'Type (opt)'],
                    ] as const
                  ).map(([field, label]) => (
                    <div key={field}>
                      <label className="block text-[10px] text-[var(--v-text-muted)] mb-1">{label}</label>
                      <select
                        value={csvMapping[field]}
                        onChange={(e) =>
                          updateCsvMapping({ ...csvMapping, [field]: parseInt(e.target.value, 10) })
                        }
                        className="w-full min-h-[36px] px-2 rounded-lg bg-[var(--v-surface)] border border-[var(--v-border)] text-xs"
                      >
                        {field === 'typeCol' && <option value={-1}>Auto</option>}
                        {csvParsed.headers.map((h, i) => (
                          <option key={`${h}-${i}`} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>

                <div className="max-h-48 overflow-y-auto divide-y divide-[var(--v-border)]">
                  {csvCandidates.map((row) => (
                    <label
                      key={row.rowIndex}
                      className="py-2 flex items-center justify-between gap-2 text-xs cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) =>
                            setCsvCandidates((prev) =>
                              prev.map((c) => (c.rowIndex === row.rowIndex ? { ...c, selected: e.target.checked } : c))
                            )
                          }
                        />
                        <span className="truncate">
                          {row.date} · {row.merchant}
                        </span>
                        {row.possibleDuplicate && (
                          <span className="text-[10px] font-semibold text-[var(--v-warning)]">Possible duplicate</span>
                        )}
                      </div>
                      <span className="font-semibold tabular-nums">
                        {formatMoney(row.amountCents, state.user.currency)}
                      </span>
                    </label>
                  ))}
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={commitCsvImport}
                    className="flex-1 min-h-[42px] rounded-xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-xs font-semibold cursor-pointer"
                  >
                    Import {csvCandidates.filter((c) => c.selected).length} Selected Row(s)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCsvParsed(null);
                      setCsvCandidates([]);
                    }}
                    className="px-4 min-h-[42px] rounded-xl bg-[var(--v-surface)] text-xs font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Audit History */}
          <div className="vault-card rounded-[22px] p-5 space-y-3">
            <h2 className="text-[16px] font-semibold">Recent Audit History</h2>
            {state.auditLog.length === 0 ? (
              <p className="text-xs text-[var(--v-text-muted)]">No audit events logged yet.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {state.auditLog.slice(0, 12).map((ev) => (
                  <div key={ev.id} className="text-xs flex items-center justify-between gap-2">
                    <span className="truncate">{ev.summary}</span>
                    <span className="text-[11px] text-[var(--v-text-muted)] shrink-0 tabular-nums">
                      {ev.timestamp.slice(0, 10)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Danger Zone: Reset Local Vault */}
          <div className="vault-card rounded-[22px] p-5 space-y-3">
            <h2 className="text-[16px] font-semibold text-[var(--v-negative)]">Clear Local Data</h2>
            <p className="text-xs text-[var(--v-text-muted)]">
              Permanently erases all local IndexedDB records and returns to onboarding.
            </p>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="min-h-[42px] px-4 rounded-xl border border-[var(--v-negative)] text-[var(--v-negative)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 size={14} /> Erase Local Vault
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    void resetAllData();
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-[var(--v-negative)] text-white text-xs font-semibold cursor-pointer"
                >
                  Confirm Permanent Erase
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[42px] px-4 rounded-xl bg-[var(--v-surface-2)] text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add Account Sheet */}
      <BottomSheet open={addAccountOpen} onClose={() => setAddAccountOpen(false)} title="Add Financial Account">
        <form onSubmit={handleAddAccount} className="space-y-4">
          <div>
            <label className="block text-xs text-[var(--v-text-muted)] mb-1">Account name</label>
            <input
              type="text"
              value={accName}
              onChange={(e) => setAccName(e.target.value)}
              placeholder="e.g. High-Yield Savings"
              className="w-full min-h-[46px] px-4 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[var(--v-text-muted)] mb-1">Type</label>
              <select
                value={accType}
                onChange={(e) => setAccType(e.target.value as 'checking' | 'savings' | 'cash' | 'credit')}
                className="w-full min-h-[44px] px-3 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm"
              >
                <option value="checking">Checking</option>
                <option value="savings">Savings</option>
                <option value="cash">Cash</option>
                <option value="credit">Credit</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--v-text-muted)] mb-1">Opening balance</label>
              <input
                type="text"
                inputMode="decimal"
                value={accBalance}
                onChange={(e) => setAccBalance(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[var(--v-surface-2)] border border-[var(--v-border)] text-sm tabular-nums"
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-[var(--v-action)] text-[var(--v-action-fg)] text-sm font-semibold cursor-pointer"
          >
            Save Account
          </button>
        </form>
      </BottomSheet>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { ArrowLeft, Download, Search } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import type { Transaction } from '../types/vault';
import { formatMoney } from '../engine/ledger';
import { exportTransactionsToCSV } from '../persistence/db';
import { SilverAsset } from './SilverAsset';

interface TransactionsHistoryScreenProps {
  initialEnvelopeId?: string;
  onBack: () => void;
  onSelectTransaction: (tx: Transaction) => void;
}

export const TransactionsHistoryScreen: React.FC<TransactionsHistoryScreenProps> = ({
  initialEnvelopeId,
  onBack,
  onSelectTransaction,
}) => {
  const { state } = useVault();
  const wsId = state.activeWorkspaceId;
  const currency = state.user.currency || 'USD';
  const hide = state.theme.hideBalances;

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'expense' | 'income' | 'transfer'>('all');
  const [envelopeFilter, setEnvelopeFilter] = useState(initialEnvelopeId || '');

  const envMap = useMemo(() => new Map(state.envelopes.map((e) => [e.id, e])), [state.envelopes]);
  const wsEnvs = state.envelopes.filter((e) => e.workspaceId === wsId);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    return state.transactions
      .filter((tx) => tx.workspaceId === wsId)
      .filter((tx) => {
        if (typeFilter === 'expense') return tx.type === 'expense' || tx.type === 'refund';
        if (typeFilter === 'income') return tx.type === 'income';
        if (typeFilter === 'transfer') return tx.type === 'envelope_transfer' || tx.type === 'account_transfer';
        return true;
      })
      .filter((tx) => (!envelopeFilter ? true : tx.envelopeId === envelopeFilter || tx.toEnvelopeId === envelopeFilter))
      .filter((tx) => {
        if (!q) return true;
        const envName = tx.envelopeId ? envMap.get(tx.envelopeId)?.name.toLowerCase() ?? '' : '';
        return (
          tx.merchant.toLowerCase().includes(q) ||
          (tx.note?.toLowerCase().includes(q) ?? false) ||
          envName.includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [state.transactions, wsId, typeFilter, envelopeFilter, query, envMap]);

  const handleExportCSV = () => {
    const csv = exportTransactionsToCSV(state);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vault-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 pb-8">
      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-2 -ml-2 inline-flex items-center gap-1.5 text-sm font-medium cursor-pointer"
        >
          <ArrowLeft size={18} /> Back
        </button>
        <button
          type="button"
          onClick={handleExportCSV}
          className="min-h-[40px] px-3.5 rounded-xl vault-card text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download size={14} /> Export CSV
        </button>
      </div>

      <div>
        <h1 className="text-[26px] font-semibold tracking-tight">Transaction Ledger</h1>
        <p className="text-xs text-[var(--v-text-muted)]">{filtered.length} matching entries</p>
      </div>

      {/* Filters */}
      <div className="space-y-3">
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--v-text-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search merchant, note, or envelope..."
            className="w-full min-h-[46px] pl-10 pr-4 rounded-2xl bg-[var(--v-surface)] border border-[var(--v-border)] text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-[var(--v-surface)] border border-[var(--v-border)]">
            {(['all', 'expense', 'income', 'transfer'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-medium capitalize cursor-pointer ${
                  typeFilter === t ? 'bg-[var(--v-surface-2)] text-[var(--v-text)] font-semibold' : 'text-[var(--v-text-muted)]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by envelope"
            value={envelopeFilter}
            onChange={(e) => setEnvelopeFilter(e.target.value)}
            className="min-h-[42px] px-3 rounded-xl bg-[var(--v-surface)] border border-[var(--v-border)] text-xs"
          >
            <option value="">All envelopes</option>
            {wsEnvs.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Ledger List */}
      <div className="vault-card rounded-[20px] divide-y divide-[var(--v-border)]">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--v-text-muted)]">
            No transactions match your current filters.
          </div>
        ) : (
          filtered.map((tx) => {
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
                className="w-full px-4 py-3.5 flex items-center gap-3 text-left hover:bg-[var(--v-surface-2)]/50 transition-colors cursor-pointer"
              >
                <SilverAsset id={iconId} size={38} shadow={false} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{tx.merchant}</div>
                  <div className="text-xs text-[var(--v-text-muted)] truncate">
                    {tx.date}
                    {env ? ` · ${env.name}` : ''}
                    {tx.note ? ` · ${tx.note}` : ''}
                  </div>
                </div>
                <div
                  className={`text-sm font-semibold tabular-nums shrink-0 ${
                    isPositive ? 'text-[var(--v-positive)]' : isTransfer ? 'text-[var(--v-text-muted)]' : ''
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
          })
        )}
      </div>
    </div>
  );
};

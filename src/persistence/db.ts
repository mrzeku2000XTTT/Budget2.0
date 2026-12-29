import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Transaction, VaultState } from '../types/vault';
import { createEmptyVaultState } from '../engine/actions';
import { parseCurrencyToCents } from '../engine/ledger';

const DB_NAME = 'vault_finance_db';
const DB_VERSION = 1;
const STORE_NAME = 'vault_state';
const STATE_KEY = 'primary';

interface VaultDB extends DBSchema {
  vault_state: {
    key: string;
    value: VaultState;
  };
}

let dbPromise: Promise<IDBPDatabase<VaultDB>> | null = null;

function getDB(): Promise<IDBPDatabase<VaultDB>> {
  if (!dbPromise) {
    dbPromise = openDB<VaultDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      },
    });
  }
  return dbPromise;
}

export function migrateState(raw: Partial<VaultState> | null | undefined): VaultState {
  const base = createEmptyVaultState();
  if (!raw || typeof raw !== 'object') return base;
  return {
    ...base,
    ...raw,
    schemaVersion: 1,
    user: { ...base.user, ...(raw.user || {}) },
    theme: { ...base.theme, ...(raw.theme || {}) },
    envelopeGroups: raw.envelopeGroups?.length ? raw.envelopeGroups : base.envelopeGroups,
    workspaces: raw.workspaces?.length ? raw.workspaces : base.workspaces,
  };
}

export async function loadVaultState(): Promise<VaultState> {
  try {
    if (typeof indexedDB !== 'undefined') {
      const db = await getDB();
      const stored = await db.get(STORE_NAME, STATE_KEY);
      if (stored) return migrateState(stored);
    }
  } catch {
    // Fallback to localStorage if IndexedDB is unavailable in restricted context
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem('vault_state_v1');
      if (raw) return migrateState(JSON.parse(raw) as Partial<VaultState>);
    }
  } catch {
    // ignore
  }
  return createEmptyVaultState();
}

export async function saveVaultState(state: VaultState): Promise<void> {
  try {
    if (typeof indexedDB !== 'undefined') {
      const db = await getDB();
      await db.put(STORE_NAME, state, STATE_KEY);
    }
  } catch {
    // ignore and mirror to localStorage
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('vault_state_v1', JSON.stringify(state));
    }
  } catch {
    // ignore quota errors
  }
}

export async function clearVaultState(): Promise<void> {
  try {
    if (typeof indexedDB !== 'undefined') {
      const db = await getDB();
      await db.delete(STORE_NAME, STATE_KEY);
    }
  } catch {
    // ignore
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('vault_state_v1');
    }
  } catch {
    // ignore
  }
}

// ============================================================
// CSV & JSON EXPORT / VALIDATED CSV IMPORT
// ============================================================

function escapeCsvCell(val: string): string {
  // Neutralize CSV formula injection on export as well as quoting commas/quotes
  const sanitized = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
  if (/[",\n\r]/.test(sanitized)) {
    return `"${sanitized.replace(/"/g, '""')}"`;
  }
  return sanitized;
}

export function exportTransactionsToCSV(state: VaultState): string {
  const envMap = new Map(state.envelopes.map((e) => [e.id, e.name]));
  const accMap = new Map(state.accounts.map((a) => [a.id, a.name]));
  const header = ['Date', 'Type', 'Merchant', 'Amount', 'Envelope', 'Account', 'Note'];
  const rows = state.transactions
    .filter((t) => t.workspaceId === state.activeWorkspaceId)
    .map((tx) => [
      tx.date,
      tx.type,
      tx.merchant,
      (tx.amountCents / 100).toFixed(2),
      tx.envelopeId ? envMap.get(tx.envelopeId) ?? '' : '',
      tx.accountId ? accMap.get(tx.accountId) ?? '' : '',
      tx.note ?? '',
    ]);
  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

export interface ParsedCsvData {
  headers: string[];
  rows: string[][];
}

export function parseCSV(text: string): ParsedCsvData {
  const lines: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i++;
      currentRow.push(currentCell.trim());
      if (currentRow.some((c) => c.length > 0)) {
        lines.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }
  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((c) => c.length > 0)) lines.push(currentRow);
  }

  if (lines.length === 0) return { headers: [], rows: [] };
  return { headers: lines[0], rows: lines.slice(1) };
}

export interface CsvImportCandidate {
  rowIndex: number;
  date: string;
  merchant: string;
  amountCents: number;
  type: 'income' | 'expense';
  note?: string;
  possibleDuplicate: boolean;
  selected: boolean;
}

export function mapCsvRowsToCandidates(
  parsed: ParsedCsvData,
  mapping: { dateCol: number; merchantCol: number; amountCol: number; typeCol?: number; noteCol?: number },
  existingTransactions: Transaction[],
  workspaceId: string
): CsvImportCandidate[] {
  const results: CsvImportCandidate[] = [];
  for (let idx = 0; idx < parsed.rows.length; idx++) {
    const row = parsed.rows[idx];
    const rawDate = row[mapping.dateCol] || '';
    const rawMerchant = row[mapping.merchantCol] || 'Imported Transaction';
    const rawAmount = row[mapping.amountCol] || '0';
    const rawType = mapping.typeCol !== undefined && mapping.typeCol >= 0 ? (row[mapping.typeCol] || '').toLowerCase() : '';
    const rawNote = mapping.noteCol !== undefined && mapping.noteCol >= 0 ? row[mapping.noteCol] : undefined;

    const signedCents = parseCurrencyToCents(rawAmount);
    if (signedCents === 0) continue;

    // Normalize YYYY-MM-DD
    const dateMatch = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
    let normalizedDate = '';
    if (dateMatch) {
      normalizedDate = `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`;
    } else {
      const parsedDate = new Date(rawDate);
      if (Number.isNaN(parsedDate.getTime())) continue;
      normalizedDate = parsedDate.toISOString().slice(0, 10);
    }

    const type: 'income' | 'expense' =
      rawType.includes('income') || rawType.includes('credit') || rawType.includes('deposit')
        ? 'income'
        : rawType.includes('expense') || rawType.includes('debit')
        ? 'expense'
        : signedCents > 0 && rawAmount.trim().startsWith('+')
        ? 'income'
        : signedCents < 0
        ? 'expense'
        : 'expense';

    const absCents = Math.abs(signedCents);
    const possibleDuplicate = existingTransactions.some(
      (tx) =>
        tx.workspaceId === workspaceId &&
        tx.date === normalizedDate &&
        tx.amountCents === absCents &&
        tx.merchant.toLowerCase().trim() === rawMerchant.toLowerCase().trim()
    );

    results.push({
      rowIndex: idx,
      date: normalizedDate,
      merchant: rawMerchant,
      amountCents: absCents,
      type,
      note: rawNote || undefined,
      possibleDuplicate,
      selected: !possibleDuplicate,
    });
  }
  return results;
}

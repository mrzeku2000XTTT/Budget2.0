import type { AssetId } from '../types/vault';

export interface AssetDescriptor {
  id: AssetId;
  label: string;
  category: 'envelope' | 'system';
  fallbackIcon: string;
}

export const ASSET_REGISTRY: Record<AssetId, AssetDescriptor> = {
  housing: { id: 'housing', label: 'Housing', category: 'envelope', fallbackIcon: 'Home' },
  groceries: { id: 'groceries', label: 'Groceries', category: 'envelope', fallbackIcon: 'ShoppingBasket' },
  coffee: { id: 'coffee', label: 'Dining & Coffee', category: 'envelope', fallbackIcon: 'Coffee' },
  fuel: { id: 'fuel', label: 'Gas & Fuel', category: 'envelope', fallbackIcon: 'Fuel' },
  shopping: { id: 'shopping', label: 'Shopping', category: 'envelope', fallbackIcon: 'ShoppingBag' },
  utilities: { id: 'utilities', label: 'Utilities', category: 'envelope', fallbackIcon: 'Zap' },
  phone: { id: 'phone', label: 'Phone & Internet', category: 'envelope', fallbackIcon: 'Smartphone' },
  car: { id: 'car', label: 'Transportation', category: 'envelope', fallbackIcon: 'Car' },
  savings: { id: 'savings', label: 'Personal Savings', category: 'envelope', fallbackIcon: 'PiggyBank' },
  travel: { id: 'travel', label: 'Vacation & Travel', category: 'envelope', fallbackIcon: 'Briefcase' },
  emergency: { id: 'emergency', label: 'Emergency Fund', category: 'envelope', fallbackIcon: 'ShieldPlus' },
  coins: { id: 'coins', label: 'Income & Cash', category: 'envelope', fallbackIcon: 'Coins' },

  sealed: { id: 'sealed', label: 'Closed Envelope', category: 'system', fallbackIcon: 'Mail' },
  funded: { id: 'funded', label: 'Funded Envelope', category: 'system', fallbackIcon: 'MailOpen' },
  empty: { id: 'empty', label: 'Empty Envelope', category: 'system', fallbackIcon: 'Inbox' },
  complete: { id: 'complete', label: 'Completed Envelope', category: 'system', fallbackIcon: 'MailCheck' },
  assistant: { id: 'assistant', label: 'ATLAS Assistant', category: 'system', fallbackIcon: 'Bot' },
  household: { id: 'household', label: 'Household', category: 'system', fallbackIcon: 'Users' },
  subscriptions: { id: 'subscriptions', label: 'Subscriptions', category: 'system', fallbackIcon: 'Repeat' },
  forecast: { id: 'forecast', label: 'Cash Flow Forecast', category: 'system', fallbackIcon: 'TrendingUp' },
  payday: { id: 'payday', label: 'Payday Calendar', category: 'system', fallbackIcon: 'Calendar' },
  reminder: { id: 'reminder', label: 'Financial Reminders', category: 'system', fallbackIcon: 'Bell' },
  goal: { id: 'goal', label: 'Savings Target', category: 'system', fallbackIcon: 'Target' },
  theme: { id: 'theme', label: 'Appearance', category: 'system', fallbackIcon: 'Palette' },
};

export const ENVELOPE_ICON_OPTIONS: AssetId[] = [
  'housing',
  'groceries',
  'coffee',
  'fuel',
  'shopping',
  'utilities',
  'phone',
  'car',
  'savings',
  'travel',
  'emergency',
  'coins',
  'goal',
  'subscriptions',
  'household',
];

export function resolveAssetPath(id: AssetId, themePack = 'silver'): string {
  return `/assets/${themePack}/${id}.png`;
}

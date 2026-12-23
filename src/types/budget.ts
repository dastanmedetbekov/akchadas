export type Language = 'ru' | 'en';
export type ThemeMode = 'obsidian' | 'midnight' | 'amoled' | 'paper' | 'sand';
export type AccentColor = 'emerald' | 'blue' | 'violet' | 'amber' | 'rose' | 'cyan' | 'mono';

export type AccountType = 'cash' | 'debit' | 'credit' | 'savings' | 'investment';
export type TransactionType = 'expense' | 'income' | 'transfer';
export type BudgetBucket = 'need' | 'want' | 'savings';
export type RecurrenceFrequency = 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';
export type DebtDirection = 'owe' | 'owed';

export interface SyncEntity {
  id: string;
  updatedAt: number;
  deleted?: boolean;
}

export interface Account extends SyncEntity {
  name: string;
  type: AccountType;
  currency: string;
  initialBalance: number;
  creditLimit?: number;
  color: string;
  icon: string;
  includeInNetWorth: boolean;
  archived?: boolean;
}

export interface Category extends SyncEntity {
  nameEn: string;
  nameRu: string;
  type: 'expense' | 'income';
  bucket: BudgetBucket;
  color: string;
  icon: string;
  keywords: string[];
}

export interface Transaction extends SyncEntity {
  type: TransactionType;
  amount: number;
  currency: string;
  accountId: string; // empty string allowed when user has no accounts yet
  toAccountId?: string;
  toAmount?: number;
  categoryId?: string;
  date: string; // YYYY-MM-DD
  description: string;
  notes?: string;
  tags: string[];
  recurringId?: string;
  goalId?: string;
  receiptId?: string; // duplicate prevention for bank receipts
  bankName?: string;  // e.g. MBank, DemirBank
}

export interface BudgetLimit extends SyncEntity {
  month: string; // YYYY-MM
  categoryId: string;
  amount: number;
  rollover: boolean;
}

export interface RecurringRule extends SyncEntity {
  title: string;
  type: 'expense' | 'income';
  amount: number;
  currency: string;
  accountId: string;
  categoryId: string;
  frequency: RecurrenceFrequency;
  nextDueDate: string;
  autoPost: boolean;
  active: boolean;
  lastPaidDate?: string;
}

export interface SavingsGoal extends SyncEntity {
  name: string;
  targetAmount: number;
  currentAmount: number;
  currency: string;
  deadline?: string;
  color: string;
  icon: string;
  linkedAccountId?: string;
}

export interface DebtItem extends SyncEntity {
  person: string;
  direction: DebtDirection;
  totalAmount: number;
  paidAmount: number;
  currency: string;
  dueDate?: string;
  notes?: string;
  settled: boolean;
}

export interface SavedQrCode extends SyncEntity {
  title: string;
  kind: 'mine' | 'saved';
  payload: string;
  person?: string;
  bankName?: string;
  color: string;
  notes?: string;
}

export interface QuickTemplate extends SyncEntity {
  title: string;
  type: 'expense' | 'income';
  amount: number;
  currency: string;
  categoryId?: string;
  accountId?: string;
  icon?: string;
  color?: string;
}

export interface BudgetPreferences {
  language: Language;
  theme: ThemeMode;
  accentColor?: AccentColor;
  baseCurrency: string;
  exchangeRates: Record<string, number>;
  ratesUpdatedAt?: number;
  monthlyIncomeTarget: number;
  enableQrVault?: boolean;
  enableBusTracker?: boolean;
  busRouteMap?: Record<string, string>;
  hideBalances?: boolean;
  enableReminders?: boolean;
  merchantRules?: Record<string, string>;
  ruleTargets: {
    need: number;
    want: number;
    savings: number;
  };
  updatedAt: number;
}

export interface GitSyncConfig {
  enabled: boolean;
  repoUrl: string;
  branch: string;
  username: string;
  token: string;
  authorName: string;
  authorEmail: string;
  encryptionPassphrase: string;
  autoSyncOnChange: boolean;
  filePath: string;
}

export interface WifiSyncConfig {
  peerUrl: string;
  peerToken: string;
  serverPort: number;
  serverToken: string;
}

export interface SyncLogEntry {
  id: string;
  timestamp: number;
  channel: 'git' | 'wifi' | 'qr' | 'file';
  status: 'success' | 'error' | 'info';
  message: string;
}

export interface LocalSyncSettings {
  deviceId: string;
  deviceName: string;
  git: GitSyncConfig;
  wifi: WifiSyncConfig;
  lastGitSyncAt?: number;
  lastWifiSyncAt?: number;
  logs: SyncLogEntry[];
}

export interface BudgetDocument {
  schemaVersion: number;
  lastModifiedAt: number;
  lastModifiedBy: string;
  preferences: BudgetPreferences;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: BudgetLimit[];
  recurring: RecurringRule[];
  goals: SavingsGoal[];
  debts: DebtItem[];
  savedQrs?: SavedQrCode[];
  quickTemplates?: QuickTemplate[];
}

export interface QRTransferBundle {
  v: 1;
  ts: number;
  device?: string;
  git?: Partial<GitSyncConfig>;
  wifi?: {
    peerUrl: string;
    peerToken: string;
  };
  prefs?: {
    baseCurrency?: string;
    language?: Language;
  };
}

export interface SharedReceiptPayload {
  mimeType: string;
  fileName?: string;
  base64?: string;
  text?: string;
}

export type ActiveTab = 'dashboard' | 'transactions' | 'budget' | 'accounts' | 'settings' | 'qrVault' | 'buses';
export type AccountsSubTab = 'accounts' | 'debts' | 'recurring' | 'goals';
export type SettingsSubView = 'hub' | 'sync' | 'smart' | 'qrVault' | 'buses';

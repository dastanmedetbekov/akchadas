import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AccentColor,
  Account,
  BudgetDocument,
  BudgetLimit,
  BudgetPreferences,
  Category,
  DebtItem,
  Language,
  LocalSyncSettings,
  QuickTemplate,
  RecurrenceFrequency,
  RecurringRule,
  SavedQrCode,
  SavingsGoal,
  SyncLogEntry,
  ThemeMode,
  Transaction,
} from '../types/budget';
import {
  createDefaultCategories,
  createDefaultSyncSettings,
  createEmptyDocument,
  uid,
} from './defaultData';
import { mergeBudgetDocuments } from './mergeEngine';
import { compute3MonthCategoryAverages, computeMonthTotals, computeNetWorth, activeItems, normalizeMerchantKey } from '../engine/smartAnalytics';
import { fetchLiveExchangeRates } from '../engine/exchangeRates';
import {
  detectPlatform,
  getDesktopApiBase,
  probeDesktopBackend,
  ReminderNative,
  WidgetBridgeNative,
  type RuntimePlatform,
  type WifiServerStatus,
} from '../engine/sync/platform';
import { syncWithGit } from '../engine/sync/gitSync';
import {
  getWifiServerStatus,
  pollIncomingWifiMerge,
  pushSnapshotToLocalWifiServer,
  startWifiServer,
  stopWifiServer,
  syncWithWifiPeer,
} from '../engine/sync/wifiSync';
import { CURRENCIES, currentMonthKey, formatMoney, getTranslations, shiftMonth, todayIso, type Translations } from '../i18n';

const DOC_STORAGE_KEY = 'akchadas_budget_doc_v2';
const SYNC_STORAGE_KEY = 'akchadas_sync_settings_v2';

const DARK_THEMES = new Set<ThemeMode>(['obsidian', 'midnight', 'amoled']);
const THEME_META_COLOR: Record<ThemeMode, string> = {
  obsidian: '#090B0F',
  midnight: '#0A1020',
  amoled: '#000000',
  paper: '#F5F7FA',
  sand: '#F6F2E9',
};

export function normalizeTheme(raw: unknown): ThemeMode {
  if (raw === 'dark') return 'obsidian';
  if (raw === 'light') return 'paper';
  if (raw === 'obsidian' || raw === 'midnight' || raw === 'amoled' || raw === 'paper' || raw === 'sand') {
    return raw;
  }
  return 'obsidian';
}

export function normalizeAccent(raw: unknown): AccentColor {
  if (
    raw === 'emerald' ||
    raw === 'blue' ||
    raw === 'violet' ||
    raw === 'amber' ||
    raw === 'rose' ||
    raw === 'cyan' ||
    raw === 'mono'
  ) {
    return raw;
  }
  return 'emerald';
}

function advanceDueDate(isoDate: string, freq: RecurrenceFrequency): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  switch (freq) {
    case 'daily':
      dt.setDate(dt.getDate() + 1);
      break;
    case 'weekly':
      dt.setDate(dt.getDate() + 7);
      break;
    case 'biweekly':
      dt.setDate(dt.getDate() + 14);
      break;
    case 'monthly':
      dt.setMonth(dt.getMonth() + 1);
      break;
    case 'yearly':
      dt.setFullYear(dt.getFullYear() + 1);
      break;
  }
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

interface BudgetContextValue {
  doc: BudgetDocument;
  syncSettings: LocalSyncSettings;
  platform: RuntimePlatform;
  selectedMonth: string;
  setSelectedMonth: (ym: string) => void;
  t: Translations;
  lang: Language;
  theme: ThemeMode;
  accentColor: AccentColor;
  isDarkTheme: boolean;
  wifiStatus: WifiServerStatus;
  isSyncing: boolean;
  isUpdatingRates: boolean;
  toast: { id: string; text: string; tone: 'success' | 'error' | 'info' } | null;
  showToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
  confirmDialog: { message: string; onConfirm: () => void } | null;
  requestConfirm: (message: string, onConfirm: () => void) => void;
  closeConfirm: () => void;

  // CRUD
  upsertTransaction: (tx: Omit<Transaction, 'id' | 'updatedAt'> & { id?: string }) => Transaction;
  addTransactionsBatch: (txs: (Omit<Transaction, 'id' | 'updatedAt'> & { id?: string })[]) => number;
  bulkUpdateTransactions: (ids: string[], patch: Partial<Pick<Transaction, 'categoryId' | 'accountId'>>) => number;
  bulkDeleteTransactions: (ids: string[]) => number;
  learnMerchantRules: (pairs: { description: string; categoryId: string }[]) => void;
  deleteTransaction: (id: string) => void;
  findTransactionByReceiptId: (receiptId: string) => Transaction | undefined;
  upsertAccount: (acc: Omit<Account, 'id' | 'updatedAt'> & { id?: string }) => Account;
  deleteAccount: (id: string) => void;
  upsertCategory: (cat: Omit<Category, 'id' | 'updatedAt'> & { id?: string }) => void;
  deleteCategory: (id: string) => void;
  setBudgetLimit: (categoryId: string, month: string, amount: number, rollover?: boolean) => void;
  deleteBudgetLimit: (id: string) => void;
  copyPreviousMonthBudgets: (targetMonth: string) => number;
  autoFillBudgetsFromAverage: (targetMonth: string) => number;
  upsertRecurring: (rule: Omit<RecurringRule, 'id' | 'updatedAt'> & { id?: string }) => void;
  deleteRecurring: (id: string) => void;
  markRecurringPaid: (id: string, override?: { amount?: number; accountId?: string; currency?: string }) => void;
  upsertGoal: (goal: Omit<SavingsGoal, 'id' | 'updatedAt'> & { id?: string }) => void;
  deleteGoal: (id: string) => void;
  contributeToGoal: (goalId: string, amount: number, fromAccountId?: string) => void;
  upsertDebt: (debt: Omit<DebtItem, 'id' | 'updatedAt'> & { id?: string }) => void;
  deleteDebt: (id: string) => void;
  recordDebtPayment: (debtId: string, amount: number, accountId?: string) => void;
  upsertSavedQr: (qr: Omit<SavedQrCode, 'id' | 'updatedAt'> & { id?: string }) => SavedQrCode;
  deleteSavedQr: (id: string) => void;
  upsertQuickTemplate: (tpl: Omit<QuickTemplate, 'id' | 'updatedAt'> & { id?: string }) => QuickTemplate;
  deleteQuickTemplate: (id: string) => void;
  updatePreferences: (patch: Partial<BudgetPreferences>) => void;
  refreshExchangeRates: () => Promise<boolean>;

  // Sync & Backup
  updateSyncSettings: (updater: (prev: LocalSyncSettings) => LocalSyncSettings) => void;
  addSyncLog: (channel: SyncLogEntry['channel'], status: SyncLogEntry['status'], message: string) => void;
  clearSyncLogs: () => void;
  runGitSync: (opts?: { silent?: boolean; cfgOverride?: LocalSyncSettings['git'] }) => Promise<boolean>;
  runWifiPeerSync: (overrideUrl?: string, overrideToken?: string) => Promise<boolean>;
  toggleWifiServer: () => Promise<void>;
  mergeIncomingDocument: (remote: BudgetDocument, sourceLabel: string) => { added: number; updated: number };
  clearAllData: () => void;
}

const BudgetContext = createContext<BudgetContextValue | null>(null);

function normalizeDocPrefs(doc: BudgetDocument): BudgetDocument {
  const existingCats = Array.isArray(doc.categories) ? doc.categories : [];
  const hasTransferFee = existingCats.some((c) => c.id === 'cat_transfer_fee');
  let categories = existingCats;
  if (!hasTransferFee) {
    const feeCat = createDefaultCategories(Date.now()).find((c) => c.id === 'cat_transfer_fee');
    if (feeCat) categories = [...existingCats, feeCat];
  }
  return {
    ...doc,
    categories,
    savedQrs: Array.isArray(doc.savedQrs) ? doc.savedQrs : [],
    quickTemplates: Array.isArray(doc.quickTemplates) ? doc.quickTemplates : [],
    preferences: {
      ...doc.preferences,
      theme: normalizeTheme(doc.preferences?.theme),
      accentColor: normalizeAccent(doc.preferences?.accentColor),
      merchantRules: doc.preferences?.merchantRules || {},
    },
  };
}

function loadInitialDoc(): BudgetDocument {
  try {
    const raw = localStorage.getItem(DOC_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BudgetDocument;
      if (parsed && Array.isArray(parsed.accounts) && Array.isArray(parsed.transactions)) {
        return normalizeDocPrefs(parsed);
      }
    }
  } catch {
    // ignore
  }
  return createEmptyDocument('ru', 'KGS');
}

function loadInitialSyncSettings(): LocalSyncSettings {
  try {
    const raw = localStorage.getItem(SYNC_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalSyncSettings;
      if (parsed && parsed.git && parsed.wifi) return parsed;
    }
  } catch {
    // ignore
  }
  return createDefaultSyncSettings();
}

export const BudgetProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [doc, setDoc] = useState<BudgetDocument>(loadInitialDoc);
  const [syncSettings, setSyncSettings] = useState<LocalSyncSettings>(loadInitialSyncSettings);
  const [platform, setPlatform] = useState<RuntimePlatform>(() => detectPlatform());
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [wifiStatus, setWifiStatus] = useState<WifiServerStatus>({
    running: false,
    ip: '',
    port: 38421,
    url: '',
    token: '',
  });
  const [isSyncing, setIsSyncing] = useState(false);
  const [isUpdatingRates, setIsUpdatingRates] = useState(false);
  const [toast, setToast] = useState<BudgetContextValue['toast']>(null);
  const [confirmDialog, setConfirmDialog] = useState<BudgetContextValue['confirmDialog']>(null);

  const requestConfirm = useCallback((message: string, onConfirm: () => void) => {
    setConfirmDialog({ message, onConfirm });
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmDialog(null);
  }, []);
  const hydratedRef = useRef(false);
  const [hydrated, setHydrated] = useState(false);
  const docRef = useRef(doc);
  docRef.current = doc;
  const syncRef = useRef(syncSettings);
  syncRef.current = syncSettings;
  const isSyncingRef = useRef(false);
  const pendingAutoSyncRef = useRef(false);
  const skipNextDocAutoSyncRef = useRef(false);
  const lastAutoPullAtRef = useRef(0);
  const lastGitCredsKeyRef = useRef('');
  const initialAutoSyncedRef = useRef(false);

  const theme = normalizeTheme(doc.preferences.theme);
  const accentColor = normalizeAccent(doc.preferences.accentColor);
  const isDarkTheme = DARK_THEMES.has(theme);

  const showToast = useCallback((text: string, tone: 'success' | 'error' | 'info' = 'info') => {
    const id = uid('toast');
    setToast({ id, text, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3600);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const isDesktop = await probeDesktopBackend();
      if (!active) return;
      const detected = isDesktop ? 'linux' : detectPlatform();
      setPlatform(detected);

      if (detected === 'linux') {
        try {
          const [docRes, syncRes] = await Promise.all([
            fetch(`${getDesktopApiBase()}/api/data`),
            fetch(`${getDesktopApiBase()}/api/sync-settings`),
          ]);
          if (docRes.ok) {
            const remote = await docRes.json();
            if (remote && Array.isArray(remote.accounts) && Array.isArray(remote.transactions)) {
              const norm = normalizeDocPrefs(remote);
              setDoc(norm);
              localStorage.setItem(DOC_STORAGE_KEY, JSON.stringify(norm));
            }
          }
          if (syncRes.ok) {
            const sData = await syncRes.json();
            if (sData && sData.git && sData.wifi) {
              setSyncSettings(sData);
              localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(sData));
            }
          }
        } catch {
          // ignore
        }
      }

      hydratedRef.current = true;
      setHydrated(true);
      try {
        const st = await getWifiServerStatus();
        if (active) setWifiStatus(st);
      } catch {
        // ignore
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Apply theme preset, accent palette, dark class & meta theme-color
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.accent = accentColor;
    root.dataset.privacy = doc.preferences.hideBalances ? '1' : '0';
    if (isDarkTheme) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.lang = doc.preferences.language;

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_META_COLOR[theme]);
  }, [theme, accentColor, isDarkTheme, doc.preferences.language, doc.preferences.hideBalances]);

  // Keep Android home-screen widget & local payment reminders in sync
  useEffect(() => {
    if (platform !== 'android' || !hydrated) return;
    const baseCur = doc.preferences.baseCurrency;
    const curLang = doc.preferences.language;
    const nw = computeNetWorth(doc);
    const mt = computeMonthTotals(doc, currentMonthKey());
    const heroAmt = nw.accountCount > 0 ? nw.netWorth : mt.net;

    WidgetBridgeNative.updateWidget({
      balanceText: formatMoney(heroAmt, baseCur, curLang),
      incomeText: `+${formatMoney(mt.income, baseCur, curLang, { compact: true })}`,
      expenseText: `−${formatMoney(mt.expense, baseCur, curLang, { compact: true })}`,
      hideBalances: Boolean(doc.preferences.hideBalances),
    }).catch(() => {});

    if (doc.preferences.enableReminders === false) {
      ReminderNative.clearReminders().catch(() => {});
      return;
    }

    const now = Date.now();
    const items: { id: number; title: string; body: string; triggerAtMs: number }[] = [];
    let nextId = 1001;

    for (const r of activeItems(doc.recurring)) {
      if (!r.active || !r.nextDueDate) continue;
      const [y, m, d] = r.nextDueDate.split('-').map(Number);
      const dueMs = new Date(y, (m || 1) - 1, d || 1, 10, 0, 0).getTime();
      const remindMs = dueMs - 24 * 60 * 60 * 1000;
      if (remindMs > now && remindMs < now + 30 * 24 * 60 * 60 * 1000) {
        items.push({
          id: nextId++,
          title: curLang === 'ru' ? `Завтра оплата: ${r.title}` : `Due tomorrow: ${r.title}`,
          body: formatMoney(r.amount, r.currency, curLang),
          triggerAtMs: remindMs,
        });
      }
    }

    for (const dItem of activeItems(doc.debts)) {
      if (dItem.settled || !dItem.dueDate) continue;
      const [y, m, d] = dItem.dueDate.split('-').map(Number);
      const dueMs = new Date(y, (m || 1) - 1, d || 1, 10, 0, 0).getTime();
      const remindMs = dueMs - 24 * 60 * 60 * 1000;
      if (remindMs > now && remindMs < now + 30 * 24 * 60 * 60 * 1000) {
        const rem = Math.max(0, dItem.totalAmount - dItem.paidAmount);
        items.push({
          id: nextId++,
          title: curLang === 'ru' ? `Долг: ${dItem.person}` : `Debt due: ${dItem.person}`,
          body: formatMoney(rem, dItem.currency, curLang),
          triggerAtMs: remindMs,
        });
      }
    }

    ReminderNative.syncReminders({ items: items.slice(0, 20) }).catch(() => {});
  }, [platform, hydrated, doc.lastModifiedAt, doc.preferences.hideBalances, doc.preferences.enableReminders, doc.preferences.language, doc.preferences.baseCurrency]);

  useEffect(() => {
    try {
      localStorage.setItem(DOC_STORAGE_KEY, JSON.stringify(doc));
    } catch {
      // ignore quota
    }
    if (!hydratedRef.current) return;
    pushSnapshotToLocalWifiServer(doc);
  }, [doc]);

  useEffect(() => {
    try {
      localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(syncSettings));
    } catch {
      // ignore
    }
    if (!hydratedRef.current) return;
    if (platform === 'linux') {
      fetch(`${getDesktopApiBase()}/api/sync-settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(syncSettings),
      }).catch(() => {});
    }
  }, [syncSettings, platform]);

  useEffect(() => {
    if (!wifiStatus.running) return;
    const timer = setInterval(async () => {
      const merged = await pollIncomingWifiMerge(docRef.current, syncRef.current.deviceId);
      if (merged) {
        setDoc(normalizeDocPrefs(merged));
        showToast(
          docRef.current.preferences.language === 'ru'
            ? 'Получены данные по Wi-Fi'
            : 'Received Wi-Fi sync update',
          'success'
        );
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [wifiStatus.running, showToast]);

  const addSyncLog = useCallback(
    (channel: SyncLogEntry['channel'], status: SyncLogEntry['status'], message: string) => {
      setSyncSettings((prev) => ({
        ...prev,
        logs: [
          { id: uid('log'), timestamp: Date.now(), channel, status, message },
          ...(prev.logs || []).slice(0, 49),
        ],
      }));
    },
    []
  );

  const clearSyncLogs = useCallback(() => {
    setSyncSettings((prev) => ({ ...prev, logs: [] }));
  }, []);

  const updateDoc = useCallback((updater: (prev: BudgetDocument) => BudgetDocument) => {
    setDoc((prev) => {
      const next = updater(prev);
      return {
        ...next,
        lastModifiedAt: Date.now(),
        lastModifiedBy: syncRef.current.deviceId,
      };
    });
  }, []);

  const upsertTransaction = useCallback(
    (tx: Omit<Transaction, 'id' | 'updatedAt'> & { id?: string }): Transaction => {
      const now = Date.now();
      const id = tx.id || uid('tx');
      const full: Transaction = { ...tx, id, updatedAt: now, deleted: false };
      updateDoc((prev) => {
        const exists = prev.transactions.some((x) => x.id === id);
        let nextPrefs = prev.preferences;
        if (full.type !== 'transfer' && full.categoryId && full.description.trim().length >= 3) {
          const key = normalizeMerchantKey(full.description);
          if (key.length >= 3 && prev.preferences.merchantRules?.[key] !== full.categoryId) {
            nextPrefs = {
              ...prev.preferences,
              merchantRules: { ...(prev.preferences.merchantRules || {}), [key]: full.categoryId },
              updatedAt: now,
            };
          }
        }
        return {
          ...prev,
          preferences: nextPrefs,
          transactions: exists
            ? prev.transactions.map((x) => (x.id === id ? full : x))
            : [full, ...prev.transactions],
        };
      });
      return full;
    },
    [updateDoc]
  );

  const learnMerchantRules = useCallback(
    (pairs: { description: string; categoryId: string }[]) => {
      if (pairs.length === 0) return;
      const now = Date.now();
      updateDoc((prev) => {
        const nextRules = { ...(prev.preferences.merchantRules || {}) };
        let changed = false;
        for (const p of pairs) {
          if (!p.categoryId || !p.description.trim()) continue;
          const key = normalizeMerchantKey(p.description);
          if (key.length >= 3 && nextRules[key] !== p.categoryId) {
            nextRules[key] = p.categoryId;
            changed = true;
          }
        }
        if (!changed) return prev;
        return {
          ...prev,
          preferences: { ...prev.preferences, merchantRules: nextRules, updatedAt: now },
        };
      });
    },
    [updateDoc]
  );

  const bulkUpdateTransactions = useCallback(
    (ids: string[], patch: Partial<Pick<Transaction, 'categoryId' | 'accountId'>>): number => {
      if (ids.length === 0) return 0;
      const idSet = new Set(ids);
      const now = Date.now();
      updateDoc((prev) => {
        const nextRules = { ...(prev.preferences.merchantRules || {}) };
        const nextTxs = prev.transactions.map((tx) => {
          if (!idSet.has(tx.id) || tx.deleted) return tx;
          const updated = { ...tx, ...patch, updatedAt: now };
          if (patch.categoryId && tx.type !== 'transfer' && tx.description.trim().length >= 3) {
            const key = normalizeMerchantKey(tx.description);
            if (key.length >= 3) nextRules[key] = patch.categoryId;
          }
          return updated;
        });
        return {
          ...prev,
          preferences: { ...prev.preferences, merchantRules: nextRules, updatedAt: now },
          transactions: nextTxs,
        };
      });
      return ids.length;
    },
    [updateDoc]
  );

  const bulkDeleteTransactions = useCallback(
    (ids: string[]): number => {
      if (ids.length === 0) return 0;
      const idSet = new Set(ids);
      const now = Date.now();
      updateDoc((prev) => ({
        ...prev,
        transactions: prev.transactions.map((tx) =>
          idSet.has(tx.id) ? { ...tx, deleted: true, updatedAt: now } : tx
        ),
      }));
      return ids.length;
    },
    [updateDoc]
  );

  const addTransactionsBatch = useCallback(
    (txs: (Omit<Transaction, 'id' | 'updatedAt'> & { id?: string })[]): number => {
      if (txs.length === 0) return 0;
      const now = Date.now();
      const built: Transaction[] = txs.map((tx, idx) => ({
        ...tx,
        id: tx.id || `${uid('tx')}_${idx}`,
        updatedAt: now + idx,
        deleted: false,
      }));
      updateDoc((prev) => ({
        ...prev,
        transactions: [...built, ...prev.transactions],
      }));
      return built.length;
    },
    [updateDoc]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      const now = Date.now();
      updateDoc((prev) => ({
        ...prev,
        transactions: prev.transactions.map((x) => (x.id === id ? { ...x, deleted: true, updatedAt: now } : x)),
      }));
    },
    [updateDoc]
  );

  const findTransactionByReceiptId = useCallback((receiptId: string): Transaction | undefined => {
    if (!receiptId.trim()) return undefined;
    const norm = receiptId.trim().toLowerCase();
    return docRef.current.transactions.find((x) => !x.deleted && x.receiptId?.toLowerCase() === norm);
  }, []);

  const upsertAccount = useCallback(
    (acc: Omit<Account, 'id' | 'updatedAt'> & { id?: string }): Account => {
      const now = Date.now();
      const id = acc.id || uid('acc');
      const full: Account = { ...acc, id, updatedAt: now, deleted: false };
      updateDoc((prev) => {
        const exists = prev.accounts.some((x) => x.id === id);
        return {
          ...prev,
          accounts: exists ? prev.accounts.map((x) => (x.id === id ? full : x)) : [...prev.accounts, full],
        };
      });
      return full;
    },
    [updateDoc]
  );

  const deleteAccount = useCallback(
    (id: string) => {
      const now = Date.now();
      updateDoc((prev) => ({
        ...prev,
        accounts: prev.accounts.map((x) => (x.id === id ? { ...x, deleted: true, updatedAt: now } : x)),
      }));
    },
    [updateDoc]
  );

  const upsertCategory = useCallback(
    (cat: Omit<Category, 'id' | 'updatedAt'> & { id?: string }) => {
      const now = Date.now();
      const id = cat.id || uid('cat');
      const full: Category = { ...cat, id, updatedAt: now, deleted: false };
      updateDoc((prev) => {
        const exists = prev.categories.some((x) => x.id === id);
        return {
          ...prev,
          categories: exists ? prev.categories.map((x) => (x.id === id ? full : x)) : [...prev.categories, full],
        };
      });
    },
    [updateDoc]
  );

  const deleteCategory = useCallback(
    (id: string) => {
      const now = Date.now();
      updateDoc((prev) => ({
        ...prev,
        categories: prev.categories.map((x) => (x.id === id ? { ...x, deleted: true, updatedAt: now } : x)),
      }));
    },
    [updateDoc]
  );

  const setBudgetLimit = useCallback(
    (categoryId: string, month: string, amount: number, rollover = false) => {
      const now = Date.now();
      updateDoc((prev) => {
        const existing = prev.budgets.find((b) => !b.deleted && b.categoryId === categoryId && b.month === month);
        if (existing) {
          return {
            ...prev,
            budgets: prev.budgets.map((b) =>
              b.id === existing.id ? { ...b, amount, rollover, updatedAt: now } : b
            ),
          };
        }
        const entry: BudgetLimit = {
          id: uid('bud'),
          month,
          categoryId,
          amount,
          rollover,
          updatedAt: now,
        };
        return { ...prev, budgets: [...prev.budgets, entry] };
      });
    },
    [updateDoc]
  );

  const deleteBudgetLimit = useCallback(
    (id: string) => {
      const now = Date.now();
      updateDoc((prev) => ({
        ...prev,
        budgets: prev.budgets.map((b) => (b.id === id ? { ...b, deleted: true, updatedAt: now } : b)),
      }));
    },
    [updateDoc]
  );

  const copyPreviousMonthBudgets = useCallback(
    (targetMonth: string): number => {
      const prevM = shiftMonth(targetMonth, -1);
      const prevBudgets = activeItems(docRef.current.budgets).filter((b) => b.month === prevM);
      if (prevBudgets.length === 0) return 0;
      const now = Date.now();
      updateDoc((prev) => {
        const nextBudgets = [...prev.budgets];
        for (const pb of prevBudgets) {
          const idx = nextBudgets.findIndex((b) => !b.deleted && b.month === targetMonth && b.categoryId === pb.categoryId);
          if (idx >= 0) {
            nextBudgets[idx] = { ...nextBudgets[idx], amount: pb.amount, rollover: pb.rollover, updatedAt: now };
          } else {
            nextBudgets.push({
              id: uid('bud'),
              month: targetMonth,
              categoryId: pb.categoryId,
              amount: pb.amount,
              rollover: pb.rollover,
              updatedAt: now,
            });
          }
        }
        return { ...prev, budgets: nextBudgets };
      });
      return prevBudgets.length;
    },
    [updateDoc]
  );

  const autoFillBudgetsFromAverage = useCallback(
    (targetMonth: string): number => {
      const avgs = compute3MonthCategoryAverages(docRef.current, targetMonth);
      const entries = Object.entries(avgs).filter(([, amt]) => amt > 0);
      if (entries.length === 0) return 0;
      const now = Date.now();
      updateDoc((prev) => {
        const nextBudgets = [...prev.budgets];
        for (const [categoryId, amount] of entries) {
          const idx = nextBudgets.findIndex((b) => !b.deleted && b.month === targetMonth && b.categoryId === categoryId);
          if (idx >= 0) {
            nextBudgets[idx] = { ...nextBudgets[idx], amount, updatedAt: now };
          } else {
            nextBudgets.push({
              id: uid('bud'),
              month: targetMonth,
              categoryId,
              amount,
              rollover: false,
              updatedAt: now,
            });
          }
        }
        return { ...prev, budgets: nextBudgets };
      });
      return entries.length;
    },
    [updateDoc]
  );

  const upsertRecurring = useCallback(
    (rule: Omit<RecurringRule, 'id' | 'updatedAt'> & { id?: string }) => {
      const now = Date.now();
      const id = rule.id || uid('rec');
      const full: RecurringRule = { ...rule, id, updatedAt: now, deleted: false };
      updateDoc((prev) => {
        const exists = prev.recurring.some((x) => x.id === id);
        return {
          ...prev,
          recurring: exists ? prev.recurring.map((x) => (x.id === id ? full : x)) : [...prev.recurring, full],
        };
      });
    },
    [updateDoc]
  );

  const deleteRecurring = useCallback(
    (id: string) => {
      const now = Date.now();
      updateDoc((prev) => ({
        ...prev,
        recurring: prev.recurring.map((x) => (x.id === id ? { ...x, deleted: true, updatedAt: now } : x)),
      }));
    },
    [updateDoc]
  );

  const markRecurringPaid = useCallback(
    (id: string, override?: { amount?: number; accountId?: string; currency?: string }) => {
      const rule = docRef.current.recurring.find((r) => r.id === id && !r.deleted);
      if (!rule) return;
      const now = Date.now();
      const today = todayIso();
      const payAmount = override?.amount && override.amount > 0 ? override.amount : rule.amount;
      const payAccountId = override?.accountId !== undefined ? override.accountId : rule.accountId;
      const payCurrency = override?.currency || rule.currency;
      const newTx: Transaction = {
        id: uid('tx'),
        type: rule.type,
        amount: Math.round(payAmount * 100) / 100,
        currency: payCurrency,
        accountId: payAccountId,
        categoryId: rule.categoryId,
        date: today,
        description: rule.title,
        notes:
          override?.currency && override.currency !== rule.currency
            ? `${rule.amount} ${rule.currency}`
            : undefined,
        tags: ['recurring'],
        recurringId: rule.id,
        updatedAt: now,
      };
      updateDoc((prev) => ({
        ...prev,
        transactions: [newTx, ...prev.transactions],
        recurring: prev.recurring.map((r) =>
          r.id === id
            ? {
                ...r,
                lastPaidDate: today,
                nextDueDate: advanceDueDate(r.nextDueDate, r.frequency),
                updatedAt: now,
              }
            : r
        ),
      }));
    },
    [updateDoc]
  );

  const upsertGoal = useCallback(
    (goal: Omit<SavingsGoal, 'id' | 'updatedAt'> & { id?: string }) => {
      const now = Date.now();
      const id = goal.id || uid('goal');
      const full: SavingsGoal = { ...goal, id, updatedAt: now, deleted: false };
      updateDoc((prev) => {
        const exists = prev.goals.some((x) => x.id === id);
        return {
          ...prev,
          goals: exists ? prev.goals.map((x) => (x.id === id ? full : x)) : [...prev.goals, full],
        };
      });
    },
    [updateDoc]
  );

  const deleteGoal = useCallback(
    (id: string) => {
      const now = Date.now();
      updateDoc((prev) => ({
        ...prev,
        goals: prev.goals.map((x) => (x.id === id ? { ...x, deleted: true, updatedAt: now } : x)),
      }));
    },
    [updateDoc]
  );

  const contributeToGoal = useCallback(
    (goalId: string, amount: number, fromAccountId?: string) => {
      if (amount <= 0) return;
      const goal = docRef.current.goals.find((g) => g.id === goalId && !g.deleted);
      if (!goal) return;
      const now = Date.now();
      updateDoc((prev) => {
        const nextTxs = [...prev.transactions];
        if (fromAccountId) {
          nextTxs.unshift({
            id: uid('tx'),
            type: goal.linkedAccountId && goal.linkedAccountId !== fromAccountId ? 'transfer' : 'expense',
            amount,
            currency: goal.currency,
            accountId: fromAccountId,
            toAccountId:
              goal.linkedAccountId && goal.linkedAccountId !== fromAccountId ? goal.linkedAccountId : undefined,
            categoryId:
              goal.linkedAccountId && goal.linkedAccountId !== fromAccountId ? undefined : 'cat_savings_exp',
            date: todayIso(),
            description: `${prev.preferences.language === 'ru' ? 'Пополнение цели:' : 'Goal contribution:'} ${goal.name}`,
            tags: ['goal'],
            goalId: goal.id,
            updatedAt: now,
          });
        }
        return {
          ...prev,
          transactions: nextTxs,
          goals: prev.goals.map((g) =>
            g.id === goalId ? { ...g, currentAmount: g.currentAmount + amount, updatedAt: now } : g
          ),
        };
      });
    },
    [updateDoc]
  );

  const upsertDebt = useCallback(
    (debt: Omit<DebtItem, 'id' | 'updatedAt'> & { id?: string }) => {
      const now = Date.now();
      const id = debt.id || uid('debt');
      const full: DebtItem = { ...debt, id, updatedAt: now, deleted: false };
      updateDoc((prev) => {
        const exists = prev.debts.some((x) => x.id === id);
        return {
          ...prev,
          debts: exists ? prev.debts.map((x) => (x.id === id ? full : x)) : [...prev.debts, full],
        };
      });
    },
    [updateDoc]
  );

  const deleteDebt = useCallback(
    (id: string) => {
      const now = Date.now();
      updateDoc((prev) => ({
        ...prev,
        debts: prev.debts.map((x) => (x.id === id ? { ...x, deleted: true, updatedAt: now } : x)),
      }));
    },
    [updateDoc]
  );

  const recordDebtPayment = useCallback(
    (debtId: string, amount: number, accountId?: string) => {
      if (amount <= 0) return;
      const now = Date.now();
      updateDoc((prev) => {
        const target = prev.debts.find((d) => d.id === debtId && !d.deleted);
        const nextDebts = prev.debts.map((d) => {
          if (d.id !== debtId) return d;
          const nextPaid = Math.min(d.totalAmount, Math.round((d.paidAmount + amount) * 100) / 100);
          return { ...d, paidAmount: nextPaid, settled: nextPaid >= d.totalAmount, updatedAt: now };
        });
        let nextTxs = prev.transactions;
        if (target && accountId) {
          const isOwed = target.direction === 'owed';
          const isRu = prev.preferences.language === 'ru';
          const label = isOwed
            ? isRu
              ? `Возврат долга: ${target.person}`
              : `Debt repaid by: ${target.person}`
            : isRu
            ? `Оплата долга: ${target.person}`
            : `Debt payment to: ${target.person}`;
          const newTx: Transaction = {
            id: uid('tx'),
            type: isOwed ? 'income' : 'expense',
            amount: Math.round(amount * 100) / 100,
            currency: target.currency,
            accountId,
            categoryId: isOwed ? undefined : 'cat_transfers',
            date: todayIso(),
            description: label,
            tags: ['debt'],
            updatedAt: now,
          };
          nextTxs = [newTx, ...prev.transactions];
        }
        return { ...prev, debts: nextDebts, transactions: nextTxs };
      });
    },
    [updateDoc]
  );

  const upsertQuickTemplate = useCallback(
    (tpl: Omit<QuickTemplate, 'id' | 'updatedAt'> & { id?: string }): QuickTemplate => {
      const now = Date.now();
      const id = tpl.id || uid('tpl');
      const full: QuickTemplate = { ...tpl, id, updatedAt: now, deleted: false };
      updateDoc((prev) => {
        const list = Array.isArray(prev.quickTemplates) ? prev.quickTemplates : [];
        const exists = list.some((x) => x.id === id);
        return {
          ...prev,
          quickTemplates: exists ? list.map((x) => (x.id === id ? full : x)) : [...list, full],
        };
      });
      return full;
    },
    [updateDoc]
  );

  const deleteQuickTemplate = useCallback(
    (id: string) => {
      const now = Date.now();
      updateDoc((prev) => ({
        ...prev,
        quickTemplates: (prev.quickTemplates || []).map((x) =>
          x.id === id ? { ...x, deleted: true, updatedAt: now } : x
        ),
      }));
    },
    [updateDoc]
  );

  const upsertSavedQr = useCallback(
    (qr: Omit<SavedQrCode, 'id' | 'updatedAt'> & { id?: string }): SavedQrCode => {
      const now = Date.now();
      const id = qr.id || uid('qr');
      const full: SavedQrCode = { ...qr, id, updatedAt: now, deleted: false };
      updateDoc((prev) => {
        const list = Array.isArray(prev.savedQrs) ? prev.savedQrs : [];
        const exists = list.some((x) => x.id === id);
        return {
          ...prev,
          savedQrs: exists ? list.map((x) => (x.id === id ? full : x)) : [full, ...list],
        };
      });
      return full;
    },
    [updateDoc]
  );

  const deleteSavedQr = useCallback(
    (id: string) => {
      const now = Date.now();
      updateDoc((prev) => ({
        ...prev,
        savedQrs: (prev.savedQrs || []).map((x) => (x.id === id ? { ...x, deleted: true, updatedAt: now } : x)),
      }));
    },
    [updateDoc]
  );

  const updatePreferences = useCallback(
    (patch: Partial<BudgetPreferences>) => {
      const now = Date.now();
      updateDoc((prev) => ({
        ...prev,
        preferences: { ...prev.preferences, ...patch, updatedAt: now },
      }));
    },
    [updateDoc]
  );

  const refreshExchangeRates = useCallback(async (): Promise<boolean> => {
    setIsUpdatingRates(true);
    try {
      const base = docRef.current.preferences.baseCurrency;
      const codes = Object.keys(CURRENCIES);
      const res = await fetchLiveExchangeRates(base, codes);
      updateDoc((prev) => ({
        ...prev,
        preferences: {
          ...prev.preferences,
          exchangeRates: { ...prev.preferences.exchangeRates, ...res.rates },
          ratesUpdatedAt: res.timestamp,
          updatedAt: res.timestamp,
        },
      }));
      showToast(
        docRef.current.preferences.language === 'ru'
          ? `Курсы обновлены (${res.source})`
          : `Rates updated (${res.source})`,
        'success'
      );
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(
        docRef.current.preferences.language === 'ru'
          ? `Не удалось обновить курсы: ${msg}`
          : `Failed to update rates: ${msg}`,
        'error'
      );
      return false;
    } finally {
      setIsUpdatingRates(false);
    }
  }, [updateDoc, showToast]);

  const updateSyncSettings = useCallback((updater: (prev: LocalSyncSettings) => LocalSyncSettings) => {
    setSyncSettings((prev) => updater(prev));
  }, []);

  const mergeIncomingDocument = useCallback(
    (remote: BudgetDocument, sourceLabel: string) => {
      const res = mergeBudgetDocuments(docRef.current, remote, syncRef.current.deviceId);
      setDoc(normalizeDocPrefs(res.document));
      addSyncLog('file', 'success', `${sourceLabel}: +${res.addedCount} new, ${res.updatedCount} updated`);
      return { added: res.addedCount, updated: res.updatedCount };
    },
    [addSyncLog]
  );

  const runGitSync = useCallback(
    async (opts?: { silent?: boolean; cfgOverride?: LocalSyncSettings['git'] }): Promise<boolean> => {
      const curLang = docRef.current.preferences.language;
      if (isSyncingRef.current) {
        if (!opts?.silent) {
          showToast(
            curLang === 'ru' ? 'Синхронизация уже выполняется...' : 'Sync already in progress...',
            'info'
          );
        }
        return false;
      }
      const cfg = opts?.cfgOverride ?? syncRef.current.git;
      if (!cfg.repoUrl?.trim()) {
        if (!opts?.silent) {
          const msg =
            curLang === 'ru'
              ? 'Укажите URL Git-репозитория (например, https://github.com/user/repo.git)'
              : 'Enter Git repository URL (e.g. https://github.com/user/repo.git)';
          addSyncLog('git', 'error', msg);
          showToast(msg, 'error');
        }
        return false;
      }
      if (!cfg.token?.trim()) {
        if (!opts?.silent) {
          const msg =
            curLang === 'ru'
              ? 'Укажите Git токен (Personal Access Token)'
              : 'Enter Git Personal Access Token';
          addSyncLog('git', 'error', msg);
          showToast(msg, 'error');
        }
        return false;
      }

      isSyncingRef.current = true;
      lastAutoPullAtRef.current = Date.now();
      setIsSyncing(true);
      try {
        const res = await syncWithGit(docRef.current, cfg, syncRef.current.deviceId);
        skipNextDocAutoSyncRef.current = true;
        setDoc(normalizeDocPrefs(res.document));
        setSyncSettings((prev) => ({ ...prev, lastGitSyncAt: Date.now() }));
        addSyncLog('git', 'success', res.message);
        if (!opts?.silent || res.addedCount > 0 || res.updatedCount > 0) {
          showToast(
            docRef.current.preferences.language === 'ru'
              ? `Git синхронизирован (+${res.addedCount} новых, ${res.updatedCount} обн.)`
              : `Git synced (+${res.addedCount} new, ${res.updatedCount} updated)`,
            'success'
          );
        }
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        addSyncLog('git', 'error', msg);
        showToast(`Git error: ${msg}`, 'error');
        return false;
      } finally {
        isSyncingRef.current = false;
        setIsSyncing(false);
        if (pendingAutoSyncRef.current) {
          pendingAutoSyncRef.current = false;
          setTimeout(() => {
            const c = syncRef.current.git;
            if (c.repoUrl?.trim() && c.token?.trim() && c.autoSyncOnChange !== false) {
              runGitSync({ silent: true });
            }
          }, 1500);
        }
      }
    },
    [addSyncLog, showToast]
  );

  // Automatic Git Sync triggers whenever Git repo + token are configured
  const gitAutoEnabled =
    Boolean(syncSettings.git.repoUrl?.trim() && syncSettings.git.token?.trim()) &&
    syncSettings.git.autoSyncOnChange !== false;
  const gitCredsKey = `${syncSettings.git.repoUrl?.trim() || ''}|${syncSettings.git.token?.trim() || ''}|${syncSettings.git.branch?.trim() || 'main'}`;

  // 1. Auto-sync once on initial hydration
  useEffect(() => {
    if (!hydrated || !gitAutoEnabled || initialAutoSyncedRef.current) return;
    initialAutoSyncedRef.current = true;
    lastGitCredsKeyRef.current = gitCredsKey;
    runGitSync({ silent: true });
  }, [hydrated, gitAutoEnabled, gitCredsKey, runGitSync]);

  // 2. Auto-sync when Git credentials are added or updated (e.g. saved or imported via QR)
  useEffect(() => {
    if (!hydrated || !gitAutoEnabled) return;
    if (!lastGitCredsKeyRef.current) {
      lastGitCredsKeyRef.current = gitCredsKey;
      return;
    }
    if (lastGitCredsKeyRef.current === gitCredsKey) return;
    lastGitCredsKeyRef.current = gitCredsKey;
    const timer = setTimeout(() => {
      runGitSync({ silent: true });
    }, 2500);
    return () => clearTimeout(timer);
  }, [hydrated, gitAutoEnabled, gitCredsKey, runGitSync]);

  // 3. Auto-sync on local document changes (debounced 4s)
  useEffect(() => {
    if (!hydrated || !gitAutoEnabled) return;
    if (skipNextDocAutoSyncRef.current) {
      skipNextDocAutoSyncRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      if (isSyncingRef.current) {
        pendingAutoSyncRef.current = true;
      } else {
        runGitSync({ silent: true });
      }
    }, 4000);
    return () => clearTimeout(timer);
  }, [hydrated, gitAutoEnabled, doc.lastModifiedAt, runGitSync]);

  // 4. Auto-sync when app resumes / tab becomes visible & 5. periodic check every 3 minutes
  useEffect(() => {
    if (!hydrated || !gitAutoEnabled) return;
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastAutoPullAtRef.current > 30_000) {
        runGitSync({ silent: true });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        runGitSync({ silent: true });
      }
    }, 180_000);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(interval);
    };
  }, [hydrated, gitAutoEnabled, runGitSync]);

  const runWifiPeerSync = useCallback(
    async (overrideUrl?: string, overrideToken?: string): Promise<boolean> => {
      setIsSyncing(true);
      try {
        const url = overrideUrl ?? syncRef.current.wifi.peerUrl;
        const token = overrideToken ?? syncRef.current.wifi.peerToken;
        const res = await syncWithWifiPeer(docRef.current, url, token, syncRef.current.deviceId);
        setDoc(normalizeDocPrefs(res.document));
        setSyncSettings((prev) => ({ ...prev, lastWifiSyncAt: Date.now() }));
        addSyncLog('wifi', 'success', `Wi-Fi merged with ${url} (+${res.addedCount} new, ${res.updatedCount} updated)`);
        showToast(
          docRef.current.preferences.language === 'ru'
            ? `Wi-Fi синхронизация завершена (+${res.addedCount} новых)`
            : `Wi-Fi sync complete (+${res.addedCount} new)`,
          'success'
        );
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        addSyncLog('wifi', 'error', msg);
        showToast(`Wi-Fi error: ${msg}`, 'error');
        return false;
      } finally {
        setIsSyncing(false);
      }
    },
    [addSyncLog, showToast]
  );

  const toggleWifiServer = useCallback(async () => {
    try {
      if (wifiStatus.running) {
        await stopWifiServer();
        setWifiStatus((prev) => ({ ...prev, running: false }));
        addSyncLog('wifi', 'info', 'Stopped local Wi-Fi sync server');
      } else {
        const st = await startWifiServer(
          syncRef.current.wifi.serverPort || 38421,
          syncRef.current.wifi.serverToken,
          docRef.current
        );
        setWifiStatus(st);
        addSyncLog('wifi', 'success', `Started Wi-Fi sync server at ${st.url}`);
        showToast(
          docRef.current.preferences.language === 'ru'
            ? `Wi-Fi сервер запущен: ${st.url}`
            : `Wi-Fi server running at ${st.url}`,
          'success'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      addSyncLog('wifi', 'error', msg);
      showToast(msg, 'error');
    }
  }, [wifiStatus.running, addSyncLog, showToast]);

  const clearAllData = useCallback(() => {
    const cur = docRef.current.preferences;
    const fresh = createEmptyDocument(cur.language, cur.baseCurrency);
    fresh.preferences.theme = normalizeTheme(cur.theme);
    fresh.preferences.accentColor = normalizeAccent(cur.accentColor);
    setDoc(fresh);
    showToast(
      cur.language === 'ru' ? 'Все данные очищены' : 'All data cleared',
      'info'
    );
  }, [showToast]);

  const lang = doc.preferences.language;
  const t = useMemo(() => getTranslations(lang), [lang]);

  const value: BudgetContextValue = {
    doc,
    syncSettings,
    platform,
    selectedMonth,
    setSelectedMonth,
    t,
    lang,
    theme,
    accentColor,
    isDarkTheme,
    wifiStatus,
    isSyncing,
    isUpdatingRates,
    toast,
    showToast,
    confirmDialog,
    requestConfirm,
    closeConfirm,
    upsertTransaction,
    addTransactionsBatch,
    bulkUpdateTransactions,
    bulkDeleteTransactions,
    learnMerchantRules,
    deleteTransaction,
    findTransactionByReceiptId,
    upsertAccount,
    deleteAccount,
    upsertCategory,
    deleteCategory,
    setBudgetLimit,
    deleteBudgetLimit,
    copyPreviousMonthBudgets,
    autoFillBudgetsFromAverage,
    upsertRecurring,
    deleteRecurring,
    markRecurringPaid,
    upsertGoal,
    deleteGoal,
    contributeToGoal,
    upsertDebt,
    deleteDebt,
    recordDebtPayment,
    upsertSavedQr,
    deleteSavedQr,
    upsertQuickTemplate,
    deleteQuickTemplate,
    updatePreferences,
    refreshExchangeRates,
    updateSyncSettings,
    addSyncLog,
    clearSyncLogs,
    runGitSync,
    runWifiPeerSync,
    toggleWifiServer,
    mergeIncomingDocument,
    clearAllData,
  };

  return <BudgetContext.Provider value={value}>{children}</BudgetContext.Provider>;
};

export function useBudget(): BudgetContextValue {
  const ctx = useContext(BudgetContext);
  if (!ctx) throw new Error('useBudget must be used inside BudgetProvider');
  return ctx;
}

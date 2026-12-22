import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Account,
  BudgetDocument,
  BudgetLimit,
  BudgetPreferences,
  Category,
  DebtItem,
  Language,
  LocalSyncSettings,
  RecurrenceFrequency,
  RecurringRule,
  SavingsGoal,
  SyncLogEntry,
  Transaction,
} from '../types/budget';
import {
  createDefaultSyncSettings,
  createEmptyDocument,
  uid,
} from './defaultData';
import { mergeBudgetDocuments } from './mergeEngine';
import { compute3MonthCategoryAverages, activeItems } from '../engine/smartAnalytics';
import {
  detectPlatform,
  getDesktopApiBase,
  probeDesktopBackend,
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
import { currentMonthKey, getTranslations, shiftMonth, todayIso, type Translations } from '../i18n';

const DOC_STORAGE_KEY = 'akchadas_budget_doc_v2';
const SYNC_STORAGE_KEY = 'akchadas_sync_settings_v2';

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
  wifiStatus: WifiServerStatus;
  isSyncing: boolean;
  toast: { id: string; text: string; tone: 'success' | 'error' | 'info' } | null;
  showToast: (text: string, tone?: 'success' | 'error' | 'info') => void;

  // CRUD
  upsertTransaction: (tx: Omit<Transaction, 'id' | 'updatedAt'> & { id?: string }) => Transaction;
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
  markRecurringPaid: (id: string) => void;
  upsertGoal: (goal: Omit<SavingsGoal, 'id' | 'updatedAt'> & { id?: string }) => void;
  deleteGoal: (id: string) => void;
  contributeToGoal: (goalId: string, amount: number, fromAccountId?: string) => void;
  upsertDebt: (debt: Omit<DebtItem, 'id' | 'updatedAt'> & { id?: string }) => void;
  deleteDebt: (id: string) => void;
  recordDebtPayment: (debtId: string, amount: number) => void;
  updatePreferences: (patch: Partial<BudgetPreferences>) => void;

  // Sync & Backup
  updateSyncSettings: (updater: (prev: LocalSyncSettings) => LocalSyncSettings) => void;
  addSyncLog: (channel: SyncLogEntry['channel'], status: SyncLogEntry['status'], message: string) => void;
  clearSyncLogs: () => void;
  runGitSync: () => Promise<boolean>;
  runWifiPeerSync: (overrideUrl?: string, overrideToken?: string) => Promise<boolean>;
  toggleWifiServer: () => Promise<void>;
  mergeIncomingDocument: (remote: BudgetDocument, sourceLabel: string) => { added: number; updated: number };
  clearAllData: () => void;
}

const BudgetContext = createContext<BudgetContextValue | null>(null);

function loadInitialDoc(): BudgetDocument {
  try {
    const raw = localStorage.getItem(DOC_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BudgetDocument;
      if (parsed && Array.isArray(parsed.accounts) && Array.isArray(parsed.transactions)) {
        return parsed;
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
  const [toast, setToast] = useState<BudgetContextValue['toast']>(null);
  const hydratedRef = useRef(false);
  const docRef = useRef(doc);
  docRef.current = doc;
  const syncRef = useRef(syncSettings);
  syncRef.current = syncSettings;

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
              setDoc(remote);
              localStorage.setItem(DOC_STORAGE_KEY, JSON.stringify(remote));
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

  useEffect(() => {
    const root = document.documentElement;
    if (doc.preferences.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.lang = doc.preferences.language;
  }, [doc.preferences.theme, doc.preferences.language]);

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
        setDoc(merged);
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
        return {
          ...prev,
          transactions: exists
            ? prev.transactions.map((x) => (x.id === id ? full : x))
            : [full, ...prev.transactions],
        };
      });
      return full;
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
    (id: string) => {
      const rule = docRef.current.recurring.find((r) => r.id === id && !r.deleted);
      if (!rule) return;
      const now = Date.now();
      const today = todayIso();
      const newTx: Transaction = {
        id: uid('tx'),
        type: rule.type,
        amount: rule.amount,
        currency: rule.currency,
        accountId: rule.accountId,
        categoryId: rule.categoryId,
        date: today,
        description: rule.title,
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
    (debtId: string, amount: number) => {
      if (amount <= 0) return;
      const now = Date.now();
      updateDoc((prev) => ({
        ...prev,
        debts: prev.debts.map((d) => {
          if (d.id !== debtId) return d;
          const nextPaid = Math.min(d.totalAmount, d.paidAmount + amount);
          return { ...d, paidAmount: nextPaid, settled: nextPaid >= d.totalAmount, updatedAt: now };
        }),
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

  const updateSyncSettings = useCallback((updater: (prev: LocalSyncSettings) => LocalSyncSettings) => {
    setSyncSettings((prev) => updater(prev));
  }, []);

  const mergeIncomingDocument = useCallback(
    (remote: BudgetDocument, sourceLabel: string) => {
      const res = mergeBudgetDocuments(docRef.current, remote, syncRef.current.deviceId);
      setDoc(res.document);
      addSyncLog('file', 'success', `${sourceLabel}: +${res.addedCount} new, ${res.updatedCount} updated`);
      return { added: res.addedCount, updated: res.updatedCount };
    },
    [addSyncLog]
  );

  const runGitSync = useCallback(async (): Promise<boolean> => {
    setIsSyncing(true);
    try {
      const res = await syncWithGit(docRef.current, syncRef.current.git, syncRef.current.deviceId);
      setDoc(res.document);
      setSyncSettings((prev) => ({ ...prev, lastGitSyncAt: Date.now() }));
      addSyncLog('git', 'success', res.message);
      showToast(
        docRef.current.preferences.language === 'ru'
          ? `Git синхронизирован (+${res.addedCount} новых, ${res.updatedCount} обн.)`
          : `Git synced (+${res.addedCount} new, ${res.updatedCount} updated)`,
        'success'
      );
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      addSyncLog('git', 'error', msg);
      showToast(`Git error: ${msg}`, 'error');
      return false;
    } finally {
      setIsSyncing(false);
    }
  }, [addSyncLog, showToast]);

  const runWifiPeerSync = useCallback(
    async (overrideUrl?: string, overrideToken?: string): Promise<boolean> => {
      setIsSyncing(true);
      try {
        const url = overrideUrl ?? syncRef.current.wifi.peerUrl;
        const token = overrideToken ?? syncRef.current.wifi.peerToken;
        const res = await syncWithWifiPeer(docRef.current, url, token, syncRef.current.deviceId);
        setDoc(res.document);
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
    const fresh = createEmptyDocument(docRef.current.preferences.language, docRef.current.preferences.baseCurrency);
    setDoc(fresh);
    showToast(
      docRef.current.preferences.language === 'ru' ? 'Все данные очищены' : 'All data cleared',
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
    wifiStatus,
    isSyncing,
    toast,
    showToast,
    upsertTransaction,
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
    updatePreferences,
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

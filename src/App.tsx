import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { BudgetProvider, useBudget } from './store/useBudgetStore';
import { Layout } from './components/Layout';
import { Modal } from './components/Modal';
import { LockScreen, isPinLockEnabled } from './components/LockScreen';
import { TransactionModal } from './components/TransactionModal';
import { ReceiptImportModal } from './components/ReceiptImportModal';
import { DashboardPage } from './pages/DashboardPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { BudgetPage } from './pages/BudgetPage';
import { AccountsPage } from './pages/AccountsPage';
import { SettingsPage } from './pages/SettingsPage';
import { QrVaultPage } from './pages/QrVaultPage';
import { BusTrackerPage } from './pages/BusTrackerPage';
import { ShareReceiptNative } from './engine/sync/platform';
import type { AccountsSubTab, ActiveTab, SharedReceiptPayload, Transaction, TransactionType } from './types/budget';

const AppContent: React.FC = () => {
  const { confirmDialog, closeConfirm, t } = useBudget();
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [accountsSubTab, setAccountsSubTab] = useState<AccountsSubTab>('accounts');
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [defaultTxType, setDefaultTxType] = useState<TransactionType>('expense');

  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [incomingReceipt, setIncomingReceipt] = useState<SharedReceiptPayload | null>(null);
  const [locked, setLocked] = useState(() => isPinLockEnabled());
  const hiddenAtRef = useRef<number | null>(null);

  const handleWidgetAction = (action: string) => {
    if (action === 'expense') openNewTx('expense');
    else if (action === 'income') openNewTx('income');
    else if (action === 'receipt') {
      setIncomingReceipt(null);
      setReceiptModalOpen(true);
    } else if (action === 'qrVault') {
      setActiveTab('qrVault');
    }
  };

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
      } else if (document.visibilityState === 'visible') {
        if (isPinLockEnabled() && hiddenAtRef.current && Date.now() - hiddenAtRef.current > 60_000) {
          setLocked(true);
        }
        hiddenAtRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;

    const checkPending = async () => {
      try {
        const res = await ShareReceiptNative.consumePendingReceipt();
        if (active && res && res.hasPending) {
          setIncomingReceipt({
            mimeType: res.mimeType || 'application/pdf',
            fileName: res.fileName,
            base64: res.base64,
            text: res.text,
          });
          setReceiptModalOpen(true);
        }
      } catch {
        // plugin unavailable
      }
    };

    checkPending();

    let removeListener: (() => void) | undefined;
    ShareReceiptNative.addListener('receiptReady', (data) => {
      if (!active || !data) return;
      ShareReceiptNative.consumePendingReceipt().catch(() => {});
      setIncomingReceipt(data);
      setReceiptModalOpen(true);
    })
      .then((handle) => {
        removeListener = () => handle.remove();
      })
      .catch(() => {});

    let removeWidgetListener: (() => void) | undefined;
    ShareReceiptNative.consumePendingWidgetAction?.()
      .then((res) => {
        if (active && res?.hasAction && res.action) handleWidgetAction(res.action);
      })
      .catch(() => {});
    ShareReceiptNative.addListener('widgetAction', (data) => {
      if (!active || !data?.action) return;
      handleWidgetAction(data.action);
    })
      .then((handle) => {
        removeWidgetListener = () => handle.remove();
      })
      .catch(() => {});

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkPending();
        ShareReceiptNative.consumePendingWidgetAction?.()
          .then((res) => {
            if (active && res?.hasAction && res.action) handleWidgetAction(res.action);
          })
          .catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      removeListener?.();
      removeWidgetListener?.();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const openNewTx = (type: TransactionType = 'expense') => {
    setEditingTx(null);
    setDefaultTxType(type);
    setTxModalOpen(true);
  };

  const openEditTx = (tx: Transaction) => {
    setEditingTx(tx);
    setTxModalOpen(true);
  };

  return (
    <>
    {locked && <LockScreen onUnlock={() => setLocked(false)} />}
    <Layout
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      onQuickAdd={() => openNewTx('expense')}
      onOpenReceipt={() => {
        setIncomingReceipt(null);
        setReceiptModalOpen(true);
      }}
    >
      {activeTab === 'dashboard' && (
        <DashboardPage
          onNavigate={setActiveTab}
          onEditTx={openEditTx}
          onQuickAdd={(type) => openNewTx(type)}
          onOpenReceipt={() => {
            setIncomingReceipt(null);
            setReceiptModalOpen(true);
          }}
        />
      )}
      {activeTab === 'transactions' && (
        <TransactionsPage
          onEditTx={openEditTx}
          onOpenReceipt={() => {
            setIncomingReceipt(null);
            setReceiptModalOpen(true);
          }}
        />
      )}
      {activeTab === 'budget' && <BudgetPage />}
      {activeTab === 'accounts' && (
        <AccountsPage
          onQuickTransfer={() => openNewTx('transfer')}
          initialSubTab={accountsSubTab}
          onSubTabChange={setAccountsSubTab}
        />
      )}
      {activeTab === 'settings' && (
        <SettingsPage
          onOpenGoalsDebts={(sub) => {
            setAccountsSubTab(sub);
            setActiveTab('accounts');
          }}
          onNavigateTab={setActiveTab}
        />
      )}
      {activeTab === 'qrVault' && <QrVaultPage />}
      {activeTab === 'buses' && <BusTrackerPage onEditTx={openEditTx} />}

      <TransactionModal
        open={txModalOpen}
        onClose={() => setTxModalOpen(false)}
        editing={editingTx}
        defaultType={defaultTxType}
        onNeedAccount={() => setActiveTab('accounts')}
      />

      <ReceiptImportModal
        open={receiptModalOpen}
        onClose={() => setReceiptModalOpen(false)}
        incomingPayload={incomingReceipt}
        onClearIncoming={() => setIncomingReceipt(null)}
        onEditRecorded={(tx) => openEditTx(tx)}
      />

      <Modal open={Boolean(confirmDialog)} onClose={closeConfirm} title={t.common.confirm} compactHeader maxWidth="max-w-sm">
        <div className="space-y-4">
          <p className="text-sm">{confirmDialog?.message}</p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={closeConfirm}
              className="px-4 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs font-semibold cursor-pointer"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                const fn = confirmDialog?.onConfirm;
                closeConfirm();
                fn?.();
              }}
              className="px-5 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold cursor-pointer"
            >
              {t.common.delete}
            </button>
          </div>
        </div>
      </Modal>
    </Layout>
    </>
  );
};

export function App() {
  return (
    <BudgetProvider>
      <AppContent />
    </BudgetProvider>
  );
}

export default App;

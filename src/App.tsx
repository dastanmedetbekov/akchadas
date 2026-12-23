import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { BudgetProvider } from './store/useBudgetStore';
import { Layout } from './components/Layout';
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
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [accountsSubTab, setAccountsSubTab] = useState<AccountsSubTab>('accounts');
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [defaultTxType, setDefaultTxType] = useState<TransactionType>('expense');

  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [incomingReceipt, setIncomingReceipt] = useState<SharedReceiptPayload | null>(null);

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

    const onVisibility = () => {
      if (document.visibilityState === 'visible') checkPending();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      removeListener?.();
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
    </Layout>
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

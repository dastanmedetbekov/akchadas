import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Eye,
  EyeOff,
  LayoutDashboard,
  ListOrdered,
  PieChart,
  Plus,
  Receipt,
  RefreshCw,
  Settings,
} from 'lucide-react';
import { useBudget } from '../store/useBudgetStore';
import { formatMonthLabel, shiftMonth } from '../i18n';
import type { ActiveTab } from '../types/budget';

interface LayoutProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  onQuickAdd: () => void;
  onOpenReceipt: () => void;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  activeTab,
  setActiveTab,
  onQuickAdd,
  onOpenReceipt,
  children,
}) => {
  const { t, lang, doc, updatePreferences, selectedMonth, setSelectedMonth, isSyncing, toast } = useBudget();
  const hideBalances = Boolean(doc.preferences.hideBalances);

  const navItems: { id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { id: 'transactions', label: t.nav.transactions, icon: ListOrdered },
    { id: 'budget', label: t.nav.budget, icon: PieChart },
    { id: 'accounts', label: t.nav.accounts, icon: CreditCard },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  const showMonthPicker =
    activeTab === 'dashboard' || activeTab === 'transactions' || activeTab === 'budget' || activeTab === 'buses';
  const headerTitle =
    activeTab === 'qrVault'
      ? t.qrVault.title
      : activeTab === 'buses'
      ? t.buses.title
      : navItems.find((n) => n.id === activeTab)?.label;

  return (
    <div
      className="min-h-screen w-full max-w-full overflow-x-clip flex transition-colors duration-200"
      style={{ backgroundColor: 'var(--ak-bg)', color: 'var(--ak-text)' }}
    >
      {/* Desktop Sidebar */}
      <aside
        className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 z-30"
        style={{ backgroundColor: 'var(--ak-surface)', borderRight: '1px solid var(--ak-border)' }}
      >
        <div
          className="px-5 py-5"
          style={{ borderBottom: '1px solid var(--ak-border)' }}
        >
          <div className="min-w-0">
            <div className="font-extrabold text-lg tracking-tight leading-tight truncate">
              {t.appName}
            </div>
            <div className="text-[11px] font-medium opacity-60 truncate mt-0.5">{t.appTagline}</div>
          </div>
        </div>

        <div className="p-3.5 space-y-2">
          <button
            onClick={onQuickAdd}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand font-bold text-sm shadow-lg active:scale-[0.98] transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t.dashboard.quickAdd}
          </button>
          <button
            onClick={onOpenReceipt}
            className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-xl ak-surface-alt border border-[var(--ak-border)] font-semibold text-xs transition-colors cursor-pointer hover:border-brand-500/40"
          >
            <Receipt className="w-3.5 h-3.5 text-brand-500" />
            {t.dashboard.importReceipt}
          </button>
        </div>

        <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-all cursor-pointer ${
                  active
                    ? 'bg-brand-500/15 text-brand-500 font-bold'
                    : 'opacity-70 hover:opacity-100 font-medium hover:bg-[var(--ak-surface-alt)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 w-full overflow-x-clip lg:pl-64 flex flex-col min-h-screen">
        {/* Ultra-minimal Top Bar (NO app icon, NO language switcher!) */}
        <header
          className="sticky top-0 z-20 safe-top ak-glass-bar"
          style={{ borderBottom: '1px solid var(--ak-border)' }}
        >
          <div className="max-w-7xl mx-auto px-3.5 sm:px-6 h-14 flex items-center justify-between gap-2 min-w-0">
            {showMonthPicker ? (
              <div
                className="flex items-center gap-0.5 sm:gap-1 ak-surface-alt rounded-xl p-1 min-w-0"
                style={{ border: '1px solid var(--ak-border)' }}
              >
                <button
                  onClick={() => setSelectedMonth(shiftMonth(selectedMonth, -1))}
                  className="p-1.5 rounded-lg hover:bg-[var(--ak-surface)] shrink-0 cursor-pointer"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2.5 text-xs sm:text-sm font-bold min-w-[106px] sm:min-w-[140px] text-center truncate">
                  {formatMonthLabel(selectedMonth, lang)}
                </span>
                <button
                  onClick={() => setSelectedMonth(shiftMonth(selectedMonth, 1))}
                  className="p-1.5 rounded-lg hover:bg-[var(--ak-surface)] shrink-0 cursor-pointer"
                  aria-label="Next month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="font-extrabold text-base tracking-tight truncate">
                {headerTitle}
              </div>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              {isSyncing && (
                <span className="inline-flex items-center px-1.5 py-1 rounded-lg bg-brand-500/15 text-brand-500">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                </span>
              )}
              <button
                onClick={() => updatePreferences({ hideBalances: !hideBalances })}
                className="inline-flex items-center justify-center p-1.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] hover:border-brand-500/40 cursor-pointer"
                title={t.settings.hideBalances}
                aria-label={t.settings.hideBalances}
              >
                {hideBalances ? <EyeOff className="w-4 h-4 text-brand-500" /> : <Eye className="w-4 h-4 opacity-75" />}
              </button>
              <button
                onClick={onOpenReceipt}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs font-bold hover:border-brand-500/40 cursor-pointer"
                title={t.receipt.title}
              >
                <Receipt className="w-3.5 h-3.5 text-brand-500" />
                <span>{t.receipt.button}</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 w-full overflow-x-clip max-w-7xl mx-auto px-3.5 sm:px-6 py-4 sm:py-6 pb-24 lg:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile FAB */}
      <button
        onClick={onQuickAdd}
        className="lg:hidden fixed right-4 bottom-20 z-30 w-13 h-13 rounded-2xl bg-brand-500 text-on-brand shadow-xl flex items-center justify-center active:scale-95 transition-transform"
        aria-label={t.dashboard.quickAdd}
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* Mobile Bottom Nav */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 ak-glass-bar safe-bottom w-full max-w-full overflow-hidden"
        style={{ borderTop: '1px solid var(--ak-border)' }}
      >
        <div className="grid grid-cols-5 h-16">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`min-w-0 flex flex-col items-center justify-center gap-0.5 text-[10px] transition-colors ${
                  active ? 'text-brand-500 font-bold' : 'opacity-65 font-medium'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="truncate max-w-full px-1">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast */}
      {toast && (
        <div className="fixed top-16 left-4 right-4 sm:left-auto sm:right-4 z-50 flex justify-center sm:justify-end pointer-events-none">
          <div
            className={`px-4 py-2.5 rounded-2xl shadow-xl border text-xs sm:text-sm font-semibold max-w-sm ${
              toast.tone === 'success'
                ? 'bg-emerald-600 text-white border-emerald-500'
                : toast.tone === 'error'
                ? 'bg-rose-600 text-white border-rose-500'
                : 'bg-slate-900 text-white border-slate-700'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}
    </div>
  );
};

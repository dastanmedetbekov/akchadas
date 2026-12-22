import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CreditCard,
  LayoutDashboard,
  ListOrdered,
  Moon,
  PieChart,
  Plus,
  Receipt,
  RefreshCw,
  Settings,
  Sun,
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

  const navItems: { id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { id: 'transactions', label: t.nav.transactions, icon: ListOrdered },
    { id: 'budget', label: t.nav.budget, icon: PieChart },
    { id: 'accounts', label: t.nav.accounts, icon: CreditCard },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  const showMonthPicker = activeTab === 'dashboard' || activeTab === 'transactions' || activeTab === 'budget';

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden flex bg-[#F5F7FA] dark:bg-[#090B0F] text-slate-900 dark:text-[#F4F6FA] transition-colors duration-200">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#11151C] z-30">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-slate-200/80 dark:border-white/[0.08]">
          <img
            src="./icon.png"
            alt="akchadas"
            className="w-10 h-10 rounded-xl object-cover shadow-md border border-slate-200/80 dark:border-white/10"
          />
          <div className="min-w-0">
            <div className="font-extrabold text-base tracking-tight text-slate-900 dark:text-[#F4F6FA] leading-tight truncate">
              {t.appName}
            </div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
              {t.appTagline}
            </div>
          </div>
        </div>

        <div className="p-3.5 space-y-2">
          <button
            onClick={onQuickAdd}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-sm shadow-lg shadow-emerald-500/20 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t.dashboard.quickAdd}
          </button>
          <button
            onClick={onOpenReceipt}
            className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-xl bg-slate-100 dark:bg-[#181E28] hover:bg-slate-200/80 dark:hover:bg-[#222A3A] border border-slate-200/80 dark:border-white/[0.07] text-slate-800 dark:text-slate-200 font-semibold text-xs transition-colors cursor-pointer"
          >
            <Receipt className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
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
                    ? 'bg-emerald-500/12 dark:bg-emerald-500/16 text-emerald-700 dark:text-emerald-300 font-bold'
                    : 'text-slate-600 dark:text-slate-400 font-medium hover:bg-slate-100 dark:hover:bg-[#181E28] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2">
          <button
            onClick={() => updatePreferences({ language: lang === 'ru' ? 'en' : 'ru' })}
            className="flex-1 py-2 px-3 rounded-xl bg-slate-100 dark:bg-[#181E28] hover:bg-slate-200/80 dark:hover:bg-[#222A3A] border border-slate-200/80 dark:border-white/[0.07] text-xs font-bold text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
          >
            {lang === 'ru' ? 'RU / EN' : 'EN / RU'}
          </button>
          <button
            onClick={() => updatePreferences({ theme: doc.preferences.theme === 'dark' ? 'light' : 'dark' })}
            className="p-2 rounded-xl bg-slate-100 dark:bg-[#181E28] hover:bg-slate-200/80 dark:hover:bg-[#222A3A] border border-slate-200/80 dark:border-white/[0.07] text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
            aria-label="Toggle Theme"
          >
            {doc.preferences.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 w-full overflow-x-hidden lg:pl-64 flex flex-col min-h-screen">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 safe-top ak-glass-bar border-b border-slate-200/80 dark:border-white/[0.07]">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 lg:hidden shrink-0">
              <img
                src="./icon.png"
                alt="akchadas"
                className="w-8 h-8 rounded-lg object-cover border border-slate-200/80 dark:border-white/10"
              />
            </div>

            {showMonthPicker ? (
              <div className="flex items-center gap-0.5 sm:gap-1 bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/[0.08] rounded-xl p-1 min-w-0">
                <button
                  onClick={() => setSelectedMonth(shiftMonth(selectedMonth, -1))}
                  className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#242D40] text-slate-700 dark:text-slate-300 shrink-0 cursor-pointer"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2 text-xs sm:text-sm font-bold text-slate-900 dark:text-[#F4F6FA] min-w-[96px] sm:min-w-[136px] text-center truncate">
                  {formatMonthLabel(selectedMonth, lang)}
                </span>
                <button
                  onClick={() => setSelectedMonth(shiftMonth(selectedMonth, 1))}
                  className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#242D40] text-slate-700 dark:text-slate-300 shrink-0 cursor-pointer"
                  aria-label="Next month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="font-bold text-sm sm:text-base text-slate-900 dark:text-[#F4F6FA] truncate">
                {navItems.find((n) => n.id === activeTab)?.label}
              </div>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              {isSyncing && (
                <span className="inline-flex items-center px-1.5 py-1 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                </span>
              )}
              <button
                onClick={onOpenReceipt}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/[0.08] text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-[#222A3A] cursor-pointer"
                title={t.receipt.title}
              >
                <Receipt className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="hidden sm:inline">{t.receipt.button}</span>
              </button>
              <button
                onClick={() => updatePreferences({ theme: doc.preferences.theme === 'dark' ? 'light' : 'dark' })}
                className="lg:hidden p-1.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-slate-200 cursor-pointer"
                aria-label="Toggle Theme"
              >
                {doc.preferences.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                onClick={() => updatePreferences({ language: lang === 'ru' ? 'en' : 'ru' })}
                className="lg:hidden px-2 py-1.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/[0.08] text-[11px] font-bold text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                {lang.toUpperCase()}
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 w-full overflow-x-hidden max-w-7xl mx-auto px-3.5 sm:px-6 py-4 sm:py-6 pb-24 lg:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile FAB */}
      <button
        onClick={onQuickAdd}
        className="lg:hidden fixed right-4 bottom-20 z-30 w-13 h-13 rounded-2xl bg-emerald-500 text-white shadow-xl shadow-emerald-500/35 flex items-center justify-center active:scale-95 transition-transform"
        aria-label={t.dashboard.quickAdd}
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 ak-glass-bar border-t border-slate-200 dark:border-white/[0.08] safe-bottom w-full max-w-full overflow-hidden">
        <div className="grid grid-cols-5 h-16">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`min-w-0 flex flex-col items-center justify-center gap-0.5 text-[10px] transition-colors ${
                  active
                    ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                    : 'text-slate-500 dark:text-slate-400 font-medium'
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
                : 'bg-slate-900 dark:bg-[#1E2636] text-white border-slate-700 dark:border-white/15'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}
    </div>
  );
};

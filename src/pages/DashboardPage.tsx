import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Bus,
  CreditCard,
  Flame,
  PiggyBank,
  Plus,
  QrCode,
  Receipt,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { IconBadge } from '../components/IconBadge';
import { useBudget } from '../store/useBudgetStore';
import {
  activeItems,
  compute6MonthCashflow,
  computeAccountBalances,
  computeMonthTotals,
  computeNetWorth,
  computeSmartForecast,
} from '../engine/smartAnalytics';
import { formatMoney, formatShortDate, getCategoryName, shiftMonth, todayIso } from '../i18n';
import type { ActiveTab, Transaction, TransactionType } from '../types/budget';

interface DashboardPageProps {
  onNavigate: (tab: ActiveTab) => void;
  onEditTx: (tx: Transaction) => void;
  onOpenReceipt: () => void;
  onQuickAdd: (type: TransactionType) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  onNavigate,
  onEditTx,
  onOpenReceipt,
  onQuickAdd,
}) => {
  const { doc, selectedMonth, t, lang, isDarkTheme } = useBudget();
  const baseCur = doc.preferences.baseCurrency;
  const isDark = isDarkTheme;

  const netWorth = useMemo(() => computeNetWorth(doc), [doc]);
  const monthTotals = useMemo(() => computeMonthTotals(doc, selectedMonth), [doc, selectedMonth]);
  const prevTotals = useMemo(() => computeMonthTotals(doc, shiftMonth(selectedMonth, -1)), [doc, selectedMonth]);
  const forecast = useMemo(() => computeSmartForecast(doc, selectedMonth), [doc, selectedMonth]);
  const cashflow6m = useMemo(() => compute6MonthCashflow(doc, selectedMonth, lang), [doc, selectedMonth, lang]);

  const accounts = useMemo(() => activeItems(doc.accounts).filter((a) => !a.archived), [doc.accounts]);
  const balances = useMemo(() => computeAccountBalances(doc), [doc]);
  const catMap = useMemo(() => new Map(activeItems(doc.categories).map((c) => [c.id, c])), [doc.categories]);
  const accMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);

  const pieData = useMemo(() => {
    return Object.entries(monthTotals.byCategory)
      .map(([cid, value]) => {
        const cat = catMap.get(cid);
        return {
          id: cid,
          name: getCategoryName(cat, lang),
          icon: cat?.icon || 'tag',
          color: cat?.color || '#64748b',
          value: Math.round(value),
        };
      })
      .sort((a, b) => b.value - a.value)
      .slice(0, 7);
  }, [monthTotals.byCategory, catMap, lang]);

  const groupedRecent = useMemo(() => {
    const txs = activeItems(doc.transactions)
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)
      .slice(0, 8);

    const todayStr = todayIso();
    const yD = new Date();
    yD.setDate(yD.getDate() - 1);
    const yStr = `${yD.getFullYear()}-${String(yD.getMonth() + 1).padStart(2, '0')}-${String(yD.getDate()).padStart(2, '0')}`;

    const groups: { key: string; label: string; items: Transaction[] }[] = [];
    for (const tx of txs) {
      let g = groups.find((x) => x.key === tx.date);
      if (!g) {
        g = {
          key: tx.date,
          label: tx.date === todayStr ? t.common.today : tx.date === yStr ? t.common.yesterday : formatShortDate(tx.date, lang),
          items: [],
        };
        groups.push(g);
      }
      g.items.push(tx);
    }
    return groups;
  }, [doc.transactions, lang, t.common.today, t.common.yesterday]);

  const expenseDeltaPct =
    prevTotals.expense > 0 ? Math.round(((monthTotals.expense - prevTotals.expense) / prevTotals.expense) * 100) : null;

  const hasAccounts = netWorth.accountCount > 0;
  const heroLabel = hasAccounts ? t.dashboard.totalBalance : t.dashboard.monthCashflow;
  const heroAmount = hasAccounts ? netWorth.netWorth : monthTotals.net;

  const tooltipStyle = isDark
    ? { backgroundColor: '#141923', borderColor: 'rgba(255,255,255,0.12)', borderRadius: '14px', color: '#F4F6FA', fontSize: '12px' }
    : { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', borderRadius: '14px', color: '#0F172A', fontSize: '12px', boxShadow: '0 8px 24px -8px rgba(15,23,42,0.18)' };

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* Liquid Glass Obsidian-Emerald Balance Hero */}
      <div className="ak-hero-glass rounded-[28px] p-5 sm:p-7 text-white relative overflow-hidden min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] uppercase tracking-widest font-bold text-brand-300 flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5" />
            {heroLabel}
          </span>
          {forecast.totalBudgetLimit > 0 && (
            <span className="text-[11px] px-2.5 py-1 rounded-full bg-white/10 border border-white/10 text-slate-200 font-semibold num-tabular shrink-0">
              {formatMoney(forecast.safeToSpendToday, baseCur, lang)}
              {t.common.perDay}
            </span>
          )}
        </div>

        <div className="mt-2.5 text-3xl sm:text-5xl font-extrabold tracking-tight num-tabular break-words text-white">
          {formatMoney(heroAmount, baseCur, lang, { showSign: !hasAccounts && heroAmount !== 0 })}
        </div>

        <div className="mt-5 grid grid-cols-3 gap-3 pt-4 border-t border-white/10">
          <div className="min-w-0">
            <div className="text-[11px] text-slate-400 truncate">{t.dashboard.monthlyIncome}</div>
            <div className="text-sm sm:text-lg font-bold text-emerald-400 mt-0.5 truncate num-tabular">
              +{formatMoney(monthTotals.income, baseCur, lang, { compact: true })}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[11px] text-slate-400 truncate">{t.dashboard.monthlyExpenses}</div>
            <div className="text-sm sm:text-lg font-bold text-rose-400 mt-0.5 truncate num-tabular">
              −{formatMoney(monthTotals.expense, baseCur, lang, { compact: true })}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[11px] text-slate-400 truncate">{t.dashboard.savingsRate}</div>
            <div className="text-sm sm:text-lg font-bold text-sky-300 mt-0.5 truncate num-tabular">
              {monthTotals.income > 0 ? `${Math.round(monthTotals.savingsRate)}%` : '—'}
            </div>
          </div>
        </div>
      </div>

      {/* Revolut / Copilot Quick Actions Pill Row */}
      <div className="grid grid-cols-4 gap-2 sm:gap-3 min-w-0">
        <button
          onClick={() => onQuickAdd('expense')}
          className="ak-card rounded-2xl py-3 px-2 flex flex-col items-center gap-1.5 hover:border-rose-500/40 active:scale-[0.97] transition-all cursor-pointer"
        >
          <span className="w-9 h-9 rounded-xl bg-rose-500/12 text-rose-600 dark:text-rose-400 flex items-center justify-center">
            <TrendingDown className="w-4 h-4" />
          </span>
          <span className="text-[11px] sm:text-xs font-bold text-slate-800 dark:text-slate-100 truncate max-w-full">
            {t.tx.expense}
          </span>
        </button>

        <button
          onClick={() => onQuickAdd('income')}
          className="ak-card rounded-2xl py-3 px-2 flex flex-col items-center gap-1.5 hover:border-emerald-500/40 active:scale-[0.97] transition-all cursor-pointer"
        >
          <span className="w-9 h-9 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <TrendingUp className="w-4 h-4" />
          </span>
          <span className="text-[11px] sm:text-xs font-bold text-slate-800 dark:text-slate-100 truncate max-w-full">
            {t.tx.income}
          </span>
        </button>

        <button
          onClick={onOpenReceipt}
          className="ak-card rounded-2xl py-3 px-2 flex flex-col items-center gap-1.5 hover:border-sky-500/40 active:scale-[0.97] transition-all cursor-pointer"
        >
          <span className="w-9 h-9 rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center">
            <Receipt className="w-4 h-4" />
          </span>
          <span className="text-[11px] sm:text-xs font-bold text-slate-800 dark:text-slate-100 truncate max-w-full">
            {t.receipt.button}
          </span>
        </button>

        <button
          onClick={() => onNavigate('accounts')}
          className="ak-card rounded-2xl py-3 px-2 flex flex-col items-center gap-1.5 hover:border-brand-500/40 active:scale-[0.97] transition-all cursor-pointer"
        >
          <span className="w-9 h-9 rounded-xl ak-surface-alt text-brand-500 flex items-center justify-center">
            <CreditCard className="w-4 h-4" />
          </span>
          <span className="text-[11px] sm:text-xs font-bold text-slate-800 dark:text-slate-100 truncate max-w-full">
            {t.nav.accounts}
          </span>
        </button>
      </div>

      {/* Optional module shortcuts (only visible when enabled in Settings) */}
      {(doc.preferences.enableQrVault || doc.preferences.enableBusTracker) && (
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {doc.preferences.enableQrVault && (
            <button
              onClick={() => onNavigate('qrVault')}
              className="ak-card inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl hover:border-brand-500/40 text-xs font-bold cursor-pointer"
            >
              <QrCode className="w-4 h-4 text-brand-500" />
              <span>{t.qrVault.title}</span>
            </button>
          )}
          {doc.preferences.enableBusTracker && (
            <button
              onClick={() => onNavigate('buses')}
              className="ak-card inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl hover:border-brand-500/40 text-xs font-bold cursor-pointer"
            >
              <Bus className="w-4 h-4 text-sky-500" />
              <span>{t.buses.title}</span>
            </button>
          )}
        </div>
      )}

      {/* Horizontal Accounts Strip (or clean add CTA when empty) */}
      {accounts.length > 0 ? (
        <div className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-0.5 min-w-0">
          {accounts.map((acc) => {
            const bal = balances[acc.id] ?? acc.initialBalance;
            return (
              <button
                key={acc.id}
                onClick={() => onNavigate('accounts')}
                className="ak-card rounded-2xl p-3.5 min-w-[162px] shrink-0 text-left hover:border-brand-500/40 transition-colors cursor-pointer relative overflow-hidden"
              >
                <div className="h-1 absolute top-0 inset-x-0" style={{ backgroundColor: acc.color }} />
                <div className="flex items-center gap-2 pt-0.5">
                  <span
                    className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${acc.color}20` }}
                  >
                    <IconBadge name={acc.icon} className="w-3.5 h-3.5" style={{ color: acc.color }} />
                  </span>
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">{acc.name}</span>
                </div>
                <div
                  className={`mt-2.5 text-base font-extrabold num-tabular truncate ${
                    bal < 0 ? 'text-rose-500' : 'text-slate-900 dark:text-[#F4F6FA]'
                  }`}
                >
                  {formatMoney(bal, acc.currency, lang)}
                </div>
              </button>
            );
          })}
          <button
            onClick={() => onNavigate('accounts')}
            className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 px-4 min-w-[110px] shrink-0 flex flex-col items-center justify-center gap-1 text-slate-500 dark:text-slate-400 hover:border-brand-500 hover:text-brand-500 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span className="text-[11px] font-bold">{t.common.add}</span>
          </button>
        </div>
      ) : null}

      {/* Compact Money KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 min-w-0">
        <div className="ak-card p-4 rounded-2xl min-w-0">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="truncate">{t.dashboard.monthlyIncome}</span>
            <TrendingUp className="w-4 h-4 text-emerald-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-base sm:text-xl font-extrabold text-slate-900 dark:text-[#F4F6FA] truncate num-tabular">
            {formatMoney(monthTotals.income, baseCur, lang)}
          </div>
        </div>

        <div className="ak-card p-4 rounded-2xl min-w-0">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="truncate">{t.dashboard.monthlyExpenses}</span>
            <TrendingDown className="w-4 h-4 text-rose-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-base sm:text-xl font-extrabold text-slate-900 dark:text-[#F4F6FA] truncate num-tabular">
            {formatMoney(monthTotals.expense, baseCur, lang)}
          </div>
          {expenseDeltaPct !== null && (
            <div
              className={`text-[11px] mt-0.5 font-semibold num-tabular ${
                expenseDeltaPct > 10 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {expenseDeltaPct > 0 ? `+${expenseDeltaPct}%` : `${expenseDeltaPct}%`} {t.dashboard.vsLastMonth}
            </div>
          )}
        </div>

        <div className="ak-card p-4 rounded-2xl min-w-0">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="truncate">{t.tx.netFlow}</span>
            <PiggyBank className="w-4 h-4 text-sky-500 shrink-0" />
          </div>
          <div
            className={`mt-1.5 text-base sm:text-xl font-extrabold truncate num-tabular ${
              monthTotals.net >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
            }`}
          >
            {formatMoney(monthTotals.net, baseCur, lang, { showSign: true })}
          </div>
        </div>

        <div className="ak-card p-4 rounded-2xl min-w-0">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="truncate">{t.smart.burnRate}</span>
            <Flame className="w-4 h-4 text-amber-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-base sm:text-xl font-extrabold text-slate-900 dark:text-[#F4F6FA] truncate num-tabular">
            {formatMoney(forecast.dailyBurnRate, baseCur, lang)}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.common.perDay}</span>
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-w-0">
        <div className="lg:col-span-7 ak-card p-4 sm:p-5 rounded-3xl min-w-0 overflow-hidden">
          <h3 className="font-bold text-sm text-slate-900 dark:text-[#F4F6FA] mb-4">{t.dashboard.cashflow6m}</h3>
          <div className="h-56 w-full min-w-0 overflow-hidden">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cashflow6m} barGap={4}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.08)'}
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#475569' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: isDark ? '#94A3B8' : '#475569' }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <Tooltip contentStyle={tooltipStyle} formatter={(value: number) => formatMoney(value, baseCur, lang)} />
                <Bar dataKey="income" name={t.tx.income} fill="#10b981" radius={[6, 6, 0, 0]} />
                <Bar dataKey="expense" name={t.tx.expense} fill="#f43f5e" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 ak-card p-4 sm:p-5 rounded-3xl min-w-0 overflow-hidden">
          <h3 className="font-bold text-sm text-slate-900 dark:text-[#F4F6FA] mb-3">
            {t.dashboard.spendingByCategory}
          </h3>
          {pieData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
              {t.common.noData}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-3 min-w-0">
              <div className="h-48 w-full min-w-0 overflow-hidden">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={44}
                      outerRadius={70}
                      paddingAngle={3}
                    >
                      {pieData.map((entry) => (
                        <Cell key={entry.id} fill={entry.color} stroke="none" />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(value: number) => formatMoney(value, baseCur, lang)}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1 min-w-0">
                {pieData.map((item) => {
                  const pct = monthTotals.expense > 0 ? Math.round((item.value / monthTotals.expense) * 100) : 0;
                  return (
                    <div key={item.id} className="flex items-center justify-between text-xs gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                        <span className="truncate font-medium text-slate-700 dark:text-slate-300">{item.name}</span>
                      </div>
                      <span className="font-bold text-slate-900 dark:text-[#F4F6FA] shrink-0 num-tabular">{pct}%</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Date-Grouped Recent Transactions */}
      <div className="ak-card p-4 sm:p-5 rounded-3xl min-w-0">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-bold text-sm text-slate-900 dark:text-[#F4F6FA]">{t.dashboard.recentTransactions}</h3>
          <button
            onClick={() => onNavigate('transactions')}
            className="text-xs font-bold text-brand-500 hover:underline flex items-center gap-1 cursor-pointer"
          >
            {t.dashboard.viewAll} <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {groupedRecent.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t.tx.emptyTitle}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.tx.emptyDesc}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedRecent.map((group) => (
              <div key={group.key} className="space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
                  {group.label}
                </div>
                <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {group.items.map((tx) => {
                    const cat = tx.categoryId ? catMap.get(tx.categoryId) : undefined;
                    const acc = tx.accountId ? accMap.get(tx.accountId) : undefined;
                    return (
                      <button
                        key={tx.id}
                        onClick={() => onEditTx(tx)}
                        className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-[#181E28] rounded-xl px-2 -mx-2 transition-colors cursor-pointer min-w-0"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor:
                                tx.type === 'transfer' ? 'rgba(14,165,233,0.14)' : `${cat?.color || '#64748b'}1f`,
                            }}
                          >
                            <IconBadge
                              name={tx.type === 'transfer' ? 'transfer' : cat?.icon || 'tag'}
                              className="w-4 h-4"
                              style={{ color: tx.type === 'transfer' ? '#0ea5e9' : cat?.color || '#64748b' }}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 dark:text-[#F4F6FA] truncate">
                              {tx.description}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {getCategoryName(cat, lang)}
                              {acc ? ` · ${acc.name}` : tx.bankName ? ` · ${tx.bankName}` : ''}
                            </div>
                          </div>
                        </div>
                        <div
                          className={`text-sm font-extrabold shrink-0 num-tabular ${
                            tx.type === 'income'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : tx.type === 'transfer'
                              ? 'text-sky-600 dark:text-sky-400'
                              : 'text-slate-900 dark:text-[#F4F6FA]'
                          }`}
                        >
                          {tx.type === 'income' ? '+' : tx.type === 'expense' ? '−' : ''}
                          {formatMoney(tx.amount, tx.currency, lang)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

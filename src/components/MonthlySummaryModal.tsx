import React, { useMemo, useState } from 'react';
import { Bus, Calendar, Copy, Flame, Repeat, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import { Modal } from './Modal';
import { IconBadge } from './IconBadge';
import { useBudget } from '../store/useBudgetStore';
import { activeItems, txAmountInBase } from '../engine/smartAnalytics';
import { formatMoney, formatMonthLabel, formatShortDate, getCategoryName } from '../i18n';

interface MonthlySummaryModalProps {
  open: boolean;
  onClose: () => void;
}

export const MonthlySummaryModal: React.FC<MonthlySummaryModalProps> = ({ open, onClose }) => {
  const { doc, selectedMonth, t, lang, showToast } = useBudget();
  const baseCur = doc.preferences.baseCurrency;
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const yearKey = selectedMonth.slice(0, 4);
  const periodPrefix = period === 'month' ? selectedMonth : yearKey;
  const periodLabel = period === 'month' ? formatMonthLabel(selectedMonth, lang) : yearKey;

  const catMap = useMemo(() => new Map(activeItems(doc.categories).map((c) => [c.id, c])), [doc.categories]);

  const data = useMemo(() => {
    const txs = activeItems(doc.transactions).filter((tx) => tx.date.startsWith(periodPrefix));
    let income = 0;
    let expense = 0;
    let subsTotal = 0;
    let busRides = 0;
    const byCat: Record<string, number> = {};
    const byDay: Record<string, number> = {};
    let biggestExpense: { desc: string; amount: number; date: string } | null = null;

    for (const tx of txs) {
      const val = txAmountInBase(tx, doc);
      if (tx.type === 'income') {
        income += val;
      } else if (tx.type === 'expense') {
        expense += val;
        const cid = tx.categoryId || 'uncategorized';
        byCat[cid] = (byCat[cid] || 0) + val;
        byDay[tx.date] = (byDay[tx.date] || 0) + val;

        if (!biggestExpense || val > biggestExpense.amount) {
          biggestExpense = { desc: tx.description, amount: val, date: tx.date };
        }
        if (tx.recurringId || tx.tags.includes('recurring')) {
          subsTotal += val;
        }
        if (/автобус|bus/i.test(tx.description)) {
          busRides += 1;
        }
      }
    }

    const topCats = Object.entries(byCat)
      .map(([cid, amount]) => {
        const cat = catMap.get(cid);
        return {
          id: cid,
          name: getCategoryName(cat, lang),
          color: cat?.color || '#64748b',
          icon: cat?.icon || 'tag',
          amount,
          pct: expense > 0 ? Math.round((amount / expense) * 100) : 0,
        };
      })
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 3);

    let busiestDay: { date: string; amount: number } | null = null;
    for (const [date, amount] of Object.entries(byDay)) {
      if (!busiestDay || amount > busiestDay.amount) {
        busiestDay = { date, amount };
      }
    }

    const net = income - expense;
    const savingsRate = income > 0 ? Math.round(((income - expense) / income) * 100) : 0;

    return { count: txs.length, income, expense, net, savingsRate, topCats, biggestExpense, busiestDay, subsTotal, busRides };
  }, [doc, periodPrefix, catMap, lang]);

  const handleCopy = () => {
    const lines = [
      `akchadas — ${periodLabel}`,
      `${t.dashboard.monthlyIncome}: +${formatMoney(data.income, baseCur, lang)}`,
      `${t.dashboard.monthlyExpenses}: −${formatMoney(data.expense, baseCur, lang)}`,
      `${t.tx.netFlow}: ${formatMoney(data.net, baseCur, lang, { showSign: true })}`,
      data.topCats.length > 0
        ? `${t.summary.topCategories}: ${data.topCats.map((c) => `${c.name} (${c.pct}%)`).join(', ')}`
        : '',
    ].filter(Boolean);
    navigator.clipboard?.writeText(lines.join('\n'));
    showToast(t.common.copied, 'success');
  };

  return (
    <Modal open={open} onClose={onClose} title={t.summary.title} compactHeader>
      <div className="space-y-4">
        {/* Period toggle */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex p-1 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs font-bold">
            <button
              type="button"
              onClick={() => setPeriod('month')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                period === 'month' ? 'bg-brand-500 text-on-brand' : 'opacity-70'
              }`}
            >
              {t.summary.month}
            </button>
            <button
              type="button"
              onClick={() => setPeriod('year')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                period === 'year' ? 'bg-brand-500 text-on-brand' : 'opacity-70'
              }`}
            >
              {t.summary.year}
            </button>
          </div>
          <span className="text-xs font-bold opacity-70">{periodLabel}</span>
        </div>

        {data.count === 0 ? (
          <div className="py-10 text-center text-sm opacity-60">{t.summary.noDataPeriod}</div>
        ) : (
          <>
            {/* Hero Wrapped Card */}
            <div className="ak-hero-glass rounded-3xl p-5 text-white space-y-4">
              <div className="flex items-center justify-between text-xs text-brand-300 font-bold uppercase tracking-wider">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> {periodLabel}
                </span>
                <span>{data.savingsRate}% {t.dashboard.savingsRate}</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-[11px] text-slate-400 flex items-center gap-1">
                    <TrendingUp className="w-3 h-3 text-emerald-400" /> {t.dashboard.monthlyIncome}
                  </div>
                  <div className="text-lg font-extrabold text-emerald-400 num-tabular">
                    +{formatMoney(data.income, baseCur, lang, { compact: true })}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 flex items-center gap-1">
                    <TrendingDown className="w-3 h-3 text-rose-400" /> {t.dashboard.monthlyExpenses}
                  </div>
                  <div className="text-lg font-extrabold text-rose-400 num-tabular">
                    −{formatMoney(data.expense, baseCur, lang, { compact: true })}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-white/10 flex items-center justify-between">
                <span className="text-xs text-slate-300">{t.tx.netFlow}</span>
                <span className="text-xl font-extrabold num-tabular">
                  {formatMoney(data.net, baseCur, lang, { showSign: true })}
                </span>
              </div>
            </div>

            {/* Top-3 Categories */}
            {data.topCats.length > 0 && (
              <div className="space-y-2.5">
                <div className="text-xs font-bold opacity-70">{t.summary.topCategories}</div>
                {data.topCats.map((c) => (
                  <div key={c.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="flex items-center gap-2 font-semibold truncate">
                        <IconBadge name={c.icon} className="w-3.5 h-3.5 shrink-0" style={{ color: c.color }} />
                        <span className="truncate">{c.name}</span>
                      </span>
                      <span className="font-bold num-tabular shrink-0">
                        {formatMoney(c.amount, baseCur, lang)} ({c.pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full ak-surface-alt overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${c.pct}%`, backgroundColor: c.color }} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Highlights */}
            <div className="grid grid-cols-2 gap-2.5">
              {data.biggestExpense && (
                <div className="p-3 rounded-2xl ak-surface-alt border border-[var(--ak-border)] min-w-0">
                  <div className="text-[11px] opacity-65 flex items-center gap-1">
                    <Flame className="w-3 h-3 text-rose-500" /> {t.summary.biggestExpense}
                  </div>
                  <div className="text-xs font-bold truncate mt-1">{data.biggestExpense.desc}</div>
                  <div className="text-sm font-extrabold num-tabular text-rose-500">
                    {formatMoney(data.biggestExpense.amount, baseCur, lang)}
                  </div>
                </div>
              )}

              {data.busiestDay && (
                <div className="p-3 rounded-2xl ak-surface-alt border border-[var(--ak-border)] min-w-0">
                  <div className="text-[11px] opacity-65 flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-amber-500" /> {t.summary.busiestDay}
                  </div>
                  <div className="text-xs font-bold mt-1">{formatShortDate(data.busiestDay.date, lang)}</div>
                  <div className="text-sm font-extrabold num-tabular">
                    {formatMoney(data.busiestDay.amount, baseCur, lang)}
                  </div>
                </div>
              )}

              {data.subsTotal > 0 && (
                <div className="p-3 rounded-2xl ak-surface-alt border border-[var(--ak-border)] min-w-0">
                  <div className="text-[11px] opacity-65 flex items-center gap-1">
                    <Repeat className="w-3 h-3 text-sky-500" /> {t.summary.subsTotal}
                  </div>
                  <div className="text-sm font-extrabold num-tabular mt-1">
                    {formatMoney(data.subsTotal, baseCur, lang)}
                  </div>
                </div>
              )}

              {data.busRides > 0 && (
                <div className="p-3 rounded-2xl ak-surface-alt border border-[var(--ak-border)] min-w-0">
                  <div className="text-[11px] opacity-65 flex items-center gap-1">
                    <Bus className="w-3 h-3 text-brand-500" /> {t.summary.busRides}
                  </div>
                  <div className="text-sm font-extrabold num-tabular mt-1">
                    {data.busRides} {t.buses.ridesUnit}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="w-full py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /> {t.summary.copySummary}
            </button>
          </>
        )}
      </div>
    </Modal>
  );
};

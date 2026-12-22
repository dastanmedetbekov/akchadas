import React, { useMemo, useState } from 'react';
import { Copy, Plus, Sparkles, Trash2 } from 'lucide-react';
import { IconBadge } from '../components/IconBadge';
import { SelectPicker } from '../components/SelectPicker';
import { AmountKeypad, evaluateAmountExpression } from '../components/AmountKeypad';
import { useBudget } from '../store/useBudgetStore';
import { activeItems, compute503020, computeMonthTotals } from '../engine/smartAnalytics';
import { formatMoney, getCategoryName } from '../i18n';
import { Modal } from '../components/Modal';

export const BudgetPage: React.FC = () => {
  const {
    doc,
    selectedMonth,
    t,
    lang,
    setBudgetLimit,
    deleteBudgetLimit,
    copyPreviousMonthBudgets,
    autoFillBudgetsFromAverage,
    updatePreferences,
    showToast,
  } = useBudget();

  const baseCur = doc.preferences.baseCurrency;
  const expenseCategories = useMemo(
    () => activeItems(doc.categories).filter((c) => c.type === 'expense'),
    [doc.categories]
  );
  const catMap = useMemo(() => new Map(expenseCategories.map((c) => [c.id, c])), [expenseCategories]);

  const monthBudgets = useMemo(
    () => activeItems(doc.budgets).filter((b) => b.month === selectedMonth),
    [doc.budgets, selectedMonth]
  );
  const totals = useMemo(() => computeMonthTotals(doc, selectedMonth), [doc, selectedMonth]);
  const rule = useMemo(() => compute503020(doc, selectedMonth), [doc, selectedMonth]);

  const [modalOpen, setModalOpen] = useState(false);
  const [catId, setCatId] = useState(expenseCategories[0]?.id || '');
  const [limitExpr, setLimitExpr] = useState('');
  const [rollover, setRollover] = useState(false);

  const plannedIncome = doc.preferences.monthlyIncomeTarget || totals.income;
  const totalBudgeted = monthBudgets.reduce((s, b) => s + b.amount, 0);
  const leftToAssign = plannedIncome - totalBudgeted;

  const openEditor = (existingCatId?: string, existingAmount?: number, existingRollover?: boolean) => {
    setCatId(existingCatId || expenseCategories[0]?.id || '');
    setLimitExpr(existingAmount !== undefined && existingAmount > 0 ? String(existingAmount) : '');
    setRollover(Boolean(existingRollover));
    setModalOpen(true);
  };

  const handleSaveLimit = () => {
    const num = evaluateAmountExpression(limitExpr);
    if (!catId || num <= 0) return;
    setBudgetLimit(catId, selectedMonth, num, rollover);
    setModalOpen(false);
    showToast(t.common.save, 'success');
  };

  const catOptions = useMemo(
    () =>
      expenseCategories.map((c) => ({
        value: c.id,
        title: getCategoryName(c, lang),
        icon: c.icon,
        color: c.color,
      })),
    [expenseCategories, lang]
  );

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-[#F4F6FA]">{t.budget.title}</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">{t.budget.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              const n = copyPreviousMonthBudgets(selectedMonth);
              showToast(
                n > 0
                  ? `${t.budget.copyPrevMonth}: ${n}`
                  : lang === 'ru'
                  ? 'В прошлом месяце не было лимитов'
                  : 'No budgets in previous month',
                n > 0 ? 'success' : 'info'
              );
            }}
            className="ak-card inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-emerald-500/40 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" /> {t.budget.copyPrevMonth}
          </button>
          <button
            onClick={() => {
              const n = autoFillBudgetsFromAverage(selectedMonth);
              showToast(
                n > 0
                  ? `${t.budget.autoFillAvg}: ${n}`
                  : lang === 'ru'
                  ? 'Недостаточно истории расходов'
                  : 'Not enough expense history',
                n > 0 ? 'success' : 'info'
              );
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-500/12 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-xs font-bold hover:bg-sky-500/20 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" /> {t.budget.autoFillAvg}
          </button>
          <button
            onClick={() => openEditor()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold shadow-lg shadow-emerald-500/20 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> {t.budget.addBudgetLimit}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 min-w-0">
        <div className="ak-card p-4 rounded-2xl min-w-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t.budget.plannedIncome}</div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              value={doc.preferences.monthlyIncomeTarget || ''}
              onChange={(e) => updatePreferences({ monthlyIncomeTarget: parseFloat(e.target.value) || 0 })}
              placeholder="0"
              className="w-full text-xl font-extrabold bg-transparent text-slate-900 dark:text-[#F4F6FA] border-b border-dashed border-slate-300 dark:border-white/20 focus:border-emerald-500 focus:outline-none pb-0.5 num-tabular"
            />
            <span className="text-sm font-bold text-slate-500 dark:text-slate-400 shrink-0">{baseCur}</span>
          </div>
        </div>

        <div className="ak-card p-4 rounded-2xl min-w-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t.budget.totalBudgeted}</div>
          <div className="text-xl font-extrabold text-slate-900 dark:text-[#F4F6FA] truncate num-tabular">
            {formatMoney(totalBudgeted, baseCur, lang)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 num-tabular">
            {t.budget.spent}: {formatMoney(totals.expense, baseCur, lang)}
          </div>
        </div>

        <div className="ak-card p-4 rounded-2xl min-w-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t.budget.leftToAssign}</div>
          <div
            className={`text-xl font-extrabold truncate num-tabular ${
              leftToAssign >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
            }`}
          >
            {formatMoney(leftToAssign, baseCur, lang, { showSign: true })}
          </div>
        </div>
      </div>

      <div className="ak-card p-4 sm:p-5 rounded-3xl min-w-0">
        <h3 className="font-bold text-sm text-slate-900 dark:text-[#F4F6FA] mb-4">{t.budget.rule503020}</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {[
            {
              key: 'need',
              label: t.budget.needs,
              actual: rule.needActual,
              pct: totals.expense > 0 || totals.income > 0 ? rule.needPct : 0,
              target: rule.targets.need,
              barColor: 'bg-sky-500',
            },
            {
              key: 'want',
              label: t.budget.wants,
              actual: rule.wantActual,
              pct: totals.expense > 0 || totals.income > 0 ? rule.wantPct : 0,
              target: rule.targets.want,
              barColor: 'bg-amber-500',
            },
            {
              key: 'savings',
              label: t.budget.savings,
              actual: rule.savingsActual,
              pct: totals.expense > 0 || totals.income > 0 ? rule.savingsPct : 0,
              target: rule.targets.savings,
              barColor: 'bg-emerald-500',
            },
          ].map((b) => {
            const over = b.key !== 'savings' ? b.pct > b.target + 5 : b.pct < b.target - 5;
            return (
              <div
                key={b.key}
                className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#181E28] border border-slate-200/80 dark:border-white/[0.06] space-y-2 min-w-0"
              >
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="font-bold text-slate-800 dark:text-slate-100 truncate">{b.label}</span>
                  <span
                    className={`font-extrabold shrink-0 num-tabular ${
                      over && totals.income > 0 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {b.pct}% <span className="text-slate-500 dark:text-slate-400 font-medium">/ {b.target}%</span>
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-200 dark:bg-[#0E1219] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${b.barColor}`}
                    style={{ width: `${Math.min(100, b.pct)}%` }}
                  />
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 truncate num-tabular">
                  {t.budget.actual}:{' '}
                  <strong className="text-slate-900 dark:text-[#F4F6FA]">{formatMoney(b.actual, baseCur, lang)}</strong>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {monthBudgets.length === 0 ? (
        <div className="ak-card p-10 rounded-3xl text-center">
          <div className="text-base font-bold text-slate-800 dark:text-slate-200">{t.budget.noBudgetsYet}</div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.budget.noBudgetsHint}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0">
          {monthBudgets.map((b) => {
            const cat = catMap.get(b.categoryId);
            const spent = totals.byCategory[b.categoryId] || 0;
            const pct = b.amount > 0 ? Math.round((spent / b.amount) * 100) : 0;
            const remaining = b.amount - spent;
            const state = pct >= 100 ? 'exceeded' : pct >= 80 ? 'warning' : 'healthy';

            return (
              <div key={b.id} className="ak-card p-4 rounded-2xl space-y-3 min-w-0">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${cat?.color || '#64748b'}1f` }}
                    >
                      <IconBadge name={cat?.icon || 'tag'} className="w-4 h-4" style={{ color: cat?.color || '#64748b' }} />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 dark:text-[#F4F6FA] truncate">
                        {getCategoryName(cat, lang)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 num-tabular truncate">
                        {formatMoney(spent, baseCur, lang)} {t.common.of} {formatMoney(b.amount, baseCur, lang)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => openEditor(b.categoryId, b.amount, b.rollover)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-[#222B3B] cursor-pointer"
                    >
                      {t.common.edit}
                    </button>
                    <button
                      onClick={() => deleteBudgetLimit(b.id)}
                      className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="h-2.5 rounded-full bg-slate-200/80 dark:bg-[#181E28] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      state === 'exceeded' ? 'bg-rose-500' : state === 'warning' ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-xs gap-2 num-tabular">
                  <span
                    className={`font-bold ${
                      state === 'exceeded'
                        ? 'text-rose-500'
                        : state === 'warning'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {pct}% · {state === 'exceeded' ? t.budget.exceeded : state === 'warning' ? t.budget.warning : t.budget.healthy}
                  </span>
                  <span className={remaining < 0 ? 'text-rose-500 font-bold' : 'text-slate-600 dark:text-slate-400 font-medium'}>
                    {remaining >= 0
                      ? `${formatMoney(remaining, baseCur, lang)} ${t.common.left}`
                      : `${formatMoney(Math.abs(remaining), baseCur, lang)} ${t.common.over}`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t.budget.addBudgetLimit} compactHeader>
        <div className="space-y-4">
          <SelectPicker
            label={t.common.category}
            value={catId}
            options={catOptions}
            onChange={setCatId}
            compact
          />

          <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={rollover}
              onChange={(e) => setRollover(e.target.checked)}
              className="w-4 h-4 rounded accent-emerald-500"
            />
            {t.budget.rollover}
          </label>

          <AmountKeypad
            expression={limitExpr}
            onChange={setLimitExpr}
            currency={baseCur}
            lang={lang}
            submitLabel={t.common.save}
            onSubmit={handleSaveLimit}
            tone="neutral"
            label={t.budget.limit}
          />
        </div>
      </Modal>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { CalendarClock, Check, HandCoins, Plus, Target, Trash2 } from 'lucide-react';
import { GOAL_ICON_KEYS, IconBadge } from '../components/IconBadge';
import { useBudget } from '../store/useBudgetStore';
import { activeItems } from '../engine/smartAnalytics';
import { convertCurrency, formatMoney, formatShortDate, getCategoryName, todayIso } from '../i18n';
import { Modal } from '../components/Modal';
import type { DebtDirection, RecurrenceFrequency } from '../types/budget';

interface GoalsRecurringPageProps {
  mode?: 'all' | 'debts' | 'goals';
}

export const GoalsRecurringPage: React.FC<GoalsRecurringPageProps> = ({ mode = 'all' }) => {
  const {
    doc,
    t,
    lang,
    upsertGoal,
    deleteGoal,
    contributeToGoal,
    upsertRecurring,
    deleteRecurring,
    markRecurringPaid,
    upsertDebt,
    deleteDebt,
    recordDebtPayment,
    showToast,
  } = useBudget();

  const baseCur = doc.preferences.baseCurrency;
  const [subTab, setSubTab] = useState<'goals' | 'recurring' | 'debts'>(mode === 'debts' ? 'debts' : 'goals');

  React.useEffect(() => {
    if (mode === 'debts') setSubTab('debts');
    else if (mode === 'goals' && subTab === 'debts') setSubTab('goals');
  }, [mode]);

  const goals = useMemo(() => activeItems(doc.goals), [doc.goals]);
  const recurring = useMemo(
    () => activeItems(doc.recurring).slice().sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate)),
    [doc.recurring]
  );
  const debts = useMemo(() => activeItems(doc.debts), [doc.debts]);
  const accounts = useMemo(() => activeItems(doc.accounts), [doc.accounts]);
  const categories = useMemo(() => activeItems(doc.categories), [doc.categories]);
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const [goalModal, setGoalModal] = useState(false);
  const [gName, setGName] = useState('');
  const [gTarget, setGTarget] = useState('');
  const [gCurrent, setGCurrent] = useState('0');
  const [gDeadline, setGDeadline] = useState('');
  const [gIcon, setGIcon] = useState('target');

  const [contribGoalId, setContribGoalId] = useState<string | null>(null);
  const [contribAmount, setContribAmount] = useState('');
  const [contribAccountId, setContribAccountId] = useState('');

  const [recModal, setRecModal] = useState(false);
  const [rTitle, setRTitle] = useState('');
  const [rType, setRType] = useState<'expense' | 'income'>('expense');
  const [rAmount, setRAmount] = useState('');
  const [rAccountId, setRAccountId] = useState('');
  const [rCategoryId, setRCategoryId] = useState('');
  const [rFreq, setRFreq] = useState<RecurrenceFrequency>('monthly');
  const [rDate, setRDate] = useState(todayIso());

  const [debtModal, setDebtModal] = useState(false);
  const [dPerson, setDPerson] = useState('');
  const [dDir, setDDir] = useState<DebtDirection>('owed');
  const [dTotal, setDTotal] = useState('');
  const [dDue, setDDue] = useState('');
  const [dNotes, setDNotes] = useState('');

  const monthlySubBurn = useMemo(() => {
    return recurring
      .filter((r) => r.active && r.type === 'expense')
      .reduce((sum, r) => {
        const val = convertCurrency(r.amount, r.currency, baseCur, doc.preferences.exchangeRates);
        const mult =
          r.frequency === 'daily'
            ? 30
            : r.frequency === 'weekly'
            ? 4.33
            : r.frequency === 'biweekly'
            ? 2.16
            : r.frequency === 'yearly'
            ? 1 / 12
            : 1;
        return sum + val * mult;
      }, 0);
  }, [recurring, baseCur, doc.preferences.exchangeRates]);

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {mode !== 'debts' ? (
          <div className="inline-flex p-1 rounded-2xl ak-surface-alt border border-[var(--ak-border)] max-w-full overflow-x-auto">
            {(mode === 'goals'
              ? [
                  { id: 'goals', label: t.goals.tabGoals, icon: Target },
                  { id: 'recurring', label: t.goals.tabRecurring, icon: CalendarClock },
                ]
              : [
                  { id: 'goals', label: t.goals.tabGoals, icon: Target },
                  { id: 'recurring', label: t.goals.tabRecurring, icon: CalendarClock },
                  { id: 'debts', label: t.goals.tabDebts, icon: HandCoins },
                ]
            ).map((tab) => {
              const Icon = tab.icon;
              const active = subTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setSubTab(tab.id as typeof subTab)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer shrink-0 ${
                    active ? 'bg-brand-500 text-on-brand shadow-sm' : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="text-sm font-bold opacity-80">{t.goals.tabDebts}</div>
        )}

        <button
          onClick={() => {
            if (subTab === 'goals') setGoalModal(true);
            else if (subTab === 'recurring') {
              setRAccountId(accounts[0]?.id || '');
              setRCategoryId(categories.find((c) => c.type === rType)?.id || '');
              setRecModal(true);
            } else setDebtModal(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-xs font-bold shadow-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {subTab === 'goals' ? t.goals.addGoal : subTab === 'recurring' ? t.goals.addRecurring : t.goals.addDebt}
        </button>
      </div>

      {subTab === 'goals' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 min-w-0">
          {goals.length === 0 && (
            <div className="md:col-span-2 lg:col-span-3 p-10 rounded-2xl ak-card text-center text-sm text-slate-400">
              {t.common.noData}
            </div>
          )}
          {goals.map((g) => {
            const pct = g.targetAmount > 0 ? Math.min(100, Math.round((g.currentAmount / g.targetAmount) * 100)) : 0;
            const remaining = Math.max(0, g.targetAmount - g.currentAmount);
            let reqMonthly: number | null = null;
            if (g.deadline && remaining > 0) {
              const monthsLeft = Math.max(
                1,
                Math.ceil((new Date(g.deadline).getTime() - Date.now()) / (1000 * 60 * 60 * 24 * 30))
              );
              reqMonthly = remaining / monthsLeft;
            }
            return (
              <div
                key={g.id}
                className="p-5 rounded-2xl ak-card flex flex-col justify-between gap-4 min-w-0"
              >
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${g.color || '#10b981'}20` }}
                    >
                      <IconBadge name={g.icon || 'target'} className="w-5 h-5" style={{ color: g.color || '#10b981' }} />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white truncate">{g.name}</div>
                      {g.deadline && (
                        <div className="text-xs text-slate-500">
                          {t.goals.deadline}: {formatShortDate(g.deadline, lang)}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => deleteGoal(g.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-xs gap-2">
                    <span className="font-bold text-slate-900 dark:text-white truncate">
                      {formatMoney(g.currentAmount, g.currency, lang)}
                    </span>
                    <span className="text-slate-500 shrink-0">
                      {t.common.of} {formatMoney(g.targetAmount, g.currency, lang)} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: g.color || '#10b981' }}
                    />
                  </div>
                  {reqMonthly !== null && (
                    <div className="text-[11px] text-slate-500">
                      {t.goals.requiredMonthly}:{' '}
                      <strong className="text-emerald-600 dark:text-emerald-400">
                        {formatMoney(reqMonthly, g.currency, lang)}
                        {t.common.perMonth}
                      </strong>
                    </div>
                  )}
                </div>

                <button
                  onClick={() => {
                    setContribGoalId(g.id);
                    setContribAmount('');
                    setContribAccountId(accounts[0]?.id || '');
                  }}
                  disabled={pct >= 100}
                  className="w-full py-2.5 rounded-xl bg-brand-500/15 hover:bg-brand-500/25 disabled:opacity-50 text-brand-500 text-xs font-bold cursor-pointer"
                >
                  {pct >= 100 ? t.goals.completed : `+ ${t.goals.contribute}`}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {subTab === 'recurring' && (
        <div className="space-y-4 min-w-0">
          <div className="grid grid-cols-2 gap-3">
            <div className="p-4 rounded-2xl ak-card min-w-0">
              <div className="text-xs text-slate-500">{t.goals.monthlyBurn}</div>
              <div className="text-lg sm:text-xl font-extrabold text-amber-500 mt-1 truncate">
                {formatMoney(monthlySubBurn, baseCur, lang)}
                <span className="text-xs font-normal text-slate-400">{t.common.perMonth}</span>
              </div>
            </div>
            <div className="p-4 rounded-2xl ak-card min-w-0">
              <div className="text-xs text-slate-500">{t.goals.yearlyBurn}</div>
              <div className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-1 truncate">
                {formatMoney(monthlySubBurn * 12, baseCur, lang)}
              </div>
            </div>
          </div>

          <div className="rounded-2xl ak-card divide-y divide-slate-100 dark:divide-slate-800">
            {recurring.length === 0 && (
              <div className="p-10 text-center text-sm text-slate-400">{t.common.noData}</div>
            )}
            {recurring.map((r) => {
              const cat = catMap.get(r.categoryId);
              return (
                <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${cat?.color || '#64748b'}1f` }}
                    >
                      <IconBadge name={cat?.icon || 'repeat'} className="w-4 h-4" style={{ color: cat?.color || '#64748b' }} />
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 dark:text-white truncate">{r.title}</div>
                      <div className="text-xs text-slate-500">
                        {t.goals.frequencies[r.frequency]} · {t.goals.nextDueDate}: {formatShortDate(r.nextDueDate, lang)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-sm font-bold ${
                        r.type === 'income' ? 'text-emerald-500' : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {r.type === 'income' ? '+' : '−'}
                      {formatMoney(r.amount, r.currency, lang)}
                    </span>
                    <button
                      onClick={() => {
                        markRecurringPaid(r.id);
                        showToast(t.goals.markPaid, 'success');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-brand-500/15 hover:bg-brand-500/25 text-brand-500 text-xs font-semibold cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> {t.goals.markPaid}
                    </button>
                    <button
                      onClick={() => deleteRecurring(r.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {subTab === 'debts' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-w-0">
          {debts.length === 0 && (
            <div className="md:col-span-2 p-10 rounded-2xl ak-card text-center text-sm text-slate-400">
              {t.common.noData}
            </div>
          )}
          {debts.map((d) => {
            const rem = Math.max(0, d.totalAmount - d.paidAmount);
            const pct = d.totalAmount > 0 ? Math.round((d.paidAmount / d.totalAmount) * 100) : 100;
            return (
              <div
                key={d.id}
                className="p-5 rounded-2xl ak-card space-y-3 min-w-0"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-lg text-[11px] font-bold mb-1 ${
                        d.direction === 'owed'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-rose-500/15 text-rose-500'
                      }`}
                    >
                      {d.direction === 'owed' ? t.goals.owedToMe : t.goals.iOwe}
                    </span>
                    <div className="font-bold text-slate-900 dark:text-white truncate">{d.person}</div>
                    {d.notes && <div className="text-xs text-slate-500 truncate">{d.notes}</div>}
                  </div>
                  <button
                    onClick={() => deleteDebt(d.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">
                    {t.goals.paidSoFar}: {formatMoney(d.paidAmount, d.currency, lang)}
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {t.goals.remaining}: {formatMoney(rem, d.currency, lang)}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                </div>

                {!d.settled ? (
                  <button
                    onClick={() => {
                      const valStr = prompt(`${t.goals.recordPayment} (${d.currency}):`, String(rem));
                      const val = parseFloat((valStr || '').replace(',', '.'));
                      if (val > 0) {
                        recordDebtPayment(d.id, val);
                        showToast(t.common.save, 'success');
                      }
                    }}
                    className="w-full py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    {t.goals.recordPayment}
                  </button>
                ) : (
                  <div className="flex items-center justify-center gap-1 text-xs font-bold text-emerald-500">
                    <Check className="w-3.5 h-3.5" /> {t.goals.settled}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={goalModal} onClose={() => setGoalModal(false)} title={t.goals.addGoal}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const target = parseFloat(gTarget.replace(',', '.'));
            if (!gName.trim() || !target) return;
            upsertGoal({
              name: gName.trim(),
              targetAmount: target,
              currentAmount: parseFloat(gCurrent.replace(',', '.')) || 0,
              currency: baseCur,
              deadline: gDeadline || undefined,
              color: '#10b981',
              icon: gIcon,
            });
            setGoalModal(false);
            setGName('');
            setGTarget('');
            setGCurrent('0');
          }}
          className="space-y-4"
        >
          <div className="flex flex-wrap gap-2">
            {GOAL_ICON_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setGIcon(key)}
                className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer ${
                  gIcon === key ? 'border-brand-500 bg-brand-500/15 text-brand-500' : 'border-[var(--ak-border)] ak-surface-alt opacity-70 hover:opacity-100'
                }`}
              >
                <IconBadge name={key} className="w-4 h-4" />
              </button>
            ))}
          </div>
          <input
            type="text"
            required
            placeholder={t.goals.goalName}
            value={gName}
            onChange={(e) => setGName(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="number"
              required
              placeholder={t.goals.targetAmount}
              value={gTarget}
              onChange={(e) => setGTarget(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm font-bold"
            />
            <input
              type="number"
              placeholder={t.goals.currentAmount}
              value={gCurrent}
              onChange={(e) => setGCurrent(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">{t.goals.deadline}</label>
            <input
              type="date"
              value={gDeadline}
              onChange={(e) => setGDeadline(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setGoalModal(false)} className="px-4 py-2 text-sm cursor-pointer">
              {t.common.cancel}
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-sm font-bold cursor-pointer">
              {t.common.save}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(contribGoalId)} onClose={() => setContribGoalId(null)} title={t.goals.contribute}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const val = parseFloat(contribAmount.replace(',', '.'));
            if (contribGoalId && val > 0) {
              contributeToGoal(contribGoalId, val, contribAccountId || undefined);
              showToast(t.goals.contribute, 'success');
              setContribGoalId(null);
            }
          }}
          className="space-y-4"
        >
          <input
            type="number"
            required
            autoFocus
            placeholder={t.common.amount}
            value={contribAmount}
            onChange={(e) => setContribAmount(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-lg font-bold"
          />
          <div>
            <label className="block text-xs text-slate-500 mb-1">{t.tx.fromAccount}</label>
            <select
              value={contribAccountId}
              onChange={(e) => setContribAccountId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm"
            >
              <option value="">{t.tx.noAccountOption}</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setContribGoalId(null)} className="px-4 py-2 text-sm cursor-pointer">
              {t.common.cancel}
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-sm font-bold cursor-pointer">
              {t.common.confirm}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={recModal} onClose={() => setRecModal(false)} title={t.goals.addRecurring}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const amt = parseFloat(rAmount.replace(',', '.'));
            if (!rTitle.trim() || !amt) return;
            const acc = accounts.find((a) => a.id === rAccountId);
            upsertRecurring({
              title: rTitle.trim(),
              type: rType,
              amount: amt,
              currency: acc?.currency || baseCur,
              accountId: acc?.id || '',
              categoryId: rCategoryId,
              frequency: rFreq,
              nextDueDate: rDate,
              autoPost: false,
              active: true,
            });
            setRecModal(false);
            setRTitle('');
            setRAmount('');
          }}
          className="space-y-4"
        >
          <input
            type="text"
            required
            placeholder={t.goals.recurringTitle}
            value={rTitle}
            onChange={(e) => setRTitle(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={rType}
              onChange={(e) => setRType(e.target.value as 'expense' | 'income')}
              className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm"
            >
              <option value="expense">{t.tx.expense}</option>
              <option value="income">{t.tx.income}</option>
            </select>
            <input
              type="number"
              required
              placeholder={t.common.amount}
              value={rAmount}
              onChange={(e) => setRAmount(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm font-bold"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select
              value={rFreq}
              onChange={(e) => setRFreq(e.target.value as RecurrenceFrequency)}
              className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm"
            >
              {(Object.keys(t.goals.frequencies) as RecurrenceFrequency[]).map((f) => (
                <option key={f} value={f}>
                  {t.goals.frequencies[f]}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={rDate}
              onChange={(e) => setRDate(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select
              value={rAccountId}
              onChange={(e) => setRAccountId(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm"
            >
              <option value="">{t.tx.noAccountOption}</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <select
              value={rCategoryId}
              onChange={(e) => setRCategoryId(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm"
            >
              {categories
                .filter((c) => c.type === rType)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {getCategoryName(c, lang)}
                  </option>
                ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRecModal(false)} className="px-4 py-2 text-sm cursor-pointer">
              {t.common.cancel}
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-sm font-bold cursor-pointer">
              {t.common.save}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={debtModal} onClose={() => setDebtModal(false)} title={t.goals.addDebt}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const tot = parseFloat(dTotal.replace(',', '.'));
            if (!dPerson.trim() || !tot) return;
            upsertDebt({
              person: dPerson.trim(),
              direction: dDir,
              totalAmount: tot,
              paidAmount: 0,
              currency: baseCur,
              dueDate: dDue || undefined,
              notes: dNotes.trim() || undefined,
              settled: false,
            });
            setDebtModal(false);
            setDPerson('');
            setDTotal('');
            setDNotes('');
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDDir('owed')}
              className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
                dDir === 'owed' ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500' : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              {t.goals.owedToMe}
            </button>
            <button
              type="button"
              onClick={() => setDDir('owe')}
              className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
                dDir === 'owe' ? 'border-rose-500 bg-rose-500/15 text-rose-500' : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              {t.goals.iOwe}
            </button>
          </div>
          <input
            type="text"
            required
            placeholder={t.goals.person}
            value={dPerson}
            onChange={(e) => setDPerson(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm"
          />
          <input
            type="number"
            required
            placeholder={t.common.amount}
            value={dTotal}
            onChange={(e) => setDTotal(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm font-bold"
          />
          <input
            type="date"
            value={dDue}
            onChange={(e) => setDDue(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm"
          />
          <input
            type="text"
            placeholder={t.common.notes}
            value={dNotes}
            onChange={(e) => setDNotes(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDebtModal(false)} className="px-4 py-2 text-sm cursor-pointer">
              {t.common.cancel}
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-sm font-bold cursor-pointer">
              {t.common.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

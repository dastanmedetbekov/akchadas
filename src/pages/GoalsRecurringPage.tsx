import React, { useMemo, useRef, useState } from 'react';
import { Calculator, CalendarClock, Check, Edit3, HandCoins, Plus, Target, Trash2 } from 'lucide-react';
import { GOAL_ICON_KEYS, IconBadge } from '../components/IconBadge';
import { SelectPicker } from '../components/SelectPicker';
import { AmountKeypad, evaluateAmountExpression } from '../components/AmountKeypad';
import { useBudget } from '../store/useBudgetStore';
import { activeItems } from '../engine/smartAnalytics';
import { CURRENCIES, convertCurrency, formatMoney, formatShortDate, getCategoryName, todayIso } from '../i18n';
import { Modal } from '../components/Modal';
import type { DebtDirection, DebtItem, RecurrenceFrequency, RecurringRule, SavingsGoal } from '../types/budget';

interface GoalsRecurringPageProps {
  mode?: 'all' | 'debts' | 'recurring' | 'goals';
}

const SUB_PRESETS: { title: string; amount: string; currency: string; categoryId: string; icon: string }[] = [
  { title: 'Spotify', amount: '2.99', currency: 'USD', categoryId: 'cat_entertainment', icon: 'film' },
  { title: 'YouTube Premium', amount: '3.99', currency: 'USD', categoryId: 'cat_entertainment', icon: 'film' },
  { title: 'iCloud+', amount: '0.99', currency: 'USD', categoryId: 'cat_telecom', icon: 'smartphone' },
  { title: 'ChatGPT Plus', amount: '20', currency: 'USD', categoryId: 'cat_education', icon: 'laptop' },
  { title: 'Интернет', amount: '1200', currency: 'KGS', categoryId: 'cat_housing', icon: 'home' },
  { title: 'Мобильная связь', amount: '350', currency: 'KGS', categoryId: 'cat_telecom', icon: 'smartphone' },
];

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
    requestConfirm,
  } = useBudget();

  const baseCur = doc.preferences.baseCurrency;
  const [subTab, setSubTab] = useState<'goals' | 'recurring' | 'debts'>(
    mode === 'debts' ? 'debts' : mode === 'recurring' ? 'recurring' : 'goals'
  );

  React.useEffect(() => {
    if (mode === 'debts') setSubTab('debts');
    else if (mode === 'recurring') setSubTab('recurring');
    else if (mode === 'goals') setSubTab('goals');
  }, [mode]);

  const goals = useMemo(() => activeItems(doc.goals), [doc.goals]);
  const recurring = useMemo(
    () => activeItems(doc.recurring).slice().sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate)),
    [doc.recurring]
  );
  const debts = useMemo(() => activeItems(doc.debts), [doc.debts]);
  const accounts = useMemo(() => activeItems(doc.accounts).filter((a) => !a.archived), [doc.accounts]);
  const categories = useMemo(() => activeItems(doc.categories), [doc.categories]);
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const currencyOptions = useMemo(
    () =>
      Object.entries(CURRENCIES).map(([code, info]) => ({
        value: code,
        badge: code,
        title: lang === 'ru' ? info.nameRu : info.nameEn,
        subtitle: info.symbol,
      })),
    [lang]
  );

  const accountOptions = useMemo(
    () => [
      { value: '', title: t.tx.noAccountOption, icon: 'wallet', color: '#64748b' },
      ...accounts.map((a) => ({
        value: a.id,
        title: a.name,
        badge: a.currency,
        icon: a.icon,
        color: a.color,
      })),
    ],
    [accounts, t]
  );

  // Goals state
  const [goalModal, setGoalModal] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [gName, setGName] = useState('');
  const [gTargetExpr, setGTargetExpr] = useState('');
  const [gCurrent, setGCurrent] = useState('0');
  const [gCurrency, setGCurrency] = useState(baseCur);
  const [gDeadline, setGDeadline] = useState('');
  const [gIcon, setGIcon] = useState('target');

  const [contribGoal, setContribGoal] = useState<SavingsGoal | null>(null);
  const [contribExpr, setContribExpr] = useState('');
  const [contribAccountId, setContribAccountId] = useState('');

  // Recurring / Subscriptions state
  const [recModal, setRecModal] = useState(false);
  const [editingRec, setEditingRec] = useState<RecurringRule | null>(null);
  const [rTitle, setRTitle] = useState('');
  const [rType, setRType] = useState<'expense' | 'income'>('expense');
  const [rAmountExpr, setRAmountExpr] = useState('');
  const [rCurrency, setRCurrency] = useState(baseCur);
  const [rAccountId, setRAccountId] = useState('');
  const [rCategoryId, setRCategoryId] = useState('');
  const [rFreq, setRFreq] = useState<RecurrenceFrequency>('monthly');
  const [rDate, setRDate] = useState(todayIso());

  const [payingRec, setPayingRec] = useState<RecurringRule | null>(null);
  const [payAccountId, setPayAccountId] = useState('');
  const [payAmountExpr, setPayAmountExpr] = useState('');

  // Debts state
  const [debtModal, setDebtModal] = useState(false);
  const [editingDebt, setEditingDebt] = useState<DebtItem | null>(null);
  const [dPerson, setDPerson] = useState('');
  const [dDir, setDDir] = useState<DebtDirection>('owed');
  const [dCurrency, setDCurrency] = useState(baseCur);
  const [dTotalExpr, setDTotalExpr] = useState('');
  const [dPaid, setDPaid] = useState('0');
  const [dDue, setDDue] = useState('');
  const [dNotes, setDNotes] = useState('');

  const [payingDebt, setPayingDebt] = useState<DebtItem | null>(null);
  const [debtPayExpr, setDebtPayExpr] = useState('');
  const [debtPayAccountId, setDebtPayAccountId] = useState('');
  const [debtNameError, setDebtNameError] = useState(false);
  const [debtAmtError, setDebtAmtError] = useState(false);
  const [showDebtKeypad, setShowDebtKeypad] = useState(false);
  const [goalNameError, setGoalNameError] = useState(false);
  const [recNameError, setRecNameError] = useState(false);
  const [formKey, setFormKey] = useState(0);

  // Uncontrolled input refs so Android Gboard / Russian IME never gets wiped on re-render
  const dPersonRef = useRef<HTMLInputElement | null>(null);
  const dNotesRef = useRef<HTMLInputElement | null>(null);
  const dAmountRef = useRef<HTMLInputElement | null>(null);
  const gNameRef = useRef<HTMLInputElement | null>(null);
  const rTitleRef = useRef<HTMLInputElement | null>(null);

  const openGoalEditor = (g?: SavingsGoal) => {
    if (g) {
      setEditingGoal(g);
      setGName(g.name);
      setGTargetExpr(String(g.targetAmount));
      setGCurrent(String(g.currentAmount));
      setGCurrency(g.currency);
      setGDeadline(g.deadline || '');
      setGIcon(g.icon || 'target');
    } else {
      setEditingGoal(null);
      setGName('');
      setGTargetExpr('');
      setGCurrent('0');
      setGCurrency(baseCur);
      setGDeadline('');
      setGIcon('target');
    }
    setGoalNameError(false);
    setFormKey((k) => k + 1);
    setGoalModal(true);
  };

  const openRecEditor = (r?: RecurringRule) => {
    if (r) {
      setEditingRec(r);
      setRTitle(r.title);
      setRType(r.type);
      setRAmountExpr(String(r.amount));
      setRCurrency(r.currency);
      setRAccountId(r.accountId || '');
      setRCategoryId(r.categoryId || '');
      setRFreq(r.frequency);
      setRDate(r.nextDueDate || todayIso());
    } else {
      setEditingRec(null);
      setRTitle('');
      setRType('expense');
      setRAmountExpr('');
      setRCurrency(baseCur);
      setRAccountId(accounts[0]?.id || '');
      setRCategoryId(categories.find((c) => c.type === 'expense')?.id || '');
      setRFreq('monthly');
      setRDate(todayIso());
    }
    setRecNameError(false);
    setFormKey((k) => k + 1);
    setRecModal(true);
  };

  const openPaySubscription = (r: RecurringRule) => {
    setPayingRec(r);
    const chosenAccId = r.accountId && accounts.some((a) => a.id === r.accountId) ? r.accountId : accounts[0]?.id || '';
    setPayAccountId(chosenAccId);
    const chosenAcc = accounts.find((a) => a.id === chosenAccId);
    const targetCur = chosenAcc?.currency || r.currency;
    const converted = convertCurrency(r.amount, r.currency, targetCur, doc.preferences.exchangeRates);
    setPayAmountExpr(String(Math.round(converted * 100) / 100));
  };

  const handlePayAccountChange = (nextAccId: string) => {
    setPayAccountId(nextAccId);
    if (!payingRec) return;
    const chosenAcc = accounts.find((a) => a.id === nextAccId);
    const targetCur = chosenAcc?.currency || payingRec.currency;
    const converted = convertCurrency(payingRec.amount, payingRec.currency, targetCur, doc.preferences.exchangeRates);
    setPayAmountExpr(String(Math.round(converted * 100) / 100));
  };

  const openDebtEditor = (d?: DebtItem) => {
    if (d) {
      setEditingDebt(d);
      setDPerson(d.person);
      setDDir(d.direction);
      setDCurrency(d.currency);
      setDTotalExpr(String(d.totalAmount));
      setDPaid(String(d.paidAmount));
      setDDue(d.dueDate || '');
      setDNotes(d.notes || '');
    } else {
      setEditingDebt(null);
      setDPerson('');
      setDDir('owed');
      setDCurrency(baseCur);
      setDTotalExpr('');
      setDPaid('0');
      setDDue('');
      setDNotes('');
    }
    setDebtNameError(false);
    setDebtAmtError(false);
    setShowDebtKeypad(false);
    setFormKey((k) => k + 1);
    setDebtModal(true);
  };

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

  const debtSummary = useMemo(() => {
    let owedToMe = 0;
    let iOwe = 0;
    for (const d of debts) {
      if (d.settled) continue;
      const rem = Math.max(0, d.totalAmount - d.paidAmount);
      const inBase = convertCurrency(rem, d.currency, baseCur, doc.preferences.exchangeRates);
      if (d.direction === 'owed') owedToMe += inBase;
      else iOwe += inBase;
    }
    return { owedToMe, iOwe };
  }, [debts, baseCur, doc.preferences.exchangeRates]);

  const todayStr = todayIso();
  const soonDate = new Date();
  soonDate.setDate(soonDate.getDate() + 3);
  const soonStr = `${soonDate.getFullYear()}-${String(soonDate.getMonth() + 1).padStart(2, '0')}-${String(
    soonDate.getDate()
  ).padStart(2, '0')}`;

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {mode === 'all' ? (
          <div className="inline-flex p-1 rounded-2xl ak-surface-alt border border-[var(--ak-border)] max-w-full overflow-x-auto">
            {[
              { id: 'goals', label: t.goals.tabGoals, icon: Target },
              { id: 'recurring', label: t.goals.tabRecurring, icon: CalendarClock },
              { id: 'debts', label: t.goals.tabDebts, icon: HandCoins },
            ].map((tab) => {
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
          <div className="text-sm font-bold opacity-80">
            {subTab === 'debts' ? t.goals.tabDebts : subTab === 'recurring' ? t.goals.tabRecurring : t.goals.tabGoals}
          </div>
        )}

        <button
          onClick={() => {
            if (subTab === 'goals') openGoalEditor();
            else if (subTab === 'recurring') openRecEditor();
            else openDebtEditor();
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-xs font-bold shadow-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {subTab === 'goals' ? t.goals.addGoal : subTab === 'recurring' ? t.goals.addRecurring : t.goals.addDebt}
        </button>
      </div>

      {/* GOALS */}
      {subTab === 'goals' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 min-w-0">
          {goals.length === 0 && (
            <div className="md:col-span-2 lg:col-span-3 p-10 rounded-2xl ak-card text-center text-sm opacity-60">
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
              <div key={g.id} className="p-5 rounded-2xl ak-card flex flex-col justify-between gap-4 min-w-0">
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${g.color || '#10b981'}20` }}
                    >
                      <IconBadge name={g.icon || 'target'} className="w-5 h-5" style={{ color: g.color || '#10b981' }} />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold truncate">{g.name}</div>
                      {g.deadline && (
                        <div className="text-xs opacity-60">
                          {t.goals.deadline}: {formatShortDate(g.deadline, lang)}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => openGoalEditor(g)}
                      className="p-1.5 rounded-lg opacity-60 hover:opacity-100 hover:text-brand-500 cursor-pointer"
                      title={t.common.edit}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => requestConfirm(t.goals.deleteGoalConfirm, () => deleteGoal(g.id))}
                      className="p-1.5 rounded-lg opacity-60 hover:opacity-100 hover:text-rose-500 cursor-pointer"
                      title={t.common.delete}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-xs gap-2 num-tabular">
                    <span className="font-bold truncate">{formatMoney(g.currentAmount, g.currency, lang)}</span>
                    <span className="opacity-65 shrink-0">
                      {t.common.of} {formatMoney(g.targetAmount, g.currency, lang)} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full ak-surface-alt overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: g.color || '#10b981' }}
                    />
                  </div>
                  {reqMonthly !== null && (
                    <div className="text-[11px] opacity-65">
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
                    setContribGoal(g);
                    setContribExpr('');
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

      {/* SUBSCRIPTIONS & RECURRING */}
      {subTab === 'recurring' && (
        <div className="space-y-4 min-w-0">
          <div className="grid grid-cols-2 gap-3">
            <div className="p-4 rounded-2xl ak-card min-w-0">
              <div className="text-xs opacity-65">{t.goals.monthlyBurn}</div>
              <div className="text-lg sm:text-xl font-extrabold text-amber-500 mt-1 truncate num-tabular">
                {formatMoney(monthlySubBurn, baseCur, lang)}
                <span className="text-xs font-normal opacity-60">{t.common.perMonth}</span>
              </div>
            </div>
            <div className="p-4 rounded-2xl ak-card min-w-0">
              <div className="text-xs opacity-65">{t.goals.yearlyBurn}</div>
              <div className="text-lg sm:text-xl font-extrabold mt-1 truncate num-tabular">
                {formatMoney(monthlySubBurn * 12, baseCur, lang)}
              </div>
            </div>
          </div>

          <div className="rounded-2xl ak-card divide-y divide-[var(--ak-border)]">
            {recurring.length === 0 && (
              <div className="p-10 text-center text-sm opacity-60">{t.common.noData}</div>
            )}
            {recurring.map((r) => {
              const cat = catMap.get(r.categoryId);
              const isForeign = r.currency !== baseCur;
              const converted = convertCurrency(r.amount, r.currency, baseCur, doc.preferences.exchangeRates);
              const isOverdue = r.nextDueDate < todayStr;
              const isDueSoon = !isOverdue && r.nextDueDate <= soonStr;
              return (
                <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${cat?.color || '#64748b'}1f` }}
                    >
                      <IconBadge
                        name={cat?.icon || 'repeat'}
                        className="w-4 h-4"
                        style={{ color: cat?.color || '#64748b' }}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-bold text-sm truncate">{r.title}</span>
                        {isOverdue && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-500 text-[10px] font-bold shrink-0">
                            {t.goals.overdue}
                          </span>
                        )}
                        {isDueSoon && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 text-[10px] font-bold shrink-0">
                            {t.goals.dueSoon}
                          </span>
                        )}
                      </div>
                      <div className="text-xs opacity-65">
                        {t.goals.frequencies[r.frequency]} · {formatShortDate(r.nextDueDate, lang)}
                        {r.lastPaidDate ? ` · ✓ ${formatShortDate(r.lastPaidDate, lang)}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right num-tabular">
                      <div className={`text-sm font-extrabold ${r.type === 'income' ? 'text-emerald-500' : ''}`}>
                        {r.type === 'income' ? '+' : '−'}
                        {formatMoney(r.amount, r.currency, lang)}
                      </div>
                      {isForeign && (
                        <div className="text-[11px] opacity-60">
                          {t.goals.convertedApprox} {formatMoney(converted, baseCur, lang)}
                        </div>
                      )}
                    </div>
                    <button
                      onClick={() => openPaySubscription(r)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-xs font-bold cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> {t.goals.markPaid}
                    </button>
                    <button
                      onClick={() => openRecEditor(r)}
                      className="p-1.5 rounded-lg opacity-60 hover:opacity-100 hover:text-brand-500 cursor-pointer"
                      title={t.common.edit}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => requestConfirm(t.goals.deleteRecurringConfirm, () => deleteRecurring(r.id))}
                      className="p-1.5 rounded-lg opacity-60 hover:opacity-100 hover:text-rose-500 cursor-pointer"
                      title={t.common.delete}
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

      {/* DEBTS */}
      {subTab === 'debts' && (
        <div className="space-y-4 min-w-0">
          {debts.length > 0 && (
            <div className="grid grid-cols-2 gap-3">
              <div className="p-4 rounded-2xl ak-card min-w-0">
                <div className="text-xs opacity-65 truncate">{t.goals.owedToMeTotal}</div>
                <div className="text-lg sm:text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1 truncate num-tabular">
                  +{formatMoney(debtSummary.owedToMe, baseCur, lang)}
                </div>
              </div>
              <div className="p-4 rounded-2xl ak-card min-w-0">
                <div className="text-xs opacity-65 truncate">{t.goals.iOweTotal}</div>
                <div className="text-lg sm:text-xl font-extrabold text-rose-500 mt-1 truncate num-tabular">
                  −{formatMoney(debtSummary.iOwe, baseCur, lang)}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-w-0">
            {debts.length === 0 && (
              <div className="md:col-span-2 p-10 rounded-2xl ak-card text-center text-sm opacity-60">
                {t.common.noData}
              </div>
            )}
            {debts.map((d) => {
              const rem = Math.max(0, Math.round((d.totalAmount - d.paidAmount) * 100) / 100);
              const pct = d.totalAmount > 0 ? Math.min(100, Math.round((d.paidAmount / d.totalAmount) * 100)) : 100;
              return (
                <div key={d.id} className="p-5 rounded-2xl ak-card space-y-3 min-w-0">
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
                      <div className="font-bold truncate">{d.person}</div>
                      {d.dueDate && (
                        <div className="text-[11px] opacity-60">
                          {t.goals.deadline}: {formatShortDate(d.dueDate, lang)}
                        </div>
                      )}
                      {d.notes && <div className="text-xs opacity-65 truncate mt-0.5">{d.notes}</div>}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => openDebtEditor(d)}
                        className="p-1.5 rounded-lg opacity-60 hover:opacity-100 hover:text-brand-500 cursor-pointer"
                        title={t.common.edit}
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => requestConfirm(t.goals.deleteDebtConfirm, () => deleteDebt(d.id))}
                        className="p-1.5 rounded-lg opacity-60 hover:opacity-100 hover:text-rose-500 cursor-pointer"
                        title={t.common.delete}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex justify-between text-xs num-tabular">
                    <span className="opacity-65">
                      {t.goals.paidSoFar}: {formatMoney(d.paidAmount, d.currency, lang)}
                    </span>
                    <span className="font-bold">
                      {t.goals.remaining}: {formatMoney(rem, d.currency, lang)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full ak-surface-alt overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                  </div>

                  {!d.settled ? (
                    <button
                      onClick={() => {
                        setPayingDebt(d);
                        setDebtPayExpr(String(rem));
                        setDebtPayAccountId(accounts[0]?.id || '');
                      }}
                      className="w-full py-2.5 rounded-xl bg-brand-500/15 hover:bg-brand-500/25 text-brand-500 text-xs font-bold cursor-pointer"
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
        </div>
      )}

      {/* ADD / EDIT GOAL MODAL */}
      <Modal
        open={goalModal}
        onClose={() => setGoalModal(false)}
        title={editingGoal ? t.goals.editGoal : t.goals.addGoal}
        compactHeader
      >
        <div className="space-y-3.5">
          <div className="flex flex-wrap gap-2">
            {GOAL_ICON_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setGIcon(key)}
                className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer ${
                  gIcon === key
                    ? 'border-brand-500 bg-brand-500/15 text-brand-500'
                    : 'border-[var(--ak-border)] ak-surface-alt opacity-70 hover:opacity-100'
                }`}
              >
                <IconBadge name={key} className="w-4 h-4" />
              </button>
            ))}
          </div>
          <input
            key={`goal-name-${formKey}`}
            ref={gNameRef}
            type="text"
            autoComplete="off"
            placeholder={t.goals.goalName}
            defaultValue={gName}
            onChange={(e) => {
              setGName(e.target.value);
              if (goalNameError) setGoalNameError(false);
            }}
            className={`w-full px-3.5 py-2.5 rounded-xl ak-surface-alt border text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 ${
              goalNameError ? 'border-rose-500 ring-1 ring-rose-500' : 'border-[var(--ak-border)]'
            }`}
          />
          <div className="grid grid-cols-2 gap-3">
            <SelectPicker label={t.common.currency} value={gCurrency} options={currencyOptions} onChange={setGCurrency} compact />
            <div>
              <label className="block text-xs opacity-65 mb-1">{t.goals.deadline}</label>
              <input
                type="date"
                value={gDeadline}
                onChange={(e) => setGDeadline(e.target.value)}
                className="w-full px-3 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs opacity-65 mb-1">{t.goals.currentAmount}</label>
            <input
              type="number"
              step="any"
              value={gCurrent}
              onChange={(e) => setGCurrent(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-sm font-bold num-tabular"
            />
          </div>
          <AmountKeypad
            expression={gTargetExpr}
            onChange={setGTargetExpr}
            currency={gCurrency}
            lang={lang}
            submitLabel={t.common.save}
            onSubmit={() => {
              const nameVal = (gNameRef.current?.value ?? gName).trim();
              if (!nameVal) {
                setGoalNameError(true);
                showToast(lang === 'ru' ? 'Введите название цели' : 'Enter goal name', 'error');
                return;
              }
              const target = evaluateAmountExpression(gTargetExpr);
              if (target <= 0) {
                showToast(lang === 'ru' ? 'Введите сумму цели' : 'Enter target amount', 'error');
                return;
              }
              const curAmt = parseFloat(gCurrent.replace(',', '.')) || 0;
              upsertGoal({
                id: editingGoal?.id,
                name: nameVal,
                targetAmount: target,
                currentAmount: curAmt,
                currency: gCurrency,
                deadline: gDeadline || undefined,
                color: editingGoal?.color || '#10b981',
                icon: gIcon,
              });
              setGoalModal(false);
              showToast(t.common.save, 'success');
            }}
            tone="neutral"
            label={t.goals.targetAmount}
          />
        </div>
      </Modal>

      {/* CONTRIBUTE TO GOAL MODAL */}
      <Modal open={Boolean(contribGoal)} onClose={() => setContribGoal(null)} title={t.goals.contribute} compactHeader>
        {contribGoal && (
          <div className="space-y-3.5">
            <div className="text-sm font-bold truncate">{contribGoal.name}</div>
            <SelectPicker
              label={t.tx.fromAccount}
              value={contribAccountId}
              options={accountOptions}
              onChange={setContribAccountId}
              compact
            />
            <AmountKeypad
              expression={contribExpr}
              onChange={setContribExpr}
              currency={contribGoal.currency}
              lang={lang}
              submitLabel={t.common.confirm}
              onSubmit={() => {
                const val = evaluateAmountExpression(contribExpr);
                if (val <= 0) {
                  showToast(lang === 'ru' ? 'Введите сумму' : 'Enter amount', 'error');
                  return;
                }
                contributeToGoal(contribGoal.id, val, contribAccountId || undefined);
                showToast(t.goals.contribute, 'success');
                setContribGoal(null);
              }}
              tone="income"
              label={t.common.amount}
            />
          </div>
        )}
      </Modal>

      {/* ADD / EDIT SUBSCRIPTION MODAL */}
      <Modal
        open={recModal}
        onClose={() => setRecModal(false)}
        title={editingRec ? t.goals.editRecurring : t.goals.addRecurring}
        compactHeader
      >
        <div className="space-y-3">
          {!editingRec && (
            <div>
              <div className="text-[11px] font-bold opacity-65 mb-1.5">{t.goals.presets}</div>
              <div className="flex flex-wrap gap-1.5">
                {SUB_PRESETS.map((p) => (
                  <button
                    key={p.title}
                    type="button"
                    onClick={() => {
                      setRTitle(p.title);
                      setRAmountExpr(p.amount);
                      setRCurrency(p.currency);
                      setRType('expense');
                      if (categories.some((c) => c.id === p.categoryId)) setRCategoryId(p.categoryId);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] hover:border-brand-500/50 text-[11px] font-bold cursor-pointer"
                  >
                    <IconBadge name={p.icon} className="w-3 h-3 text-brand-500" />
                    <span>{p.title}</span>
                    <span className="opacity-60 num-tabular">
                      {p.amount} {p.currency}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <input
            key={`rec-title-${formKey}`}
            ref={rTitleRef}
            type="text"
            autoComplete="off"
            placeholder={t.goals.recurringTitle}
            defaultValue={rTitle}
            onChange={(e) => {
              setRTitle(e.target.value);
              if (recNameError) setRecNameError(false);
            }}
            className={`w-full px-3.5 py-2.5 rounded-xl ak-surface-alt border text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 ${
              recNameError ? 'border-rose-500 ring-1 ring-rose-500' : 'border-[var(--ak-border)]'
            }`}
          />

          <div className="grid grid-cols-2 gap-2.5">
            <SelectPicker
              label={t.common.currency}
              value={rCurrency}
              options={currencyOptions}
              onChange={setRCurrency}
              compact
            />
            <SelectPicker
              label={t.goals.frequency}
              value={rFreq}
              options={(Object.keys(t.goals.frequencies) as RecurrenceFrequency[]).map((f) => ({
                value: f,
                title: t.goals.frequencies[f],
              }))}
              onChange={(v) => setRFreq(v as RecurrenceFrequency)}
              compact
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={rType}
              onChange={(e) => setRType(e.target.value as 'expense' | 'income')}
              className="px-3 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs font-semibold"
            >
              <option value="expense">{t.tx.expense}</option>
              <option value="income">{t.tx.income}</option>
            </select>
            <input
              type="date"
              value={rDate}
              onChange={(e) => setRDate(e.target.value)}
              className="px-3 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <SelectPicker value={rAccountId} options={accountOptions} onChange={setRAccountId} compact />
            <SelectPicker
              value={rCategoryId}
              options={categories
                .filter((c) => c.type === rType)
                .map((c) => ({ value: c.id, title: getCategoryName(c, lang), icon: c.icon, color: c.color }))}
              onChange={setRCategoryId}
              compact
            />
          </div>

          <AmountKeypad
            expression={rAmountExpr}
            onChange={setRAmountExpr}
            currency={rCurrency}
            lang={lang}
            submitLabel={t.common.save}
            onSubmit={() => {
              const titleVal = (rTitleRef.current?.value ?? rTitle).trim();
              if (!titleVal) {
                setRecNameError(true);
                showToast(lang === 'ru' ? 'Введите название подписки' : 'Enter subscription title', 'error');
                return;
              }
              const amt = evaluateAmountExpression(rAmountExpr);
              if (amt <= 0) {
                showToast(lang === 'ru' ? 'Введите сумму' : 'Enter amount', 'error');
                return;
              }
              upsertRecurring({
                id: editingRec?.id,
                title: titleVal,
                type: rType,
                amount: amt,
                currency: rCurrency,
                accountId: rAccountId,
                categoryId: rCategoryId || categories.find((c) => c.type === rType)?.id || '',
                frequency: rFreq,
                nextDueDate: rDate,
                autoPost: editingRec?.autoPost ?? false,
                active: editingRec?.active ?? true,
                lastPaidDate: editingRec?.lastPaidDate,
              });
              setRecModal(false);
              showToast(t.common.save, 'success');
            }}
            tone="neutral"
            label={t.common.amount}
          />
        </div>
      </Modal>

      {/* SMART PAY SUBSCRIPTION MODAL */}
      <Modal
        open={Boolean(payingRec)}
        onClose={() => setPayingRec(null)}
        title={t.goals.paySubscription}
        compactHeader
      >
        {payingRec && (() => {
          const acc = accounts.find((a) => a.id === payAccountId);
          const payCur = acc?.currency || payingRec.currency;
          return (
            <div className="space-y-3.5">
              <div className="p-3 rounded-2xl ak-surface-alt border border-[var(--ak-border)] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-sm truncate">{payingRec.title}</div>
                  <div className="text-xs opacity-65">
                    {t.goals.frequencies[payingRec.frequency]} · {formatShortDate(payingRec.nextDueDate, lang)}
                  </div>
                </div>
                <span className="font-extrabold text-sm num-tabular shrink-0">
                  {formatMoney(payingRec.amount, payingRec.currency, lang)}
                </span>
              </div>

              <SelectPicker
                label={t.goals.payAccount}
                value={payAccountId}
                options={accountOptions}
                onChange={handlePayAccountChange}
                compact
              />

              <p className="text-[11px] opacity-65">{t.goals.payAmountHint}</p>

              <AmountKeypad
                expression={payAmountExpr}
                onChange={setPayAmountExpr}
                currency={payCur}
                lang={lang}
                submitLabel={t.goals.markPaid}
                onSubmit={() => {
                  const val = evaluateAmountExpression(payAmountExpr);
                  if (val <= 0) {
                    showToast(lang === 'ru' ? 'Введите сумму оплаты' : 'Enter payment amount', 'error');
                    return;
                  }
                  markRecurringPaid(payingRec.id, {
                    amount: val,
                    accountId: payAccountId,
                    currency: payCur,
                  });
                  showToast(`${t.goals.markPaid}: ${payingRec.title}`, 'success');
                  setPayingRec(null);
                }}
                tone={payingRec.type}
                label={t.common.amount}
              />
            </div>
          );
        })()}
      </Modal>

      {/* ADD / EDIT DEBT MODAL (uncontrolled IME-safe inputs + compact layout) */}
      <Modal
        open={debtModal}
        onClose={() => setDebtModal(false)}
        title={editingDebt ? t.goals.editDebt : t.goals.addDebt}
        compactHeader
      >
        <form
          key={`debt-form-${formKey}`}
          onSubmit={(e) => {
            e.preventDefault();
            const rawPerson = (dPersonRef.current?.value ?? '').trim();
            const rawNotes = (dNotesRef.current?.value ?? '').trim();
            const personVal = rawPerson || rawNotes;
            if (!personVal) {
              setDebtNameError(true);
              showToast(
                dDir === 'owed'
                  ? lang === 'ru'
                    ? 'Введите имя: кто вам должен'
                    : 'Enter who owes you'
                  : lang === 'ru'
                  ? 'Введите имя: кому вы должны'
                  : 'Enter who you owe',
                'error'
              );
              dPersonRef.current?.focus();
              return;
            }
            const rawAmt = showDebtKeypad ? dTotalExpr : (dAmountRef.current?.value ?? dTotalExpr);
            const tot = evaluateAmountExpression(rawAmt);
            if (tot <= 0) {
              setDebtAmtError(true);
              showToast(lang === 'ru' ? 'Введите сумму долга' : 'Enter debt amount', 'error');
              dAmountRef.current?.focus();
              return;
            }
            const paidNum = editingDebt ? Math.min(tot, Math.max(0, parseFloat(dPaid.replace(',', '.')) || 0)) : 0;
            upsertDebt({
              id: editingDebt?.id,
              person: personVal,
              direction: dDir,
              totalAmount: tot,
              paidAmount: paidNum,
              currency: dCurrency,
              dueDate: dDue || undefined,
              notes: rawPerson ? rawNotes || undefined : undefined,
              settled: paidNum >= tot,
            });
            setDebtModal(false);
            showToast(t.common.save, 'success');
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDDir('owed')}
              className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
                dDir === 'owed'
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'border-[var(--ak-border)] ak-surface-alt'
              }`}
            >
              {t.goals.owedToMe}
            </button>
            <button
              type="button"
              onClick={() => setDDir('owe')}
              className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
                dDir === 'owe'
                  ? 'border-rose-500 bg-rose-500/15 text-rose-500'
                  : 'border-[var(--ak-border)] ak-surface-alt'
              }`}
            >
              {t.goals.iOwe}
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold opacity-75 mb-1">
              {dDir === 'owed' ? t.goals.personOwedToMe : t.goals.personIOwe}
            </label>
            <input
              ref={dPersonRef}
              type="text"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder={dDir === 'owed' ? t.goals.personOwedToMe : t.goals.personIOwe}
              defaultValue={dPerson}
              onInput={() => {
                if (debtNameError) setDebtNameError(false);
              }}
              className={`w-full px-3.5 py-2.5 rounded-xl ak-surface-alt border text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 ${
                debtNameError ? 'border-rose-500 ring-1 ring-rose-500' : 'border-[var(--ak-border)]'
              }`}
            />
          </div>

          <div className="grid grid-cols-12 gap-2 items-end">
            <div className="col-span-7">
              <label className="block text-xs font-semibold opacity-75 mb-1">{t.common.amount}</label>
              <input
                ref={dAmountRef}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0"
                defaultValue={dTotalExpr}
                onInput={(e) => {
                  setDTotalExpr(e.currentTarget.value);
                  if (debtAmtError) setDebtAmtError(false);
                }}
                className={`w-full px-3.5 py-2.5 rounded-xl ak-surface-alt border text-base font-extrabold num-tabular focus:outline-none focus:ring-2 focus:ring-brand-500 ${
                  debtAmtError ? 'border-rose-500 ring-1 ring-rose-500' : 'border-[var(--ak-border)]'
                }`}
              />
            </div>
            <div className="col-span-5">
              <SelectPicker
                label={t.common.currency}
                value={dCurrency}
                options={currencyOptions}
                onChange={setDCurrency}
                compact
              />
            </div>
          </div>

          {/* Quick amount chips + optional calculator toggle */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {[100, 500, 1000, 5000].map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => {
                  const cur = evaluateAmountExpression(dAmountRef.current?.value ?? dTotalExpr);
                  const next = String(Math.round((cur + val) * 100) / 100);
                  setDTotalExpr(next);
                  if (dAmountRef.current) dAmountRef.current.value = next;
                  if (debtAmtError) setDebtAmtError(false);
                }}
                className="px-2.5 py-1.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs font-bold num-tabular cursor-pointer hover:border-brand-500/40"
              >
                +{val}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowDebtKeypad((v) => !v)}
              className={`ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                showDebtKeypad ? 'border-brand-500 bg-brand-500/12 text-brand-500' : 'border-[var(--ak-border)] ak-surface-alt opacity-75'
              }`}
              title="Calculator"
            >
              <Calculator className="w-3.5 h-3.5" />
            </button>
          </div>

          {showDebtKeypad && (
            <AmountKeypad
              expression={dTotalExpr}
              onChange={(next) => {
                setDTotalExpr(next);
                if (dAmountRef.current) dAmountRef.current.value = next;
                if (debtAmtError) setDebtAmtError(false);
              }}
              currency={dCurrency}
              lang={lang}
              submitLabel={t.common.save}
              onSubmit={() => {
                const rawPerson = (dPersonRef.current?.value ?? '').trim();
                const rawNotes = (dNotesRef.current?.value ?? '').trim();
                const personVal = rawPerson || rawNotes;
                if (!personVal) {
                  setDebtNameError(true);
                  showToast(
                    dDir === 'owed'
                      ? lang === 'ru'
                        ? 'Введите имя: кто вам должен'
                        : 'Enter who owes you'
                      : lang === 'ru'
                      ? 'Введите имя: кому вы должны'
                      : 'Enter who you owe',
                    'error'
                  );
                  return;
                }
                const tot = evaluateAmountExpression(dTotalExpr);
                if (tot <= 0) {
                  setDebtAmtError(true);
                  showToast(lang === 'ru' ? 'Введите сумму долга' : 'Enter debt amount', 'error');
                  return;
                }
                const paidNum = editingDebt ? Math.min(tot, Math.max(0, parseFloat(dPaid.replace(',', '.')) || 0)) : 0;
                upsertDebt({
                  id: editingDebt?.id,
                  person: personVal,
                  direction: dDir,
                  totalAmount: tot,
                  paidAmount: paidNum,
                  currency: dCurrency,
                  dueDate: dDue || undefined,
                  notes: rawPerson ? rawNotes || undefined : undefined,
                  settled: paidNum >= tot,
                });
                setDebtModal(false);
                showToast(t.common.save, 'success');
              }}
              tone={dDir === 'owed' ? 'income' : 'expense'}
              label={t.common.amount}
            />
          )}

          {editingDebt && (
            <div>
              <label className="block text-xs opacity-65 mb-1">{t.goals.paidSoFar}</label>
              <input
                type="number"
                step="any"
                value={dPaid}
                onChange={(e) => setDPaid(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-sm font-bold num-tabular"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-xs opacity-65 mb-1">{t.goals.deadline}</label>
              <input
                type="date"
                value={dDue}
                onChange={(e) => setDDue(e.target.value)}
                className="w-full px-3 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs opacity-65 mb-1">{t.common.notes}</label>
              <input
                ref={dNotesRef}
                type="text"
                autoComplete="off"
                placeholder={t.common.notes}
                defaultValue={dNotes}
                className="w-full px-3 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs"
              />
            </div>
          </div>

          {!showDebtKeypad && (
            <button
              type="submit"
              className={`w-full py-3.5 rounded-2xl text-sm font-bold text-white shadow-lg cursor-pointer active:scale-[0.98] transition-transform ${
                dDir === 'owed' ? 'bg-emerald-500 hover:bg-emerald-600' : 'bg-rose-500 hover:bg-rose-600'
              }`}
            >
              {t.common.save}
            </button>
          )}
        </form>
      </Modal>

      {/* RECORD DEBT PAYMENT MODAL (WITH NUMPAD) */}
      <Modal
        open={Boolean(payingDebt)}
        onClose={() => setPayingDebt(null)}
        title={t.goals.recordPayment}
        compactHeader
      >
        {payingDebt && (
          <div className="space-y-3.5">
            <div className="p-3 rounded-2xl ak-surface-alt border border-[var(--ak-border)] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-sm truncate">{payingDebt.person}</div>
                <div className="text-xs opacity-65">
                  {t.goals.remaining}:{' '}
                  {formatMoney(Math.max(0, payingDebt.totalAmount - payingDebt.paidAmount), payingDebt.currency, lang)}
                </div>
              </div>
            </div>
            <SelectPicker
              label={t.goals.linkAccount}
              value={debtPayAccountId}
              options={accountOptions}
              onChange={setDebtPayAccountId}
              compact
            />
            <AmountKeypad
              expression={debtPayExpr}
              onChange={setDebtPayExpr}
              currency={payingDebt.currency}
              lang={lang}
              submitLabel={t.common.confirm}
              onSubmit={() => {
                const val = evaluateAmountExpression(debtPayExpr);
                if (val <= 0) {
                  showToast(lang === 'ru' ? 'Введите сумму платежа' : 'Enter payment amount', 'error');
                  return;
                }
                recordDebtPayment(payingDebt.id, val, debtPayAccountId || undefined);
                showToast(t.common.save, 'success');
                setPayingDebt(null);
              }}
              tone={payingDebt.direction === 'owed' ? 'income' : 'expense'}
              label={t.common.amount}
            />
          </div>
        )}
      </Modal>
    </div>
  );
};

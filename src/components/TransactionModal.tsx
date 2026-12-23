import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Calendar,
  FileText,
  Landmark,
  Plus,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { Modal } from './Modal';
import { IconBadge } from './IconBadge';
import { SelectPicker } from './SelectPicker';
import { AmountKeypad, evaluateAmountExpression } from './AmountKeypad';
import { useBudget } from '../store/useBudgetStore';
import { activeItems, suggestCategory } from '../engine/smartAnalytics';
import { formatShortDate, getCategoryName, todayIso } from '../i18n';
import type { Transaction, TransactionType } from '../types/budget';

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  editing?: Transaction | null;
  defaultType?: TransactionType;
  onNeedAccount?: () => void;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  open,
  onClose,
  editing,
  defaultType = 'expense',
  onNeedAccount,
}) => {
  const { doc, t, lang, upsertTransaction, upsertDebt, showToast } = useBudget();
  const accounts = useMemo(() => activeItems(doc.accounts).filter((a) => !a.archived), [doc.accounts]);
  const categories = useMemo(() => activeItems(doc.categories), [doc.categories]);

  const [type, setType] = useState<TransactionType>(defaultType);
  const [amountExpr, setAmountExpr] = useState('');
  const [toAmountExpr, setToAmountExpr] = useState('');
  const [transferFee, setTransferFee] = useState('');
  const [activeField, setActiveField] = useState<'from' | 'to'>('from');
  const [accountId, setAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [date, setDate] = useState(todayIso());
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [showNoteInput, setShowNoteInput] = useState(false);
  const [showDateInput, setShowDateInput] = useState(false);
  const [autoSuggestedId, setAutoSuggestedId] = useState<string | null>(null);
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splitPerson, setSplitPerson] = useState('');
  const [splitAmount, setSplitAmount] = useState('');
  const wasOpenRef = useRef(false);
  const lastEditIdRef = useRef<string | undefined>(undefined);

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === (type === 'income' ? 'income' : 'expense')),
    [categories, type]
  );

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      lastEditIdRef.current = undefined;
      return;
    }
    const curEditId = editing?.id;
    if (wasOpenRef.current && lastEditIdRef.current === curEditId) {
      return;
    }
    wasOpenRef.current = true;
    lastEditIdRef.current = curEditId;

    setActiveField('from');
    setShowDateInput(false);
    setTransferFee('');
    setSplitEnabled(false);
    setSplitPerson('');
    setSplitAmount('');

    if (editing && editing.id) {
      setType(editing.type);
      setAmountExpr(String(editing.amount));
      setToAmountExpr(editing.toAmount !== undefined ? String(editing.toAmount) : '');
      setAccountId(editing.accountId || '');
      setToAccountId(editing.toAccountId || '');
      setCategoryId(editing.categoryId || '');
      setDate(editing.date);
      setDescription(editing.description);
      setNotes(editing.notes || '');
      setShowNoteInput(Boolean(editing.description || editing.notes));
      setAutoSuggestedId(null);
    } else if (editing) {
      setType(editing.type || defaultType);
      setAmountExpr(editing.amount > 0 ? String(editing.amount) : '');
      setToAmountExpr('');
      setAccountId(editing.accountId || accounts[0]?.id || '');
      setToAccountId(accounts[1]?.id || accounts[0]?.id || '');
      const firstCat = categories.find((c) => c.type === 'expense');
      setCategoryId(editing.categoryId || firstCat?.id || '');
      setDate(editing.date || todayIso());
      setDescription(editing.description || '');
      setNotes(editing.notes || '');
      setShowNoteInput(Boolean(editing.description));
      setAutoSuggestedId(null);
    } else {
      setType(defaultType);
      setAmountExpr('');
      setToAmountExpr('');
      setAccountId(accounts[0]?.id || '');
      setToAccountId(accounts[1]?.id || accounts[0]?.id || '');
      const firstCat = categories.find((c) => c.type === (defaultType === 'income' ? 'income' : 'expense'));
      setCategoryId(firstCat?.id || '');
      setDate(todayIso());
      setDescription('');
      setNotes('');
      setShowNoteInput(false);
      setAutoSuggestedId(null);
    }
  }, [open, editing, defaultType, accounts, categories]);

  useEffect(() => {
    if ((editing && editing.id) || type === 'transfer' || !description.trim()) return;
    const match = suggestCategory(description, type, categories, doc.preferences.merchantRules);
    if (match && match.id !== categoryId) {
      setCategoryId(match.id);
      setAutoSuggestedId(match.id);
    }
  }, [description, type, categories, editing]);

  const sourceAcc = accounts.find((a) => a.id === accountId);
  const destAcc = accounts.find((a) => a.id === toAccountId);
  const crossCurrency = Boolean(type === 'transfer' && sourceAcc && destAcc && sourceAcc.currency !== destAcc.currency);
  const effectiveCurrency = sourceAcc?.currency || editing?.currency || doc.preferences.baseCurrency;
  const keypadCurrency = crossCurrency && activeField === 'to' && destAcc ? destAcc.currency : effectiveCurrency;

  const accountOptions = useMemo(() => {
    return [
      { value: '', title: t.tx.noAccountOption, icon: 'wallet', color: '#64748b' },
      ...accounts.map((a) => ({
        value: a.id,
        title: a.name,
        subtitle: t.accounts.types[a.type],
        badge: a.currency,
        icon: a.icon,
        color: a.color,
      })),
    ];
  }, [accounts, t]);

  const handleSave = () => {
    const num = evaluateAmountExpression(amountExpr);
    if (!num || num <= 0) {
      showToast(lang === 'ru' ? 'Введите сумму' : 'Enter amount', 'error');
      return;
    }
    const destNum = crossCurrency ? evaluateAmountExpression(toAmountExpr) || num : num;

    upsertTransaction({
      id: editing?.id || undefined,
      type,
      amount: num,
      currency: effectiveCurrency,
      accountId: accountId || '',
      toAccountId: type === 'transfer' ? toAccountId || undefined : undefined,
      toAmount: type === 'transfer' ? destNum : undefined,
      categoryId: type === 'transfer' ? undefined : categoryId || filteredCategories[0]?.id,
      date,
      description:
        description.trim() ||
        (type === 'transfer'
          ? `${sourceAcc?.name || t.tx.transfer} → ${destAcc?.name || ''}`
          : getCategoryName(categories.find((c) => c.id === categoryId), lang)),
      notes: notes.trim() || undefined,
      tags: editing?.tags || [],
      receiptId: editing?.receiptId,
      bankName: editing?.bankName,
    });

    if (type === 'transfer' && !editing?.id) {
      const feeNum = parseFloat(transferFee.replace(',', '.'));
      if (Number.isFinite(feeNum) && feeNum > 0) {
        upsertTransaction({
          type: 'expense',
          amount: Math.round(feeNum * 100) / 100,
          currency: effectiveCurrency,
          accountId: accountId || '',
          categoryId: 'cat_transfer_fee',
          date,
          description: `${t.tx.transferFee.replace(/\s*\(.*?\)\s*/g, '').trim()} (${sourceAcc?.name || ''} → ${destAcc?.name || ''})`,
          tags: ['transfer-fee'],
        });
      }
    }

    if (type === 'expense' && !editing?.id && splitEnabled && splitPerson.trim()) {
      const shareNum = parseFloat(splitAmount.replace(',', '.'));
      if (Number.isFinite(shareNum) && shareNum > 0) {
        upsertDebt({
          person: splitPerson.trim(),
          direction: 'owed',
          totalAmount: Math.round(shareNum * 100) / 100,
          paidAmount: 0,
          currency: effectiveCurrency,
          notes: description.trim() || undefined,
          settled: false,
        });
        showToast(`${t.tx.splitCreated} ${splitPerson.trim()}`, 'success');
      } else {
        showToast(t.tx.newTransaction, 'success');
      }
    } else {
      showToast(editing?.id ? t.common.save : t.tx.newTransaction, 'success');
    }
    onClose();
  };

  const todayStr = todayIso();
  const yDate = new Date();
  yDate.setDate(yDate.getDate() - 1);
  const yesterdayStr = `${yDate.getFullYear()}-${String(yDate.getMonth() + 1).padStart(2, '0')}-${String(
    yDate.getDate()
  ).padStart(2, '0')}`;
  const dateLabel =
    date === todayStr ? t.common.today : date === yesterdayStr ? t.common.yesterday : formatShortDate(date, lang);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing?.id ? t.tx.editTransaction : t.tx.newTransaction}
      compactHeader
    >
      <div className="space-y-3.5">
        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-[#181E28] border border-slate-200/80 dark:border-white/[0.06]">
          {(
            [
              { id: 'expense', label: t.tx.expense, icon: TrendingDown, active: 'bg-rose-500 text-white shadow-sm' },
              { id: 'income', label: t.tx.income, icon: TrendingUp, active: 'bg-emerald-500 text-white shadow-sm' },
              { id: 'transfer', label: t.tx.transfer, icon: ArrowRightLeft, active: 'bg-sky-500 text-white shadow-sm' },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const isActive = type === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setType(item.id);
                  setActiveField('from');
                  if (item.id !== 'transfer') {
                    const first = categories.find((c) => c.type === item.id);
                    if (first) setCategoryId(first.id);
                  }
                }}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  isActive
                    ? item.active
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Account & Meta Controls */}
        <div className={`grid gap-2 ${type === 'transfer' ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <SelectPicker
            value={accountId}
            options={accountOptions}
            onChange={setAccountId}
            placeholder={type === 'transfer' ? t.tx.fromAccount : t.common.account}
            label={type === 'transfer' ? t.tx.fromAccount : undefined}
            compact
          />
          {type === 'transfer' && (
            <SelectPicker
              value={toAccountId}
              options={accountOptions}
              onChange={setToAccountId}
              placeholder={t.tx.toAccount}
              label={t.tx.toAccount}
              compact
            />
          )}
        </div>

        {/* Optional transfer fee input */}
        {type === 'transfer' && !editing?.id && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)]">
            <label className="text-xs font-medium opacity-75 truncate">{t.tx.transferFee}</label>
            <div className="flex items-center gap-1.5 shrink-0">
              <input
                type="number"
                step="any"
                min="0"
                value={transferFee}
                onChange={(e) => setTransferFee(e.target.value)}
                placeholder={t.tx.transferFeePlaceholder}
                className="w-24 px-2.5 py-1 rounded-lg ak-surface border border-[var(--ak-border)] text-xs font-bold text-right num-tabular focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
              <span className="text-xs font-bold opacity-70">{effectiveCurrency}</span>
            </div>
          </div>
        )}

        {/* Compact Meta Pills: Date + Note Toggle + Quick Add Account */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowDateInput(!showDateInput)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5 text-brand-500" />
            {dateLabel}
          </button>

          <button
            type="button"
            onClick={() => setShowNoteInput(!showNoteInput)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
              showNoteInput || description
                ? 'bg-brand-500/12 border-brand-500/35 text-brand-500'
                : 'ak-surface-alt border-[var(--ak-border)] opacity-85 hover:opacity-100'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            {description.trim() ? description.trim().slice(0, 18) : t.common.description}
          </button>

          {type === 'expense' && !editing?.id && (
            <button
              type="button"
              onClick={() => setSplitEnabled(!splitEnabled)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                splitEnabled
                  ? 'bg-brand-500/12 border-brand-500/35 text-brand-500'
                  : 'ak-surface-alt border-[var(--ak-border)] opacity-85 hover:opacity-100'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              {t.tx.splitCheck}
            </button>
          )}

          {accounts.length === 0 && onNeedAccount && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onNeedAccount();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-500/12 border border-sky-500/30 text-sky-700 dark:text-sky-300 text-xs font-semibold cursor-pointer"
            >
              <Landmark className="w-3.5 h-3.5" />
              <Plus className="w-3 h-3" />
              {t.tx.createFirstAccount}
            </button>
          )}
        </div>

        {/* Optional Date Picker (no forced system keyboard) */}
        {showDateInput && (
          <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-2xl bg-slate-50 dark:bg-[#151A24] border border-slate-200 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                setDate(todayStr);
                setShowDateInput(false);
              }}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#1E2636] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              {t.common.today}
            </button>
            <button
              type="button"
              onClick={() => {
                setDate(yesterdayStr);
                setShowDateInput(false);
              }}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#1E2636] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              {t.common.yesterday}
            </button>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="flex-1 min-w-[140px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#1E2636] border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-900 dark:text-white"
            />
          </div>
        )}

        {/* Optional Note Input (system keyboard only appears when user taps here) */}
        {showNoteInput && (
          <div className="space-y-2">
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t.tx.descriptionPlaceholder}
              className="w-full px-3.5 py-2.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t.tx.notesPlaceholder}
              className="w-full px-3.5 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>
        )}

        {splitEnabled && type === 'expense' && !editing?.id && (
          <div className="p-3 rounded-2xl ak-surface-alt border border-[var(--ak-border)] space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder={t.tx.splitFriend}
                value={splitPerson}
                onChange={(e) => setSplitPerson(e.target.value)}
                className="px-3 py-2 rounded-xl ak-surface border border-[var(--ak-border)] text-xs focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
              <input
                type="number"
                step="any"
                placeholder={t.tx.splitShare}
                value={splitAmount}
                onChange={(e) => setSplitAmount(e.target.value)}
                className="px-3 py-2 rounded-xl ak-surface border border-[var(--ak-border)] text-xs font-bold num-tabular focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
            <div className="flex items-center gap-1.5">
              {[
                { label: '1/2', frac: 0.5 },
                { label: '1/3', frac: 1 / 3 },
                { label: '2/3', frac: 2 / 3 },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => {
                    const base = evaluateAmountExpression(amountExpr);
                    if (base > 0) setSplitAmount(String(Math.round(base * opt.frac * 100) / 100));
                  }}
                  className="px-2.5 py-1 rounded-lg ak-surface border border-[var(--ak-border)] text-[11px] font-bold hover:border-brand-500/40 cursor-pointer"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Cross-currency toggle */}
        {crossCurrency && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setActiveField('from')}
              className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer num-tabular ${
                activeField === 'from'
                  ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                  : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.tx.fromAccount}: {evaluateAmountExpression(amountExpr)} {effectiveCurrency}
            </button>
            <button
              type="button"
              onClick={() => setActiveField('to')}
              className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer num-tabular ${
                activeField === 'to'
                  ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                  : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.tx.receivedAmount}: {evaluateAmountExpression(toAmountExpr)} {destAcc?.currency}
            </button>
          </div>
        )}

        {/* Horizontal Category Chips Strip */}
        {type !== 'transfer' && (
          <div>
            {autoSuggestedId && autoSuggestedId === categoryId && (
              <div className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-brand-500">
                <Sparkles className="w-3 h-3" /> {t.tx.autoSuggested}
              </div>
            )}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {filteredCategories.map((cat) => {
                const selected = categoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setCategoryId(cat.id);
                      setAutoSuggestedId(null);
                    }}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold shrink-0 transition-all cursor-pointer ${
                      selected
                        ? 'border-brand-500 bg-brand-500/14 text-brand-500'
                        : 'border-[var(--ak-border)] ak-surface-alt opacity-85 hover:opacity-100'
                    }`}
                  >
                    <IconBadge name={cat.icon} className="w-3.5 h-3.5 shrink-0" style={{ color: cat.color }} />
                    <span>{getCategoryName(cat, lang)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Built-in Calculator Keypad (No Android system keyboard needed!) */}
        <AmountKeypad
          expression={activeField === 'to' && crossCurrency ? toAmountExpr : amountExpr}
          onChange={(val) => {
            if (activeField === 'to' && crossCurrency) setToAmountExpr(val);
            else setAmountExpr(val);
          }}
          currency={keypadCurrency}
          lang={lang}
          submitLabel={editing?.id ? t.common.save : t.common.add}
          onSubmit={handleSave}
          tone={type}
          label={crossCurrency && activeField === 'to' ? t.tx.receivedAmount : undefined}
        />
      </div>
    </Modal>
  );
};

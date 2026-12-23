import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, CalendarClock, CreditCard, Edit3, HandCoins, Plus, Target, Trash2, Wallet } from 'lucide-react';
import { ACCOUNT_ICON_KEYS, IconBadge } from '../components/IconBadge';
import { SelectPicker } from '../components/SelectPicker';
import { GoalsRecurringPage } from './GoalsRecurringPage';
import { useBudget } from '../store/useBudgetStore';
import { activeItems, computeAccountBalances, computeNetWorth } from '../engine/smartAnalytics';
import { CURRENCIES, formatMoney } from '../i18n';
import { Modal } from '../components/Modal';
import type { Account, AccountsSubTab, AccountType } from '../types/budget';

interface AccountsPageProps {
  onQuickTransfer: () => void;
  initialSubTab?: AccountsSubTab;
  onSubTabChange?: (sub: AccountsSubTab) => void;
}

const COLORS = ['#10b981', '#0d9488', '#3b82f6', '#f59e0b', '#8b5cf6', '#f43f5e', '#06b6d4'];

export const AccountsPage: React.FC<AccountsPageProps> = ({
  onQuickTransfer,
  initialSubTab = 'accounts',
  onSubTabChange,
}) => {
  const { doc, t, lang, upsertAccount, deleteAccount, showToast } = useBudget();
  const baseCur = doc.preferences.baseCurrency;

  const [subTab, setSubTab] = useState<AccountsSubTab>(initialSubTab);
  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const handleSubTabChange = (next: AccountsSubTab) => {
    setSubTab(next);
    onSubTabChange?.(next);
  };

  const accounts = useMemo(() => activeItems(doc.accounts), [doc.accounts]);
  const openDebtsCount = useMemo(() => activeItems(doc.debts).filter((d) => !d.settled).length, [doc.debts]);
  const activeSubsCount = useMemo(() => activeItems(doc.recurring).filter((r) => r.active).length, [doc.recurring]);
  const balances = useMemo(() => computeAccountBalances(doc), [doc]);
  const netWorth = useMemo(() => computeNetWorth(doc), [doc]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('cash');
  const [currency, setCurrency] = useState(baseCur);
  const [initialBalance, setInitialBalance] = useState('0');
  const [targetCurrentBalance, setTargetCurrentBalance] = useState('');
  const [creditLimit, setCreditLimit] = useState('');
  const [icon, setIcon] = useState('landmark');
  const [color, setColor] = useState('#10b981');
  const [includeInNetWorth, setIncludeInNetWorth] = useState(true);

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

  const typeOptions = useMemo(
    () =>
      (Object.keys(t.accounts.types) as AccountType[]).map((tp) => ({
        value: tp,
        title: t.accounts.types[tp],
      })),
    [t]
  );

  const openModal = (acc?: Account) => {
    if (acc) {
      setEditing(acc);
      setName(acc.name);
      setType(acc.type);
      setCurrency(acc.currency);
      setInitialBalance(String(acc.initialBalance));
      const curBal = balances[acc.id] ?? acc.initialBalance;
      setTargetCurrentBalance(String(Math.round(curBal * 100) / 100));
      setCreditLimit(acc.creditLimit ? String(acc.creditLimit) : '');
      setIcon(acc.icon || 'landmark');
      setColor(acc.color);
      setIncludeInNetWorth(acc.includeInNetWorth);
    } else {
      setEditing(null);
      setName('');
      setType('cash');
      setCurrency(baseCur);
      setInitialBalance('0');
      setTargetCurrentBalance('');
      setCreditLimit('');
      setIcon('landmark');
      setColor('#10b981');
      setIncludeInNetWorth(true);
    }
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    let computedInitial = parseFloat(initialBalance.replace(',', '.')) || 0;
    if (editing && targetCurrentBalance.trim() !== '') {
      const parsedTarget = parseFloat(targetCurrentBalance.replace(',', '.'));
      if (Number.isFinite(parsedTarget)) {
        const oldCurrent = balances[editing.id] ?? editing.initialBalance;
        const txDelta = oldCurrent - editing.initialBalance;
        computedInitial = Math.round((parsedTarget - txDelta) * 100) / 100;
      }
    }
    upsertAccount({
      id: editing?.id,
      name: name.trim(),
      type,
      currency,
      initialBalance: computedInitial,
      creditLimit: type === 'credit' ? parseFloat(creditLimit.replace(',', '.')) || 0 : undefined,
      icon,
      color,
      includeInNetWorth,
    });
    setModalOpen(false);
    showToast(t.common.save, 'success');
  };

  return (
    <div className="space-y-5 min-w-0">
      {/* Top Sub-Tab Switcher: Accounts / Debts / Goals & Bills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-2xl ak-surface-alt border border-[var(--ak-border)] max-w-full overflow-x-auto">
          {(
            [
              { id: 'accounts', label: t.accounts.title, icon: CreditCard },
              { id: 'debts', label: t.goals.tabDebts, icon: HandCoins, badge: openDebtsCount },
              { id: 'recurring', label: t.goals.tabRecurring, icon: CalendarClock, badge: activeSubsCount },
              { id: 'goals', label: t.goals.tabGoals, icon: Target },
            ] as { id: AccountsSubTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[]
          ).map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleSubTabChange(item.id)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ${
                  active ? 'bg-brand-500 text-on-brand shadow-sm' : 'opacity-70 hover:opacity-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
                {item.badge && item.badge > 0 ? (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                      active ? 'bg-white/20 text-on-brand' : 'bg-brand-500/20 text-brand-500'
                    }`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {subTab === 'accounts' && (
          <div className="flex items-center gap-2">
            {accounts.length >= 2 && (
              <button
                onClick={onQuickTransfer}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400 border border-sky-500/30 text-xs font-bold cursor-pointer"
              >
                <ArrowRightLeft className="w-4 h-4" /> {t.accounts.transferQuick}
              </button>
            )}
            <button
              onClick={() => openModal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-xs font-bold shadow-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" /> {t.accounts.addAccount}
            </button>
          </div>
        )}
      </div>

      {subTab === 'debts' && <GoalsRecurringPage mode="debts" />}
      {subTab === 'recurring' && <GoalsRecurringPage mode="recurring" />}
      {subTab === 'goals' && <GoalsRecurringPage mode="goals" />}

      {subTab === 'accounts' && (
        <>

      {accounts.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
          <div className="ak-card p-4 rounded-2xl min-w-0">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.dashboard.totalBalance}</div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-[#F4F6FA] mt-1 truncate num-tabular ak-money">
              {formatMoney(netWorth.netWorth, baseCur, lang)}
            </div>
          </div>
          <div className="ak-card p-4 rounded-2xl min-w-0">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.accounts.totalAssets}</div>
            <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1 truncate num-tabular ak-money">
              {formatMoney(netWorth.assets, baseCur, lang)}
            </div>
          </div>
          <div className="ak-card p-4 rounded-2xl min-w-0">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.accounts.totalDebt}</div>
            <div className="text-xl font-extrabold text-rose-500 mt-1 truncate num-tabular ak-money">
              {formatMoney(netWorth.liabilities, baseCur, lang)}
            </div>
          </div>
        </div>
      )}

      {accounts.length === 0 ? (
        <div className="ak-card p-10 rounded-3xl border-dashed text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-brand-500/12 text-brand-500 flex items-center justify-center">
            <Wallet className="w-6 h-6" />
          </div>
          <div>
            <div className="text-base font-bold text-slate-900 dark:text-[#F4F6FA]">{t.accounts.emptyTitle}</div>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-sm mx-auto mt-1">{t.accounts.emptyDesc}</p>
          </div>
          <button
            onClick={() => openModal()}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-xs font-bold shadow-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" /> {t.accounts.addAccount}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 min-w-0">
          {accounts.map((acc) => {
            const bal = balances[acc.id] ?? acc.initialBalance;
            const usedCredit = acc.type === 'credit' && bal < 0 ? Math.abs(bal) : 0;
            const utilPct =
              acc.creditLimit && acc.creditLimit > 0 ? Math.min(100, Math.round((usedCredit / acc.creditLimit) * 100)) : 0;

            return (
              <div
                key={acc.id}
                className="ak-card p-5 rounded-3xl relative overflow-hidden flex flex-col justify-between gap-4 min-w-0"
              >
                <div className="h-1.5 absolute top-0 inset-x-0" style={{ backgroundColor: acc.color }} />
                <div className="flex items-start justify-between gap-2 pt-1 min-w-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${acc.color}20` }}
                    >
                      <IconBadge name={acc.icon} className="w-5 h-5" style={{ color: acc.color }} />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-[#F4F6FA] truncate">{acc.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {t.accounts.types[acc.type]} · {acc.currency}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => openModal(acc)}
                      className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-brand-500 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => deleteAccount(acc.id)}
                      className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.accounts.currentBalance}</div>
                  <div
                    className={`text-2xl font-extrabold mt-0.5 truncate num-tabular ak-money ${
                      bal < 0 ? 'text-rose-500' : 'text-slate-900 dark:text-[#F4F6FA]'
                    }`}
                  >
                    {formatMoney(bal, acc.currency, lang)}
                  </div>
                </div>

                {acc.type === 'credit' && acc.creditLimit && acc.creditLimit > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-400 num-tabular">
                      <span>{t.accounts.utilization}</span>
                      <span className={utilPct > 50 ? 'text-rose-500 font-bold' : 'font-semibold'}>
                        {utilPct}% / {formatMoney(acc.creditLimit, acc.currency, lang)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200/80 dark:bg-[#181E28] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${utilPct > 70 ? 'bg-rose-500' : utilPct > 30 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                        style={{ width: `${utilPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
        </>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t.accounts.editAccount : t.accounts.addAccount}>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t.accounts.name}</label>
            <input
              type="text"
              required
              placeholder={t.accounts.namePlaceholder}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <SelectPicker
              label={t.accounts.type}
              value={type}
              options={typeOptions}
              onChange={(v) => setType(v as AccountType)}
            />
            <SelectPicker
              label={t.common.currency}
              value={currency}
              options={currencyOptions}
              onChange={setCurrency}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {editing ? (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.accounts.setCurrentBalance}
                </label>
                <input
                  type="number"
                  step="any"
                  value={targetCurrentBalance}
                  onChange={(e) => setTargetCurrentBalance(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-sm font-bold num-tabular focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
                <p className="text-[11px] opacity-60 mt-1">{t.accounts.currentBalanceHint}</p>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t.accounts.initialBalance}</label>
                <input
                  type="number"
                  step="any"
                  value={initialBalance}
                  onChange={(e) => setInitialBalance(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-sm font-bold num-tabular focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
            )}
            {type === 'credit' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t.accounts.creditLimit}</label>
                <input
                  type="number"
                  step="any"
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-sm font-bold text-slate-900 dark:text-[#F4F6FA] num-tabular"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {ACCOUNT_ICON_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setIcon(key)}
                className={`w-10 h-10 rounded-xl border flex items-center justify-center cursor-pointer ${
                  icon === key
                    ? 'border-brand-500 bg-brand-500/15 text-brand-500'
                    : 'border-[var(--ak-border)] ak-surface-alt opacity-75 hover:opacity-100'
                }`}
              >
                <IconBadge name={key} className="w-4 h-4" />
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {COLORS.map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => setColor(col)}
                className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                  color === col ? 'border-slate-900 dark:border-white scale-110 shadow' : 'border-transparent'
                }`}
                style={{ backgroundColor: col }}
              />
            ))}
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={includeInNetWorth}
              onChange={(e) => setIncludeInNetWorth(e.target.checked)}
              className="w-4 h-4 accent-[var(--ak-brand-500)]"
            />
            {t.accounts.includeInNetWorth}
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2.5 rounded-xl text-sm font-medium opacity-75 hover:opacity-100 hover:bg-[var(--ak-surface-alt)] cursor-pointer"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-sm font-bold cursor-pointer"
            >
              {t.common.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

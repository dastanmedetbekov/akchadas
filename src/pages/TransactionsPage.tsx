import React, { useMemo, useState } from 'react';
import { Check, CheckSquare, Download, Edit3, FolderKanban, Landmark, Receipt, Search, Trash2, Upload } from 'lucide-react';
import { IconBadge } from '../components/IconBadge';
import { Modal } from '../components/Modal';
import { useBudget } from '../store/useBudgetStore';
import { activeItems, txAmountInBase } from '../engine/smartAnalytics';
import { formatMoney, formatShortDate, getCategoryName, todayIso } from '../i18n';
import type { Transaction, TransactionType } from '../types/budget';

interface TransactionsPageProps {
  onEditTx: (tx: Transaction) => void;
  onOpenReceipt: () => void;
}

export const TransactionsPage: React.FC<TransactionsPageProps> = ({ onEditTx, onOpenReceipt }) => {
  const {
    doc,
    selectedMonth,
    t,
    lang,
    deleteTransaction,
    upsertTransaction,
    bulkUpdateTransactions,
    bulkDeleteTransactions,
    showToast,
  } = useBudget();
  const baseCur = doc.preferences.baseCurrency;

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [monthScope, setMonthScope] = useState<'month' | 'all'>('all');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkCatOpen, setBulkCatOpen] = useState(false);
  const [bulkAccOpen, setBulkAccOpen] = useState(false);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const accounts = useMemo(() => activeItems(doc.accounts), [doc.accounts]);
  const categories = useMemo(() => activeItems(doc.categories), [doc.categories]);
  const accMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeItems(doc.transactions)
      .filter((tx) => {
        if (monthScope === 'month' && !tx.date.startsWith(selectedMonth)) return false;
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (accountFilter !== 'all' && tx.accountId !== accountFilter && tx.toAccountId !== accountFilter) return false;
        if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) return false;
        if (q) {
          const catName = getCategoryName(catMap.get(tx.categoryId || ''), lang).toLowerCase();
          const accName = (accMap.get(tx.accountId)?.name || '').toLowerCase();
          const match =
            tx.description.toLowerCase().includes(q) ||
            (tx.notes || '').toLowerCase().includes(q) ||
            (tx.bankName || '').toLowerCase().includes(q) ||
            tx.tags.some((tg) => tg.toLowerCase().includes(q)) ||
            catName.includes(q) ||
            accName.includes(q);
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);
  }, [doc.transactions, monthScope, selectedMonth, typeFilter, accountFilter, categoryFilter, query, catMap, accMap, lang]);

  const grouped = useMemo(() => {
    const todayStr = todayIso();
    const yD = new Date();
    yD.setDate(yD.getDate() - 1);
    const yStr = `${yD.getFullYear()}-${String(yD.getMonth() + 1).padStart(2, '0')}-${String(yD.getDate()).padStart(2, '0')}`;

    const groups: { key: string; label: string; items: Transaction[]; dayNet: number }[] = [];
    for (const tx of filtered) {
      let g = groups.find((x) => x.key === tx.date);
      if (!g) {
        g = {
          key: tx.date,
          label: tx.date === todayStr ? t.common.today : tx.date === yStr ? t.common.yesterday : formatShortDate(tx.date, lang),
          items: [],
          dayNet: 0,
        };
        groups.push(g);
      }
      g.items.push(tx);
      const baseAmt = txAmountInBase(tx, doc);
      if (tx.type === 'income') g.dayNet += baseAmt;
      else if (tx.type === 'expense') g.dayNet -= baseAmt;
    }
    return groups;
  }, [filtered, doc, lang, t.common.today, t.common.yesterday]);

  const summary = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    for (const tx of filtered) {
      const val = txAmountInBase(tx, doc);
      if (tx.type === 'income') totalIn += val;
      if (tx.type === 'expense') totalOut += val;
    }
    return { totalIn, totalOut, net: totalIn - totalOut };
  }, [filtered, doc]);

  const handleExportCsv = () => {
    const header = ['Date', 'Type', 'Amount', 'Currency', 'Account', 'Category', 'Description', 'Tags', 'Notes'];
    const rows = filtered.map((tx) => [
      tx.date,
      tx.type,
      String(tx.amount),
      tx.currency,
      accMap.get(tx.accountId)?.name || tx.bankName || '',
      getCategoryName(catMap.get(tx.categoryId || ''), lang),
      `"${(tx.description || '').replace(/"/g, '""')}"`,
      `"${(tx.tags || []).join(';')}"`,
      `"${(tx.notes || '').replace(/"/g, '""')}"`,
    ]);
    const csv = '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `akchadas-transactions-${monthScope === 'month' ? selectedMonth : 'all'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(t.tx.exportCsv, 'success');
  };

  const handleImportCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '').replace(/^\uFEFF/, '');
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      if (lines.length < 2) return;
      let count = 0;
      const defaultAcc = accounts[0];
      const defaultExpCat = categories.find((c) => c.type === 'expense');
      const defaultIncCat = categories.find((c) => c.type === 'income');

      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
        const [dateStr, rawType, rawAmt, rawCur, , , desc] = cols;
        const amt = Math.abs(parseFloat(rawAmt || '0'));
        if (!dateStr || !amt) continue;
        const txType: TransactionType = rawType === 'income' ? 'income' : 'expense';
        upsertTransaction({
          type: txType,
          amount: amt,
          currency: rawCur || defaultAcc?.currency || baseCur,
          accountId: defaultAcc?.id || '',
          categoryId: txType === 'income' ? defaultIncCat?.id : defaultExpCat?.id,
          date: /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : new Date().toISOString().slice(0, 10),
          description: desc || 'Imported',
          tags: ['csv-import'],
        });
        count++;
      }
      showToast(`${lang === 'ru' ? 'Импортировано:' : 'Imported:'} ${count}`, 'success');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const selectClass =
    'px-3 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs font-medium focus:outline-none focus:ring-2 focus:ring-brand-500';

  return (
    <div className="space-y-4 min-w-0">
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3 min-w-0">
        <div className="ak-card p-3 sm:p-4 rounded-2xl min-w-0">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">{t.tx.totalIn}</div>
          <div className="text-sm sm:text-lg font-extrabold text-emerald-600 dark:text-emerald-400 truncate num-tabular ak-money">
            +{formatMoney(summary.totalIn, baseCur, lang, { compact: true })}
          </div>
        </div>
        <div className="ak-card p-3 sm:p-4 rounded-2xl min-w-0">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">{t.tx.totalOut}</div>
          <div className="text-sm sm:text-lg font-extrabold text-rose-500 truncate num-tabular ak-money">
            −{formatMoney(summary.totalOut, baseCur, lang, { compact: true })}
          </div>
        </div>
        <div className="ak-card p-3 sm:p-4 rounded-2xl min-w-0">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">{t.tx.netFlow}</div>
          <div className="text-sm sm:text-lg font-extrabold text-slate-900 dark:text-[#F4F6FA] truncate num-tabular ak-money">
            {formatMoney(summary.net, baseCur, lang, { showSign: true, compact: true })}
          </div>
        </div>
      </div>

      <div className="ak-card p-3.5 sm:p-4 rounded-2xl space-y-3 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[160px]">
            <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.common.search}
              className="w-full pl-9 pr-3 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div className="flex items-center rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200/80 dark:border-white/[0.08] p-1 text-xs font-bold shrink-0">
            <button
              onClick={() => setMonthScope('month')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                monthScope === 'month'
                  ? 'ak-surface shadow-sm text-brand-500'
                  : 'opacity-65 hover:opacity-100'
              }`}
            >
              {t.common.month}
            </button>
            <button
              onClick={() => setMonthScope('all')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                monthScope === 'all'
                  ? 'ak-surface shadow-sm text-brand-500'
                  : 'opacity-65 hover:opacity-100'
              }`}
            >
              {t.common.all}
            </button>
          </div>

          <button
            onClick={() => {
              setSelectMode(!selectMode);
              setSelectedIds(new Set());
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
              selectMode
                ? 'bg-brand-500 text-on-brand border-brand-500'
                : 'ak-surface-alt border-[var(--ak-border)]'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" /> {t.tx.selectMode}
          </button>

          <button
            onClick={onOpenReceipt}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-brand-500/15 text-brand-500 border border-brand-500/25 text-xs font-bold cursor-pointer"
          >
            <Receipt className="w-3.5 h-3.5" /> {t.receipt.button}
          </button>

          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#181E28] hover:bg-slate-200/80 dark:hover:bg-[#222A3A] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#181E28] hover:bg-slate-200/80 dark:hover:bg-[#222A3A] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <Upload className="w-3.5 h-3.5" /> {t.common.import}
            <input type="file" accept=".csv,text/csv" onChange={handleImportCsv} className="hidden" />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'all' | TransactionType)} className={selectClass}>
            <option value="all">{t.tx.filterAllTypes}</option>
            <option value="expense">{t.tx.expense}</option>
            <option value="income">{t.tx.income}</option>
            <option value="transfer">{t.tx.transfer}</option>
          </select>

          <select value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)} className={selectClass}>
            <option value="all">{t.tx.filterAllAccounts}</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>

          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className={selectClass}>
            <option value="all">{t.tx.filterAllCategories}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {getCategoryName(c, lang)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {selectMode && (
        <div className="ak-card p-3 rounded-2xl flex flex-wrap items-center justify-between gap-2 border border-brand-500/40">
          <div className="flex items-center gap-2 text-xs font-bold">
            <span className="num-tabular">{selectedIds.size} {t.tx.selectedCount}</span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set(filtered.map((x) => x.id)))}
              className="text-brand-500 hover:underline cursor-pointer"
            >
              {t.common.all}
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="opacity-65 hover:underline cursor-pointer"
            >
              {t.common.reset}
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={() => setBulkCatOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] disabled:opacity-40 text-xs font-bold cursor-pointer"
            >
              <FolderKanban className="w-3.5 h-3.5" /> {t.tx.bulkCategory}
            </button>
            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={() => setBulkAccOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] disabled:opacity-40 text-xs font-bold cursor-pointer"
            >
              <Landmark className="w-3.5 h-3.5" /> {t.tx.bulkAccount}
            </button>
            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={() => {
                if (!confirm(t.tx.bulkDeleteConfirm)) return;
                const n = bulkDeleteTransactions(Array.from(selectedIds));
                setSelectedIds(new Set());
                setSelectMode(false);
                showToast(`${t.tx.bulkUpdated}: ${n}`, 'info');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-500/12 text-rose-500 disabled:opacity-40 text-xs font-bold cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> {t.tx.bulkDelete}
            </button>
          </div>
        </div>
      )}

      {grouped.length === 0 ? (
        <div className="ak-card rounded-3xl p-10 text-center">
          <div className="text-base font-bold text-slate-800 dark:text-slate-200">{t.tx.emptyTitle}</div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.tx.emptyDesc}</p>
        </div>
      ) : (
        <div className="space-y-3 min-w-0">
          {grouped.map((group) => (
            <div key={group.key} className="ak-card rounded-3xl overflow-hidden min-w-0">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#151A24] border-b border-slate-200/80 dark:border-white/[0.06] flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <span>{group.label}</span>
                {group.dayNet !== 0 && (
                  <span className="num-tabular text-slate-700 dark:text-slate-300">
                    {formatMoney(group.dayNet, baseCur, lang, { showSign: true })}
                  </span>
                )}
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {group.items.map((tx) => {
                  const cat = tx.categoryId ? catMap.get(tx.categoryId) : undefined;
                  const acc = tx.accountId ? accMap.get(tx.accountId) : undefined;
                  const toAcc = tx.toAccountId ? accMap.get(tx.toAccountId) : undefined;

                  const checked = selectedIds.has(tx.id);
                  return (
                    <div
                      key={tx.id}
                      onClick={() => {
                        if (selectMode) toggleSelect(tx.id);
                      }}
                      className={`px-3.5 sm:px-4 py-3 flex items-center justify-between gap-2.5 transition-colors min-w-0 ${
                        selectMode ? 'cursor-pointer' : ''
                      } ${checked ? 'bg-brand-500/[0.08]' : 'hover:bg-[var(--ak-surface-alt)]'}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {selectMode && (
                          <div
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                              checked ? 'bg-brand-500 border-brand-500 text-on-brand' : 'border-[var(--ak-border)]'
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </div>
                        )}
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
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-sm font-semibold text-slate-900 dark:text-[#F4F6FA] truncate">
                              {tx.description}
                            </span>
                            {(tx.bankName || tx.receiptId) && (
                              <span className="inline-block px-1.5 py-0.5 rounded-md bg-brand-500/12 text-brand-500 text-[10px] font-bold shrink-0">
                                {tx.bankName || t.receipt.button}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {tx.type === 'transfer'
                              ? `${acc?.name || ''} → ${toAcc?.name || ''}`
                              : `${getCategoryName(cat, lang)}${acc ? ` · ${acc.name}` : ''}`}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                        <div
                          className={`text-sm font-extrabold num-tabular ak-money ${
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
                        <button
                          onClick={() => onEditTx(tx)}
                          className="p-1.5 rounded-lg opacity-65 hover:opacity-100 hover:text-brand-500 hover:bg-[var(--ak-surface-alt)] cursor-pointer"
                          title={t.common.edit}
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => {
                            if (confirm(t.tx.deleteConfirm)) deleteTransaction(tx.id);
                          }}
                          className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-[#242D40] cursor-pointer"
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
          ))}
        </div>
      )}
      <Modal open={bulkCatOpen} onClose={() => setBulkCatOpen(false)} title={t.tx.bulkCategory} compactHeader>
        <div className="space-y-1.5 max-h-[60vh] overflow-y-auto">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                const n = bulkUpdateTransactions(Array.from(selectedIds), { categoryId: cat.id });
                setBulkCatOpen(false);
                setSelectedIds(new Set());
                setSelectMode(false);
                showToast(`${t.tx.bulkUpdated}: ${n}`, 'success');
              }}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl ak-surface-alt border border-[var(--ak-border)] hover:border-brand-500/40 text-left cursor-pointer"
            >
              <IconBadge name={cat.icon} className="w-4 h-4 shrink-0" style={{ color: cat.color }} />
              <span className="text-sm font-semibold truncate">{getCategoryName(cat, lang)}</span>
            </button>
          ))}
        </div>
      </Modal>

      <Modal open={bulkAccOpen} onClose={() => setBulkAccOpen(false)} title={t.tx.bulkAccount} compactHeader>
        <div className="space-y-1.5 max-h-[60vh] overflow-y-auto">
          <button
            type="button"
            onClick={() => {
              const n = bulkUpdateTransactions(Array.from(selectedIds), { accountId: '' });
              setBulkAccOpen(false);
              setSelectedIds(new Set());
              setSelectMode(false);
              showToast(`${t.tx.bulkUpdated}: ${n}`, 'success');
            }}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl ak-surface-alt border border-[var(--ak-border)] hover:border-brand-500/40 text-left cursor-pointer text-sm font-semibold"
          >
            {t.tx.noAccountOption}
          </button>
          {accounts.map((acc) => (
            <button
              key={acc.id}
              type="button"
              onClick={() => {
                const n = bulkUpdateTransactions(Array.from(selectedIds), { accountId: acc.id });
                setBulkAccOpen(false);
                setSelectedIds(new Set());
                setSelectMode(false);
                showToast(`${t.tx.bulkUpdated}: ${n}`, 'success');
              }}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl ak-surface-alt border border-[var(--ak-border)] hover:border-brand-500/40 text-left cursor-pointer"
            >
              <IconBadge name={acc.icon} className="w-4 h-4 shrink-0" style={{ color: acc.color }} />
              <span className="text-sm font-semibold truncate">{acc.name}</span>
              <span className="ml-auto text-xs opacity-60">{acc.currency}</span>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
};

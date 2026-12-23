import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  FileText,
  Landmark,
  Loader2,
  Plus,
  Receipt,
  Undo2,
  Upload,
} from 'lucide-react';
import { Modal } from './Modal';
import { SelectPicker } from './SelectPicker';
import { IconBadge } from './IconBadge';
import { useBudget } from '../store/useBudgetStore';
import { activeItems, computeAccountBalances, suggestCategory } from '../engine/smartAnalytics';
import {
  extractPdfDataFromBase64,
  extractPdfDataFromBytes,
  extractTextFromImageSource,
  parseDocument,
  type ParsedReceipt,
  type ParsedStatement,
  type PdfPositionedItem,
} from '../engine/receiptParser';
import { formatMoney, formatShortDate, getCategoryName } from '../i18n';
import type { SharedReceiptPayload, Transaction } from '../types/budget';

interface ReceiptImportModalProps {
  open: boolean;
  onClose: () => void;
  incomingPayload?: SharedReceiptPayload | null;
  onClearIncoming?: () => void;
  onEditRecorded: (tx: Transaction) => void;
}

type ParseState = 'idle' | 'parsing' | 'recorded' | 'statement' | 'duplicate' | 'failed';

export const ReceiptImportModal: React.FC<ReceiptImportModalProps> = ({
  open,
  onClose,
  incomingPayload,
  onClearIncoming,
  onEditRecorded,
}) => {
  const {
    doc,
    t,
    lang,
    upsertTransaction,
    addTransactionsBatch,
    learnMerchantRules,
    deleteTransaction,
    findTransactionByReceiptId,
    upsertAccount,
    showToast,
  } = useBudget();

  const [state, setState] = useState<ParseState>('idle');
  const [statusLabel, setStatusLabel] = useState('');
  const [parsed, setParsed] = useState<ParsedReceipt | null>(null);
  const [statement, setStatement] = useState<ParsedStatement | null>(null);
  const [recordedTx, setRecordedTx] = useState<Transaction | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Statement interactive selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [rowCategories, setRowCategories] = useState<Record<string, string>>({});
  const [initialRowCategories, setInitialRowCategories] = useState<Record<string, string>>({});
  const [stmtFilter, setStmtFilter] = useState<'all' | 'new' | 'expense' | 'income'>('all');
  const [stmtAccountId, setStmtAccountId] = useState('');
  const [syncBalanceWithStmt, setSyncBalanceWithStmt] = useState(true);

  const accounts = useMemo(() => activeItems(doc.accounts).filter((a) => !a.archived), [doc.accounts]);
  const categories = useMemo(() => activeItems(doc.categories), [doc.categories]);
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const matchAccountForBank = (bankName: string) => {
    const b = bankName.toLowerCase();
    if (b.includes('mbank')) {
      return accounts.find((a) => a.name.toLowerCase().includes('mbank') || a.name.toLowerCase().includes('мбанк'));
    }
    if (b.includes('demir')) {
      return accounts.find((a) => a.name.toLowerCase().includes('demir') || a.name.toLowerCase().includes('демир'));
    }
    if (b.includes('optima')) {
      return accounts.find((a) => a.name.toLowerCase().includes('optima') || a.name.toLowerCase().includes('оптима'));
    }
    if (b.includes('bakai')) {
      return accounts.find((a) => a.name.toLowerCase().includes('bakai') || a.name.toLowerCase().includes('бакай'));
    }
    return accounts.find((a) => a.name.toLowerCase().includes(b));
  };

  const processExtractedDocument = (rawText: string, pages?: PdfPositionedItem[][]) => {
    const res = parseDocument({ text: rawText, pages });

    if (res.kind === 'statement') {
      const stmt = res.statement;
      setStatement(stmt);
      const matched = matchAccountForBank(stmt.bankName);
      setStmtAccountId(matched?.id || '');
      setStmtFilter('all');
      setSyncBalanceWithStmt(true);

      const nextSelected = new Set<string>();
      const nextCats: Record<string, string> = {};
      for (const tx of stmt.transactions) {
        const dup = Boolean(findTransactionByReceiptId(tx.receiptId));
        if (!dup) nextSelected.add(tx.receiptId);

        const defaultForType =
          suggestCategory(tx.description, tx.type, categories, doc.preferences.merchantRules)?.id ||
          (tx.suggestedCategoryId && catMap.has(tx.suggestedCategoryId) ? tx.suggestedCategoryId : undefined) ||
          categories.find((c) => c.type === tx.type)?.id ||
          '';
        nextCats[tx.receiptId] = defaultForType;
      }

      setSelectedIds(nextSelected);
      setRowCategories(nextCats);
      setInitialRowCategories(nextCats);
      setState('statement');
      return;
    }

    // Single receipt auto-record flow
    const result = res.receipt;
    setParsed(result);

    if (!result.amount || result.amount <= 0) {
      setState('failed');
      return;
    }

    if (result.receiptId) {
      const existing = findTransactionByReceiptId(result.receiptId);
      if (existing) {
        setRecordedTx(existing);
        setState('duplicate');
        return;
      }
    } else {
      // Content-based fallback duplicate check for single receipts without a receipt number
      const normDesc = result.description.trim().toLowerCase();
      const dupContent = doc.transactions.find(
        (x) =>
          !x.deleted &&
          x.date === result.date &&
          Math.abs(x.amount - result.amount) < 0.01 &&
          x.currency === result.currency &&
          x.description.trim().toLowerCase() === normDesc
      );
      if (dupContent) {
        setRecordedTx(dupContent);
        setState('duplicate');
        return;
      }
    }

    const matchedAcc = matchAccountForBank(result.bankName);
    const suggestedCat =
      suggestCategory(
        `${result.description} ${result.bankName} ${result.rawText.slice(0, 120)}`,
        'expense',
        categories,
        doc.preferences.merchantRules
      ) ||
      categories.find((c) => c.id === 'cat_transfers') ||
      categories.find((c) => c.type === 'expense');

    const noteParts: string[] = [];
    if (result.bankName) noteParts.push(result.bankName);
    if (result.receiptId) noteParts.push(`${t.receipt.receiptNumber}: ${result.receiptId}`);
    if (result.commission > 0) noteParts.push(`${t.receipt.commission}: ${result.commission} ${result.currency}`);
    if (result.time) noteParts.push(result.time);

    const saved = upsertTransaction({
      type: 'expense',
      amount: result.amount,
      currency: result.currency,
      accountId: matchedAcc?.id || '',
      categoryId: suggestedCat?.id,
      date: result.date,
      description: result.description,
      notes: noteParts.join(' · ') || undefined,
      tags: ['receipt', result.bankName.toLowerCase().replace(/\s+/g, '')],
      receiptId: result.receiptId,
      bankName: result.bankName,
    });

    setRecordedTx(saved);
    setState('recorded');
    showToast(`${t.receipt.recorded}: ${formatMoney(result.amount, result.currency, lang)}`, 'success');
  };

  const handlePayload = async (payload: SharedReceiptPayload) => {
    setState('parsing');
    setStatusLabel(t.receipt.parsing);
    setErrorMsg(null);
    setParsed(null);
    setStatement(null);
    setRecordedTx(null);

    try {
      const mime = (payload.mimeType || '').toLowerCase();
      const name = (payload.fileName || '').toLowerCase();

      if (payload.text && !payload.base64) {
        processExtractedDocument(payload.text);
      } else if (payload.base64 && (mime.includes('pdf') || name.endsWith('.pdf'))) {
        const extracted = await extractPdfDataFromBase64(payload.base64);
        processExtractedDocument(extracted.text, extracted.pages);
      } else if (payload.base64 && mime.startsWith('image/')) {
        setStatusLabel(t.receipt.ocrProgress);
        const dataUrl = payload.base64.startsWith('data:')
          ? payload.base64
          : `data:${mime};base64,${payload.base64}`;
        const text = await extractTextFromImageSource(dataUrl, (pct) => {
          setStatusLabel(`${t.receipt.ocrProgress} ${pct}%`);
        });
        processExtractedDocument(text);
      } else if (payload.base64) {
        try {
          const extracted = await extractPdfDataFromBase64(payload.base64);
          processExtractedDocument(extracted.text, extracted.pages);
        } catch {
          processExtractedDocument(atob(payload.base64));
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setState('failed');
    }
  };

  useEffect(() => {
    if (open && incomingPayload) {
      handlePayload(incomingPayload).finally(() => {
        onClearIncoming?.();
      });
    } else if (!open) {
      setState('idle');
      setParsed(null);
      setStatement(null);
      setRecordedTx(null);
      setErrorMsg(null);
    }
  }, [open, incomingPayload]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setState('parsing');
    setStatusLabel(t.receipt.parsing);
    setErrorMsg(null);
    setParsed(null);
    setStatement(null);
    setRecordedTx(null);

    try {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const buf = new Uint8Array(await file.arrayBuffer());
        const extracted = await extractPdfDataFromBytes(buf);
        processExtractedDocument(extracted.text, extracted.pages);
      } else if (file.type.startsWith('image/')) {
        setStatusLabel(t.receipt.ocrProgress);
        const text = await extractTextFromImageSource(file, (pct) => {
          setStatusLabel(`${t.receipt.ocrProgress} ${pct}%`);
        });
        processExtractedDocument(text);
      } else {
        processExtractedDocument(await file.text());
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setState('failed');
    }
  };

  const handleCreateBankAccount = (bankName: string, currency: string, linkToSingleReceipt: boolean) => {
    const bankColor = bankName.toLowerCase().includes('mbank')
      ? '#0d9488'
      : bankName.toLowerCase().includes('demir')
      ? '#e11d48'
      : '#10b981';

    const acc = upsertAccount({
      name: bankName,
      type: 'debit',
      currency,
      initialBalance: !linkToSingleReceipt && statement?.openingBalance !== undefined ? statement.openingBalance : 0,
      color: bankColor,
      icon: 'landmark',
      includeInNetWorth: true,
    });

    if (linkToSingleReceipt && recordedTx) {
      const updated = upsertTransaction({
        ...recordedTx,
        accountId: acc.id,
      });
      setRecordedTx(updated);
    } else {
      setStmtAccountId(acc.id);
    }
    showToast(`${t.receipt.accountLinked}: ${acc.name}`, 'success');
  };

  const visibleStatementTxs = useMemo(() => {
    if (!statement) return [];
    return statement.transactions.filter((tx) => {
      const isDup = Boolean(findTransactionByReceiptId(tx.receiptId));
      if (stmtFilter === 'new') return !isDup;
      if (stmtFilter === 'expense') return tx.type === 'expense';
      if (stmtFilter === 'income') return tx.type === 'income';
      return true;
    });
  }, [statement, stmtFilter, findTransactionByReceiptId]);

  const toggleRow = (receiptId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(receiptId)) next.delete(receiptId);
      else next.add(receiptId);
      return next;
    });
  };

  const cycleRowCategory = (receiptId: string, type: 'expense' | 'income') => {
    const pool = categories.filter((c) => c.type === type);
    if (pool.length === 0) return;
    const curId = rowCategories[receiptId];
    const idx = pool.findIndex((c) => c.id === curId);
    const next = pool[(idx + 1) % pool.length];
    setRowCategories((prev) => ({ ...prev, [receiptId]: next.id }));
  };

  const handleImportStatement = () => {
    if (!statement) return;
    const chosen = statement.transactions.filter((tx) => selectedIds.has(tx.receiptId));
    if (chosen.length === 0) return;

    const batch = chosen.map((tx) => ({
      type: tx.type,
      amount: tx.amount,
      currency: tx.currency,
      accountId: stmtAccountId || '',
      categoryId: rowCategories[tx.receiptId] || undefined,
      date: tx.date,
      description: tx.description,
      notes: [statement.bankName, tx.tranType, tx.time, tx.notes].filter(Boolean).join(' · ').slice(0, 220) || undefined,
      tags: ['statement', statement.bankName.toLowerCase().replace(/\s+/g, '')],
      receiptId: tx.receiptId,
      bankName: statement.bankName,
    }));

    const added = addTransactionsBatch(batch);

    // Learn merchant -> category rules from any row where user manually changed category
    const changedPairs = chosen
      .filter((tx) => rowCategories[tx.receiptId] && rowCategories[tx.receiptId] !== initialRowCategories[tx.receiptId])
      .map((tx) => ({ description: tx.description, categoryId: rowCategories[tx.receiptId] }));
    if (changedPairs.length > 0) learnMerchantRules(changedPairs);

    if (syncBalanceWithStmt && statement.closingBalance !== undefined && stmtAccountId) {
      const targetAcc = accounts.find((a) => a.id === stmtAccountId);
      if (targetAcc) {
        const currentBal = computeAccountBalances(doc)[targetAcc.id] ?? targetAcc.initialBalance;
        const batchNet = batch.reduce((s, tx) => s + (tx.type === 'income' ? tx.amount : -tx.amount), 0);
        const delta = statement.closingBalance - (currentBal + batchNet);
        upsertAccount({
          ...targetAcc,
          initialBalance: Math.round((targetAcc.initialBalance + delta) * 100) / 100,
        });
      }
    }

    showToast(`${t.receipt.statementImported}: ${added}`, 'success');
    onClose();
  };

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

  const selectedTotals = useMemo(() => {
    if (!statement) return { income: 0, expense: 0 };
    let income = 0;
    let expense = 0;
    for (const tx of statement.transactions) {
      if (!selectedIds.has(tx.receiptId)) continue;
      if (tx.type === 'income') income += tx.amount;
      else expense += tx.amount;
    }
    return { income, expense };
  }, [statement, selectedIds]);

  const linkedAccount = recordedTx?.accountId ? accounts.find((a) => a.id === recordedTx.accountId) : undefined;
  const linkedCategory = recordedTx?.categoryId ? catMap.get(recordedTx.categoryId) : undefined;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={state === 'statement' ? t.receipt.statementTitle : t.receipt.title}
      maxWidth={state === 'statement' ? 'max-w-2xl' : 'max-w-lg'}
      compactHeader={state === 'statement'}
    >
      <div className="space-y-4">
        {state === 'idle' && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-400">{t.receipt.subtitle}</p>
            <label className="cursor-pointer flex flex-col items-center justify-center gap-3 p-8 rounded-2xl border-2 border-dashed border-brand-500/40 bg-brand-500/5 hover:bg-brand-500/10 transition-colors text-center">
              <div className="w-12 h-12 rounded-2xl bg-brand-500/15 text-brand-600 dark:text-brand-400 flex items-center justify-center">
                <Upload className="w-6 h-6" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-[#F4F6FA]">{t.receipt.uploadLabel}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.receipt.uploadHint}</div>
              </div>
              <input
                type="file"
                accept="application/pdf,image/*,.txt"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>
        )}

        {state === 'parsing' && (
          <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
            <Loader2 className="w-8 h-8 text-brand-500 animate-spin" />
            <div className="text-sm font-semibold text-slate-900 dark:text-[#F4F6FA]">{statusLabel}</div>
          </div>
        )}

        {/* MULTI-TRANSACTION BANK STATEMENT SELECTOR */}
        {state === 'statement' && statement && (
          <div className="space-y-3.5">
            {/* Summary strip */}
            <div className="p-3.5 rounded-2xl ak-surface-alt border border-slate-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-extrabold text-sm text-slate-900 dark:text-[#F4F6FA]">
                  {statement.bankName} · {statement.transactions.length} {t.receipt.statementFound}
                </div>
                {statement.dateInterval && (
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">{statement.dateInterval}</div>
                )}
              </div>
              {statement.closingBalance !== undefined && (
                <div className="text-right">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t.receipt.statementClosingBal}
                  </div>
                  <div className="font-extrabold text-sm num-tabular text-slate-900 dark:text-[#F4F6FA]">
                    {formatMoney(statement.closingBalance, statement.currency, lang)}
                  </div>
                </div>
              )}
            </div>

            {/* Target account picker or 1-tap bank account creation */}
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[190px]">
                <SelectPicker
                  label={t.receipt.statementTargetAccount}
                  value={stmtAccountId}
                  options={accountOptions}
                  onChange={setStmtAccountId}
                  compact
                />
              </div>
              {!matchAccountForBank(statement.bankName) && !stmtAccountId && (
                <button
                  type="button"
                  onClick={() => handleCreateBankAccount(statement.bankName, statement.currency, false)}
                  className="px-3 py-2 rounded-xl bg-sky-500/12 border border-sky-500/30 text-sky-700 dark:text-sky-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Landmark className="w-3.5 h-3.5" />
                  {t.receipt.createBankAccount}: {statement.bankName}
                </button>
              )}
            </div>

            {statement.closingBalance !== undefined && stmtAccountId && (
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncBalanceWithStmt}
                  onChange={(e) => setSyncBalanceWithStmt(e.target.checked)}
                  className="w-4 h-4 accent-[var(--ak-brand-500)] shrink-0"
                />
                <span>
                  {t.receipt.syncBalanceWithStatement}:{' '}
                  <strong className="num-tabular">{formatMoney(statement.closingBalance, statement.currency, lang)}</strong>
                </span>
              </label>
            )}

            {/* Filter & Bulk selection */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 rounded-xl ak-surface-alt border border-slate-200/80 dark:border-white/[0.06]">
                {(
                  [
                    { id: 'all', label: t.receipt.statementFilterAll },
                    { id: 'new', label: t.receipt.statementFilterNew },
                    { id: 'expense', label: t.tx.expense },
                    { id: 'income', label: t.tx.income },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStmtFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                      stmtFilter === f.id
                        ? 'bg-brand-500 text-on-brand'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      for (const tx of visibleStatementTxs) next.add(tx.receiptId);
                      return next;
                    });
                  }}
                  className="font-bold text-brand-600 dark:text-brand-400 hover:underline cursor-pointer"
                >
                  {t.receipt.statementSelectAll}
                </button>
                <span className="text-slate-400">|</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      for (const tx of visibleStatementTxs) next.delete(tx.receiptId);
                      return next;
                    });
                  }}
                  className="font-semibold text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
                >
                  {t.receipt.statementDeselectAll}
                </button>
              </div>
            </div>

            {/* Selectable transactions list */}
            <div className="max-h-[46vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06]">
              {visibleStatementTxs.map((tx) => {
                const checked = selectedIds.has(tx.receiptId);
                const isDup = Boolean(findTransactionByReceiptId(tx.receiptId));
                const cat = catMap.get(rowCategories[tx.receiptId] || '');
                return (
                  <div
                    key={tx.receiptId}
                    onClick={() => toggleRow(tx.receiptId)}
                    className={`px-3 py-2.5 flex items-center gap-2.5 transition-colors cursor-pointer ${
                      checked ? 'bg-brand-500/[0.06]' : 'hover:bg-slate-50 dark:hover:bg-[#181E28]'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? 'bg-brand-500 border-brand-500 text-on-brand'
                          : 'border-slate-300 dark:border-white/20 bg-transparent'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-[#F4F6FA] truncate">
                          {tx.description}
                        </span>
                        {isDup && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[9px] font-bold shrink-0">
                            {t.receipt.statementAlreadyAdded}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>
                          {formatShortDate(tx.date, lang)}
                          {tx.time ? ` ${tx.time}` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            cycleRowCategory(tx.receiptId, tx.type);
                          }}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-[#1E2636] text-slate-700 dark:text-slate-300 hover:border-brand-500/50 border border-transparent text-[10px] font-semibold cursor-pointer"
                          title={t.common.category}
                        >
                          <IconBadge name={cat?.icon || 'tag'} className="w-3 h-3" style={{ color: cat?.color }} />
                          <span className="truncate max-w-[96px]">{getCategoryName(cat, lang)}</span>
                        </button>
                      </div>
                    </div>

                    <div
                      className={`text-xs sm:text-sm font-extrabold num-tabular shrink-0 ${
                        tx.type === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-900 dark:text-[#F4F6FA]'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '−'}
                      {formatMoney(tx.amount, tx.currency, lang)}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottom action bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 num-tabular">
                  {selectedIds.size} / {statement.transactions.length} {t.receipt.statementSelected}
                </span>
                {selectedIds.size > 0 && (
                  <div className="flex items-center gap-2 text-[11px] font-bold num-tabular">
                    {selectedTotals.income > 0 && (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        +{formatMoney(selectedTotals.income, statement.currency, lang)}
                      </span>
                    )}
                    {selectedTotals.expense > 0 && (
                      <span className="text-rose-500">
                        −{formatMoney(selectedTotals.expense, statement.currency, lang)}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  disabled={selectedIds.size === 0}
                  onClick={handleImportStatement}
                  className="px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-40 text-on-brand text-xs sm:text-sm font-bold shadow-lg cursor-pointer num-tabular"
                >
                  {t.receipt.statementImportBtn} ({selectedIds.size})
                </button>
              </div>
            </div>
          </div>
        )}

        {/* SINGLE RECEIPT RECORDED */}
        {state === 'recorded' && parsed && recordedTx && (
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span className="text-sm font-semibold">{t.receipt.recorded}</span>
            </div>

            <div className="p-4 rounded-2xl ak-surface-alt border border-slate-200 dark:border-white/[0.08] space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Receipt className="w-4 h-4" /> {t.common.amount}
                </span>
                <span className="text-lg font-extrabold num-tabular text-slate-900 dark:text-[#F4F6FA]">
                  −{formatMoney(recordedTx.amount, recordedTx.currency, lang)}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">{t.receipt.bankDetected}</span>
                <span className="font-semibold text-slate-900 dark:text-[#F4F6FA]">{parsed.bankName}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">{t.common.description}</span>
                <span className="font-semibold text-slate-900 dark:text-[#F4F6FA] text-right max-w-[65%] truncate">
                  {recordedTx.description}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">{t.common.date}</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {formatShortDate(recordedTx.date, lang)}
                  {parsed.time ? ` · ${parsed.time}` : ''}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">{t.common.category}</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {getCategoryName(linkedCategory, lang)}
                </span>
              </div>
              {linkedAccount && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">{t.common.account}</span>
                  <span className="font-semibold text-brand-600 dark:text-brand-400">{linkedAccount.name}</span>
                </div>
              )}
              {parsed.receiptId && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">{t.receipt.receiptNumber}</span>
                  <span className="font-mono text-slate-600 dark:text-slate-300">{parsed.receiptId}</span>
                </div>
              )}
            </div>

            {!linkedAccount && parsed.bankName && parsed.bankName !== 'Bank' && (
              <button
                type="button"
                onClick={() => handleCreateBankAccount(parsed.bankName, parsed.currency, true)}
                className="w-full py-2.5 px-4 rounded-xl bg-sky-500/12 hover:bg-sky-500/20 border border-sky-500/30 text-sky-700 dark:text-sky-300 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Landmark className="w-4 h-4" />
                {t.receipt.createBankAccount}: {parsed.bankName}
              </button>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  deleteTransaction(recordedTx.id);
                  showToast(t.common.undo, 'info');
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-500 hover:bg-rose-500/10 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" /> {t.common.undo}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const tx = recordedTx;
                    onClose();
                    onEditRecorded(tx);
                  }}
                  className="px-4 py-2 rounded-xl ak-surface-alt border border-slate-200 dark:border-white/10 text-xs font-semibold cursor-pointer"
                >
                  {t.receipt.editManually}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-xs font-bold cursor-pointer"
                >
                  {t.common.done}
                </button>
              </div>
            </div>
          </div>
        )}

        {state === 'duplicate' && parsed && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-amber-500/12 border border-amber-500/30 text-amber-700 dark:text-amber-300">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold">{t.receipt.duplicateTitle}</div>
                <div className="text-xs mt-0.5 opacity-90">{t.receipt.duplicateDesc}</div>
                {parsed.receiptId && <div className="text-xs font-mono mt-1">№ {parsed.receiptId}</div>}
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl bg-brand-500 text-on-brand text-xs font-bold cursor-pointer"
              >
                {t.common.done}
              </button>
            </div>
          </div>
        )}

        {state === 'failed' && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-rose-500/12 border border-rose-500/30 text-rose-600 dark:text-rose-400">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold">{t.receipt.failedTitle}</div>
                <div className="text-xs mt-0.5 opacity-90">{errorMsg || t.receipt.failedDesc}</div>
              </div>
            </div>
            {parsed?.rawText && (
              <div>
                <div className="text-xs text-slate-500 mb-1 flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5" /> {t.receipt.rawText}
                </div>
                <pre className="p-3 rounded-xl ak-surface-alt text-[11px] max-h-40 overflow-auto whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                  {parsed.rawText.slice(0, 1000)}
                </pre>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setState('idle')}
                className="px-4 py-2 rounded-xl ak-surface-alt text-xs font-semibold cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  const p = parsed;
                  onClose();
                  onEditRecorded({
                    id: '',
                    type: 'expense',
                    amount: p?.amount || 0,
                    currency: p?.currency || doc.preferences.baseCurrency,
                    accountId: '',
                    date: p?.date || new Date().toISOString().slice(0, 10),
                    description: p?.description || '',
                    tags: ['receipt'],
                    updatedAt: Date.now(),
                  });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 text-on-brand text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> {t.receipt.openManual}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

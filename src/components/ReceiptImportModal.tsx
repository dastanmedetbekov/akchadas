import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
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
import { useBudget } from '../store/useBudgetStore';
import { activeItems, suggestCategory } from '../engine/smartAnalytics';
import {
  extractTextFromImageSource,
  extractTextFromPdfBase64,
  extractTextFromPdfBytes,
  parseReceiptText,
  type ParsedReceipt,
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

type ParseState = 'idle' | 'parsing' | 'recorded' | 'duplicate' | 'failed';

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
    deleteTransaction,
    findTransactionByReceiptId,
    upsertAccount,
    showToast,
  } = useBudget();

  const [state, setState] = useState<ParseState>('idle');
  const [statusLabel, setStatusLabel] = useState('');
  const [parsed, setParsed] = useState<ParsedReceipt | null>(null);
  const [recordedTx, setRecordedTx] = useState<Transaction | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const matchAccountForBank = (bankName: string) => {
    const b = bankName.toLowerCase();
    const accounts = activeItems(doc.accounts).filter((a) => !a.archived);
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

  const processReceiptText = (rawText: string) => {
    const result = parseReceiptText(rawText);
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
    }

    const categories = activeItems(doc.categories);
    const matchedAcc = matchAccountForBank(result.bankName);
    const suggestedCat =
      suggestCategory(`${result.description} ${result.bankName} ${result.rawText.slice(0, 120)}`, 'expense', categories) ||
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
    setRecordedTx(null);

    try {
      const mime = (payload.mimeType || '').toLowerCase();
      const name = (payload.fileName || '').toLowerCase();
      let extracted = '';

      if (payload.text && !payload.base64) {
        extracted = payload.text;
      } else if (payload.base64 && (mime.includes('pdf') || name.endsWith('.pdf'))) {
        extracted = await extractTextFromPdfBase64(payload.base64);
      } else if (payload.base64 && mime.startsWith('image/')) {
        setStatusLabel(t.receipt.ocrProgress);
        const dataUrl = payload.base64.startsWith('data:')
          ? payload.base64
          : `data:${mime};base64,${payload.base64}`;
        extracted = await extractTextFromImageSource(dataUrl, (pct) => {
          setStatusLabel(`${t.receipt.ocrProgress} ${pct}%`);
        });
      } else if (payload.base64) {
        // Attempt PDF first, fallback to text
        try {
          extracted = await extractTextFromPdfBase64(payload.base64);
        } catch {
          extracted = atob(payload.base64);
        }
      }

      processReceiptText(extracted);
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
    setRecordedTx(null);

    try {
      let extracted = '';
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const buf = new Uint8Array(await file.arrayBuffer());
        extracted = await extractTextFromPdfBytes(buf);
      } else if (file.type.startsWith('image/')) {
        setStatusLabel(t.receipt.ocrProgress);
        extracted = await extractTextFromImageSource(file, (pct) => {
          setStatusLabel(`${t.receipt.ocrProgress} ${pct}%`);
        });
      } else {
        extracted = await file.text();
      }
      processReceiptText(extracted);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setState('failed');
    }
  };

  const handleCreateAndLinkAccount = () => {
    if (!parsed || !recordedTx) return;
    const bankColor = parsed.bankName.toLowerCase().includes('mbank')
      ? '#0d9488'
      : parsed.bankName.toLowerCase().includes('demir')
      ? '#e11d48'
      : '#10b981';

    const acc = upsertAccount({
      name: parsed.bankName,
      type: 'debit',
      currency: parsed.currency,
      initialBalance: 0,
      color: bankColor,
      icon: 'landmark',
      includeInNetWorth: true,
    });

    const updated = upsertTransaction({
      id: recordedTx.id,
      type: recordedTx.type,
      amount: recordedTx.amount,
      currency: recordedTx.currency,
      accountId: acc.id,
      categoryId: recordedTx.categoryId,
      date: recordedTx.date,
      description: recordedTx.description,
      notes: recordedTx.notes,
      tags: recordedTx.tags,
      receiptId: recordedTx.receiptId,
      bankName: recordedTx.bankName,
    });

    setRecordedTx(updated);
    showToast(`${t.receipt.accountLinked}: ${acc.name}`, 'success');
  };

  const linkedAccount = recordedTx?.accountId
    ? activeItems(doc.accounts).find((a) => a.id === recordedTx.accountId)
    : undefined;
  const linkedCategory = recordedTx?.categoryId
    ? activeItems(doc.categories).find((c) => c.id === recordedTx.categoryId)
    : undefined;

  return (
    <Modal open={open} onClose={onClose} title={t.receipt.title}>
      <div className="space-y-4">
        {state === 'idle' && (
          <div className="space-y-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.receipt.subtitle}</p>
            <label className="cursor-pointer flex flex-col items-center justify-center gap-3 p-8 rounded-2xl border-2 border-dashed border-emerald-500/40 bg-emerald-500/5 hover:bg-emerald-500/10 transition-colors text-center">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                <Upload className="w-6 h-6" />
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">{t.receipt.uploadLabel}</div>
                <div className="text-xs text-slate-500 mt-1">{t.receipt.uploadHint}</div>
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
            <Loader2 className="w-8 h-8 text-emerald-500 animate-spin" />
            <div className="text-sm font-semibold text-slate-900 dark:text-white">{statusLabel}</div>
          </div>
        )}

        {state === 'recorded' && parsed && recordedTx && (
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span className="text-sm font-semibold">{t.receipt.recorded}</span>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <Receipt className="w-4 h-4" /> {t.common.amount}
                </span>
                <span className="text-lg font-extrabold text-slate-900 dark:text-white">
                  −{formatMoney(recordedTx.amount, recordedTx.currency, lang)}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">{t.receipt.bankDetected}</span>
                <span className="font-semibold text-slate-900 dark:text-white">{parsed.bankName}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">{t.common.description}</span>
                <span className="font-semibold text-slate-900 dark:text-white text-right max-w-[65%] truncate">
                  {recordedTx.description}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">{t.common.date}</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {formatShortDate(recordedTx.date, lang)}
                  {parsed.time ? ` · ${parsed.time}` : ''}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">{t.common.category}</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {getCategoryName(linkedCategory, lang)}
                </span>
              </div>
              {linkedAccount && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">{t.common.account}</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">{linkedAccount.name}</span>
                </div>
              )}
              {parsed.receiptId && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">{t.receipt.receiptNumber}</span>
                  <span className="font-mono text-slate-600 dark:text-slate-300">{parsed.receiptId}</span>
                </div>
              )}
            </div>

            {!linkedAccount && parsed.bankName && parsed.bankName !== 'Bank' && (
              <button
                type="button"
                onClick={handleCreateAndLinkAccount}
                className="w-full py-2.5 px-4 rounded-xl bg-sky-500/15 hover:bg-sky-500/20 border border-sky-500/30 text-sky-600 dark:text-sky-400 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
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
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
                >
                  {t.receipt.editManually}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                >
                  {t.common.done}
                </button>
              </div>
            </div>
          </div>
        )}

        {state === 'duplicate' && parsed && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400">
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
                className="px-5 py-2.5 rounded-xl bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
              >
                {t.common.done}
              </button>
            </div>
          </div>
        )}

        {state === 'failed' && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-500">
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
                <pre className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] max-h-40 overflow-auto whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                  {parsed.rawText.slice(0, 1000)}
                </pre>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setState('idle')}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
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
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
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

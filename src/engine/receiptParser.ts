import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { todayIso } from '../i18n';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfPositionedItem {
  x: number;
  y: number;
  str: string;
}

export interface PdfExtractResult {
  text: string;
  pages: PdfPositionedItem[][];
}

export interface ParsedReceipt {
  bankName: string;
  amount: number;
  commission: number;
  currency: string;
  date: string; // YYYY-MM-DD
  time?: string;
  type: 'expense' | 'income' | 'transfer';
  counterparty?: string;
  description: string;
  receiptId?: string;
  rawText: string;
  confidence: 'high' | 'medium' | 'low';
}

export interface StatementTransaction {
  rowNumber: number;
  date: string; // YYYY-MM-DD
  time?: string;
  type: 'expense' | 'income';
  amount: number; // positive number
  currency: string;
  tranType?: string;
  counterparty?: string;
  description: string;
  notes?: string;
  receiptId: string;
  suggestedCategoryId?: string;
}

export interface ParsedStatement {
  kind: 'statement';
  bankName: string;
  accountNumber?: string;
  currency: string;
  dateInterval?: string;
  openingBalance?: number;
  closingBalance?: number;
  totalCredited?: number;
  totalWithdrawn?: number;
  transactions: StatementTransaction[];
}

export type ParsedDocumentResult =
  | { kind: 'statement'; statement: ParsedStatement }
  | { kind: 'receipt'; receipt: ParsedReceipt };

/**
 * Normalizes numbers from KG/RU/EN bank receipts and statements:
 * - "1,000.00" -> 1000
 * - "-939.51"  -> -939.51
 * - "325,00"   -> 325
 * - "1 250.50" -> 1250.5
 */
export function parseMoneyNumber(raw: string | undefined | null, allowNegative = false): number {
  if (!raw) return 0;
  let cleaned = raw.replace(/[\s\u00A0\u202F]+/g, '').replace(/[^\d.,-]/g, '');
  if (!cleaned) return 0;

  const isNeg = cleaned.startsWith('-');
  cleaned = cleaned.replace(/-/g, '');
  if (!cleaned) return 0;

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  if (hasComma && hasDot) {
    if (cleaned.lastIndexOf('.') > cleaned.lastIndexOf(',')) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    }
  } else if (hasComma) {
    const parts = cleaned.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      cleaned = `${parts[0]}.${parts[1]}`;
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasDot) {
    const parts = cleaned.split('.');
    if (parts.length > 2) {
      const dec = parts.pop()!;
      cleaned = `${parts.join('')}.${dec}`;
    }
  }

  const num = parseFloat(cleaned);
  if (!Number.isFinite(num)) return 0;
  const signed = isNeg ? -num : num;
  return allowNegative ? signed : Math.abs(signed);
}

/**
 * Parses DD.MM.YYYY, DD.MM.YY, DD-MM-YYYY, DD/MM/YYYY, or YYYY-MM-DD into YYYY-MM-DD.
 */
export function parseDateString(raw: string | undefined | null): string {
  if (!raw) return todayIso();
  const s = raw.trim();

  const iso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const dmy = s.match(/(\d{2})[./-](\d{2})[./-](\d{2,4})/);
  if (dmy) {
    const day = dmy[1];
    const month = dmy[2];
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    const yNum = Number(year);
    const mNum = Number(month);
    const dNum = Number(day);
    if (yNum >= 2000 && yNum <= 2100 && mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
      return `${year}-${month}-${day}`;
    }
  }

  return todayIso();
}

function normalizeCurrency(raw?: string): string {
  if (!raw) return 'KGS';
  const u = raw.trim().toUpperCase();
  if (u === 'KGS' || u === 'СОМ' || u === 'SOM' || u === 'C') return 'KGS';
  if (u === 'USD' || u === '$') return 'USD';
  if (u === 'EUR' || u === '€') return 'EUR';
  if (u === 'RUB' || u === 'RUR' || u === '₽') return 'RUB';
  if (u === 'KZT' || u === '₸') return 'KZT';
  return 'KGS';
}

function cleanLine(s?: string): string {
  return (s || '')
    .replace(/\uFFFD/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/[\/|]+$/g, '')
    .replace(/^[\/|:\s-]+/g, '')
    .trim();
}

function extractTxId(text: string): string | undefined {
  // Wrapped UUIDs look like: TX_ID=37bfe30\n6-9dd9-4d56-\n9fd2-\n0c2bdb869f9f
  const match = text.match(/TX_ID\s*=\s*([0-9a-fA-F\s\uFFFD-]{28,55})/);
  if (!match) return undefined;
  const cleaned = match[1].replace(/\uFFFD/g, '-').replace(/\s+/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');
  if (/^[0-9a-fA-F-]{20,40}$/.test(cleaned)) {
    return `tx:${cleaned.toLowerCase()}`;
  }
  return undefined;
}

function buildDemirStatementRow(
  rowNumber: number,
  dateRaw: string,
  timeRaw: string | undefined,
  tranTypeRaw: string,
  payerRaw: string,
  explanationRaw: string,
  signedAmount: number,
  currency: string
): StatementTransaction {
  const date = parseDateString(dateRaw);
  const time = timeRaw?.trim() || undefined;
  const isIncome = signedAmount > 0;
  const amount = Math.round(Math.abs(signedAmount) * 100) / 100;
  const tranType = cleanLine(tranTypeRaw);
  const expCompact = explanationRaw.replace(/\uFFFD/g, '-').replace(/\s+/g, ' ').trim();
  const expLower = expCompact.toLowerCase();
  const payerClean = payerRaw.replace(/\s+/g, ' ').trim();

  // Extract counterparty & clean description + smart category suggestion
  let counterparty: string | undefined;
  let description = tranType || 'DemirBank';
  let suggestedCategoryId: string | undefined;

  if (
    expLower.includes('commission') ||
    expLower.includes('комисси') ||
    expLower.includes('service fee') ||
    tranType.toLowerCase().includes('commission') ||
    tranType.toLowerCase().includes('fee')
  ) {
    description = expCompact && expCompact.length <= 42 ? expCompact : tranType || 'Комиссия';
    suggestedCategoryId = 'cat_transfer_fee';
  } else if (expLower.includes('manas canteen') || expLower.includes('canteen')) {
    description = 'Manas Canteen';
    suggestedCategoryId = 'cat_dining';
  } else if (expLower.includes('spotify')) {
    description = 'Spotify Music';
    suggestedCategoryId = 'cat_entertainment';
  } else if (expLower.includes('imusician')) {
    description = 'iMusician Digital AG';
    suggestedCategoryId = 'cat_entertainment';
  } else if (tranType.toLowerCase().includes('salary') || expLower.includes('salary payment')) {
    description = payerClean.includes('MANAS') ? 'Зарплата (Manas University)' : 'Зарплата';
    suggestedCategoryId = 'cat_salary';
  } else if (expLower.includes('mbank') && !isIncome) {
    description = 'Пополнение MBank';
    suggestedCategoryId = 'cat_transfers';
  } else if (expLower.includes('получение перевода от клиента mbank') || (tranType.toLowerCase().includes('interbank') && isIncome && expLower.includes('mbank'))) {
    description = 'Перевод из MBank';
    suggestedCategoryId = 'cat_freelance';
  } else if (tranType.toLowerCase().includes('qr pay') || expLower.includes('по qr коду') || expLower.includes('qr оплата')) {
    if (isIncome) {
      const senderMatch = explanationRaw.replace(/\s+/g, ' ').match(/Отправитель:\s*([^|]+)$/i);
      if (senderMatch) {
        counterparty = cleanLine(senderMatch[1]);
      } else if (payerClean.includes('/')) {
        const beforeSlash = cleanLine(payerClean.split('/')[0]);
        if (beforeSlash && !beforeSlash.toLowerCase().includes('dastan')) counterparty = beforeSlash;
      }
      description = counterparty ? `Перевод от ${counterparty}` : 'QR перевод (входящий)';
    } else {
      // Fix wrapped names/codes carefully: capture text after "по QR коду " up to "получателя" or end
      const targetMatch = expCompact.match(/по QR коду\s+(.+?)(?:\s+получателя|\s*\|\s*TX_ID|$)/i);
      const rawTarget = targetMatch ? cleanLine(targetMatch[1].replace(/ОсОО\s*/i, '').replace(/["«»]/g, '')) : '';

      if (rawTarget && /^\d{3,4}$/.test(rawTarget) && amount <= 30) {
        description = `Автобус №${rawTarget}`;
        suggestedCategoryId = 'cat_transport';
      } else if (rawTarget.toLowerCase().includes('бимар') || expLower.includes('бимар')) {
        description = rawTarget || 'Бимар';
        suggestedCategoryId = 'cat_groceries';
      } else if (rawTarget) {
        counterparty = rawTarget;
        description = `QR — ${rawTarget}`;
        suggestedCategoryId = 'cat_transfers';
      } else if (payerClean.includes('/')) {
        const afterSlash = cleanLine(payerClean.split('/').slice(1).join(' '));
        description = afterSlash ? `QR — ${afterSlash}` : 'QR платёж';
        suggestedCategoryId = 'cat_transfers';
      } else {
        description = 'QR платёж';
        suggestedCategoryId = 'cat_transfers';
      }
    }
  } else if (tranType.toLowerCase().includes('transfer between') || expLower.includes('transfer by phone') || expLower.includes('акча которуулар')) {
    if (payerClean.includes('/')) {
      const rec = cleanLine(payerClean.split('/').slice(1).join(' '));
      counterparty = rec;
      description = `Перевод — ${rec}`;
    } else {
      description = isIncome ? 'Перевод (входящий)' : 'Перевод';
    }
    suggestedCategoryId = isIncome ? undefined : 'cat_transfers';
  } else if (isIncome) {
    description = expCompact && expCompact.length <= 42 ? expCompact : tranType || 'Поступление';
  } else {
    description = expCompact && expCompact.length <= 42 ? expCompact : tranType || 'DemirBank';
    suggestedCategoryId = 'cat_transfers';
  }

  // Deterministic deduplication ID: prefer TX_ID UUID, else card ref, else content fingerprint (survives shifted row numbers)
  const txUuid = extractTxId(explanationRaw);
  const cardRef = expCompact.match(/\b(02026\d{10,})\b/)?.[1];
  const descKey = description.toLowerCase().replace(/[^a-zа-я0-9]+/gi, '').slice(0, 20);
  const fallbackKey = `demir:${date}:${time || '00'}:${signedAmount.toFixed(2)}:${descKey}`;
  const receiptId = txUuid || (cardRef ? `ref:${cardRef}` : fallbackKey);

  return {
    rowNumber,
    date,
    time,
    type: isIncome ? 'income' : 'expense',
    amount,
    currency,
    tranType,
    counterparty,
    description,
    notes: expCompact.slice(0, 180) || undefined,
    receiptId,
    suggestedCategoryId,
  };
}

function parseDemirStatementMetadata(text: string, firstPage?: PdfPositionedItem[]) {
  if (firstPage && firstPage.length > 0) {
    const readBelow = (labelRe: RegExp, colMinX: number, colMaxX: number): string | undefined => {
      const lbl = firstPage.find((it) => it.x >= colMinX && it.x <= colMaxX && labelRe.test(it.str.trim()));
      if (!lbl) return undefined;
      const valItems = firstPage
        .filter((it) => it.x >= colMinX && it.x <= colMaxX && it.y < lbl.y - 4 && it.y >= lbl.y - 22 && it.str.trim())
        .sort((a, b) => a.x - b.x);
      const joined = valItems.map((i) => i.str.trim()).join(' ').trim();
      return joined || undefined;
    };

    const cur = readBelow(/^CURRENCY CODE:/i, 0, 260);
    const acc = readBelow(/^ACCOUNT NUMBER:/i, 0, 260);
    const interval = readBelow(/^DATE INTERVAL:/i, 260, 600);
    const open = readBelow(/^OPENING BALANCE:/i, 260, 600);
    const close = readBelow(/^CLOSING BALANCE:/i, 260, 600);
    const cred = readBelow(/^TOTAL CREDITED TO ACCOUNT:/i, 260, 600);
    const withd = readBelow(/^TOTAL WITHDRAWN FROM ACCOUNT:/i, 260, 600);

    if (cur || open || close) {
      return {
        currency: normalizeCurrency(cur),
        accountNumber: acc?.replace(/\D+/g, '') || undefined,
        dateInterval: interval?.replace(/\s+/g, ' ').trim(),
        openingBalance: open ? parseMoneyNumber(open, true) : undefined,
        closingBalance: close ? parseMoneyNumber(close, true) : undefined,
        totalCredited: cred ? parseMoneyNumber(cred, true) : undefined,
        totalWithdrawn: withd ? parseMoneyNumber(withd, true) : undefined,
      };
    }
  }

  const curMatch = text.match(/CURRENCY CODE:\s*([A-Z]{3})/i);
  const accMatch = text.match(/ACCOUNT NUMBER:\s*(\d{5,})/i);
  const intervalMatch = text.match(/DATE INTERVAL:\s*(\d{2}[.-]\d{2}[.-]\d{4}\s*-\s*\d{2}[.-]\d{2}[.-]\d{4})/i);
  const openMatch = text.match(/OPENING BALANCE:\s*(-?[\d,]+\.\d{2})/i);
  const closeMatch = text.match(/CLOSING BALANCE:\s*(-?[\d,]+\.\d{2})/i);
  const credMatch = text.match(/TOTAL CREDITED TO ACCOUNT:\s*(-?[\d,]+\.\d{2})/i);
  const withMatch = text.match(/TOTAL WITHDRAWN FROM ACCOUNT:\s*(-?[\d,]+\.\d{2})/i);

  return {
    currency: normalizeCurrency(curMatch?.[1]),
    accountNumber: accMatch?.[1]?.trim(),
    dateInterval: intervalMatch?.[1]?.replace(/\s+/g, ' ').trim(),
    openingBalance: openMatch ? parseMoneyNumber(openMatch[1], true) : undefined,
    closingBalance: closeMatch ? parseMoneyNumber(closeMatch[1], true) : undefined,
    totalCredited: credMatch ? parseMoneyNumber(credMatch[1], true) : undefined,
    totalWithdrawn: withMatch ? parseMoneyNumber(withMatch[1], true) : undefined,
  };
}

/**
 * Coordinate-based DemirBank PDF statement table extractor (handles wrapped multi-line cells across all pages).
 */
function parseDemirStatementByCoordinates(pages: PdfPositionedItem[][], currency: string): StatementTransaction[] {
  // Detect column boundaries from header line on page 1
  let dateMaxX = 115;
  let tranDateMaxX = 170;
  let tranTypeMaxX = 228;
  let payerMaxX = 310;
  let explMaxX = 435;
  let amountMaxX = 515;

  const p0 = pages[0] || [];
  const headerItem = (kw: RegExp) => p0.find((it) => kw.test(it.str.trim()));
  const hDate = headerItem(/^DATE$/i);
  const hType = headerItem(/^TYPE$/i);
  const hPayer = headerItem(/^PAYER/i);
  const hExpl = headerItem(/^EXPLANATION$/i);
  const hAmt = headerItem(/^AMOUNT$/i);
  const hBal = headerItem(/^BALANCE$/i);

  // Estimate page width from max X
  let pageWidth = 595;
  for (const it of p0) {
    if (it.x > pageWidth) pageWidth = it.x + 40;
  }

  if (hDate && hPayer && hExpl && hBal) {
    // Header text is centered above each column, while cell values are left-aligned slightly earlier
    dateMaxX = hDate.x + 36;
    tranDateMaxX = hType ? hType.x - 24 : hPayer.x - 82;
    tranTypeMaxX = hPayer.x - 28;
    payerMaxX = hExpl.x - 12;
    explMaxX = hAmt ? hAmt.x - 8 : hBal.x - 95;
    amountMaxX = hBal.x - 6;
  } else {
    // Fallback proportional bands for A4 DemirBank statement
    dateMaxX = pageWidth * 0.16;
    tranDateMaxX = pageWidth * 0.25;
    tranTypeMaxX = pageWidth * 0.34;
    payerMaxX = pageWidth * 0.47;
    explMaxX = pageWidth * 0.64;
    amountMaxX = pageWidth * 0.78;
  }

  const out: StatementTransaction[] = [];

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const items = pages[pIdx].filter((it) => it.str.trim().length > 0);
    if (items.length === 0) continue;

    // Identify row starts: left-column integer row numbers (any length) aligned near a DD-MM-YYYY or DD.MM.YYYY date
    const rowStarts: { num: number; x: number; y: number }[] = [];
    for (const it of items) {
      const s = it.str.trim();
      if (!/^\d+$/.test(s) || it.x > pageWidth * 0.12) continue;
      const num = parseInt(s, 10);
      if (num < 1) continue;
      const hasDate = items.some(
        (other) => Math.abs(other.y - it.y) <= 8 && other.x > it.x && other.x <= dateMaxX + 20 && /\d{2}[.-]\d{2}[.-]\d{4}/.test(other.str)
      );
      if (hasDate) {
        rowStarts.push({ num, x: it.x, y: it.y });
      }
    }

    rowStarts.sort((a, b) => b.y - a.y);

    for (let r = 0; r < rowStarts.length; r++) {
      const topY = rowStarts[r].y + 8;
      const botY = r + 1 < rowStarts.length ? rowStarts[r + 1].y + 8 : -100;
      const rowItems = items
        .filter((it) => it.y <= topY && it.y > botY)
        .filter((it) => !/ЗАО\s*"ДЕМИР|ДЕМИР КЫРГЫЗ|ИНТЕРНЭШНЛ БАНК/i.test(it.str))
        .sort((a, b) => b.y - a.y || a.x - b.x);

      const dateCol = rowItems.filter((it) => it.x > rowStarts[r].x + 6 && it.x <= dateMaxX).map((i) => i.str).join(' ');
      const tranTypeCol = rowItems.filter((it) => it.x > tranDateMaxX && it.x <= tranTypeMaxX).map((i) => i.str).join(' ');
      const payerCol = rowItems.filter((it) => it.x > tranTypeMaxX && it.x <= payerMaxX).map((i) => i.str).join(' ');
      const explCol = rowItems.filter((it) => it.x > payerMaxX && it.x <= explMaxX).map((i) => i.str).join(' ');
      const amtCol = rowItems.filter((it) => it.x > explMaxX && it.x <= amountMaxX).map((i) => i.str).join(' ');

      const amtMatch = amtCol.match(/[+-]?(?:\d{1,3}(?:[\s\u00A0,]\d{3})+|\d+)[.,]\d{2}/);
      if (!amtMatch) continue;
      const signedAmt = parseMoneyNumber(amtMatch[0], true);
      if (signedAmt === 0) continue;

      const dateMatch = dateCol.match(/(\d{2}[.-]\d{2}[.-]\d{4})(?:\s+(\d{2}:\d{2}))?/);
      if (!dateMatch) continue;

      out.push(
        buildDemirStatementRow(
          rowStarts[r].num,
          dateMatch[1],
          dateMatch[2],
          tranTypeCol,
          payerCol,
          explCol,
          signedAmt,
          currency
        )
      );
    }
  }

  return out;
}

/**
 * Flat-text DemirBank statement fallback parser (used for OCR / pasted text / tests).
 */
function parseDemirStatementByText(text: string, currency: string): StatementTransaction[] {
  const cleaned = text.replace(/\r/g, '\n');
  const rowHeaderRe = /(?:^|\n)\s*(\d+)\s+(\d{2}[.-]\d{2}[.-]\d{4})\s*\n?\s*(\d{2}:\d{2})?\s*\n?\s*(\d{2}[.-]\d{2}[.-]\d{4})\s+/g;

  const matches: { index: number; end: number; num: number; date: string; time?: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = rowHeaderRe.exec(cleaned)) !== null) {
    matches.push({
      index: m.index,
      end: rowHeaderRe.lastIndex,
      num: parseInt(m[1], 10),
      date: m[2],
      time: m[3],
    });
  }

  const results: StatementTransaction[] = [];
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].end;
    const end = i + 1 < matches.length ? matches[i + 1].index : cleaned.length;
    const chunk = cleaned.slice(start, end).trim();

    // Find signed amount + balance pair at the end of the row (e.g. "-939.51 1,083.36", "-939.50 -299.50", or "-1 250,50 5 537,87")
    const numMatches = Array.from(
      chunk.matchAll(/([+-]?(?:\d{1,3}(?:[\s\u00A0,]\d{3})+|\d+)[.,]\d{2})\s+([+-]?(?:\d{1,3}(?:[\s\u00A0,]\d{3})+|\d+)[.,]\d{2})(?:\s|$)/g)
    );
    if (numMatches.length === 0) continue;
    const lastPair = numMatches[numMatches.length - 1];
    const signedAmt = parseMoneyNumber(lastPair[1], true);
    if (signedAmt === 0) continue;

    const body = chunk.slice(0, lastPair.index).trim();
    // Separate tran type (known prefixes) from payer & explanation
    const typeMatch = body.match(/^(Qr Pay|POS Selling|Interbank\s+Transfer|Transfer\s+between\s+Accounts|ATM Debit\s+Clearing\s+Transaction|Salary\s+Payment|Smart\s+payments)/i);
    const tranType = typeMatch ? typeMatch[1].replace(/\s+/g, ' ').trim() : '';
    const afterType = typeMatch ? body.slice(typeMatch[0].length).trim() : body;

    // Split payer vs explanation on common Russian/English explanation markers
    const splitMatch = afterType.match(/(Денежный\s+перевод|QR Оплата|Получение\s+перевода|MANAS\s+CANTEEN|iMusician|GOOGLE\s*\*Spotify|Transfer by\s+phone|Payment for\s+MBANK|Акча\s+которуулар|\d+December\s+salary|\d{5}:)/i);
    const payer = splitMatch && splitMatch.index !== undefined ? afterType.slice(0, splitMatch.index).trim() : '';
    const explanation = splitMatch && splitMatch.index !== undefined ? afterType.slice(splitMatch.index).trim() : afterType;

    results.push(
      buildDemirStatementRow(matches[i].num, matches[i].date, matches[i].time, tranType, payer, explanation, signedAmt, currency)
    );
  }

  return results;
}

/**
 * Generic multi-transaction bank statement fallback parser for MBank, Optima, Bakai, and other banks.
 * Looks for lines with DD.MM.YYYY / DD-MM-YYYY dates and signed or currency-tagged amounts.
 */
function parseGenericStatementByText(text: string): ParsedStatement | null {
  const lower = text.toLowerCase();
  const hasStatementKw =
    lower.includes('выписка') ||
    lower.includes('statement') ||
    lower.includes('история операций') ||
    lower.includes('transaction history');
  if (!hasStatementKw) return null;

  let bankName = 'Bank';
  if (lower.includes('mbank') || lower.includes('мбанк')) bankName = 'MBank';
  else if (lower.includes('demir') || lower.includes('демир')) bankName = 'DemirBank';
  else if (lower.includes('optima') || lower.includes('оптима')) bankName = 'Optima Bank';
  else if (lower.includes('bakai') || lower.includes('бакай')) bankName = 'Bakai Bank';
  else if (lower.includes('kicb')) bankName = 'KICB';
  else if (lower.includes('o!bank') || lower.includes('о!деньги') || lower.includes('o!деньги')) bankName = 'O!Bank';
  else if (lower.includes('компаньон') || lower.includes('kompanion')) bankName = 'Kompanion';

  const curMatch = text.match(/(?:CURRENCY(?:\s+CODE)?|ВАЛЮТА)\s*[:\-]?\s*(KGS|USD|EUR|RUB|KZT|СОМ|SOM)/i);
  const defaultCurrency = normalizeCurrency(curMatch?.[1]);

  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const skipLineRe = /(?:opening balance|closing balance|total credited|total withdrawn|остаток на начало|остаток на конец|входящий остаток|исходящий остаток|итого по|всего за период|период|date interval|выписка за|выписка по|счет №|account number)/i;
  const lineDateRe = /\b(\d{2}[.-]\d{2}[.-]\d{4})\b(?:\s+(\d{2}:\d{2}))?/;
  const lineAmtRe = /([+-−]?\s*(?:\d{1,3}(?:[\s\u00A0,]\d{3})+|\d+)[.,]\d{2})\s*(KGS|USD|EUR|RUB|KZT|сом|SOM|\$|€|₽|₸)?/gi;

  const txs: StatementTransaction[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (skipLineRe.test(line)) continue;
    const dm = line.match(lineDateRe);
    if (!dm) continue;

    // Ignore period header lines containing a date range like "01.12.2026 - 22.12.2026"
    if (/\d{2}[.-]\d{2}[.-]\d{4}\s*[-–—]\s*\d{2}[.-]\d{2}[.-]\d{4}/.test(line)) continue;

    const amtMatches = Array.from(line.matchAll(lineAmtRe)).filter((m) => {
      const raw = m[1].replace(/\s+/g, '');
      // Avoid matching years/dates or phone numbers
      return !/^\d{4}$/.test(raw) && !/^\d{2}\.\d{2}$/.test(raw);
    });
    if (amtMatches.length === 0) continue;

    // Prefer a signed amount (+ / - / −) or one with an explicit currency symbol
    const preferred =
      amtMatches.find((m) => /^[+-−]/.test(m[1].trim())) ||
      amtMatches.find((m) => Boolean(m[2])) ||
      amtMatches[amtMatches.length - 1];

    const normalizedRaw = preferred[1].replace(/−/g, '-');
    let signedAmt = parseMoneyNumber(normalizedRaw, true);
    if (signedAmt === 0) continue;

    // Infer expense vs income when unsigned
    const hasExplicitSign = /^[+-−]/.test(preferred[1].trim());
    if (!hasExplicitSign) {
      const isCreditHint = /(?:пополнени|зачислени|входящ|зарплат|salary|credit|cashback|кэшбэк)/i.test(line);
      if (!isCreditHint) signedAmt = -Math.abs(signedAmt);
    }

    const currency = preferred[2] ? normalizeCurrency(preferred[2]) : defaultCurrency;
    const date = parseDateString(dm[1]);
    const time = dm[2] || undefined;

    // Strip date, time, and matched amount(s) to get a clean description
    let desc = line
      .replace(dm[0], ' ')
      .replace(preferred[0], ' ')
      .replace(/^\s*\d+\s+/, '')
      .replace(/\s+/g, ' ')
      .trim();
    desc = cleanLine(desc) || bankName;

    const absAmt = Math.round(Math.abs(signedAmt) * 100) / 100;
    const isIncome = signedAmt > 0;
    const receiptId = `stmt:${bankName.toLowerCase().replace(/\s+/g, '')}:${date}:${time || '00'}:${signedAmt.toFixed(2)}:${desc.slice(0, 16).toLowerCase().replace(/[^a-zа-я0-9]/gi, '')}`;

    txs.push({
      rowNumber: txs.length + 1,
      date,
      time,
      type: isIncome ? 'income' : 'expense',
      amount: absAmt,
      currency,
      description: desc.slice(0, 64),
      notes: line.slice(0, 180),
      receiptId,
    });
  }

  if (txs.length < 2) return null;

  const intervalMatch = text.match(/(\d{2}[.-]\d{2}[.-]\d{4}\s*[-–—]\s*\d{2}[.-]\d{2}[.-]\d{4})/);
  return {
    kind: 'statement',
    bankName,
    currency: defaultCurrency,
    dateInterval: intervalMatch?.[1]?.replace(/\s+/g, ' ').trim(),
    transactions: txs,
  };
}

/**
 * Parses either a multi-transaction bank statement (e.g. DemirBank PDF statement)
 * OR a single bank receipt (MBank, DemirBank, Optima, Bakai, generic).
 */
export function parseDocument(input: { text: string; pages?: PdfPositionedItem[][] }): ParsedDocumentResult {
  const text = (input.text || '').replace(/\r/g, '\n');
  const lower = text.toLowerCase();

  // Detect DemirBank Statement (multi-transaction)
  const isDemirStatement =
    (lower.includes('statement') || lower.includes('выписка')) &&
    (lower.includes('tran-on amount') ||
      lower.includes('opening balance') ||
      lower.includes('closing balance') ||
      lower.includes('total credited to account')) &&
    (lower.includes('demir') || lower.includes('демир') || lower.includes('tran-on'));

  if (isDemirStatement) {
    const meta = parseDemirStatementMetadata(text, input.pages?.[0]);
    let txs: StatementTransaction[] = [];

    if (input.pages && input.pages.length > 0) {
      txs = parseDemirStatementByCoordinates(input.pages, meta.currency);
    }
    if (txs.length === 0) {
      txs = parseDemirStatementByText(text, meta.currency);
    }

    if (txs.length > 0) {
      return {
        kind: 'statement',
        statement: {
          kind: 'statement',
          bankName: 'DemirBank',
          accountNumber: meta.accountNumber,
          currency: meta.currency,
          dateInterval: meta.dateInterval,
          openingBalance: meta.openingBalance,
          closingBalance: meta.closingBalance,
          totalCredited: meta.totalCredited,
          totalWithdrawn: meta.totalWithdrawn,
          transactions: txs,
        },
      };
    }
  }

  // Generic multi-transaction bank statement fallback (MBank, Optima, Bakai, etc.)
  const genericStmt = parseGenericStatementByText(text);
  if (genericStmt) {
    return { kind: 'statement', statement: genericStmt };
  }

  return { kind: 'receipt', receipt: parseReceiptText(text) };
}

/**
 * Parses single-transaction receipts from DemirBank, MBank, and generic Kyrgyz/CIS banks.
 */
export function parseReceiptText(rawText: string): ParsedReceipt {
  const text = rawText.replace(/\r/g, '\n');
  const lower = text.toLowerCase();

  // 1. DemirBank MUST be checked BEFORE MBank because DemirBank descriptions can mention "MBank - replenishment by phone number"
  const isDemir =
    lower.includes('demirbank') ||
    lower.includes('demir kyrgyz') ||
    lower.includes('демир кыргыз') ||
    lower.includes('nbkr № 035') ||
    lower.includes('610 610');

  if (isDemir) {
    let amount = 0;
    let currency = 'KGS';
    const amtMatch = text.match(/(?:^|\n)\s*(?:Amount|Сумма)\s*[:\-]?\s*([\d\s.,]+)\s*(KGS|USD|EUR|RUB|KZT|сом)?/i);
    if (amtMatch) {
      amount = parseMoneyNumber(amtMatch[1]);
      if (amtMatch[2]) currency = normalizeCurrency(amtMatch[2]);
    }

    let commission = 0;
    const comMatch = text.match(/(?:Commission|Комиссия)\s*[:\-]?\s*([\d\s.,]+)\s*(KGS|USD|EUR|RUB|KZT|сом)?/i);
    if (comMatch) {
      commission = parseMoneyNumber(comMatch[1]);
    }

    const dtMatch = text.match(
      /(?:Transaction date and time|Дата и время|Дата операции)\s*[:\-]?\s*(\d{2}\.\d{2}\.\d{2,4})(?:[,\s]+(\d{2}:\d{2}(?::\d{2})?))?/i
    );
    const anyDate = dtMatch || text.match(/(\d{2}[./-]\d{2}[./-]\d{2,4})(?:[,\s]+(\d{2}:\d{2}(?::\d{2})?))?/);
    const date = parseDateString(anyDate?.[1]);
    const time = anyDate?.[2];

    const rcptMatch = text.match(/(?:^|\n|\s)№\s*[:\-]?\s*(\d{5,})/);
    const receiptId = rcptMatch ? rcptMatch[1].trim() : undefined;

    const benMatch = text.match(
      /(?:^|\n)\s*(?:Beneficiary|Получатель)(?!\s+requisites|\s+реквизиты)\s*[:\-]?\s*\n?\s*([^\n]+)/i
    );
    const counterparty = benMatch ? cleanLine(benMatch[1]) : undefined;

    const descMatch = text.match(/(?:^|\n)\s*(?:Description|Назначение|Описание)\s*[:\-]?\s*\n?\s*([^\n]+)/i);
    const detail = descMatch ? cleanLine(descMatch[1]) : '';

    let description = 'DemirBank';
    if (counterparty && detail) {
      const shortDetail = detail.toLowerCase().includes('mbank')
        ? 'MBank перевод'
        : detail.length > 42
        ? detail.slice(0, 42).trim()
        : detail;
      description = `${counterparty} — ${shortDetail}`;
    } else if (counterparty) {
      description = `Перевод — ${counterparty}`;
    } else if (detail) {
      description = detail;
    }

    return {
      bankName: 'DemirBank',
      amount: amount + commission,
      commission,
      currency,
      date,
      time,
      type: 'expense',
      counterparty,
      description,
      receiptId,
      rawText: text,
      confidence: amount > 0 && receiptId ? 'high' : amount > 0 ? 'medium' : 'low',
    };
  }

  // 2. MBank
  const isMbank =
    lower.includes('mbank') ||
    lower.includes('мбанк') ||
    lower.includes('support phone 3333') ||
    /receipt\s*№\s*p\d{6,}/i.test(text);

  if (isMbank) {
    let amount = 0;
    let currency = 'KGS';

    const sumMatch = text.match(/(?:Сумма|Amount)\s*[:\-]?\s*([\d\s.,]+)\s*(KGS|USD|EUR|RUB|KZT|сом)?/i);
    if (sumMatch) {
      amount = parseMoneyNumber(sumMatch[1]);
      if (sumMatch[2]) currency = normalizeCurrency(sumMatch[2]);
    }
    if (!amount) {
      const totalMatch = text.match(/(?:Total|Итого)\s*[:\-]?\s*([\d\s.,]+)\s*(KGS|USD|EUR|RUB|KZT|сом)?/i);
      if (totalMatch) {
        amount = parseMoneyNumber(totalMatch[1]);
        if (totalMatch[2]) currency = normalizeCurrency(totalMatch[2]);
      }
    }

    const dtMatch = text.match(
      /(?:Date and time|Дата и время)\s*[:\-]?\s*(\d{2}\.\d{2}\.\d{2,4})(?:[,\s]+(\d{2}:\d{2}(?::\d{2})?))?/i
    );
    const anyDate = dtMatch || text.match(/(\d{2}[./-]\d{2}[./-]\d{4})(?:[,\s]+(\d{2}:\d{2}(?::\d{2})?))?/);
    const date = parseDateString(anyDate?.[1]);
    const time = anyDate?.[2];

    const rcptMatch = text.match(/(?:Receipt|Квитанция|Чек)\s*№\s*([A-Za-z0-9-]+)/i);
    const receiptId = rcptMatch ? rcptMatch[1].trim() : undefined;

    let counterparty: string | undefined;
    const qrMatch = text.match(/qr\.\s*\+?\d+\s*\/\s*([^\/\n]+)/i);
    if (qrMatch) {
      counterparty = cleanLine(qrMatch[1]);
    } else {
      const recMatch = text.match(/(?:Получатель|Recipient|Beneficiary)\s*[:\-]?\s*([^\n]+)/i);
      if (recMatch) counterparty = cleanLine(recMatch[1]);
    }

    const opMatch = text.match(/(?:Operation details|Детали операции)\s*[:\-]?\s*([^\n]+)/i);
    let opLabel = opMatch ? cleanLine(opMatch[1]) : '';
    if (opLabel.toLowerCase().startsWith('перевод')) {
      opLabel = 'Перевод';
    }

    const description = counterparty ? `${opLabel || 'Перевод'} — ${counterparty}` : opLabel || 'MBank';

    return {
      bankName: 'MBank',
      amount,
      commission: 0,
      currency,
      date,
      time,
      type: 'expense',
      counterparty,
      description,
      receiptId,
      rawText: text,
      confidence: amount > 0 && receiptId ? 'high' : amount > 0 ? 'medium' : 'low',
    };
  }

  // 3. Generic fallback
  let bankName = 'Bank';
  if (lower.includes('optima') || lower.includes('оптима')) bankName = 'Optima Bank';
  else if (lower.includes('bakai') || lower.includes('бакай')) bankName = 'Bakai Bank';
  else if (lower.includes('kicb')) bankName = 'KICB';
  else if (lower.includes('o!деньги') || lower.includes('о!деньги') || lower.includes('o! bank')) bankName = 'O!Bank';
  else if (lower.includes('megapay') || lower.includes('мегапей')) bankName = 'MegaPay';
  else if (lower.includes('компаньон') || lower.includes('kompanion')) bankName = 'Kompanion';

  const amtMatch =
    text.match(/(?:Total|Итого|Сумма|Amount|Оплачено|К оплате)\s*[:\-]?\s*([\d\s.,]+)\s*(KGS|USD|EUR|RUB|KZT|сом)?/i) ||
    text.match(/([\d\s.,]+)\s*(KGS|USD|EUR|RUB|KZT|сом)/i);
  const amount = amtMatch ? parseMoneyNumber(amtMatch[1]) : 0;
  const currency = normalizeCurrency(amtMatch?.[2]);

  const anyDate = text.match(/(\d{2}[./-]\d{2}[./-]\d{2,4})(?:[,\s]+(\d{2}:\d{2}(?::\d{2})?))?/);
  const date = parseDateString(anyDate?.[1]);
  const time = anyDate?.[2];

  const rcptMatch = text.match(/(?:Receipt|Квитанция|Чек)?\s*№\s*[:\-]?\s*([A-Za-z0-9-]{5,})/i);
  const receiptId = rcptMatch ? rcptMatch[1].trim() : undefined;

  const benMatch = text.match(/(?:Получатель|Beneficiary|Recipient)\s*[:\-]?\s*\n?\s*([^\n]+)/i);
  const counterparty = benMatch ? cleanLine(benMatch[1]) : undefined;

  return {
    bankName,
    amount,
    commission: 0,
    currency,
    date,
    time,
    type: 'expense',
    counterparty,
    description: counterparty ? `${bankName} — ${counterparty}` : bankName,
    receiptId,
    rawText: text,
    confidence: amount > 0 ? 'medium' : 'low',
  };
}

function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.includes(',') ? base64.split(',', 2)[1] : base64;
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function extractPdfDataFromBytes(data: Uint8Array): Promise<PdfExtractResult> {
  const loadDoc = async (disableWorker: boolean) => {
    const task = pdfjsLib.getDocument({
      data,
      disableFontFace: true,
      useSystemFonts: true,
      isEvalSupported: false,
      ...(disableWorker ? { disableWorker: true } : {}),
    } as Parameters<typeof pdfjsLib.getDocument>[0]);
    return await task.promise;
  };

  let pdf;
  try {
    pdf = await loadDoc(false);
  } catch {
    pdf = await loadDoc(true);
  }

  const pages: PdfPositionedItem[][] = [];
  const allLines: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const pageItems: PdfPositionedItem[] = [];
    const rows = new Map<number, { x: number; text: string }[]>();

    for (const rawItem of content.items) {
      if (!('str' in rawItem) || !rawItem.str.trim()) continue;
      const x = rawItem.transform[4];
      const y = rawItem.transform[5];
      pageItems.push({ x, y, str: rawItem.str });

      const yKey = Math.round(y / 4) * 4;
      const existing = rows.get(yKey) || [];
      existing.push({ x, text: rawItem.str });
      rows.set(yKey, existing);
    }

    pages.push(pageItems);
    const sortedYs = Array.from(rows.keys()).sort((a, b) => b - a);
    for (const yKey of sortedYs) {
      const items = rows.get(yKey)!.sort((a, b) => a.x - b.x);
      allLines.push(items.map((it) => it.text).join(' '));
    }
  }

  return { text: allLines.join('\n'), pages };
}

export async function extractPdfDataFromBase64(base64: string): Promise<PdfExtractResult> {
  return extractPdfDataFromBytes(base64ToUint8Array(base64));
}

export async function extractTextFromPdfBytes(data: Uint8Array): Promise<string> {
  return (await extractPdfDataFromBytes(data)).text;
}

export async function extractTextFromPdfBase64(base64: string): Promise<string> {
  return (await extractPdfDataFromBase64(base64)).text;
}

export async function extractTextFromImageSource(
  source: string | File | Blob,
  onProgress?: (pct: number) => void
): Promise<string> {
  const Tesseract = await import('tesseract.js');
  const res = await Tesseract.recognize(source, 'rus+eng', {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number' && onProgress) {
        onProgress(Math.round(m.progress * 100));
      }
    },
  });
  return res.data.text || '';
}

import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { todayIso } from '../i18n';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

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

/**
 * Normalizes numbers from KG/RU/EN bank receipts:
 * - "1,000.00" -> 1000
 * - "325,00"   -> 325
 * - "1 250.50" -> 1250.5
 * - "1 250,50" -> 1250.5
 * - "325"      -> 325
 */
export function parseMoneyNumber(raw: string | undefined | null): number {
  if (!raw) return 0;
  let cleaned = raw.replace(/[\s\u00A0\u202F]+/g, '').replace(/[^\d.,-]/g, '');
  if (!cleaned) return 0;

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  if (hasComma && hasDot) {
    // Whichever appears last is the decimal separator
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
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

/**
 * Parses DD.MM.YYYY, DD.MM.YY, or YYYY-MM-DD into YYYY-MM-DD.
 */
export function parseDateString(raw: string | undefined | null): string {
  if (!raw) return todayIso();
  const s = raw.trim();

  const iso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const dmy = s.match(/(\d{2})[./](\d{2})[./](\d{2,4})/);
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
    .replace(/\s+/g, ' ')
    .replace(/[\/|]+$/g, '')
    .replace(/^[\/|:\s-]+/g, '')
    .trim();
}

/**
 * Parses extracted text from MBank, DemirBank, and generic Kyrgyz/CIS bank receipts.
 */
export function parseReceiptText(rawText: string): ParsedReceipt {
  const text = rawText.replace(/\r/g, '\n');
  const lower = text.toLowerCase();

  // 1. DemirBank MUST be checked BEFORE MBank because DemirBank receipts can mention "MBank - replenishment by phone number" in Description.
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
    const anyDate = dtMatch || text.match(/(\d{2}\.\d{2}\.\d{2,4})(?:[,\s]+(\d{2}:\d{2}(?::\d{2})?))?/);
    const date = parseDateString(anyDate?.[1]);
    const time = anyDate?.[2];

    const rcptMatch = text.match(/(?:^|\n|\s)№\s*[:\-]?\s*(\d{5,})/);
    const receiptId = rcptMatch ? rcptMatch[1].trim() : undefined;

    const benMatch = text.match(/(?:^|\n)\s*(?:Beneficiary|Получатель)(?!\s+requisites|\s+реквизиты)\s*[:\-]?\s*\n?\s*([^\n]+)/i);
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

  // 2. MBank (mbank / мбанк / support phone 3333 / Receipt №P...)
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

    const dtMatch = text.match(/(?:Date and time|Дата и время)\s*[:\-]?\s*(\d{2}\.\d{2}\.\d{2,4})(?:[,\s]+(\d{2}:\d{2}(?::\d{2})?))?/i);
    const anyDate = dtMatch || text.match(/(\d{2}\.\d{2}\.\d{4})(?:[,\s]+(\d{2}:\d{2}(?::\d{2})?))?/);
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

    const description = counterparty
      ? `${opLabel || 'Перевод'} — ${counterparty}`
      : opLabel || 'MBank';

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

  // 3. Generic Kyrgyz / CIS bank fallback (Optima, Bakai, KICB, O!Деньги, MegaPay, Kompanion, etc.)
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

  const anyDate = text.match(/(\d{2}\.\d{2}\.\d{2,4})(?:[,\s]+(\d{2}:\d{2}(?::\d{2})?))?/);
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

/**
 * Extracts text from PDF bytes using pdfjs-dist, preserving visual row order
 * by sorting items by Y coordinate descending and X coordinate ascending.
 */
export async function extractTextFromPdfBytes(data: Uint8Array): Promise<string> {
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

  const lines: string[] = [];
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const rows = new Map<number, { x: number; text: string }[]>();

    for (const rawItem of content.items) {
      if (!('str' in rawItem) || !rawItem.str.trim()) continue;
      const y = Math.round(rawItem.transform[5] / 4) * 4;
      const x = rawItem.transform[4];
      const existing = rows.get(y) || [];
      existing.push({ x, text: rawItem.str });
      rows.set(y, existing);
    }

    const sortedYs = Array.from(rows.keys()).sort((a, b) => b - a);
    for (const y of sortedYs) {
      const items = rows.get(y)!.sort((a, b) => a.x - b.x);
      lines.push(items.map((it) => it.text).join(' '));
    }
  }

  return lines.join('\n');
}

export async function extractTextFromPdfBase64(base64: string): Promise<string> {
  return extractTextFromPdfBytes(base64ToUint8Array(base64));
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

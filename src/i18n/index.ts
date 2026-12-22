import { en, type Translations } from './en';
import { ru } from './ru';
import type { Category, Language } from '../types/budget';

export type { Translations };

export const CURRENCIES: Record<string, { symbol: string; nameEn: string; nameRu: string }> = {
  KGS: { symbol: 'сом', nameEn: 'Kyrgyzstani Som', nameRu: 'Кыргызский сом' },
  USD: { symbol: '$', nameEn: 'US Dollar', nameRu: 'Доллар США' },
  EUR: { symbol: '€', nameEn: 'Euro', nameRu: 'Евро' },
  RUB: { symbol: '₽', nameEn: 'Russian Ruble', nameRu: 'Российский рубль' },
  KZT: { symbol: '₸', nameEn: 'Kazakhstani Tenge', nameRu: 'Казахстанский тенге' },
  USDT: { symbol: '₮', nameEn: 'Tether USDT', nameRu: 'Tether USDT' },
  CNY: { symbol: '¥', nameEn: 'Chinese Yuan', nameRu: 'Китайский юань' },
  GBP: { symbol: '£', nameEn: 'British Pound', nameRu: 'Фунт стерлингов' },
  TRY: { symbol: '₺', nameEn: 'Turkish Lira', nameRu: 'Турецкая лира' },
};

export function getTranslations(lang: Language): Translations {
  return lang === 'ru' ? ru : en;
}

export function getCategoryName(cat: Category | undefined, lang: Language): string {
  if (!cat) return lang === 'ru' ? 'Без категории' : 'Uncategorized';
  return lang === 'ru' ? cat.nameRu || cat.nameEn : cat.nameEn || cat.nameRu;
}

export function formatMoney(
  amount: number,
  currency: string,
  lang: Language,
  options?: { compact?: boolean; showSign?: boolean }
): string {
  const locale = lang === 'ru' ? 'ru-RU' : 'en-US';
  const curInfo = CURRENCIES[currency];
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safeAmount);
  const sign = safeAmount < 0 ? '−' : options?.showSign && safeAmount > 0 ? '+' : '';

  let formatted: string;
  if (options?.compact && abs >= 10000) {
    formatted = new Intl.NumberFormat(locale, {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(abs);
  } else {
    formatted = new Intl.NumberFormat(locale, {
      minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(abs);
  }

  if (currency === 'KGS') {
    return `${sign}${formatted} ${lang === 'ru' ? 'сом' : 'KGS'}`;
  }

  const symbol = curInfo ? curInfo.symbol : currency;
  if (lang === 'ru' || currency === 'RUB' || currency === 'KZT') {
    return `${sign}${formatted} ${symbol}`;
  }
  return `${sign}${symbol}${formatted}`;
}

export function formatMonthLabel(ym: string, lang: Language): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const date = new Date(y, m - 1, 1);
  const str = new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-US', {
    month: 'long',
    year: 'numeric',
  }).format(date);
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function formatShortDate(isoDate: string, lang: Language): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-US', {
    day: 'numeric',
    month: 'short',
  }).format(date);
}

export function currentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function convertCurrency(
  amount: number,
  fromCurrency: string,
  baseCurrency: string,
  rates: Record<string, number>
): number {
  if (fromCurrency === baseCurrency) return amount;
  const rate = rates[fromCurrency];
  if (rate && rate > 0) return amount * rate;
  return amount;
}

import type {
  BudgetDocument,
  Category,
  Language,
  LocalSyncSettings,
} from '../types/budget';
import { currentMonthKey } from '../i18n';

export function uid(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function generateToken(length = 24): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const arr = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < length; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr, (b) => chars[b % chars.length]).join('');
}

export function createDefaultCategories(ts = Date.now()): Category[] {
  return [
    // Expense - Needs
    {
      id: 'cat_groceries',
      nameEn: 'Groceries',
      nameRu: 'Продукты',
      type: 'expense',
      bucket: 'need',
      color: '#10b981',
      icon: 'shopping-cart',
      keywords: [
        'grocery', 'supermarket', 'market', 'food',
        'глобус', 'globus', 'народный', 'фрунзе', 'азия', 'asia', 'куликовский',
        'бимар', 'bimar', 'осоо бимар',
        'продукты', 'супермаркет', 'магазин', 'еда', 'базар', 'ошский', 'алма',
      ],
      updatedAt: ts,
    },
    {
      id: 'cat_housing',
      nameEn: 'Housing & Utilities',
      nameRu: 'Жильё и ЖКХ',
      type: 'expense',
      bucket: 'need',
      color: '#3b82f6',
      icon: 'home',
      keywords: [
        'rent', 'mortgage', 'electricity', 'water', 'internet', 'utility',
        'аренда', 'ипотека', 'жкх', 'квартплата', 'интернет', 'свет', 'вода', 'коммуналка',
        'северэлектро', 'акнет', 'aknet', 'saima', 'саймa', 'бишкектеплосеть',
      ],
      updatedAt: ts,
    },
    {
      id: 'cat_transport',
      nameEn: 'Transport & Fuel',
      nameRu: 'Транспорт и топливо',
      type: 'expense',
      bucket: 'need',
      color: '#06b6d4',
      icon: 'car',
      keywords: [
        'uber', 'taxi', 'bus', 'fuel', 'gas', 'parking', 'yandex', 'namba',
        'яндекс такси', 'такси', 'намба', 'бензин', 'азс', 'автобус', 'маршрутка', 'транспорт', 'проезд',
        'газпром', 'red petroleum', 'партнер нефть', 'bishkek petroleum', 'тулпар',
      ],
      updatedAt: ts,
    },
    {
      id: 'cat_health',
      nameEn: 'Health & Pharmacy',
      nameRu: 'Здоровье и аптека',
      type: 'expense',
      bucket: 'need',
      color: '#ef4444',
      icon: 'heart-pulse',
      keywords: [
        'pharmacy', 'doctor', 'clinic', 'dentist', 'medicine',
        'аптека', 'неман', 'лекарь', 'врач', 'клиника', 'стоматолог', 'лекарства', 'анализы', 'здоровье',
      ],
      updatedAt: ts,
    },
    {
      id: 'cat_telecom',
      nameEn: 'Mobile & Telecom',
      nameRu: 'Связь и интернет',
      type: 'expense',
      bucket: 'need',
      color: '#6366f1',
      icon: 'smartphone',
      keywords: [
        'mobile', 'phone', 'sim', 'o!', 'megacom', 'beeline',
        'связь', 'телефон', 'мегаком', 'мега', 'билайн', 'ошка', 'нур телеком', 'баланс',
      ],
      updatedAt: ts,
    },

    // Expense - Wants
    {
      id: 'cat_transfers',
      nameEn: 'Transfers',
      nameRu: 'Переводы',
      type: 'expense',
      bucket: 'want',
      color: '#0ea5e9',
      icon: 'send',
      keywords: [
        'transfer', 'replenishment', 'перевод', 'пополнение по номеру', 'перевод по номеру',
        'mbank', 'мбанк', 'demir', 'демир', 'optima', 'оптима', 'bakai', 'бакай', 'kicb', 'o!деньги', 'megapay',
      ],
      updatedAt: ts,
    },
    {
      id: 'cat_transfer_fee',
      nameEn: 'Transfer Fees',
      nameRu: 'Комиссия за перевод',
      type: 'expense',
      bucket: 'need',
      color: '#f97316',
      icon: 'percent',
      keywords: [
        'commission', 'fee', 'transfer fee', 'service fee',
        'комиссия', 'комиссия за перевод', 'процент', 'проценты за перевод', 'проценты при переводе', 'плата за перевод',
      ],
      updatedAt: ts,
    },
    {
      id: 'cat_dining',
      nameEn: 'Dining & Coffee',
      nameRu: 'Кафе и рестораны',
      type: 'expense',
      bucket: 'want',
      color: '#f59e0b',
      icon: 'coffee',
      keywords: [
        'coffee', 'cafe', 'restaurant', 'pizza', 'sushi', 'burger', 'glovo', 'wolt',
        'canteen', 'manas canteen', 'столовая',
        'кофе', 'кафе', 'ресторан', 'пицца', 'суши', 'доставка', 'обед', 'шаурма',
        'сиера', 'sierra', 'нават', 'navat', 'фаиза', 'faiza', 'бублик', 'адриано', 'adriano', 'глово',
      ],
      updatedAt: ts,
    },
    {
      id: 'cat_shopping',
      nameEn: 'Shopping',
      nameRu: 'Покупки и одежда',
      type: 'expense',
      bucket: 'want',
      color: '#ec4899',
      icon: 'shopping-bag',
      keywords: [
        'amazon', 'ozon', 'wildberries', 'clothes', 'shoes', 'electronics',
        'озон', 'вайлдберриз', 'вб', 'одежда', 'обувь', 'техника', 'дордой', 'маркет', 'азия молл',
      ],
      updatedAt: ts,
    },
    {
      id: 'cat_entertainment',
      nameEn: 'Entertainment',
      nameRu: 'Развлечения и подписки',
      type: 'expense',
      bucket: 'want',
      color: '#a855f7',
      icon: 'film',
      keywords: [
        'netflix', 'spotify', 'google *spotify', 'imusician', 'youtube', 'cinema', 'steam', 'game', 'subscription',
        'кино', 'подписка', 'игры', 'музыка', 'концерт', 'кинотеатр',
      ],
      updatedAt: ts,
    },
    {
      id: 'cat_travel',
      nameEn: 'Travel & Leisure',
      nameRu: 'Путешествия и отдых',
      type: 'expense',
      bucket: 'want',
      color: '#14b8a6',
      icon: 'plane',
      keywords: ['flight', 'hotel', 'airbnb', 'ticket', 'trip', 'авиабилет', 'отель', 'отпуск', 'билеты', 'иссык-куль'],
      updatedAt: ts,
    },
    {
      id: 'cat_education',
      nameEn: 'Education & Books',
      nameRu: 'Обучение и книги',
      type: 'expense',
      bucket: 'want',
      color: '#8b5cf6',
      icon: 'book-open',
      keywords: ['course', 'book', 'udemy', 'tuition', 'курс', 'книги', 'обучение', 'учёба', 'семинар'],
      updatedAt: ts,
    },

    // Expense - Savings
    {
      id: 'cat_savings_exp',
      nameEn: 'Savings & Investments',
      nameRu: 'Сбережения и инвестиции',
      type: 'expense',
      bucket: 'savings',
      color: '#22c55e',
      icon: 'trending-up',
      keywords: ['invest', 'etf', 'stocks', 'deposit', 'savings', 'вклад', 'депозит', 'инвестиции', 'накопления', 'копилка'],
      updatedAt: ts,
    },

    // Income
    {
      id: 'cat_salary',
      nameEn: 'Salary',
      nameRu: 'Зарплата',
      type: 'income',
      bucket: 'savings',
      color: '#10b981',
      icon: 'briefcase',
      keywords: ['salary', 'salary payment', 'university', 'payroll', 'paycheck', 'аванс', 'зарплата', 'зп', 'оклад'],
      updatedAt: ts,
    },
    {
      id: 'cat_freelance',
      nameEn: 'Freelance & Side Income',
      nameRu: 'Фриланс и подработка',
      type: 'income',
      bucket: 'savings',
      color: '#0ea5e9',
      icon: 'laptop',
      keywords: ['freelance', 'client', 'project', 'invoice', 'фриланс', 'заказ', 'проект', 'подработка'],
      updatedAt: ts,
    },
    {
      id: 'cat_cashback',
      nameEn: 'Cashback & Bonus',
      nameRu: 'Кэшбэк и проценты',
      type: 'income',
      bucket: 'savings',
      color: '#eab308',
      icon: 'percent',
      keywords: ['cashback', 'dividend', 'interest', 'bonus', 'кэшбэк', 'дивиденды', 'проценты', 'бонус', 'премия'],
      updatedAt: ts,
    },
  ];
}

export function createEmptyDocument(lang: Language = 'ru', baseCurrency = 'KGS'): BudgetDocument {
  const ts = Date.now();
  return {
    schemaVersion: 2,
    lastModifiedAt: ts,
    lastModifiedBy: 'local',
    preferences: {
      language: lang,
      theme: 'obsidian',
      accentColor: 'emerald',
      baseCurrency,
      exchangeRates: {
        KGS: 1,
        USD: 87,
        EUR: 94,
        RUB: 0.92,
        KZT: 0.17,
        USDT: 87,
        CNY: 12,
        GBP: 110,
        TRY: 2.5,
      },
      monthlyIncomeTarget: 0,
      enableQrVault: false,
      enableBusTracker: false,
      hideBalances: false,
      enableReminders: true,
      merchantRules: {},
      ruleTargets: { need: 50, want: 30, savings: 20 },
      updatedAt: ts,
    },
    accounts: [],
    categories: createDefaultCategories(ts),
    transactions: [],
    budgets: [],
    recurring: [],
    goals: [],
    debts: [],
    savedQrs: [],
    quickTemplates: [],
  };
}

export function createDefaultSyncSettings(): LocalSyncSettings {
  return {
    deviceId: uid('dev'),
    deviceName:
      typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)
        ? 'Android Phone'
        : 'Linux Desktop',
    git: {
      enabled: false,
      repoUrl: '',
      branch: 'main',
      username: '',
      token: '',
      authorName: 'akchadas',
      authorEmail: 'akchadas@local',
      encryptionPassphrase: '',
      autoSyncOnChange: true,
      filePath: 'akchadas-ledger.json',
    },
    wifi: {
      peerUrl: '',
      peerToken: '',
      serverPort: 38421,
      serverToken: generateToken(20),
    },
    logs: [],
  };
}

export { currentMonthKey };

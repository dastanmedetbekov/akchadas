import type {
  BudgetDocument,
  Category,
  Language,
  RecurringRule,
  Transaction,
} from '../types/budget';
import { convertCurrency, currentMonthKey, getCategoryName, shiftMonth } from '../i18n';

export function activeItems<T extends { deleted?: boolean }>(items: T[]): T[] {
  return items.filter((i) => !i.deleted);
}

export function computeAccountBalances(doc: BudgetDocument): Record<string, number> {
  const balances: Record<string, number> = {};
  for (const acc of activeItems(doc.accounts)) {
    balances[acc.id] = acc.initialBalance;
  }
  for (const tx of activeItems(doc.transactions)) {
    if (!tx.accountId) continue;
    if (tx.type === 'income') {
      if (balances[tx.accountId] !== undefined) balances[tx.accountId] += tx.amount;
    } else if (tx.type === 'expense') {
      if (balances[tx.accountId] !== undefined) balances[tx.accountId] -= tx.amount;
    } else if (tx.type === 'transfer') {
      if (balances[tx.accountId] !== undefined) balances[tx.accountId] -= tx.amount;
      if (tx.toAccountId && balances[tx.toAccountId] !== undefined) {
        balances[tx.toAccountId] += tx.toAmount ?? tx.amount;
      }
    }
  }
  return balances;
}

export function computeNetWorth(doc: BudgetDocument): {
  netWorth: number;
  assets: number;
  liabilities: number;
  liquidSavings: number;
  accountCount: number;
} {
  const balances = computeAccountBalances(doc);
  const { baseCurrency, exchangeRates } = doc.preferences;
  let assets = 0;
  let liabilities = 0;
  let liquidSavings = 0;
  const activeAccounts = activeItems(doc.accounts).filter((a) => !a.archived);

  for (const acc of activeAccounts) {
    if (!acc.includeInNetWorth) continue;
    const raw = balances[acc.id] ?? 0;
    const inBase = convertCurrency(raw, acc.currency, baseCurrency, exchangeRates);
    if (inBase >= 0) {
      assets += inBase;
    } else {
      liabilities += Math.abs(inBase);
    }
    if (acc.type === 'savings' || acc.type === 'debit' || acc.type === 'cash') {
      liquidSavings += Math.max(0, inBase);
    }
  }

  return {
    netWorth: assets - liabilities,
    assets,
    liabilities,
    liquidSavings,
    accountCount: activeAccounts.length,
  };
}

export function txAmountInBase(tx: Transaction, doc: BudgetDocument): number {
  return convertCurrency(tx.amount, tx.currency, doc.preferences.baseCurrency, doc.preferences.exchangeRates);
}

export function getMonthTransactions(doc: BudgetDocument, month: string): Transaction[] {
  return activeItems(doc.transactions).filter((tx) => tx.date.startsWith(month));
}

export function computeMonthTotals(doc: BudgetDocument, month: string) {
  const txs = getMonthTransactions(doc, month);
  let income = 0;
  let expense = 0;
  const byCategory: Record<string, number> = {};

  for (const tx of txs) {
    const val = txAmountInBase(tx, doc);
    if (tx.type === 'income') {
      income += val;
    } else if (tx.type === 'expense') {
      expense += val;
      const cid = tx.categoryId || 'uncategorized';
      byCategory[cid] = (byCategory[cid] || 0) + val;
    }
  }
  const net = income - expense;
  const savingsRate = income > 0 ? Math.max(-100, Math.min(100, ((income - expense) / income) * 100)) : 0;
  return { income, expense, net, savingsRate, byCategory, count: txs.length };
}

export function getDaysInMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export function computeUnpaidBillsThisMonth(doc: BudgetDocument, month: string): {
  total: number;
  bills: RecurringRule[];
} {
  const today = new Date().toISOString().slice(0, 10);
  const bills = activeItems(doc.recurring).filter(
    (r) => r.active && r.type === 'expense' && r.nextDueDate.startsWith(month) && r.nextDueDate >= today
  );
  const total = bills.reduce(
    (sum, r) => sum + convertCurrency(r.amount, r.currency, doc.preferences.baseCurrency, doc.preferences.exchangeRates),
    0
  );
  return { total, bills };
}

export interface SmartForecast {
  month: string;
  daysElapsed: number;
  daysTotal: number;
  daysRemaining: number;
  dailyBurnRate: number;
  unpaidBillsTotal: number;
  projectedMonthSpend: number;
  projectedMonthNet: number;
  safeToSpendToday: number;
  totalBudgetLimit: number;
  budgetPaceSeries: { day: number; actual: number | null; ideal: number }[];
}

export function computeSmartForecast(doc: BudgetDocument, month: string): SmartForecast {
  const daysTotal = getDaysInMonth(month);
  const isCurrent = month === currentMonthKey();
  const nowDay = new Date().getDate();
  const daysElapsed = isCurrent ? Math.max(1, Math.min(nowDay, daysTotal)) : daysTotal;
  const daysRemaining = isCurrent ? Math.max(1, daysTotal - nowDay + 1) : 1;

  const totals = computeMonthTotals(doc, month);
  const monthBudgets = activeItems(doc.budgets).filter((b) => b.month === month);
  const totalBudgetLimit =
    monthBudgets.reduce((s, b) => s + b.amount, 0) ||
    (doc.preferences.monthlyIncomeTarget > 0
      ? doc.preferences.monthlyIncomeTarget * ((doc.preferences.ruleTargets.need + doc.preferences.ruleTargets.want) / 100)
      : totals.income);

  const unpaid = computeUnpaidBillsThisMonth(doc, month);
  const dailyBurnRate = totals.expense / daysElapsed;

  const projectedMonthSpend = isCurrent
    ? totals.expense + dailyBurnRate * Math.max(0, daysTotal - daysElapsed) + unpaid.total * 0.5
    : totals.expense;

  const expectedIncome = Math.max(totals.income, doc.preferences.monthlyIncomeTarget || 0);
  const projectedMonthNet = expectedIncome - projectedMonthSpend;

  const remainingBudget = totalBudgetLimit - totals.expense - unpaid.total;
  const safeToSpendToday = totalBudgetLimit > 0 ? Math.max(0, remainingBudget / daysRemaining) : 0;

  const txs = getMonthTransactions(doc, month).filter((t) => t.type === 'expense');
  const perDay: Record<number, number> = {};
  for (const tx of txs) {
    const d = Number(tx.date.slice(8, 10));
    perDay[d] = (perDay[d] || 0) + txAmountInBase(tx, doc);
  }
  const budgetPaceSeries: { day: number; actual: number | null; ideal: number }[] = [];
  let running = 0;
  for (let d = 1; d <= daysTotal; d++) {
    if (d <= daysElapsed) {
      running += perDay[d] || 0;
      budgetPaceSeries.push({
        day: d,
        actual: Math.round(running),
        ideal: Math.round((totalBudgetLimit / daysTotal) * d),
      });
    } else {
      budgetPaceSeries.push({
        day: d,
        actual: null,
        ideal: Math.round((totalBudgetLimit / daysTotal) * d),
      });
    }
  }

  return {
    month,
    daysElapsed,
    daysTotal,
    daysRemaining,
    dailyBurnRate,
    unpaidBillsTotal: unpaid.total,
    projectedMonthSpend,
    projectedMonthNet,
    safeToSpendToday,
    totalBudgetLimit,
    budgetPaceSeries,
  };
}

export interface Rule503020Stats {
  incomeBase: number;
  needActual: number;
  wantActual: number;
  savingsActual: number;
  needPct: number;
  wantPct: number;
  savingsPct: number;
  targets: { need: number; want: number; savings: number };
}

export function compute503020(doc: BudgetDocument, month: string): Rule503020Stats {
  const totals = computeMonthTotals(doc, month);
  const catMap = new Map(activeItems(doc.categories).map((c) => [c.id, c]));
  let need = 0;
  let want = 0;
  let savings = 0;

  for (const [cid, amt] of Object.entries(totals.byCategory)) {
    const cat = catMap.get(cid);
    const bucket = cat?.bucket || 'want';
    if (bucket === 'need') need += amt;
    else if (bucket === 'want') want += amt;
    else savings += amt;
  }

  const incomeBase = totals.income > 0 ? totals.income : doc.preferences.monthlyIncomeTarget || totals.expense || 1;
  const residualSavings = Math.max(0, incomeBase - need - want);
  const totalSavings = Math.max(savings, residualSavings);

  return {
    incomeBase,
    needActual: need,
    wantActual: want,
    savingsActual: totalSavings,
    needPct: Math.round((need / incomeBase) * 100),
    wantPct: Math.round((want / incomeBase) * 100),
    savingsPct: Math.round((totalSavings / incomeBase) * 100),
    targets: doc.preferences.ruleTargets,
  };
}

export interface SpendingAnomaly {
  categoryId: string;
  categoryName: string;
  icon: string;
  color: string;
  currentAmount: number;
  avgAmount: number;
  percentDelta: number;
  severity: 'high' | 'medium';
}

export function detectSpendingAnomalies(doc: BudgetDocument, month: string, lang: Language): SpendingAnomaly[] {
  const cur = computeMonthTotals(doc, month).byCategory;
  const histMonths = [shiftMonth(month, -1), shiftMonth(month, -2), shiftMonth(month, -3)];
  const histTotals = histMonths.map((m) => computeMonthTotals(doc, m).byCategory);
  const catMap = new Map(activeItems(doc.categories).map((c) => [c.id, c]));

  const anomalies: SpendingAnomaly[] = [];
  for (const [cid, currentAmount] of Object.entries(cur)) {
    const samples = histTotals.map((h) => h[cid] || 0).filter((v) => v > 0);
    if (samples.length === 0) continue;
    const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
    if (avg <= 0) continue;
    const pct = Math.round(((currentAmount - avg) / avg) * 100);
    if (pct >= 25 && currentAmount > avg) {
      const cat = catMap.get(cid);
      anomalies.push({
        categoryId: cid,
        categoryName: getCategoryName(cat, lang),
        icon: cat?.icon || 'tag',
        color: cat?.color || '#f59e0b',
        currentAmount,
        avgAmount: avg,
        percentDelta: pct,
        severity: pct >= 50 ? 'high' : 'medium',
      });
    }
  }
  return anomalies.sort((a, b) => b.percentDelta - a.percentDelta);
}

export interface FinancialHealthReport {
  score: number;
  grade: 'excellent' | 'good' | 'fair' | 'poor';
  emergencyMonths: number;
  factors: {
    savings: number;
    budget: number;
    emergency: number;
    debt: number;
    goals: number;
  };
  insights: { id: string; tone: 'positive' | 'warning' | 'tip'; title: string; detail: string }[];
}

export function computeFinancialHealth(doc: BudgetDocument, month: string, lang: Language): FinancialHealthReport {
  const totals = computeMonthTotals(doc, month);
  const prevTotals = computeMonthTotals(doc, shiftMonth(month, -1));
  const netWorthInfo = computeNetWorth(doc);
  const forecast = computeSmartForecast(doc, month);
  const rule = compute503020(doc, month);
  const anomalies = detectSpendingAnomalies(doc, month, lang);

  const savingsScore = totals.income > 0 ? Math.round(Math.max(0, Math.min(25, (totals.savingsRate / 20) * 25))) : 0;

  const monthBudgets = activeItems(doc.budgets).filter((b) => b.month === month);
  let budgetScore = totals.expense > 0 || monthBudgets.length > 0 ? 18 : 0;
  if (monthBudgets.length > 0) {
    const within = monthBudgets.filter((b) => (totals.byCategory[b.categoryId] || 0) <= b.amount).length;
    budgetScore = Math.round((within / monthBudgets.length) * 25);
  }

  const avgMonthlySpend =
    prevTotals.expense > 0
      ? (totals.expense + prevTotals.expense) / 2
      : totals.expense || doc.preferences.monthlyIncomeTarget * 0.7;
  const emergencyMonths =
    avgMonthlySpend > 0 ? Number((netWorthInfo.liquidSavings / avgMonthlySpend).toFixed(1)) : 0;
  const emergencyScore =
    avgMonthlySpend > 0 ? Math.round(Math.max(0, Math.min(20, (emergencyMonths / 6) * 20))) : 0;

  const activeDebtsOwed = activeItems(doc.debts)
    .filter((d) => !d.settled && d.direction === 'owe')
    .reduce(
      (s, d) =>
        s +
        convertCurrency(
          d.totalAmount - d.paidAmount,
          d.currency,
          doc.preferences.baseCurrency,
          doc.preferences.exchangeRates
        ),
      0
    );
  const totalDebt = netWorthInfo.liabilities + activeDebtsOwed;
  const debtRatio = netWorthInfo.assets > 0 ? totalDebt / netWorthInfo.assets : totalDebt > 0 ? 1 : 0;
  const debtScore = Math.round(Math.max(0, Math.min(15, (1 - debtRatio) * 15)));

  const goals = activeItems(doc.goals);
  let goalScore = 0;
  if (goals.length > 0) {
    const avgProgress =
      goals.reduce((s, g) => s + Math.min(1, g.targetAmount > 0 ? g.currentAmount / g.targetAmount : 0), 0) /
      goals.length;
    goalScore = Math.round(5 + avgProgress * 10);
  }

  const score = Math.max(0, Math.min(100, savingsScore + budgetScore + emergencyScore + debtScore + goalScore));
  const grade = score >= 80 ? 'excellent' : score >= 62 ? 'good' : score >= 42 ? 'fair' : 'poor';

  const insights: FinancialHealthReport['insights'] = [];

  if (totals.income === 0 && totals.expense === 0) {
    insights.push({
      id: 'ins_start',
      tone: 'tip',
      title: lang === 'ru' ? 'Начните с первых записей' : 'Start adding entries',
      detail:
        lang === 'ru'
          ? 'Добавьте доходы и расходы или поделитесь чеками из MBank / DemirBank, чтобы система начала строить прогнозы.'
          : 'Add income and expenses or share bank receipts from MBank / DemirBank to unlock analytics and forecasts.',
    });
  } else {
    if (totals.savingsRate >= 20 && totals.income > 0) {
      insights.push({
        id: 'ins_save_good',
        tone: 'positive',
        title:
          lang === 'ru'
            ? `Норма сбережений: ${Math.round(totals.savingsRate)}%`
            : `Strong savings rate: ${Math.round(totals.savingsRate)}%`,
        detail:
          lang === 'ru'
            ? 'Вы опережаете ориентир в 20%. Направьте часть остатка в цели накоплений.'
            : 'You are beating the 20% benchmark. Consider moving surplus cash to your goals.',
      });
    } else if (totals.income > 0) {
      insights.push({
        id: 'ins_save_low',
        tone: 'warning',
        title:
          lang === 'ru'
            ? `Норма сбережений ниже 20% (${Math.round(totals.savingsRate)}%)`
            : `Savings rate below 20% (${Math.round(totals.savingsRate)}%)`,
        detail:
          lang === 'ru'
            ? 'Попробуйте откладывать 10–15% сразу в день получения дохода.'
            : 'Try moving 10–15% into savings right on payday.',
      });
    }

    if (anomalies.length > 0) {
      const top = anomalies[0];
      insights.push({
        id: 'ins_anom',
        tone: 'warning',
        title:
          lang === 'ru'
            ? `Рост в категории «${top.categoryName}» (+${top.percentDelta}%)`
            : `Spending spike in ${top.categoryName} (+${top.percentDelta}%)`,
        detail:
          lang === 'ru'
            ? 'Расходы заметно выше среднего за 3 месяца. Проверьте операции.'
            : 'This category is above your 3-month average. Review recent entries.',
      });
    }

    if (forecast.projectedMonthSpend > forecast.totalBudgetLimit && forecast.totalBudgetLimit > 0) {
      const overPct = Math.round(
        ((forecast.projectedMonthSpend - forecast.totalBudgetLimit) / forecast.totalBudgetLimit) * 100
      );
      insights.push({
        id: 'ins_pace',
        tone: 'warning',
        title:
          lang === 'ru'
            ? `Риск превышения бюджета на ~${overPct}%`
            : `Budget may exceed by ~${overPct}% at current pace`,
        detail:
          lang === 'ru'
            ? 'Ориентируйтесь на дневной лимит на главном экране.'
            : 'Follow the daily safe-to-spend figure on your Home screen.',
      });
    }

    if (rule.wantPct > rule.targets.want + 5 && totals.expense > 0) {
      insights.push({
        id: 'ins_wants',
        tone: 'tip',
        title:
          lang === 'ru'
            ? `Доля «Желаний»: ${rule.wantPct}% (цель ${rule.targets.want}%)`
            : `"Wants" share is ${rule.wantPct}% vs ${rule.targets.want}% target`,
        detail:
          lang === 'ru'
            ? 'Проверьте в симуляторе ниже, сколько даст сокращение необязательных трат на 15%.'
            : 'Check the simulator below to see the impact of trimming Wants by 15%.',
      });
    }
  }

  return {
    score,
    grade,
    emergencyMonths,
    factors: {
      savings: savingsScore,
      budget: budgetScore,
      emergency: emergencyScore,
      debt: debtScore,
      goals: goalScore,
    },
    insights,
  };
}

export function normalizeMerchantKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/\b\d{2}[./-]\d{2}[./-]\d{2,4}\b/g, '')
    .replace(/№\s*\d+/g, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
}

export function suggestCategory(
  description: string,
  type: 'expense' | 'income',
  categories: Category[],
  merchantRules?: Record<string, string>
): Category | undefined {
  const q = description.trim().toLowerCase();
  if (q.length < 2) return undefined;
  const candidates = activeItems(categories).filter((c) => c.type === type);

  // 1. Check user-learned merchant rules first
  if (merchantRules) {
    const key = normalizeMerchantKey(description);
    if (key && merchantRules[key]) {
      const exact = candidates.find((c) => c.id === merchantRules[key]);
      if (exact) return exact;
    }
    for (const [ruleKey, catId] of Object.entries(merchantRules)) {
      if (ruleKey.length >= 3 && key.includes(ruleKey)) {
        const matched = candidates.find((c) => c.id === catId);
        if (matched) return matched;
      }
    }
  }

  for (const cat of candidates) {
    if (cat.nameRu.toLowerCase().includes(q) || cat.nameEn.toLowerCase().includes(q)) {
      return cat;
    }
    for (const kw of cat.keywords || []) {
      if (kw && q.includes(kw.toLowerCase())) {
        return cat;
      }
    }
  }
  return undefined;
}

export function compute6MonthCashflow(doc: BudgetDocument, currentMonth: string, lang: Language) {
  const months: { month: string; label: string; income: number; expense: number; net: number }[] = [];
  for (let i = -5; i <= 0; i++) {
    const ym = shiftMonth(currentMonth, i);
    const t = computeMonthTotals(doc, ym);
    const [y, m] = ym.split('-').map(Number);
    const label = new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-US', { month: 'short' }).format(
      new Date(y, m - 1, 1)
    );
    months.push({
      month: ym,
      label: label.charAt(0).toUpperCase() + label.slice(1),
      income: Math.round(t.income),
      expense: Math.round(t.expense),
      net: Math.round(t.net),
    });
  }
  return months;
}

export function compute3MonthCategoryAverages(doc: BudgetDocument, month: string): Record<string, number> {
  const prevMonths = [shiftMonth(month, -1), shiftMonth(month, -2), shiftMonth(month, -3)];
  const totals = prevMonths.map((m) => computeMonthTotals(doc, m).byCategory);
  const sums: Record<string, { total: number; count: number }> = {};

  for (const map of totals) {
    for (const [cid, amt] of Object.entries(map)) {
      if (!sums[cid]) sums[cid] = { total: 0, count: 0 };
      sums[cid].total += amt;
      sums[cid].count += 1;
    }
  }
  const result: Record<string, number> = {};
  for (const [cid, v] of Object.entries(sums)) {
    result[cid] = Math.round(v.total / v.count / 100) * 100 || Math.round(v.total / v.count);
  }
  return result;
}

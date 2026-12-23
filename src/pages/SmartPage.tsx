import React, { useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  HeartPulse,
  Lightbulb,
  Sliders,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { IconBadge } from '../components/IconBadge';
import { useBudget } from '../store/useBudgetStore';
import {
  compute503020,
  computeFinancialHealth,
  computeMonthTotals,
  computeNetWorth,
  computeSmartForecast,
  detectSpendingAnomalies,
} from '../engine/smartAnalytics';
import { formatMoney } from '../i18n';

export const SmartPage: React.FC = () => {
  const { doc, selectedMonth, t, lang, isDarkTheme } = useBudget();
  const baseCur = doc.preferences.baseCurrency;
  const isDark = isDarkTheme;
  const tooltipStyle = isDark
    ? { backgroundColor: '#141923', borderColor: 'rgba(255,255,255,0.12)', borderRadius: '14px', color: '#F4F6FA', fontSize: '12px' }
    : { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', borderRadius: '14px', color: '#0F172A', fontSize: '12px', boxShadow: '0 8px 24px -8px rgba(15,23,42,0.18)' };

  const health = useMemo(() => computeFinancialHealth(doc, selectedMonth, lang), [doc, selectedMonth, lang]);
  const forecast = useMemo(() => computeSmartForecast(doc, selectedMonth), [doc, selectedMonth]);
  const anomalies = useMemo(() => detectSpendingAnomalies(doc, selectedMonth, lang), [doc, selectedMonth, lang]);
  const rule = useMemo(() => compute503020(doc, selectedMonth), [doc, selectedMonth]);
  const totals = useMemo(() => computeMonthTotals(doc, selectedMonth), [doc, selectedMonth]);
  const netWorth = useMemo(() => computeNetWorth(doc), [doc]);

  const [cutWantsPct, setCutWantsPct] = useState(15);
  const [extraMonthly, setExtraMonthly] = useState(0);
  const [horizonMonths, setHorizonMonths] = useState(24);
  const [annualYield, setAnnualYield] = useState(12);

  const whatIf = useMemo(() => {
    const baseMonthlySave = Math.max(0, totals.net);
    const wantsSaved = (rule.wantActual * cutWantsPct) / 100;
    const totalMonthlyNew = baseMonthlySave + wantsSaved + extraMonthly;
    const monthlyRate = annualYield / 100 / 12;

    const series: { month: number; baseline: number; optimized: number }[] = [];
    let balBase = netWorth.liquidSavings;
    let balOpt = netWorth.liquidSavings;

    for (let m = 0; m <= horizonMonths; m++) {
      series.push({
        month: m,
        baseline: Math.round(balBase),
        optimized: Math.round(balOpt),
      });
      balBase = balBase * (1 + monthlyRate) + baseMonthlySave;
      balOpt = balOpt * (1 + monthlyRate) + totalMonthlyNew;
    }

    const finalBase = series[series.length - 1]?.baseline || 0;
    const finalOpt = series[series.length - 1]?.optimized || 0;
    const target6m = Math.max(1, totals.expense * 6);
    const gap = Math.max(0, target6m - netWorth.liquidSavings);
    const monthsToEmerg = totals.expense === 0 ? null : gap === 0 ? 0 : totalMonthlyNew > 0 ? Math.ceil(gap / totalMonthlyNew) : null;

    return {
      series,
      finalOpt,
      extraGained: Math.max(0, finalOpt - finalBase),
      monthlyBoost: wantsSaved + extraMonthly,
      monthsToEmerg,
    };
  }, [totals.net, totals.expense, rule.wantActual, cutWantsPct, extraMonthly, horizonMonths, annualYield, netWorth.liquidSavings]);

  const gradeColor =
    health.grade === 'excellent'
      ? 'text-emerald-400'
      : health.grade === 'good'
      ? 'text-sky-400'
      : health.grade === 'fair'
      ? 'text-amber-400'
      : 'text-rose-400';

  const gradeLabel =
    health.grade === 'excellent'
      ? t.smart.excellent
      : health.grade === 'good'
      ? t.smart.good
      : health.grade === 'fair'
      ? t.smart.fair
      : t.smart.poor;

  return (
    <div className="space-y-5 min-w-0">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-brand-500" />
          {t.smart.title}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">{t.smart.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-w-0">
        <div className="lg:col-span-6 p-5 rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 text-white border border-slate-800 space-y-4 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <HeartPulse className="w-4 h-4 text-emerald-400" />
              {t.smart.healthScore}
            </div>
            <span className={`px-3 py-1 rounded-full bg-white/10 text-xs font-bold shrink-0 ${gradeColor}`}>{gradeLabel}</span>
          </div>

          <div className="flex items-end gap-3">
            <div className="text-5xl font-black tracking-tight">{health.score}</div>
            <div className="pb-1.5 text-sm text-slate-400">
              / 100 · <span className="text-emerald-300 font-semibold">{health.emergencyMonths}</span> {t.smart.monthsRunway}
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            {[
              { label: t.smart.factorSavings, val: health.factors.savings, max: 25, color: 'bg-emerald-400' },
              { label: t.smart.factorBudget, val: health.factors.budget, max: 25, color: 'bg-sky-400' },
              { label: t.smart.factorEmergency, val: health.factors.emergency, max: 20, color: 'bg-indigo-400' },
              { label: t.smart.factorDebt, val: health.factors.debt, max: 15, color: 'bg-teal-400' },
              { label: t.smart.factorGoals, val: health.factors.goals, max: 15, color: 'bg-purple-400' },
            ].map((f) => (
              <div key={f.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">{f.label}</span>
                  <span className="font-semibold text-white">
                    {f.val}/{f.max}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div className={`h-full rounded-full ${f.color}`} style={{ width: `${(f.val / f.max) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 space-y-4 min-w-0">
          <div className="p-5 rounded-2xl ak-card rounded-3xl space-y-3 min-w-0">
            <h3 className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-sky-500" />
              {t.smart.eomProjection}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 min-w-0">
                <div className="text-[11px] text-slate-500 truncate">{t.smart.projectedSpend}</div>
                <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                  {formatMoney(forecast.projectedMonthSpend, baseCur, lang)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 min-w-0">
                <div className="text-[11px] text-slate-500 truncate">{t.smart.projectedBalance}</div>
                <div
                  className={`text-base font-bold mt-0.5 truncate ${
                    forecast.projectedMonthNet >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                  }`}
                >
                  {formatMoney(forecast.projectedMonthNet, baseCur, lang, { showSign: true })}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 min-w-0">
                <div className="text-[11px] text-slate-500 truncate">{t.smart.burnRate}</div>
                <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                  {formatMoney(forecast.dailyBurnRate, baseCur, lang)}
                  {t.common.perDay}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 min-w-0">
                <div className="text-[11px] text-slate-500 truncate">{t.smart.unpaidBills}</div>
                <div className="text-base font-bold text-amber-500 mt-0.5 truncate">
                  {formatMoney(forecast.unpaidBillsTotal, baseCur, lang)}
                </div>
              </div>
            </div>
          </div>

          <div className="p-5 rounded-2xl ak-card rounded-3xl space-y-3 min-w-0">
            <h3 className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              {t.smart.anomaliesTitle}
            </h3>
            {anomalies.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 p-3 rounded-xl">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {t.smart.noAnomalies}
              </div>
            ) : (
              <div className="space-y-2">
                {anomalies.map((a) => (
                  <div
                    key={a.categoryId}
                    className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-2 min-w-0"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <IconBadge name={a.icon} className="w-4 h-4 shrink-0" style={{ color: a.color }} />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{a.categoryName}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {formatMoney(a.currentAmount, baseCur, lang)} / {formatMoney(a.avgAmount, baseCur, lang)}
                        </div>
                      </div>
                    </div>
                    <span className="px-2 py-1 rounded-lg bg-rose-500/20 text-rose-500 text-xs font-bold shrink-0">
                      +{a.percentDelta}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="p-5 rounded-2xl ak-card rounded-3xl space-y-3 min-w-0">
        <h3 className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
          <Lightbulb className="w-4 h-4 text-amber-400" />
          {t.smart.insightsTitle}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {health.insights.map((ins) => (
            <div
              key={ins.id}
              className={`p-4 rounded-xl border ${
                ins.tone === 'positive'
                  ? 'bg-emerald-500/8 border-emerald-500/25'
                  : ins.tone === 'warning'
                  ? 'bg-amber-500/8 border-amber-500/25'
                  : 'bg-sky-500/8 border-sky-500/25'
              }`}
            >
              <div className="text-sm font-semibold text-slate-900 dark:text-white">{ins.title}</div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">{ins.detail}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="p-5 rounded-2xl ak-card rounded-3xl space-y-4 min-w-0 overflow-hidden">
        <div>
          <h3 className="font-semibold text-base text-slate-900 dark:text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-brand-500" />
            {t.smart.whatIfTitle}
          </h3>
          <p className="text-xs text-slate-500">{t.smart.whatIfDesc}</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center min-w-0">
          <div className="lg:col-span-5 space-y-4">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600 dark:text-slate-300">{t.smart.cutWantsBy}</span>
                <span className="font-bold text-brand-500">{cutWantsPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={60}
                step={5}
                value={cutWantsPct}
                onChange={(e) => setCutWantsPct(Number(e.target.value))}
                className="w-full accent-[var(--ak-brand-500)]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600 dark:text-slate-300">{t.smart.extraMonthlySave}</span>
                <span className="font-bold text-brand-500">{formatMoney(extraMonthly, baseCur, lang)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={baseCur === 'KGS' || baseCur === 'RUB' ? 50000 : 1500}
                step={baseCur === 'KGS' || baseCur === 'RUB' ? 1000 : 50}
                value={extraMonthly}
                onChange={(e) => setExtraMonthly(Number(e.target.value))}
                className="w-full accent-[var(--ak-brand-500)]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600 dark:text-slate-300">{t.smart.horizonMonths}</span>
                <span className="font-bold text-sky-500">
                  {horizonMonths} {t.smart.months}
                </span>
              </div>
              <input
                type="range"
                min={6}
                max={60}
                step={6}
                value={horizonMonths}
                onChange={(e) => setHorizonMonths(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600 dark:text-slate-300">{t.smart.annualReturn}</span>
                <span className="font-bold text-purple-500">{annualYield}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={25}
                step={1}
                value={annualYield}
                onChange={(e) => setAnnualYield(Number(e.target.value))}
                className="w-full accent-purple-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 min-w-0">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{t.smart.projectedSavings}</div>
                <div className="text-base font-extrabold text-emerald-600 dark:text-emerald-400 truncate">
                  {formatMoney(whatIf.finalOpt, baseCur, lang, { compact: true })}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/25 min-w-0">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{t.smart.extraGained}</div>
                <div className="text-base font-extrabold text-sky-600 dark:text-sky-400 truncate">
                  +{formatMoney(whatIf.extraGained, baseCur, lang, { compact: true })}
                </div>
              </div>
            </div>
            <div className="text-xs text-slate-500">
              {t.smart.monthsToEmergency}:{' '}
              <strong className="text-slate-900 dark:text-white">
                {whatIf.monthsToEmerg === 0
                  ? t.smart.alreadyFunded
                  : whatIf.monthsToEmerg !== null
                  ? `${whatIf.monthsToEmerg} ${t.smart.months}`
                  : '—'}
              </strong>
            </div>
          </div>

          <div className="lg:col-span-7 h-60 w-full min-w-0 overflow-hidden">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={whatIf.series}>
                <defs>
                  <linearGradient id="optGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={52} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v: number) => formatMoney(v, baseCur, lang)}
                  labelFormatter={(m) => `${t.common.month} ${m}`}
                />
                <Area
                  type="monotone"
                  dataKey="baseline"
                  name={lang === 'ru' ? 'Текущий темп' : 'Current Pace'}
                  stroke="#64748b"
                  strokeDasharray="4 4"
                  fill="none"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="optimized"
                  name={lang === 'ru' ? 'С учётом плана' : 'Optimized Plan'}
                  stroke="#10b981"
                  fill="url(#optGrad)"
                  strokeWidth={2.5}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};

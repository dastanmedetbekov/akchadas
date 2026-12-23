import React, { useMemo, useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Bus, Hash, Link2, Ticket, TrendingUp } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useBudget } from '../store/useBudgetStore';
import { activeItems, txAmountInBase } from '../engine/smartAnalytics';
import { formatMoney, formatMonthLabel, formatShortDate, shiftMonth } from '../i18n';
import type { Transaction } from '../types/budget';

interface BusTrackerPageProps {
  onEditTx: (tx: Transaction) => void;
}

interface BusRide {
  tx: Transaction;
  busNumber: string; // e.g. "458", "1567", or "?"
  amountInBase: number;
}

function extractBusNumber(tx: Transaction): string | null {
  if (tx.type !== 'expense') return null;
  const desc = tx.description || '';
  const notes = tx.notes || '';
  const combined = `${desc} ${notes}`;

  const direct =
    desc.match(/(?:автобус|bus)\s*(?:№|#)?\s*(\d{2,5})/i) ||
    notes.match(/по\s+QR\s+коду\s+(\d{2,4})\s+получателя/i);
  if (direct) {
    if (desc.toLowerCase().includes('автобус') || desc.toLowerCase().includes('bus') || tx.amount <= 40) {
      return direct[1];
    }
  }

  if (
    tx.categoryId === 'cat_transport' &&
    /(автобус|bus|тулпар|tulpar)/i.test(combined)
  ) {
    const anyNum = desc.match(/№\s*(\d{2,5})/) || notes.match(/\b(\d{3,4})\b/);
    return anyNum ? anyNum[1] : '?';
  }

  return null;
}

export const BusTrackerPage: React.FC<BusTrackerPageProps> = ({ onEditTx }) => {
  const { doc, selectedMonth, t, lang, isDarkTheme, updatePreferences, showToast } = useBudget();
  const baseCur = doc.preferences.baseCurrency;
  const busRouteMap = doc.preferences.busRouteMap || {};
  const [scope, setScope] = useState<'month' | 'all'>('month');
  const [groupBy, setGroupBy] = useState<'route' | 'bus'>('route');
  const [bindingBus, setBindingBus] = useState<string | null>(null);
  const [bindFormKey, setBindFormKey] = useState(0);
  const routeInputRef = useRef<HTMLInputElement | null>(null);

  const openBindModal = (busNumber: string) => {
    setBindingBus(busNumber);
    setBindFormKey((k) => k + 1);
  };

  const saveRouteBinding = (busNumber: string, rawRoute: string) => {
    const clean = rawRoute.trim().replace(/^[№#\s]+/, '');
    const next = { ...(doc.preferences.busRouteMap || {}) };
    if (clean) {
      next[busNumber] = clean;
    } else {
      delete next[busNumber];
    }
    updatePreferences({ busRouteMap: next });
    setBindingBus(null);
    showToast(
      clean
        ? lang === 'ru'
          ? `Борт №${busNumber} → маршрут №${clean}`
          : `Bus #${busNumber} → Route #${clean}`
        : lang === 'ru'
        ? `Привязка для борта №${busNumber} удалена`
        : `Route link cleared for #${busNumber}`,
      'success'
    );
  };

  const allRides = useMemo<BusRide[]>(() => {
    const out: BusRide[] = [];
    for (const tx of activeItems(doc.transactions)) {
      const busNumber = extractBusNumber(tx);
      if (busNumber !== null) {
        out.push({ tx, busNumber, amountInBase: txAmountInBase(tx, doc) });
      }
    }
    return out.sort((a, b) => b.tx.date.localeCompare(a.tx.date) || b.tx.updatedAt - a.tx.updatedAt);
  }, [doc]);

  const scopedRides = useMemo(
    () => (scope === 'month' ? allRides.filter((r) => r.tx.date.startsWith(selectedMonth)) : allRides),
    [allRides, scope, selectedMonth]
  );

  const stats = useMemo(() => {
    const totalRides = scopedRides.length;
    const totalSpent = scopedRides.reduce((s, r) => s + r.amountInBase, 0);
    const avgRide = totalRides > 0 ? totalSpent / totalRides : 0;

    const busMap = new Map<string, { busNumber: string; route?: string; count: number; spent: number }>();
    const routeMap = new Map<
      string,
      { key: string; route?: string; buses: Set<string>; count: number; spent: number }
    >();

    for (const r of scopedRides) {
      const mappedRoute = r.busNumber !== '?' ? busRouteMap[r.busNumber] : undefined;
      const bEntry = busMap.get(r.busNumber) || {
        busNumber: r.busNumber,
        route: mappedRoute,
        count: 0,
        spent: 0,
      };
      bEntry.count += 1;
      bEntry.spent += r.amountInBase;
      busMap.set(r.busNumber, bEntry);

      const rKey = mappedRoute ? `route:${mappedRoute}` : `bus:${r.busNumber}`;
      const rEntry = routeMap.get(rKey) || {
        key: rKey,
        route: mappedRoute,
        buses: new Set<string>(),
        count: 0,
        spent: 0,
      };
      rEntry.buses.add(r.busNumber);
      rEntry.count += 1;
      rEntry.spent += r.amountInBase;
      routeMap.set(rKey, rEntry);
    }

    const busLeaderboard = Array.from(busMap.values()).sort((a, b) => b.count - a.count || b.spent - a.spent);
    const routeLeaderboard = Array.from(routeMap.values())
      .map((x) => ({
        key: x.key,
        route: x.route,
        buses: Array.from(x.buses).sort(),
        count: x.count,
        spent: x.spent,
      }))
      .sort((a, b) => b.count - a.count || b.spent - a.spent);

    const topBus = busLeaderboard[0] || null;
    const topRoute = routeLeaderboard[0] || null;
    const uniqueBuses = busLeaderboard.filter((b) => b.busNumber !== '?').length || busLeaderboard.length;

    return { totalRides, totalSpent, avgRide, busLeaderboard, routeLeaderboard, topBus, topRoute, uniqueBuses };
  }, [scopedRides, busRouteMap]);

  const trend6m = useMemo(() => {
    const months: string[] = [];
    for (let i = 5; i >= 0; i--) months.push(shiftMonth(selectedMonth, -i));
    return months.map((ym) => {
      const rides = allRides.filter((r) => r.tx.date.startsWith(ym));
      return {
        label: formatMonthLabel(ym, lang).split(' ')[0].slice(0, 3),
        rides: rides.length,
        spent: Math.round(rides.reduce((s, r) => s + r.amountInBase, 0)),
      };
    });
  }, [allRides, selectedMonth, lang]);

  const tooltipStyle = isDarkTheme
    ? { backgroundColor: '#141923', borderColor: 'rgba(255,255,255,0.12)', borderRadius: '14px', color: '#F4F6FA', fontSize: '12px' }
    : { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', borderRadius: '14px', color: '#0F172A', fontSize: '12px' };

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold flex items-center gap-2">
            <Bus className="w-5 h-5 text-brand-500" />
            {t.buses.title}
          </h2>
          <p className="text-xs opacity-65 mt-0.5">{t.buses.subtitle}</p>
        </div>

        <div className="inline-flex p-1 rounded-2xl ak-surface-alt border border-[var(--ak-border)] text-xs font-bold">
          <button
            onClick={() => setScope('month')}
            className={`px-3.5 py-1.5 rounded-xl cursor-pointer ${
              scope === 'month' ? 'bg-brand-500 text-on-brand' : 'opacity-70 hover:opacity-100'
            }`}
          >
            {t.common.month}
          </button>
          <button
            onClick={() => setScope('all')}
            className={`px-3.5 py-1.5 rounded-xl cursor-pointer ${
              scope === 'all' ? 'bg-brand-500 text-on-brand' : 'opacity-70 hover:opacity-100'
            }`}
          >
            {t.common.all}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 min-w-0">
        <div className="ak-card p-4 rounded-2xl min-w-0">
          <div className="flex items-center justify-between text-xs opacity-65">
            <span>{t.buses.totalRides}</span>
            <Ticket className="w-4 h-4 text-brand-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold num-tabular">{stats.totalRides}</div>
        </div>

        <div className="ak-card p-4 rounded-2xl min-w-0">
          <div className="flex items-center justify-between text-xs opacity-65">
            <span>{t.buses.totalSpent}</span>
            <TrendingUp className="w-4 h-4 text-rose-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-xl font-extrabold num-tabular truncate">
            {formatMoney(stats.totalSpent, baseCur, lang)}
          </div>
        </div>

        <div className="ak-card p-4 rounded-2xl min-w-0">
          <div className="flex items-center justify-between text-xs opacity-65">
            <span>{t.buses.uniqueBuses}</span>
            <Hash className="w-4 h-4 text-sky-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold num-tabular">{stats.uniqueBuses}</div>
        </div>

        <div className="ak-card p-4 rounded-2xl min-w-0">
          <div className="flex items-center justify-between text-xs opacity-65">
            <span>
              {groupBy === 'route'
                ? lang === 'ru'
                  ? 'Топ маршрут'
                  : 'Top route'
                : t.buses.topBus}
            </span>
            <Bus className="w-4 h-4 text-amber-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-xl font-extrabold num-tabular truncate">
            {groupBy === 'route'
              ? stats.topRoute
                ? stats.topRoute.route
                  ? `№${stats.topRoute.route} (${stats.topRoute.count})`
                  : `${stats.topRoute.buses[0] === '?' ? t.buses.unknownBus : `№${stats.topRoute.buses[0]}`} (${stats.topRoute.count})`
                : '—'
              : stats.topBus
              ? `${stats.topBus.busNumber === '?' ? t.buses.unknownBus : `№${stats.topBus.busNumber}`} (${stats.topBus.count})`
              : '—'}
          </div>
        </div>
      </div>

      {allRides.length === 0 ? (
        <div className="ak-card p-10 rounded-3xl border-dashed text-center space-y-2">
          <Bus className="w-10 h-10 mx-auto text-brand-500 opacity-70" />
          <div className="text-base font-bold">{t.buses.noRides}</div>
          <p className="text-xs opacity-65 max-w-md mx-auto">{t.buses.noRidesHint}</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-w-0">
            {/* 6-month chart */}
            <div className="lg:col-span-6 ak-card p-4 sm:p-5 rounded-3xl min-w-0 overflow-hidden">
              <h3 className="font-bold text-sm mb-3">{t.buses.monthlyTrend}</h3>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trend6m}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} width={32} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(val: number) => [`${val} ${t.buses.ridesUnit}`, t.buses.totalRides]}
                    />
                    <Bar dataKey="rides" fill="var(--ak-brand-500)" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Leaderboard */}
            <div className="lg:col-span-6 ak-card p-4 sm:p-5 rounded-3xl space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-sm">{t.buses.leaderboard}</h3>
                <div className="inline-flex p-0.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setGroupBy('route')}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      groupBy === 'route' ? 'bg-brand-500 text-on-brand' : 'opacity-70 hover:opacity-100'
                    }`}
                  >
                    {lang === 'ru' ? 'Маршруты' : 'Routes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupBy('bus')}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      groupBy === 'bus' ? 'bg-brand-500 text-on-brand' : 'opacity-70 hover:opacity-100'
                    }`}
                  >
                    {lang === 'ru' ? 'Борта' : 'Buses'}
                  </button>
                </div>
              </div>
              <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {groupBy === 'route' ? (
                  stats.routeLeaderboard.length === 0 ? (
                    <div className="text-xs opacity-60 py-6 text-center">{t.common.noData}</div>
                  ) : (
                    stats.routeLeaderboard.map((item) => {
                      const pct = stats.topRoute ? Math.round((item.count / stats.topRoute.count) * 100) : 0;
                      const singleBus = item.buses[0];
                      return (
                        <div key={item.key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs gap-2 num-tabular">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-bold truncate">
                                {item.route
                                  ? `${lang === 'ru' ? 'Маршрут' : 'Route'} №${item.route}`
                                  : singleBus === '?'
                                  ? t.buses.unknownBus
                                  : `${lang === 'ru' ? 'Борт' : 'Bus'} №${singleBus}`}
                              </span>
                              {item.route ? (
                                <span className="text-[10px] opacity-60 truncate">
                                  ({lang === 'ru' ? 'борт' : 'id'}: {item.buses.join(', ')})
                                </span>
                              ) : (
                                singleBus !== '?' && (
                                  <button
                                    type="button"
                                    onClick={() => openBindModal(singleBus)}
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-brand-500/12 text-brand-500 text-[10px] font-bold hover:bg-brand-500/20 cursor-pointer shrink-0"
                                  >
                                    <Link2 className="w-2.5 h-2.5" />
                                    {lang === 'ru' ? 'маршрут' : 'route'}
                                  </button>
                                )
                              )}
                            </div>
                            <span className="opacity-75 shrink-0">
                              <strong>{item.count}</strong> {t.buses.ridesUnit} · {formatMoney(item.spent, baseCur, lang)}
                            </span>
                          </div>
                          <div className="h-2 rounded-full ak-surface-alt overflow-hidden">
                            <div
                              className="h-full rounded-full bg-brand-500 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })
                  )
                ) : stats.busLeaderboard.length === 0 ? (
                  <div className="text-xs opacity-60 py-6 text-center">{t.common.noData}</div>
                ) : (
                  stats.busLeaderboard.map((item) => {
                    const pct = stats.topBus ? Math.round((item.count / stats.topBus.count) * 100) : 0;
                    return (
                      <div key={item.busNumber} className="space-y-1">
                        <div className="flex items-center justify-between text-xs gap-2 num-tabular">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-bold">
                              {item.busNumber === '?' ? t.buses.unknownBus : `№${item.busNumber}`}
                            </span>
                            {item.busNumber !== '?' && (
                              <button
                                type="button"
                                onClick={() => openBindModal(item.busNumber)}
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold cursor-pointer shrink-0 ${
                                  item.route
                                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                    : 'bg-brand-500/12 text-brand-500 hover:bg-brand-500/20'
                                }`}
                              >
                                <Link2 className="w-2.5 h-2.5" />
                                {item.route
                                  ? `${lang === 'ru' ? 'м-т' : 'rt'} №${item.route}`
                                  : lang === 'ru'
                                  ? 'привязать'
                                  : 'link'}
                              </button>
                            )}
                          </div>
                          <span className="opacity-75 shrink-0">
                            <strong>{item.count}</strong> {t.buses.ridesUnit} · {formatMoney(item.spent, baseCur, lang)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full ak-surface-alt overflow-hidden">
                          <div
                            className="h-full rounded-full bg-brand-500 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Ride History */}
          <div className="ak-card rounded-3xl overflow-hidden min-w-0">
            <div className="px-4 py-3 border-b border-[var(--ak-border)] font-bold text-sm">
              {t.buses.history} ({scopedRides.length})
            </div>
            <div className="divide-y divide-[var(--ak-border)] max-h-[420px] overflow-y-auto">
              {scopedRides.map(({ tx, busNumber }) => {
                const mappedRoute = busNumber !== '?' ? busRouteMap[busNumber] : undefined;
                return (
                  <div
                    key={tx.id}
                    onClick={() => onEditTx(tx)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--ak-surface-alt)] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="px-2.5 py-1.5 rounded-xl bg-brand-500/15 text-brand-500 font-extrabold text-xs num-tabular shrink-0 flex flex-col items-center leading-tight">
                        <span>{mappedRoute ? `№${mappedRoute}` : busNumber === '?' ? '🚌' : `№${busNumber}`}</span>
                        {mappedRoute && (
                          <span className="text-[9px] opacity-75 font-semibold">
                            {lang === 'ru' ? 'борт' : 'id'} {busNumber}
                          </span>
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{tx.description}</div>
                        <div className="text-[11px] opacity-60 flex items-center gap-1.5 flex-wrap">
                          <span>
                            {formatShortDate(tx.date, lang)}
                            {tx.bankName ? ` · ${tx.bankName}` : ''}
                          </span>
                          {busNumber !== '?' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openBindModal(busNumber);
                              }}
                              className="inline-flex items-center gap-0.5 text-brand-500 font-bold hover:underline cursor-pointer"
                            >
                              <Link2 className="w-3 h-3" />
                              {mappedRoute
                                ? lang === 'ru'
                                  ? 'изменить маршрут'
                                  : 'edit route'
                                : lang === 'ru'
                                ? 'привязать маршрут'
                                : 'link route'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="text-sm font-extrabold num-tabular shrink-0">
                      −{formatMoney(tx.amount, tx.currency, lang)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* Bind Board Number -> Route Modal */}
      <Modal
        open={Boolean(bindingBus)}
        onClose={() => setBindingBus(null)}
        title={
          bindingBus
            ? lang === 'ru'
              ? `Маршрут для борта №${bindingBus}`
              : `Route for bus #${bindingBus}`
            : ''
        }
        maxWidth="max-w-sm"
        compactHeader
      >
        {bindingBus && (
          <form
            key={`bind-route-${bindFormKey}`}
            onSubmit={(e) => {
              e.preventDefault();
              saveRouteBinding(bindingBus, routeInputRef.current?.value ?? '');
            }}
            className="space-y-3"
          >
            <p className="text-xs opacity-70">
              {lang === 'ru'
                ? `Укажите реальный номер маршрута для автобуса с бортовым номером №${bindingBus} (например, 38, 105, 195). Оставьте пустым, чтобы убрать привязку.`
                : `Enter the real route number for vehicle #${bindingBus} (e.g. 38, 105). Leave blank to clear.`}
            </p>
            <input
              ref={routeInputRef}
              type="text"
              autoFocus
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              defaultValue={busRouteMap[bindingBus] || ''}
              placeholder={lang === 'ru' ? 'Например: 38' : 'e.g. 38'}
              className="w-full px-3.5 py-2.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-base font-extrabold num-tabular focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
            <div className="flex justify-end gap-2 pt-1">
              {busRouteMap[bindingBus] && (
                <button
                  type="button"
                  onClick={() => saveRouteBinding(bindingBus, '')}
                  className="mr-auto px-3 py-2 rounded-xl bg-rose-500/12 text-rose-500 text-xs font-bold cursor-pointer"
                >
                  {lang === 'ru' ? 'Сбросить' : 'Clear'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setBindingBus(null)}
                className="px-3.5 py-2 text-xs font-semibold opacity-75 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-xs font-bold cursor-pointer"
              >
                {t.common.save}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};

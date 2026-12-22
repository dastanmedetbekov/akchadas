import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Brain,
  ChevronRight,
  Globe,
  Moon,
  Plus,
  QrCode,
  Sun,
  Target,
  Trash2,
} from 'lucide-react';
import { CATEGORY_ICON_KEYS, IconBadge } from '../components/IconBadge';
import { SelectPicker } from '../components/SelectPicker';
import { useBudget } from '../store/useBudgetStore';
import { activeItems } from '../engine/smartAnalytics';
import { CURRENCIES, getCategoryName } from '../i18n';
import { Modal } from '../components/Modal';
import { SyncPage } from './SyncPage';
import { SmartPage } from './SmartPage';
import { GoalsRecurringPage } from './GoalsRecurringPage';
import type { BudgetBucket, SettingsSubView } from '../types/budget';

export const SettingsPage: React.FC = () => {
  const {
    doc,
    t,
    lang,
    updatePreferences,
    upsertCategory,
    deleteCategory,
    clearAllData,
    showToast,
  } = useBudget();

  const [subView, setSubView] = useState<SettingsSubView>('hub');
  const categories = useMemo(() => activeItems(doc.categories), [doc.categories]);
  const [catModal, setCatModal] = useState(false);
  const [cNameEn, setCNameEn] = useState('');
  const [cNameRu, setCNameRu] = useState('');
  const [cType, setCType] = useState<'expense' | 'income'>('expense');
  const [cBucket, setCBucket] = useState<BudgetBucket>('want');
  const [cIcon, setCIcon] = useState('tag');
  const [cKeywords, setCKeywords] = useState('');

  const currencyOptions = useMemo(
    () =>
      Object.entries(CURRENCIES).map(([code, info]) => ({
        value: code,
        badge: code,
        title: lang === 'ru' ? info.nameRu : info.nameEn,
        subtitle: info.symbol,
      })),
    [lang]
  );

  const handleRateChange = (code: string, raw: string) => {
    const val = parseFloat(raw.replace(',', '.'));
    if (isNaN(val) || val < 0) return;
    updatePreferences({
      exchangeRates: {
        ...doc.preferences.exchangeRates,
        [code]: val,
      },
    });
  };

  if (subView !== 'hub') {
    return (
      <div className="space-y-4 min-w-0">
        <button
          onClick={() => setSubView('hub')}
          className="ak-card inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 hover:border-emerald-500/40 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {t.settings.backToSettings}
        </button>

        {subView === 'sync' && <SyncPage />}
        {subView === 'smart' && <SmartPage />}
        {subView === 'goals' && <GoalsRecurringPage />}
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-4xl min-w-0">
      <h2 className="text-xl font-extrabold text-slate-900 dark:text-[#F4F6FA]">{t.settings.title}</h2>

      {/* Feature Sections tucked neatly inside Settings */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 min-w-0">
        <button
          onClick={() => setSubView('sync')}
          className="ak-card p-4 rounded-2xl hover:border-emerald-500/50 text-left flex items-center justify-between gap-3 transition-all cursor-pointer min-w-0"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-[#F4F6FA] truncate">{t.settings.syncSection}</div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">{t.settings.syncSectionDesc}</div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <button
          onClick={() => setSubView('smart')}
          className="ak-card p-4 rounded-2xl hover:border-sky-500/50 text-left flex items-center justify-between gap-3 transition-all cursor-pointer min-w-0"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Brain className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-[#F4F6FA] truncate">{t.settings.smartSection}</div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">{t.settings.smartSectionDesc}</div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <button
          onClick={() => setSubView('goals')}
          className="ak-card p-4 rounded-2xl hover:border-purple-500/50 text-left flex items-center justify-between gap-3 transition-all cursor-pointer min-w-0"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-purple-500/12 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
              <Target className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-[#F4F6FA] truncate">{t.settings.goalsSection}</div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">{t.settings.goalsSectionDesc}</div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
      </div>

      {/* General Settings: Language, Theme, Primary Currency (Custom SelectPicker!) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 min-w-0">
        <div className="ak-card p-4 rounded-2xl space-y-2.5">
          <div className="text-xs font-bold text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
            <Globe className="w-4 h-4 text-emerald-500" /> {t.settings.language}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => updatePreferences({ language: 'ru' })}
              className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                lang === 'ru'
                  ? 'border-emerald-500 bg-emerald-500/14 text-emerald-800 dark:text-emerald-200'
                  : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#181E28] text-slate-700 dark:text-slate-300'
              }`}
            >
              Русский
            </button>
            <button
              onClick={() => updatePreferences({ language: 'en' })}
              className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                lang === 'en'
                  ? 'border-emerald-500 bg-emerald-500/14 text-emerald-800 dark:text-emerald-200'
                  : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#181E28] text-slate-700 dark:text-slate-300'
              }`}
            >
              English
            </button>
          </div>
        </div>

        <div className="ak-card p-4 rounded-2xl space-y-2.5">
          <div className="text-xs font-bold text-slate-600 dark:text-slate-400">{t.settings.theme}</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => updatePreferences({ theme: 'dark' })}
              className={`py-2.5 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                doc.preferences.theme === 'dark'
                  ? 'border-emerald-500 bg-emerald-500/14 text-emerald-800 dark:text-emerald-200'
                  : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#181E28] text-slate-700 dark:text-slate-300'
              }`}
            >
              <Moon className="w-3.5 h-3.5" /> {t.settings.dark}
            </button>
            <button
              onClick={() => updatePreferences({ theme: 'light' })}
              className={`py-2.5 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                doc.preferences.theme === 'light'
                  ? 'border-emerald-500 bg-emerald-500/14 text-emerald-800 dark:text-emerald-200'
                  : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#181E28] text-slate-700 dark:text-slate-300'
              }`}
            >
              <Sun className="w-3.5 h-3.5" /> {t.settings.light}
            </button>
          </div>
        </div>

        <div className="ak-card p-4 rounded-2xl space-y-2.5">
          <SelectPicker
            label={t.settings.baseCurrency}
            value={doc.preferences.baseCurrency}
            options={currencyOptions}
            onChange={(nextCur) => {
              updatePreferences({
                baseCurrency: nextCur,
                exchangeRates: { ...doc.preferences.exchangeRates, [nextCur]: 1 },
              });
            }}
          />
        </div>
      </div>

      {/* Exchange Rates */}
      <div className="ak-card p-5 rounded-3xl space-y-3 min-w-0">
        <div>
          <h3 className="font-bold text-sm text-slate-900 dark:text-[#F4F6FA]">{t.settings.exchangeRates}</h3>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {t.settings.rateHint} ({doc.preferences.baseCurrency})
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {Object.keys(CURRENCIES)
            .filter((c) => c !== doc.preferences.baseCurrency)
            .map((code) => (
              <div
                key={code}
                className="p-3 rounded-2xl bg-slate-50 dark:bg-[#181E28] border border-slate-200/80 dark:border-white/[0.06]"
              >
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  1 {code} ({CURRENCIES[code].symbol}) =
                </label>
                <input
                  type="number"
                  step="any"
                  value={doc.preferences.exchangeRates[code] ?? 1}
                  onChange={(e) => handleRateChange(code, e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#11151C] border border-slate-200 dark:border-white/10 text-sm font-bold text-slate-900 dark:text-[#F4F6FA] num-tabular"
                />
              </div>
            ))}
        </div>
      </div>

      {/* Categories */}
      <div className="ak-card p-5 rounded-3xl space-y-3 min-w-0">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm text-slate-900 dark:text-[#F4F6FA]">{t.settings.categories}</h3>
          <button
            onClick={() => setCatModal(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> {t.settings.addCategory}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
          {categories.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-slate-50 dark:bg-[#181E28] border border-slate-200/80 dark:border-white/[0.06] min-w-0"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                  style={{ backgroundColor: `${c.color}20` }}
                >
                  <IconBadge name={c.icon} className="w-4 h-4" style={{ color: c.color }} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-[#F4F6FA] truncate">
                    {getCategoryName(c, lang)}
                  </div>
                  <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 uppercase">
                    {c.type} · {c.bucket}
                  </div>
                </div>
              </div>
              <button
                onClick={() => deleteCategory(c.id)}
                className="p-1 text-slate-500 dark:text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Data Management */}
      <div className="ak-card p-5 rounded-3xl space-y-3">
        <h3 className="font-bold text-sm text-slate-900 dark:text-[#F4F6FA]">{t.settings.dataSection}</h3>
        <button
          onClick={() => {
            if (confirm(t.settings.clearConfirm)) clearAllData();
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs font-bold cursor-pointer"
        >
          <Trash2 className="w-4 h-4" /> {t.settings.clearAllData}
        </button>
      </div>

      <div className="p-4 rounded-2xl bg-slate-200/60 dark:bg-[#11151C] border border-slate-200 dark:border-white/[0.07] text-xs text-slate-600 dark:text-slate-400">
        <strong className="text-slate-900 dark:text-[#F4F6FA]">akchadas</strong> — {t.settings.aboutDesc}
      </div>

      <Modal open={catModal} onClose={() => setCatModal(false)} title={t.settings.addCategory}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!cNameRu.trim() && !cNameEn.trim()) return;
            upsertCategory({
              nameEn: cNameEn.trim() || cNameRu.trim(),
              nameRu: cNameRu.trim() || cNameEn.trim(),
              type: cType,
              bucket: cBucket,
              icon: cIcon,
              color: '#10b981',
              keywords: cKeywords
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            });
            setCatModal(false);
            setCNameEn('');
            setCNameRu('');
            setCKeywords('');
            showToast(t.common.save, 'success');
          }}
          className="space-y-3.5"
        >
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              placeholder={t.settings.categoryNameRu}
              value={cNameRu}
              onChange={(e) => setCNameRu(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-[#F4F6FA]"
            />
            <input
              type="text"
              placeholder={t.settings.categoryNameEn}
              value={cNameEn}
              onChange={(e) => setCNameEn(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-[#F4F6FA]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select
              value={cType}
              onChange={(e) => setCType(e.target.value as 'expense' | 'income')}
              className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-[#F4F6FA]"
            >
              <option value="expense">{t.tx.expense}</option>
              <option value="income">{t.tx.income}</option>
            </select>
            <select
              value={cBucket}
              onChange={(e) => setCBucket(e.target.value as BudgetBucket)}
              className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-[#F4F6FA]"
            >
              <option value="need">{t.budget.needs}</option>
              <option value="want">{t.budget.wants}</option>
              <option value="savings">{t.budget.savings}</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
            {CATEGORY_ICON_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setCIcon(key)}
                className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer ${
                  cIcon === key
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#181E28] text-slate-600 dark:text-slate-400'
                }`}
              >
                <IconBadge name={key} className="w-4 h-4" />
              </button>
            ))}
          </div>
          <input
            type="text"
            placeholder={t.settings.keywords}
            value={cKeywords}
            onChange={(e) => setCKeywords(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-[#F4F6FA]"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCatModal(false)}
              className="px-4 py-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-emerald-500 text-white text-sm font-bold cursor-pointer"
            >
              {t.common.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

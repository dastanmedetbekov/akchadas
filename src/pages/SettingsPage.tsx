import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Brain,
  Bus,
  Check,
  ChevronRight,
  EyeOff,
  Globe,
  Lock,
  Palette,
  Plus,
  QrCode,
  RefreshCw,
  Shield,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { clearPinLock, isPinLockEnabled, savePinLock } from '../components/LockScreen';
import { CATEGORY_ICON_KEYS, IconBadge } from '../components/IconBadge';
import { SelectPicker } from '../components/SelectPicker';
import { useBudget } from '../store/useBudgetStore';
import { activeItems } from '../engine/smartAnalytics';
import { CURRENCIES, getCategoryName } from '../i18n';
import { Modal } from '../components/Modal';
import { SyncPage } from './SyncPage';
import { SmartPage } from './SmartPage';
import type { AccentColor, AccountsSubTab, ActiveTab, BudgetBucket, SettingsSubView, ThemeMode } from '../types/budget';

interface SettingsPageProps {
  onOpenGoalsDebts?: (sub: AccountsSubTab) => void;
  onNavigateTab?: (tab: ActiveTab) => void;
}

const THEME_PRESETS: { id: ThemeMode; bg: string; surface: string; border: string; text: string }[] = [
  { id: 'obsidian', bg: '#090B0F', surface: '#11151C', border: '#27303F', text: '#F4F6FA' },
  { id: 'midnight', bg: '#0A1020', surface: '#121B30', border: '#2B3B5E', text: '#F1F5F9' },
  { id: 'amoled', bg: '#000000', surface: '#0D0E11', border: '#2A2D36', text: '#FAFAFA' },
  { id: 'paper', bg: '#F5F7FA', surface: '#FFFFFF', border: '#CBD5E1', text: '#0F172A' },
  { id: 'sand', bg: '#F6F2E9', surface: '#FFFDF8', border: '#D6CCBA', text: '#1C1917' },
];

const ACCENT_PRESETS: { id: AccentColor; swatch: string }[] = [
  { id: 'emerald', swatch: '#10B981' },
  { id: 'blue', swatch: '#3B82F6' },
  { id: 'violet', swatch: '#8B5CF6' },
  { id: 'amber', swatch: '#F59E0B' },
  { id: 'rose', swatch: '#F43F5E' },
  { id: 'cyan', swatch: '#06B6D4' },
  { id: 'mono', swatch: '#71717A' },
];

export const SettingsPage: React.FC<SettingsPageProps> = ({ onOpenGoalsDebts, onNavigateTab }) => {
  const {
    doc,
    t,
    lang,
    theme,
    accentColor,
    isUpdatingRates,
    refreshExchangeRates,
    updatePreferences,
    upsertCategory,
    deleteCategory,
    clearAllData,
    showToast,
    requestConfirm,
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
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [lockEnabled, setLockEnabled] = useState(() => isPinLockEnabled());
  const learnedRulesCount = Object.keys(doc.preferences.merchantRules || {}).length;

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
          className="ak-card inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold hover:border-brand-500/40 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {t.settings.backToSettings}
        </button>

        {subView === 'sync' && <SyncPage />}
        {subView === 'smart' && <SmartPage />}
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-4xl min-w-0">
      <h2 className="text-xl font-extrabold">{t.settings.title}</h2>

      {/* Feature Sections tucked neatly inside Settings */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 min-w-0">
        <button
          onClick={() => setSubView('sync')}
          className="ak-card p-4 rounded-2xl hover:border-brand-500/50 text-left flex items-center justify-between gap-3 transition-all cursor-pointer min-w-0"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-brand-500/12 text-brand-500 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{t.settings.syncSection}</div>
              <div className="text-[11px] opacity-65 truncate">{t.settings.syncSectionDesc}</div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 opacity-50 shrink-0" />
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
              <div className="text-sm font-bold truncate">{t.settings.smartSection}</div>
              <div className="text-[11px] opacity-65 truncate">{t.settings.smartSectionDesc}</div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 opacity-50 shrink-0" />
        </button>

        <button
          onClick={() => onOpenGoalsDebts?.('debts')}
          className="ak-card p-4 rounded-2xl hover:border-purple-500/50 text-left flex items-center justify-between gap-3 transition-all cursor-pointer min-w-0"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-purple-500/12 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
              <Target className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{t.settings.goalsSection}</div>
              <div className="text-[11px] opacity-65 truncate">{t.settings.goalsSectionDesc}</div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 opacity-50 shrink-0" />
        </button>
      </div>

      {/* Language & Primary Currency */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-w-0">
        <div className="ak-card p-4 rounded-2xl space-y-2.5">
          <div className="text-xs font-bold opacity-70 flex items-center gap-1.5">
            <Globe className="w-4 h-4 text-brand-500" /> {t.settings.language}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => updatePreferences({ language: 'ru' })}
              className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                lang === 'ru'
                  ? 'border-brand-500 bg-brand-500/14 text-brand-500'
                  : 'border-[var(--ak-border)] ak-surface-alt opacity-80 hover:opacity-100'
              }`}
            >
              Русский
            </button>
            <button
              onClick={() => updatePreferences({ language: 'en' })}
              className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                lang === 'en'
                  ? 'border-brand-500 bg-brand-500/14 text-brand-500'
                  : 'border-[var(--ak-border)] ak-surface-alt opacity-80 hover:opacity-100'
              }`}
            >
              English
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

      {/* Appearance: 5 Themes & 7 Accent Colors */}
      <div className="ak-card p-5 rounded-3xl space-y-4 min-w-0">
        <div className="space-y-2.5">
          <div className="text-xs font-bold opacity-70 flex items-center gap-1.5">
            <Palette className="w-4 h-4 text-brand-500" /> {t.settings.theme}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {THEME_PRESETS.map((preset) => {
              const active = theme === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => updatePreferences({ theme: preset.id })}
                  className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col gap-2 ${
                    active
                      ? 'border-brand-500 bg-brand-500/12'
                      : 'border-[var(--ak-border)] ak-surface-alt hover:border-brand-500/40'
                  }`}
                >
                  <div
                    className="h-9 w-full rounded-xl p-1.5 flex items-end justify-between border"
                    style={{ backgroundColor: preset.bg, borderColor: preset.border }}
                  >
                    <div
                      className="h-4 w-2/3 rounded-md border"
                      style={{ backgroundColor: preset.surface, borderColor: preset.border }}
                    />
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: ACCENT_PRESETS.find((a) => a.id === accentColor)?.swatch || '#10B981' }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold truncate">{t.settings.themes[preset.id]}</span>
                    {active && <Check className="w-3.5 h-3.5 text-brand-500 shrink-0" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5 pt-2 border-t border-[var(--ak-border)]">
          <div className="text-xs font-bold opacity-70">{t.settings.accentColor}</div>
          <div className="flex flex-wrap gap-2">
            {ACCENT_PRESETS.map((preset) => {
              const active = accentColor === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => updatePreferences({ accentColor: preset.id })}
                  className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    active
                      ? 'border-brand-500 bg-brand-500/12 text-brand-500'
                      : 'border-[var(--ak-border)] ak-surface-alt opacity-85 hover:opacity-100'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-full flex items-center justify-center shrink-0 border border-black/10"
                    style={{ backgroundColor: preset.swatch }}
                  >
                    {active && <Check className="w-2.5 h-2.5 text-white stroke-[3]" />}
                  </span>
                  <span>{t.settings.accents[preset.id]}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Optional Modules (OFF by default, opt-in per user) */}
      <div className="ak-card p-5 rounded-3xl space-y-3 min-w-0">
        <h3 className="font-bold text-sm">{t.settings.modulesSection}</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="p-3.5 rounded-2xl ak-surface-alt border border-[var(--ak-border)] flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-brand-500/12 text-brand-500 flex items-center justify-center shrink-0">
                <QrCode className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold">{t.settings.enableQrVault}</div>
                <div className="text-[11px] opacity-65 mt-0.5">{t.settings.enableQrVaultDesc}</div>
                {doc.preferences.enableQrVault && onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('qrVault')}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-brand-500 hover:underline cursor-pointer"
                  >
                    {t.settings.openModule} <ChevronRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(doc.preferences.enableQrVault)}
              onChange={(e) => updatePreferences({ enableQrVault: e.target.checked })}
              className="w-5 h-5 mt-0.5 accent-[var(--ak-brand-500)] cursor-pointer shrink-0"
            />
          </div>

          <div className="p-3.5 rounded-2xl ak-surface-alt border border-[var(--ak-border)] flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-sky-500/12 text-sky-500 flex items-center justify-center shrink-0">
                <Bus className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold">{t.settings.enableBusTracker}</div>
                <div className="text-[11px] opacity-65 mt-0.5">{t.settings.enableBusTrackerDesc}</div>
                {doc.preferences.enableBusTracker && onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('buses')}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-brand-500 hover:underline cursor-pointer"
                  >
                    {t.settings.openModule} <ChevronRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(doc.preferences.enableBusTracker)}
              onChange={(e) => updatePreferences({ enableBusTracker: e.target.checked })}
              className="w-5 h-5 mt-0.5 accent-[var(--ak-brand-500)] cursor-pointer shrink-0"
            />
          </div>
        </div>
      </div>

      {/* Privacy & Security */}
      <div className="ak-card p-5 rounded-3xl space-y-3 min-w-0">
        <h3 className="font-bold text-sm flex items-center gap-2">
          <Shield className="w-4 h-4 text-brand-500" />
          {t.settings.privacySection}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="p-3.5 rounded-2xl ak-surface-alt border border-[var(--ak-border)] flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <EyeOff className="w-4 h-4 text-brand-500 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold">{t.settings.hideBalances}</div>
                <div className="text-[11px] opacity-65 mt-0.5">{t.settings.hideBalancesDesc}</div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(doc.preferences.hideBalances)}
              onChange={(e) => updatePreferences({ hideBalances: e.target.checked })}
              className="w-5 h-5 mt-0.5 accent-[var(--ak-brand-500)] cursor-pointer shrink-0"
            />
          </div>

          <div className="p-3.5 rounded-2xl ak-surface-alt border border-[var(--ak-border)] flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Bell className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold">{t.settings.enableReminders}</div>
                <div className="text-[11px] opacity-65 mt-0.5">{t.settings.enableRemindersDesc}</div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={doc.preferences.enableReminders !== false}
              onChange={(e) => updatePreferences({ enableReminders: e.target.checked })}
              className="w-5 h-5 mt-0.5 accent-[var(--ak-brand-500)] cursor-pointer shrink-0"
            />
          </div>
        </div>

        <div className="p-3.5 rounded-2xl ak-surface-alt border border-[var(--ak-border)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Lock className="w-4 h-4 text-brand-500 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold">{t.settings.pinLock}</div>
              <div className="text-[11px] opacity-65">
                {lockEnabled ? t.settings.pinLockEnabled : t.settings.pinLockDisabled}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setNewPin('');
                setPinModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-xs font-bold cursor-pointer"
            >
              {lockEnabled ? t.settings.changePin : t.settings.setPin}
            </button>
            {lockEnabled && (
              <button
                type="button"
                onClick={() => {
                  clearPinLock();
                  setLockEnabled(false);
                  showToast(t.settings.pinLockDisabled, 'info');
                }}
                className="px-3 py-1.5 rounded-xl bg-rose-500/12 text-rose-500 text-xs font-bold cursor-pointer"
              >
                {t.settings.disablePin}
              </button>
            )}
          </div>
        </div>

        {learnedRulesCount > 0 && (
          <div className="text-[11px] opacity-65 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-brand-500" />
            {t.settings.learnedRulesCount}: <strong>{learnedRulesCount}</strong>
          </div>
        )}
      </div>

      {/* Exchange Rates */}
      <div className="ak-card p-5 rounded-3xl space-y-3 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-bold text-sm">{t.settings.exchangeRates}</h3>
            <p className="text-xs opacity-65">
              {t.settings.rateHint} ({doc.preferences.baseCurrency})
            </p>
            {doc.preferences.ratesUpdatedAt && (
              <p className="text-[11px] opacity-60 mt-1 num-tabular">
                {t.settings.ratesUpdatedAt}:{' '}
                {new Date(doc.preferences.ratesUpdatedAt).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => refreshExchangeRates()}
            disabled={isUpdatingRates}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-on-brand text-xs font-bold shadow-sm cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isUpdatingRates ? 'animate-spin' : ''}`} />
            {isUpdatingRates ? t.settings.updatingRates : t.settings.refreshRates}
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {Object.keys(CURRENCIES)
            .filter((c) => c !== doc.preferences.baseCurrency)
            .map((code) => (
              <div
                key={code}
                className="p-3 rounded-2xl ak-surface-alt border border-[var(--ak-border)]"
              >
                <label className="block text-[11px] font-bold opacity-70 mb-1">
                  1 {code} ({CURRENCIES[code].symbol}) =
                </label>
                <input
                  type="number"
                  step="any"
                  value={doc.preferences.exchangeRates[code] ?? 1}
                  onChange={(e) => handleRateChange(code, e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl ak-surface border border-[var(--ak-border)] text-sm font-bold num-tabular focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
            ))}
        </div>
      </div>

      {/* Categories */}
      <div className="ak-card p-5 rounded-3xl space-y-3 min-w-0">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm">{t.settings.categories}</h3>
          <button
            onClick={() => setCatModal(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> {t.settings.addCategory}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
          {categories.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between gap-2 p-2.5 rounded-2xl ak-surface-alt border border-[var(--ak-border)] min-w-0"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                  style={{ backgroundColor: `${c.color}20` }}
                >
                  <IconBadge name={c.icon} className="w-4 h-4" style={{ color: c.color }} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">
                    {getCategoryName(c, lang)}
                  </div>
                  <div className="text-[10px] font-medium opacity-60 uppercase">
                    {c.type} · {c.bucket}
                  </div>
                </div>
              </div>
              <button
                onClick={() => deleteCategory(c.id)}
                className="p-1 opacity-60 hover:opacity-100 hover:text-rose-500 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Data Management */}
      <div className="ak-card p-5 rounded-3xl space-y-3">
        <h3 className="font-bold text-sm">{t.settings.dataSection}</h3>
        <button
          onClick={() => requestConfirm(t.settings.clearConfirm, () => clearAllData())}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs font-bold cursor-pointer"
        >
          <Trash2 className="w-4 h-4" /> {t.settings.clearAllData}
        </button>
      </div>

      <div className="p-4 rounded-2xl ak-surface-alt border border-[var(--ak-border)] text-xs opacity-75">
        <strong className="opacity-100">akchadas</strong> — {t.settings.aboutDesc}
      </div>

      <Modal open={pinModalOpen} onClose={() => setPinModalOpen(false)} title={t.settings.pinLock} compactHeader>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!/^\d{4}$/.test(newPin)) return;
            await savePinLock(newPin);
            setLockEnabled(true);
            setPinModalOpen(false);
            showToast(t.settings.pinLockEnabled, 'success');
          }}
          className="space-y-4"
        >
          <p className="text-xs opacity-70">{t.settings.enterNewPin}</p>
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            pattern="\d{4}"
            autoFocus
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="••••"
            className="w-full px-4 py-3 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-center text-2xl font-extrabold tracking-[0.5em]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPinModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold opacity-75 cursor-pointer"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={newPin.length !== 4}
              className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-40 text-on-brand text-xs font-bold cursor-pointer"
            >
              {t.common.save}
            </button>
          </div>
        </form>
      </Modal>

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
              className="px-3 py-2.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
            <input
              type="text"
              placeholder={t.settings.categoryNameEn}
              value={cNameEn}
              onChange={(e) => setCNameEn(e.target.value)}
              className="px-3 py-2.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select
              value={cType}
              onChange={(e) => setCType(e.target.value as 'expense' | 'income')}
              className="px-3 py-2.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="expense">{t.tx.expense}</option>
              <option value="income">{t.tx.income}</option>
            </select>
            <select
              value={cBucket}
              onChange={(e) => setCBucket(e.target.value as BudgetBucket)}
              className="px-3 py-2.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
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
                    ? 'border-brand-500 bg-brand-500/15 text-brand-500'
                    : 'border-[var(--ak-border)] ak-surface-alt opacity-75 hover:opacity-100'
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
            className="w-full px-3 py-2.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCatModal(false)}
              className="px-4 py-2 text-sm opacity-75 hover:opacity-100 cursor-pointer"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-sm font-bold cursor-pointer"
            >
              {t.common.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

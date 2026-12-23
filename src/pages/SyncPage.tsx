import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileJson,
  GitBranch,
  KeyRound,
  Monitor,
  Power,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Upload,
  Wifi,
} from 'lucide-react';
import { useBudget } from '../store/useBudgetStore';
import { encodeQRBundle } from '../engine/sync/qrPayload';
import { normalizeGitRepoUrl, testGitConnection } from '../engine/sync/gitSync';
import { generateToken } from '../store/defaultData';
import { QRScannerModal } from '../components/QRScannerModal';
import type { BudgetDocument, GitSyncConfig, QRTransferBundle } from '../types/budget';

export const SyncPage: React.FC = () => {
  const {
    doc,
    syncSettings,
    updateSyncSettings,
    platform,
    t,
    lang,
    wifiStatus,
    isSyncing,
    runGitSync,
    runWifiPeerSync,
    toggleWifiServer,
    mergeIncomingDocument,
    addSyncLog,
    clearSyncLogs,
    updatePreferences,
    showToast,
  } = useBudget();

  const [tab, setTab] = useState<'qr' | 'git' | 'wifi' | 'backup'>('qr');
  const [showToken, setShowToken] = useState(false);
  const [testingGit, setTestingGit] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [formRev, setFormRev] = useState(0);
  const [gitStatus, setGitStatus] = useState<{
    tone: 'idle' | 'working' | 'success' | 'error';
    text: string;
  }>({ tone: 'idle', text: '' });

  const gitRepoRef = useRef<HTMLInputElement | null>(null);
  const gitBranchRef = useRef<HTMLInputElement | null>(null);
  const gitUserRef = useRef<HTMLInputElement | null>(null);
  const gitTokenRef = useRef<HTMLInputElement | null>(null);
  const gitPassRef = useRef<HTMLInputElement | null>(null);
  const wifiPeerUrlRef = useRef<HTMLInputElement | null>(null);
  const wifiPeerTokenRef = useRef<HTMLInputElement | null>(null);

  const commitGitFields = (): GitSyncConfig => {
    const rawRepo = gitRepoRef.current?.value ?? syncSettings.git.repoUrl;
    const normalizedRepo = normalizeGitRepoUrl(rawRepo);
    if (gitRepoRef.current && normalizedRepo !== gitRepoRef.current.value) {
      gitRepoRef.current.value = normalizedRepo;
    }
    const nextGit: GitSyncConfig = {
      ...syncSettings.git,
      enabled: Boolean(normalizedRepo),
      repoUrl: normalizedRepo,
      branch: (gitBranchRef.current?.value ?? syncSettings.git.branch).trim() || 'main',
      username: (gitUserRef.current?.value ?? syncSettings.git.username).trim(),
      token: (gitTokenRef.current?.value ?? syncSettings.git.token).trim(),
      encryptionPassphrase: gitPassRef.current?.value ?? syncSettings.git.encryptionPassphrase,
    };
    updateSyncSettings((prev) => ({
      ...prev,
      git: {
        ...prev.git,
        enabled: nextGit.enabled,
        repoUrl: nextGit.repoUrl,
        branch: nextGit.branch,
        username: nextGit.username,
        token: nextGit.token,
        encryptionPassphrase: nextGit.encryptionPassphrase,
      },
    }));
    return nextGit;
  };

  const commitWifiPeerFields = () => {
    const peerUrl = (wifiPeerUrlRef.current?.value ?? syncSettings.wifi.peerUrl).trim();
    const peerToken = (wifiPeerTokenRef.current?.value ?? syncSettings.wifi.peerToken).trim();
    updateSyncSettings((prev) => ({
      ...prev,
      wifi: {
        ...prev.wifi,
        peerUrl,
        peerToken,
      },
    }));
    return { peerUrl, peerToken };
  };

  const lastGitLog = syncSettings.logs?.find((l) => l.channel === 'git');

  const [includeGit, setIncludeGit] = useState(true);
  const [includeWifi, setIncludeWifi] = useState(true);
  const [includeEncryption, setIncludeEncryption] = useState(true);
  const [qrPin, setQrPin] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrRawString, setQrRawString] = useState<string>('');

  const buildQR = async () => {
    const bundle: QRTransferBundle = {
      v: 1,
      ts: Date.now(),
      device: syncSettings.deviceName,
      prefs: {
        baseCurrency: doc.preferences.baseCurrency,
        language: doc.preferences.language,
      },
    };

    if (includeGit && syncSettings.git.repoUrl.trim()) {
      bundle.git = {
        enabled: true,
        repoUrl: syncSettings.git.repoUrl.trim(),
        branch: syncSettings.git.branch.trim() || 'main',
        username: syncSettings.git.username.trim(),
        token: syncSettings.git.token.trim(),
        authorName: syncSettings.git.authorName.trim(),
        authorEmail: syncSettings.git.authorEmail.trim(),
        filePath: syncSettings.git.filePath.trim() || 'akchadas-ledger.json',
        encryptionPassphrase: includeEncryption ? syncSettings.git.encryptionPassphrase : '',
      };
    }

    if (includeWifi && (wifiStatus.url || syncSettings.wifi.peerUrl)) {
      bundle.wifi = {
        peerUrl: wifiStatus.running && wifiStatus.url ? wifiStatus.url : syncSettings.wifi.peerUrl,
        peerToken: wifiStatus.running ? syncSettings.wifi.serverToken : syncSettings.wifi.peerToken,
      };
    }

    if (!bundle.git && !bundle.wifi) {
      setQrDataUrl('');
      setQrRawString('');
      return;
    }

    const encoded = await encodeQRBundle(bundle, qrPin);
    setQrRawString(encoded);
    const dataUrl = await QRCode.toDataURL(encoded, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    });
    setQrDataUrl(dataUrl);
  };

  useEffect(() => {
    if (tab === 'qr') {
      buildQR().catch(() => {});
    }
  }, [tab, includeGit, includeWifi, includeEncryption, qrPin, syncSettings.git, syncSettings.wifi, wifiStatus]);

  const handleImportedQR = (bundle: QRTransferBundle) => {
    updateSyncSettings((prev) => ({
      ...prev,
      git: bundle.git ? { ...prev.git, ...bundle.git, enabled: true, autoSyncOnChange: true } : prev.git,
      wifi: bundle.wifi
        ? {
            ...prev.wifi,
            peerUrl: bundle.wifi.peerUrl || prev.wifi.peerUrl,
            peerToken: bundle.wifi.peerToken || prev.wifi.peerToken,
          }
        : prev.wifi,
    }));
    setFormRev((r) => r + 1);
    if (bundle.prefs?.baseCurrency) {
      updatePreferences({ baseCurrency: bundle.prefs.baseCurrency });
    }
    addSyncLog(
      'qr',
      'success',
      `Imported sync profile from ${bundle.device || 'QR'} (${bundle.git ? 'Git ' : ''}${bundle.wifi ? 'Wi-Fi' : ''})`
    );
    showToast(t.sync.qrImportSuccess, 'success');
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `akchadas-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    addSyncLog('file', 'success', 'Exported JSON backup');
    showToast(t.sync.exportJson, 'success');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as BudgetDocument;
        if (!Array.isArray(parsed.transactions)) throw new Error('Invalid JSON');
        const res = mergeIncomingDocument(parsed, file.name);
        showToast(
          lang === 'ru'
            ? `Бэкап объединён (+${res.added} новых, ${res.updated} обн.)`
            : `Backup merged (+${res.added} new, ${res.updated} updated)`,
          'success'
        );
      } catch {
        showToast(lang === 'ru' ? 'Неверный формат JSON' : 'Invalid akchadas JSON file', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const platformBadge =
    platform === 'linux' ? (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-semibold shrink-0">
        <Monitor className="w-3.5 h-3.5" /> {t.sync.platformLinux}
      </span>
    ) : platform === 'android' ? (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-400 text-xs font-semibold shrink-0">
        <Smartphone className="w-3.5 h-3.5" /> {t.sync.platformAndroid}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-500/15 text-slate-500 text-xs font-semibold shrink-0">
        {t.sync.platformWeb}
      </span>
    );

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t.sync.title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.sync.subtitle}</p>
        </div>
        {platformBadge}
      </div>

      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        {[
          { id: 'qr', label: t.sync.tabQr, icon: QrCode },
          { id: 'git', label: t.sync.tabGit, icon: GitBranch },
          { id: 'wifi', label: t.sync.tabWifi, icon: Wifi },
          { id: 'backup', label: t.sync.tabBackup, icon: FileJson },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id as typeof tab)}
              className={`sm:flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                active
                  ? 'ak-surface text-brand-500 shadow'
                  : 'opacity-65 hover:opacity-100'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'qr' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-w-0">
          <div className="lg:col-span-7 p-5 rounded-2xl ak-card space-y-4 min-w-0">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <QrCode className="w-5 h-5 text-brand-500 shrink-0" />
                {t.sync.qrGenerateTitle}
              </h3>
              <p className="text-xs text-slate-500 mt-1">{t.sync.qrGenerateDesc}</p>
            </div>

            <div className="space-y-2.5">
              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeGit}
                  onChange={(e) => setIncludeGit(e.target.checked)}
                  className="w-4 h-4 accent-[var(--ak-brand-500)] shrink-0"
                />
                <span className="flex-1">{t.sync.qrIncludeGit}</span>
                {!syncSettings.git.repoUrl && (
                  <button
                    type="button"
                    onClick={() => setTab('git')}
                    className="text-xs text-brand-500 underline cursor-pointer shrink-0"
                  >
                    {t.sync.tabGit}
                  </button>
                )}
              </label>

              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeWifi}
                  onChange={(e) => setIncludeWifi(e.target.checked)}
                  className="w-4 h-4 accent-[var(--ak-brand-500)] shrink-0"
                />
                <span className="flex-1">{t.sync.qrIncludeWifi}</span>
                {!wifiStatus.running && (
                  <button
                    type="button"
                    onClick={toggleWifiServer}
                    className="text-xs text-sky-500 underline cursor-pointer shrink-0"
                  >
                    {t.sync.startServer}
                  </button>
                )}
              </label>

              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeEncryption}
                  onChange={(e) => setIncludeEncryption(e.target.checked)}
                  className="w-4 h-4 accent-[var(--ak-brand-500)] shrink-0"
                />
                {t.sync.qrIncludeEncryption}
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1 flex items-center gap-1">
                <KeyRound className="w-3.5 h-3.5" /> {t.sync.qrPinLabel}
              </label>
              <input
                type="password"
                value={qrPin}
                onChange={(e) => setQrPin(e.target.value)}
                placeholder={t.sync.qrPinPlaceholder}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm"
              />
            </div>

            <div className="flex flex-col items-center justify-center p-5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              {qrDataUrl ? (
                <>
                  <div className="p-3 rounded-2xl bg-white shadow-lg">
                    <img src={qrDataUrl} alt="akchadas Sync QR Code" className="w-52 h-52 sm:w-64 sm:h-64" />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                    {qrPin.trim() && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-xs font-semibold">
                        <ShieldCheck className="w-3.5 h-3.5" /> PIN AES-256-GCM
                      </span>
                    )}
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(qrRawString);
                        showToast(t.common.copied, 'success');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" /> {t.common.copy}
                    </button>
                  </div>
                </>
              ) : (
                <div className="py-8 text-center space-y-3">
                  <p className="text-xs text-slate-500 max-w-xs mx-auto">{t.sync.qrNothingSelected}</p>
                  <div className="flex justify-center gap-2">
                    <button
                      onClick={() => setTab('git')}
                      className="px-3.5 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-xs font-bold cursor-pointer"
                    >
                      {t.sync.tabGit}
                    </button>
                    <button
                      onClick={toggleWifiServer}
                      className="px-3.5 py-2 rounded-xl bg-sky-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      {t.sync.startServer}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 p-5 rounded-2xl bg-gradient-to-br from-slate-900 to-emerald-950 text-white border border-slate-800 flex flex-col justify-between gap-5 min-w-0">
            <div className="space-y-2">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Camera className="w-5 h-5 text-emerald-400" />
                {t.sync.qrScanTitle}
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">{t.sync.qrScanDesc}</p>
            </div>

            <button
              onClick={() => setScannerOpen(true)}
              className="w-full py-4 px-5 rounded-2xl bg-brand-500 hover:bg-brand-600 text-on-brand font-bold text-sm shadow-xl flex items-center justify-center gap-2.5 transition-all cursor-pointer"
            >
              <Camera className="w-5 h-5" />
              {t.sync.qrScanCamera}
            </button>

            <div className="space-y-2 pt-4 border-t border-white/10">
              <button
                onClick={() => runGitSync()}
                disabled={isSyncing || !syncSettings.git.repoUrl}
                className="w-full py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-40 text-xs font-semibold flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-emerald-400" />
                  {t.sync.syncNow}
                </span>
                <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              </button>

              <button
                onClick={() => runWifiPeerSync()}
                disabled={isSyncing || !syncSettings.wifi.peerUrl}
                className="w-full py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-40 text-xs font-semibold flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Wifi className="w-4 h-4 text-sky-400" />
                  {t.sync.syncWifiNow}
                </span>
                <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'git' && (
        <div className="p-5 rounded-2xl ak-card space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <GitBranch className="w-5 h-5 text-emerald-500" />
                {t.sync.gitTitle}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">{t.sync.gitDesc}</p>
            </div>
            <div className="text-xs text-slate-500">
              {t.sync.lastSynced}:{' '}
              <strong>
                {syncSettings.lastGitSyncAt
                  ? new Date(syncSettings.lastGitSyncAt).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US')
                  : t.sync.never}
              </strong>
            </div>
          </div>

          <div key={`git-form-${formRev}`} className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-500 mb-1">{t.sync.repoUrl}</label>
              <input
                ref={gitRepoRef}
                type="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                defaultValue={syncSettings.git.repoUrl}
                onBlur={() => commitGitFields()}
                placeholder={t.sync.repoUrlPlaceholder}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">{t.sync.branch}</label>
              <input
                ref={gitBranchRef}
                type="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                defaultValue={syncSettings.git.branch}
                onBlur={() => commitGitFields()}
                placeholder="main"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">{t.sync.username}</label>
              <input
                ref={gitUserRef}
                type="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                defaultValue={syncSettings.git.username}
                onBlur={() => commitGitFields()}
                placeholder="github-username"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-500 mb-1">{t.sync.token}</label>
              <div className="relative">
                <input
                  ref={gitTokenRef}
                  type={showToken ? 'text' : 'password'}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  defaultValue={syncSettings.git.token}
                  onBlur={() => commitGitFields()}
                  placeholder={t.sync.tokenPlaceholder}
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowToken(!showToken)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-500 mb-1 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" /> {t.sync.encryptionPassphrase}
              </label>
              <input
                ref={gitPassRef}
                type="password"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                defaultValue={syncSettings.git.encryptionPassphrase}
                onBlur={() => commitGitFields()}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm"
              />
              <p className="text-[11px] text-slate-500 mt-1">{t.sync.encryptionHint}</p>
            </div>

            <div className="md:col-span-2">
              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncSettings.git.autoSyncOnChange !== false}
                  onChange={(e) =>
                    updateSyncSettings((prev) => ({
                      ...prev,
                      git: { ...prev.git, autoSyncOnChange: e.target.checked },
                    }))
                  }
                  className="w-4 h-4 accent-[var(--ak-brand-500)] shrink-0"
                />
                <span>{t.sync.autoSync}</span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={async () => {
                const cfg = commitGitFields();
                if (!cfg.repoUrl) {
                  const msg =
                    lang === 'ru'
                      ? 'Укажите URL Git-репозитория (например, user/repo или https://github.com/user/repo.git)'
                      : 'Enter Git repository URL (e.g. user/repo or https://github.com/user/repo.git)';
                  setGitStatus({ tone: 'error', text: msg });
                  showToast(msg, 'error');
                  gitRepoRef.current?.focus();
                  return;
                }
                if (!cfg.token) {
                  const msg =
                    lang === 'ru'
                      ? 'Укажите Git токен (Personal Access Token)'
                      : 'Enter Git Personal Access Token';
                  setGitStatus({ tone: 'error', text: msg });
                  showToast(msg, 'error');
                  gitTokenRef.current?.focus();
                  return;
                }
                setGitStatus({
                  tone: 'working',
                  text: lang === 'ru' ? 'Синхронизация с Git...' : 'Syncing with Git...',
                });
                const ok = await runGitSync({ cfgOverride: cfg });
                if (ok) {
                  setGitStatus({
                    tone: 'success',
                    text: lang === 'ru' ? 'Git успешно синхронизирован' : 'Git synced successfully',
                  });
                } else {
                  setGitStatus({ tone: 'idle', text: '' });
                }
              }}
              disabled={isSyncing}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-on-brand text-sm font-bold shadow-lg cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              {t.sync.syncNow}
            </button>

            <button
              type="button"
              onClick={async () => {
                const cfg = commitGitFields();
                if (!cfg.repoUrl) {
                  const msg =
                    lang === 'ru'
                      ? 'Укажите URL Git-репозитория (например, user/repo или https://github.com/user/repo.git)'
                      : 'Enter Git repository URL (e.g. user/repo or https://github.com/user/repo.git)';
                  setGitStatus({ tone: 'error', text: msg });
                  showToast(msg, 'error');
                  gitRepoRef.current?.focus();
                  return;
                }
                setTestingGit(true);
                setGitStatus({
                  tone: 'working',
                  text: lang === 'ru' ? 'Проверка подключения к Git...' : 'Testing Git connection...',
                });
                const res = await testGitConnection(cfg);
                setTestingGit(false);
                addSyncLog('git', res.ok ? 'success' : 'error', res.message);
                setGitStatus({ tone: res.ok ? 'success' : 'error', text: res.message });
                showToast(res.message, res.ok ? 'success' : 'error');
              }}
              disabled={testingGit || isSyncing}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 text-sm font-semibold cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              {testingGit ? t.common.loading : t.sync.testGit}
            </button>

            <button
              type="button"
              onClick={() => {
                const cfg = commitGitFields();
                const msg =
                  cfg.repoUrl || cfg.token
                    ? lang === 'ru'
                      ? 'Настройки Git сохранены'
                      : 'Git settings saved'
                    : lang === 'ru'
                    ? 'Поля Git пустые'
                    : 'Git fields are empty';
                setGitStatus({ tone: cfg.repoUrl || cfg.token ? 'success' : 'idle', text: msg });
                showToast(msg, cfg.repoUrl || cfg.token ? 'success' : 'info');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {t.common.save}
            </button>

            <button
              type="button"
              onClick={() => {
                commitGitFields();
                setTab('qr');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 text-xs font-semibold cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              {t.sync.tabQr}
            </button>
          </div>

          {(gitStatus.tone !== 'idle' || lastGitLog) && (() => {
            const activeTone =
              gitStatus.tone !== 'idle'
                ? gitStatus.tone
                : lastGitLog?.status === 'error'
                ? 'error'
                : 'success';
            const activeText = gitStatus.tone !== 'idle' ? gitStatus.text : lastGitLog?.message || '';
            const activeTime =
              gitStatus.tone === 'idle' && lastGitLog
                ? new Date(lastGitLog.timestamp).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US')
                : '';
            return (
              <div
                className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 break-words ${
                  activeTone === 'error'
                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400'
                    : activeTone === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-sky-500/10 border-sky-500/30 text-sky-700 dark:text-sky-300'
                }`}
              >
                {activeTone === 'error' ? (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                ) : activeTone === 'working' ? (
                  <RefreshCw className="w-4 h-4 shrink-0 mt-0.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-semibold break-words">{activeText}</div>
                  {activeTime && <div className="opacity-70 text-[11px]">{activeTime}</div>}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {tab === 'wifi' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 min-w-0">
          <div className="p-5 rounded-2xl ak-card space-y-4 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <Wifi className="w-5 h-5 text-sky-500" />
                {t.sync.serverStatus}
              </h3>
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-bold shrink-0 ${
                  wifiStatus.running
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                }`}
              >
                {wifiStatus.running ? t.sync.serverRunning : t.sync.serverStopped}
              </span>
            </div>

            <p className="text-xs text-slate-500">{t.sync.wifiDesc}</p>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Port</label>
                <input
                  type="number"
                  value={syncSettings.wifi.serverPort}
                  onChange={(e) =>
                    updateSyncSettings((prev) => ({
                      ...prev,
                      wifi: { ...prev.wifi, serverPort: Number(e.target.value) || 38421 },
                    }))
                  }
                  disabled={wifiStatus.running}
                  className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">{t.sync.pairingToken}</label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={syncSettings.wifi.serverToken}
                    className="w-full min-w-0 px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-xs font-mono"
                  />
                  <button
                    type="button"
                    disabled={wifiStatus.running}
                    onClick={() =>
                      updateSyncSettings((prev) => ({
                        ...prev,
                        wifi: { ...prev.wifi, serverToken: generateToken(20) },
                      }))
                    }
                    className="px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
                    title={t.sync.regenerateToken}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {wifiStatus.running && wifiStatus.url && (
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 space-y-1">
                <div className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">{t.sync.serverAddress}</div>
                <div className="font-mono text-sm font-bold text-slate-900 dark:text-white break-all">{wifiStatus.url}</div>
              </div>
            )}

            <button
              onClick={toggleWifiServer}
              className={`w-full py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer ${
                wifiStatus.running
                  ? 'bg-rose-500 hover:bg-rose-600 text-white'
                  : 'bg-sky-500 hover:bg-sky-600 text-white shadow-lg shadow-sky-500/20'
              }`}
            >
              <Power className="w-4 h-4" />
              {wifiStatus.running ? t.sync.stopServer : t.sync.startServer}
            </button>
          </div>

          <div key={`wifi-peer-form-${formRev}`} className="p-5 rounded-2xl ak-card space-y-4 min-w-0">
            <h3 className="font-bold text-base text-slate-900 dark:text-white">{t.sync.peerSection}</h3>

            <div>
              <label className="block text-xs text-slate-500 mb-1">{t.sync.peerUrl}</label>
              <input
                ref={wifiPeerUrlRef}
                type="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                defaultValue={syncSettings.wifi.peerUrl}
                onBlur={() => commitWifiPeerFields()}
                placeholder={t.sync.peerUrlPlaceholder}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">{t.sync.peerToken}</label>
              <input
                ref={wifiPeerTokenRef}
                type="password"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                defaultValue={syncSettings.wifi.peerToken}
                onBlur={() => commitWifiPeerFields()}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-sm font-mono"
              />
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => {
                  const { peerUrl, peerToken } = commitWifiPeerFields();
                  if (!peerUrl) {
                    showToast(
                      lang === 'ru' ? 'Укажите адрес устройства в Wi-Fi сети' : 'Enter Wi-Fi peer address',
                      'error'
                    );
                    wifiPeerUrlRef.current?.focus();
                    return;
                  }
                  runWifiPeerSync(peerUrl, peerToken);
                }}
                disabled={isSyncing}
                className="flex-1 py-3 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-on-brand text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
                {t.sync.syncWifiNow}
              </button>
              <button
                onClick={() => setScannerOpen(true)}
                className="px-4 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold cursor-pointer"
                title={t.sync.qrScanCamera}
              >
                <QrCode className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'backup' && (
        <div className="space-y-4 min-w-0">
          <div className="p-5 rounded-2xl ak-card flex flex-wrap items-center gap-3">
            <button
              onClick={handleExportJson}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-sm font-bold cursor-pointer"
            >
              <Download className="w-4 h-4" /> {t.sync.exportJson}
            </button>
            <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold">
              <Upload className="w-4 h-4" /> {t.sync.importJson}
              <input type="file" accept="application/json,.json" onChange={handleImportJson} className="hidden" />
            </label>
          </div>

          <div className="p-5 rounded-2xl ak-card space-y-3 min-w-0">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm text-slate-900 dark:text-white">{t.sync.syncLogs}</h3>
              {syncSettings.logs.length > 0 && (
                <button onClick={clearSyncLogs} className="text-xs text-slate-500 hover:text-rose-500 cursor-pointer">
                  {t.sync.clearLogs}
                </button>
              )}
            </div>
            {syncSettings.logs.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">{t.common.noData}</p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {syncSettings.logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0 break-words">
                      <span
                        className={`inline-block uppercase font-bold text-[10px] px-1.5 py-0.5 rounded mr-2 ${
                          entry.status === 'success'
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : entry.status === 'error'
                            ? 'bg-rose-500/15 text-rose-500'
                            : 'bg-sky-500/15 text-sky-500'
                        }`}
                      >
                        {entry.channel}
                      </span>
                      <span className="text-slate-700 dark:text-slate-200">{entry.message}</span>
                    </div>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {new Date(entry.timestamp).toLocaleTimeString(lang === 'ru' ? 'ru-RU' : 'en-US')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <QRScannerModal open={scannerOpen} onClose={() => setScannerOpen(false)} onImported={handleImportedQR} />
    </div>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { Camera, Copy, Edit3, ExternalLink, ImagePlus, Plus, QrCode, Send, Trash2, User } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useBudget } from '../store/useBudgetStore';
import { activeItems } from '../engine/smartAnalytics';
import { QrPayNative } from '../engine/sync/platform';
import type { SavedQrCode } from '../types/budget';

const CARD_COLORS = ['#10b981', '#0ea5e9', '#8b5cf6', '#f59e0b', '#f43f5e', '#06b6d4', '#18181b'];
const BANK_CHIPS = ['ELQR', 'MBank', 'DemirBank', 'O!Bank', 'Optima', 'Bakai'];

const StyledQrImage: React.FC<{ payload: string; size?: number; className?: string }> = ({
  payload,
  size = 240,
  className = '',
}) => {
  const [dataUrl, setDataUrl] = useState('');

  useEffect(() => {
    let active = true;
    if (!payload.trim()) {
      setDataUrl('');
      return;
    }
    QRCode.toDataURL(payload.trim(), {
      width: size,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [payload, size]);

  if (!dataUrl) {
    return (
      <div
        className={`flex items-center justify-center rounded-2xl bg-white text-slate-400 ${className}`}
        style={{ width: size, height: size }}
      >
        <QrCode className="w-10 h-10 opacity-40" />
      </div>
    );
  }

  return <img src={dataUrl} alt="QR" className={`rounded-2xl bg-white ${className}`} />;
};

export const QrVaultPage: React.FC = () => {
  const { doc, t, lang, platform, upsertSavedQr, deleteSavedQr, showToast, requestConfirm } = useBudget();
  const [tab, setTab] = useState<'mine' | 'saved'>('mine');

  const allQrs = useMemo(() => activeItems(doc.savedQrs || []), [doc.savedQrs]);
  const visibleQrs = useMemo(() => allQrs.filter((q) => q.kind === tab), [allQrs, tab]);

  const personSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const q of allQrs) {
      if (q.person?.trim()) set.add(q.person.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allQrs]);

  const groupedSaved = useMemo(() => {
    const named = new Map<string, SavedQrCode[]>();
    const unnamed: SavedQrCode[] = [];
    for (const q of visibleQrs) {
      const p = q.person?.trim();
      if (p) {
        const list = named.get(p) || [];
        list.push(q);
        named.set(p, list);
      } else {
        unnamed.push(q);
      }
    }
    const groups = Array.from(named.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([personName, items]) => ({ personName, items }));
    return { groups, unnamed };
  }, [visibleQrs]);

  const [viewing, setViewing] = useState<SavedQrCode | null>(null);
  const [payingBusy, setPayingBusy] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<SavedQrCode | null>(null);

  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<'mine' | 'saved'>('mine');
  const [person, setPerson] = useState('');
  const [bankName, setBankName] = useState('');
  const [payload, setPayload] = useState('');
  const [color, setColor] = useState('#10b981');
  const [notes, setNotes] = useState('');

  const viewingSiblings = useMemo(() => {
    const p = viewing?.person?.trim().toLowerCase();
    if (!p || !viewing) return [];
    return allQrs.filter((q) => q.kind === viewing.kind && q.person?.trim().toLowerCase() === p);
  }, [allQrs, viewing]);

  const isPayloadUrl = useMemo(() => {
    if (!viewing?.payload) return false;
    return /^[a-z][a-z0-9+.-]*:\/\//i.test(viewing.payload.trim());
  }, [viewing]);

  const handlePayViaBank = async (qr: SavedQrCode) => {
    setPayingBusy(true);
    try {
      const dataUrl = await QRCode.toDataURL(qr.payload.trim(), {
        width: 512,
        margin: 3,
        errorCorrectionLevel: 'M',
        color: { dark: '#000000', light: '#FFFFFF' },
      });
      if (platform === 'android') {
        const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
        await QrPayNative.shareQrImageToBank({
          base64,
          title: lang === 'ru' ? `Оплатить QR: ${qr.title}` : `Pay QR: ${qr.title}`,
        });
      } else {
        const resp = await fetch(dataUrl);
        const blob = await resp.blob();
        const file = new File([blob], `akchadas-qr-${qr.id}.png`, { type: 'image/png' });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: qr.title });
        } else {
          const a = document.createElement('a');
          a.href = dataUrl;
          a.download = `akchadas-qr.png`;
          a.click();
          navigator.clipboard?.writeText(qr.payload).catch(() => {});
          showToast(
            lang === 'ru'
              ? 'QR сохранён как PNG и код скопирован'
              : 'QR saved as PNG and payload copied',
            'success'
          );
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(
        lang === 'ru' ? `Не удалось отправить QR: ${msg}` : `Failed to share QR: ${msg}`,
        'error'
      );
    } finally {
      setPayingBusy(false);
    }
  };

  const handleOpenQrLink = async (qr: SavedQrCode) => {
    const url = qr.payload.trim();
    if (platform === 'android') {
      try {
        await QrPayNative.openQrLink({ url });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast(msg, 'error');
      }
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const [cameraActive, setCameraActive] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!editorOpen) stopCamera();
    return () => stopCamera();
  }, [editorOpen]);

  const openEditor = (qr?: SavedQrCode, presetPerson?: string) => {
    setScanError(null);
    if (qr) {
      setEditing(qr);
      setTitle(qr.title);
      setKind(qr.kind);
      setPerson(qr.person || '');
      setBankName(qr.bankName || '');
      setPayload(qr.payload);
      setColor(qr.color || '#10b981');
      setNotes(qr.notes || '');
    } else {
      setEditing(null);
      setTitle('');
      setKind(presetPerson ? 'saved' : tab);
      setPerson(presetPerson || '');
      setBankName('');
      setPayload('');
      setColor('#10b981');
      setNotes('');
    }
    setEditorOpen(true);
  };

  const startCamera = async () => {
    setScanError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        video.play().catch(() => {});

        const tick = () => {
          if (!videoRef.current || !canvasRef.current || !streamRef.current) return;
          const v = videoRef.current;
          if (v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
            const c = canvasRef.current;
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const ctx = c.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const img = ctx.getImageData(0, 0, c.width, c.height);
              const code = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
              if (code?.data) {
                setPayload(code.data.trim());
                stopCamera();
                showToast(t.common.copied, 'success');
                return;
              }
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      });
    } catch {
      setScanError(t.qrVault.cameraError);
      setCameraActive(false);
    }
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setScanError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, c.width, c.height);
        const code = jsQR(data.data, data.width, data.height);
        if (code?.data) {
          setPayload(code.data.trim());
          showToast(t.common.done, 'success');
        } else {
          setScanError(t.qrVault.noQrFound);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !payload.trim()) return;
    upsertSavedQr({
      id: editing?.id,
      title: title.trim(),
      kind,
      person: person.trim() || undefined,
      bankName: bankName.trim() || undefined,
      payload: payload.trim(),
      color,
      notes: notes.trim() || undefined,
    });
    setTab(kind);
    setEditorOpen(false);
    showToast(t.common.save, 'success');
  };

  const renderQrCard = (qr: SavedQrCode) => (
    <button
      key={qr.id}
      type="button"
      onClick={() => setViewing(qr)}
      className="rounded-3xl p-4 text-left text-white relative overflow-hidden shadow-lg active:scale-[0.98] transition-all cursor-pointer flex flex-col gap-3"
      style={{
        background: `linear-gradient(145deg, ${qr.color} 0%, #0F172A 130%)`,
        border: '1px solid rgba(255,255,255,0.16)',
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-extrabold text-base truncate">{qr.title}</div>
          {qr.notes && <div className="text-[11px] text-white/75 truncate">{qr.notes}</div>}
        </div>
        {qr.bankName && (
          <span className="px-2 py-0.5 rounded-lg bg-white/20 text-[10px] font-bold shrink-0">
            {qr.bankName}
          </span>
        )}
      </div>

      <div className="bg-white rounded-2xl p-2.5 flex items-center justify-center shadow-inner">
        <StyledQrImage payload={qr.payload} size={180} className="w-36 h-36 sm:w-40 sm:h-40 object-contain" />
      </div>
    </button>
  );

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold flex items-center gap-2">
            <QrCode className="w-5 h-5 text-brand-500" />
            {t.qrVault.title}
          </h2>
          <p className="text-xs opacity-65 mt-0.5">{t.qrVault.subtitle}</p>
        </div>
        <button
          onClick={() => openEditor()}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-xs font-bold shadow-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {t.qrVault.addQr}
        </button>
      </div>

      {/* Tabs */}
      <div className="inline-flex p-1 rounded-2xl ak-surface-alt border border-[var(--ak-border)]">
        <button
          onClick={() => setTab('mine')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
            tab === 'mine' ? 'bg-brand-500 text-on-brand shadow-sm' : 'opacity-70 hover:opacity-100'
          }`}
        >
          {t.qrVault.tabMine} ({allQrs.filter((q) => q.kind === 'mine').length})
        </button>
        <button
          onClick={() => setTab('saved')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
            tab === 'saved' ? 'bg-brand-500 text-on-brand shadow-sm' : 'opacity-70 hover:opacity-100'
          }`}
        >
          {t.qrVault.tabSaved} ({allQrs.filter((q) => q.kind === 'saved').length})
        </button>
      </div>

      {visibleQrs.length === 0 ? (
        <div className="ak-card p-10 rounded-3xl border-dashed text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-brand-500/12 text-brand-500 flex items-center justify-center">
            <QrCode className="w-6 h-6" />
          </div>
          <div className="text-sm font-bold opacity-80">
            {tab === 'mine' ? t.qrVault.emptyMine : t.qrVault.emptySaved}
          </div>
          <button
            onClick={() => openEditor()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t.qrVault.addQr}
          </button>
        </div>
      ) : tab === 'saved' && groupedSaved.groups.length > 0 ? (
        <div className="space-y-6">
          {groupedSaved.groups.map((grp) => (
            <div key={grp.personName} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-brand-500/15 text-brand-500 flex items-center justify-center shrink-0">
                    <User className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-sm truncate">{grp.personName}</div>
                    <div className="text-[11px] opacity-60">
                      {grp.items.length} QR · {Array.from(new Set(grp.items.map((i) => i.bankName).filter(Boolean))).join(', ') || (lang === 'ru' ? 'разные' : 'mixed')}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openEditor(undefined, grp.personName)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] hover:border-brand-500/40 text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-brand-500" />
                  QR
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {grp.items.map(renderQrCard)}
              </div>
            </div>
          ))}

          {groupedSaved.unnamed.length > 0 && (
            <div className="space-y-3">
              <div className="font-bold text-xs uppercase tracking-wider opacity-60">
                {lang === 'ru' ? 'Прочее / без человека' : 'Other / ungrouped'} ({groupedSaved.unnamed.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {groupedSaved.unnamed.map(renderQrCard)}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleQrs.map(renderQrCard)}
        </div>
      )}

      {/* Fullscreen Show QR Modal */}
      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing?.person ? `${viewing.person} — ${viewing.title}` : viewing?.title || t.qrVault.showQr}
        maxWidth="max-w-md"
        compactHeader
      >
        {viewing && (
          <div className="space-y-3.5">
            {/* Switch between different banks for the same person */}
            {viewingSiblings.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {viewingSiblings.map((sib) => {
                  const active = sib.id === viewing.id;
                  return (
                    <button
                      key={sib.id}
                      type="button"
                      onClick={() => setViewing(sib)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                        active
                          ? 'border-brand-500 bg-brand-500 text-on-brand'
                          : 'border-[var(--ak-border)] ak-surface-alt opacity-80 hover:opacity-100'
                      }`}
                    >
                      {sib.bankName || sib.title}
                    </button>
                  );
                })}
              </div>
            )}

            <div
              className="rounded-3xl p-5 flex flex-col items-center gap-3 text-white shadow-xl"
              style={{
                background: `linear-gradient(155deg, ${viewing.color} 0%, #0B1018 135%)`,
                border: '1px solid rgba(255,255,255,0.16)',
              }}
            >
              {viewing.bankName && (
                <span className="px-3 py-1 rounded-full bg-white/20 text-xs font-bold">{viewing.bankName}</span>
              )}
              <div className="bg-white p-3.5 rounded-2xl shadow-lg">
                <StyledQrImage payload={viewing.payload} size={280} className="w-60 h-60 sm:w-64 sm:h-64" />
              </div>
              <div className="text-center">
                <div className="font-extrabold text-base">{viewing.title}</div>
                <div className="text-[11px] text-white/75 mt-0.5">{t.qrVault.fullscreenHint}</div>
              </div>
            </div>

            {/* Pay via Bank App (Share QR image directly to bank) */}
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={payingBusy}
                onClick={() => handlePayViaBank(viewing)}
                className="flex-1 py-3 px-4 rounded-2xl bg-brand-500 hover:bg-brand-600 disabled:opacity-60 text-on-brand text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg cursor-pointer"
              >
                <Send className="w-4 h-4" />
                {lang === 'ru' ? 'Оплатить через банк' : 'Pay via Bank App'}
              </button>
              {isPayloadUrl && (
                <button
                  type="button"
                  onClick={() => handleOpenQrLink(viewing)}
                  className="py-3 px-4 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4" />
                  {lang === 'ru' ? 'Открыть ссылку' : 'Open link'}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(viewing.payload);
                  showToast(t.common.copied, 'success');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs font-bold cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> {t.qrVault.copyPayload}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = viewing;
                    setViewing(null);
                    openEditor(target);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs font-bold cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" /> {t.common.edit}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    requestConfirm(t.qrVault.deleteConfirm, () => {
                      deleteSavedQr(viewing.id);
                      setViewing(null);
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-500/12 text-rose-500 text-xs font-bold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Add / Edit QR Modal */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? t.qrVault.editQr : t.qrVault.addQr}
        compactHeader
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setKind('mine')}
              className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                kind === 'mine' ? 'border-brand-500 bg-brand-500/14 text-brand-500' : 'border-[var(--ak-border)] ak-surface-alt'
              }`}
            >
              {t.qrVault.kindMine}
            </button>
            <button
              type="button"
              onClick={() => setKind('saved')}
              className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                kind === 'saved' ? 'border-brand-500 bg-brand-500/14 text-brand-500' : 'border-[var(--ak-border)] ak-surface-alt'
              }`}
            >
              {t.qrVault.kindSaved}
            </button>
          </div>

          <input
            type="text"
            required
            placeholder={t.qrVault.titlePlaceholder}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          />

          <div className="space-y-1.5">
            <input
              type="text"
              placeholder={
                lang === 'ru'
                  ? 'Человек / Получатель (чтобы группировать QR)'
                  : 'Person / Recipient (to group QRs)'
              }
              value={person}
              onChange={(e) => setPerson(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
            {personSuggestions.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {personSuggestions.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPerson(p)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                      person === p
                        ? 'border-brand-500 bg-brand-500/14 text-brand-500'
                        : 'border-[var(--ak-border)] ak-surface-alt opacity-75'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <input
              type="text"
              placeholder={t.qrVault.bankName}
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
            <div className="flex flex-wrap gap-1.5">
              {BANK_CHIPS.map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBankName(b)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    bankName === b ? 'border-brand-500 bg-brand-500/14 text-brand-500' : 'border-[var(--ak-border)] ak-surface-alt opacity-75'
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>
          </div>

          {/* Scan / Image buttons */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={cameraActive ? stopCamera : startCamera}
              className="py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] hover:border-brand-500/50 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-4 h-4 text-brand-500" />
              {cameraActive ? t.common.close : t.qrVault.scanCamera}
            </button>
            <label className="py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] hover:border-brand-500/50 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer">
              <ImagePlus className="w-4 h-4 text-sky-500" />
              {t.qrVault.scanImage}
              <input type="file" accept="image/*" onChange={handleImagePick} className="hidden" />
            </label>
          </div>

          {cameraActive && (
            <div className="relative rounded-2xl overflow-hidden bg-black aspect-video border border-brand-500/40">
              <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
              <canvas ref={canvasRef} className="hidden" />
            </div>
          )}

          {scanError && (
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500">
              {scanError}
            </div>
          )}

          <div>
            <label className="block text-xs opacity-65 mb-1">{t.qrVault.pastePayload}</label>
            <textarea
              required
              rows={2}
              placeholder={t.qrVault.payloadPlaceholder}
              value={payload}
              onChange={(e) => setPayload(e.target.value)}
              className="w-full px-3 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs font-mono focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          {/* Live Styled Preview */}
          {payload.trim() && (
            <div
              className="p-3 rounded-2xl flex items-center gap-3 text-white"
              style={{ background: `linear-gradient(145deg, ${color} 0%, #0F172A 135%)` }}
            >
              <div className="bg-white p-1.5 rounded-xl shrink-0">
                <StyledQrImage payload={payload} size={110} className="w-16 h-16" />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-sm truncate">{title.trim() || t.qrVault.title}</div>
                <div className="text-[11px] text-white/75 truncate">{bankName || 'akchadas QR'}</div>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="text-xs opacity-65">{t.qrVault.colorLabel}</div>
            <div className="flex items-center gap-2">
              {CARD_COLORS.map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => setColor(col)}
                  className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                    color === col ? 'border-white scale-110 shadow-md ring-2 ring-brand-500' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: col }}
                />
              ))}
            </div>
          </div>

          <input
            type="text"
            placeholder={t.common.notes}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] text-xs"
          />

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setEditorOpen(false)} className="px-4 py-2 text-xs font-semibold opacity-75 cursor-pointer">
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-on-brand text-xs font-bold cursor-pointer"
            >
              {t.common.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

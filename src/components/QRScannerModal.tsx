import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, CheckCircle2, ImagePlus, KeyRound, Lock, ShieldCheck, Wifi, GitBranch } from 'lucide-react';
import { Modal } from './Modal';
import { useBudget } from '../store/useBudgetStore';
import { decodeQRBundle, isEncryptedQRPayload, isValidQRPayload } from '../engine/sync/qrPayload';
import type { QRTransferBundle } from '../types/budget';

interface QRScannerModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (bundle: QRTransferBundle) => void;
}

export const QRScannerModal: React.FC<QRScannerModalProps> = ({ open, onClose, onImported }) => {
  const { t, lang } = useBudget();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [rawPayload, setRawPayload] = useState('');
  const [needsPin, setNeedsPin] = useState(false);
  const [pin, setPin] = useState('');
  const [decoded, setDecoded] = useState<QRTransferBundle | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    if (!open) {
      stopCamera();
      setRawPayload('');
      setNeedsPin(false);
      setPin('');
      setDecoded(null);
      setError(null);
      setCameraError(null);
    }
    return () => stopCamera();
  }, [open]);

  const handleRawDetected = async (text: string) => {
    const trimmed = text.trim();
    setRawPayload(trimmed);
    setError(null);

    if (!isValidQRPayload(trimmed)) {
      setError(lang === 'ru' ? 'Это не QR-код настроек akchadas.' : 'Not a valid akchadas QR sync code.');
      return;
    }

    stopCamera();

    if (isEncryptedQRPayload(trimmed)) {
      setNeedsPin(true);
      setDecoded(null);
      return;
    }

    try {
      const bundle = await decodeQRBundle(trimmed);
      setDecoded(bundle);
      setNeedsPin(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to decode QR');
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    setError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera API unavailable');
      }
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

        const scanFrame = () => {
          if (!videoRef.current || !canvasRef.current || !streamRef.current) return;
          const v = videoRef.current;
          if (v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
            const canvas = canvasRef.current;
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(imgData.data, imgData.width, imgData.height, { inversionAttempts: 'dontInvert' });
              if (code && code.data) {
                handleRawDetected(code.data);
                return;
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };
        rafRef.current = requestAnimationFrame(scanFrame);
      });
    } catch {
      setCameraError(t.sync.qrCameraError);
      setCameraActive(false);
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(data.data, data.width, data.height);
        if (code && code.data) {
          handleRawDetected(code.data);
        } else {
          setError(lang === 'ru' ? 'QR-код не найден на изображении' : 'No QR code detected in image');
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleUnlockPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const bundle = await decodeQRBundle(rawPayload, pin);
      setDecoded(bundle);
      setNeedsPin(false);
    } catch {
      setError(lang === 'ru' ? 'Неверный PIN-код' : 'Incorrect PIN');
    }
  };

  const maskSecret = (s?: string) => {
    if (!s) return '—';
    if (s.length <= 8) return '••••••••';
    return `${s.slice(0, 4)}••••••${s.slice(-4)}`;
  };

  return (
    <Modal open={open} onClose={onClose} title={t.sync.qrScanTitle} maxWidth="max-w-xl">
      <div className="space-y-4">
        {!decoded && !needsPin && (
          <>
            {/* Camera view */}
            {cameraActive ? (
              <div className="relative rounded-2xl overflow-hidden bg-black aspect-video border border-emerald-500/40">
                <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
                <canvas ref={canvasRef} className="hidden" />
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-48 h-48 border-2 border-emerald-400 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
                </div>
                <div className="absolute bottom-3 inset-x-0 text-center">
                  <span className="px-3 py-1 rounded-full bg-slate-950/75 text-white text-xs">
                    {t.sync.qrCameraHint}
                  </span>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={startCamera}
                  className="flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed border-emerald-500/40 bg-emerald-500/5 hover:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 transition-colors"
                >
                  <Camera className="w-8 h-8" />
                  <span className="text-sm font-semibold">{t.sync.qrScanCamera}</span>
                </button>
                <label className="cursor-pointer flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed border-sky-500/40 bg-sky-500/5 hover:bg-sky-500/10 text-sky-600 dark:text-sky-400 transition-colors">
                  <ImagePlus className="w-8 h-8" />
                  <span className="text-sm font-semibold">{t.sync.qrScanImage}</span>
                  <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                </label>
              </div>
            )}

            {cameraError && (
              <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-xl p-3">
                {cameraError}
              </p>
            )}

            {/* Paste fallback */}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                {t.sync.qrPastePayload}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={rawPayload}
                  onChange={(e) => setRawPayload(e.target.value)}
                  placeholder="FPQR1:..."
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#181E28] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#F4F6FA] text-xs font-mono text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => handleRawDetected(rawPayload)}
                  disabled={!rawPayload.trim()}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold disabled:opacity-40"
                >
                  {t.common.apply}
                </button>
              </div>
            </div>
          </>
        )}

        {/* PIN prompt */}
        {needsPin && !decoded && (
          <form onSubmit={handleUnlockPin} className="space-y-4 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70">
            <div className="flex items-center gap-2 text-amber-500">
              <Lock className="w-5 h-5" />
              <span className="text-sm font-semibold">{t.sync.qrEnterPin}</span>
            </div>
            <input
              type="password"
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="PIN"
              className="w-full px-4 py-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-center text-lg tracking-widest font-bold"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setNeedsPin(false);
                  setRawPayload('');
                }}
                className="px-4 py-2 rounded-xl text-sm text-slate-500"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-semibold"
              >
                <KeyRound className="w-4 h-4 inline mr-1.5" />
                {t.common.confirm}
              </button>
            </div>
          </form>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400">
            {error}
          </div>
        )}

        {/* Decoded preview */}
        {decoded && (
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <div className="text-sm font-medium">
                {lang === 'ru'
                  ? `QR успешно распознан (от: ${decoded.device || 'ПК'})`
                  : `QR decoded successfully (from: ${decoded.device || 'Desktop'})`}
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              {decoded.git && decoded.git.repoUrl && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                    <GitBranch className="w-4 h-4 text-emerald-500" />
                    Git Sync
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 break-all">
                    Repo: <span className="font-mono">{decoded.git.repoUrl}</span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">
                    Branch: <span className="font-mono">{decoded.git.branch || 'main'}</span> · Token:{' '}
                    <span className="font-mono">{maskSecret(decoded.git.token)}</span>
                  </div>
                  {decoded.git.encryptionPassphrase && (
                    <div className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                      <ShieldCheck className="w-3.5 h-3.5" /> E2E AES-256-GCM key included
                    </div>
                  )}
                </div>
              )}

              {decoded.wifi && decoded.wifi.peerUrl && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                    <Wifi className="w-4 h-4 text-sky-500" />
                    Wi-Fi LAN Peer
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 font-mono">{decoded.wifi.peerUrl}</div>
                  <div className="text-slate-500">Token: {maskSecret(decoded.wifi.peerToken)}</div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onImported(decoded);
                  onClose();
                }}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-semibold shadow-lg shadow-emerald-500/25"
              >
                {t.sync.qrApplyBtn}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

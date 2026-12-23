import React, { useState } from 'react';
import { Delete, Fingerprint, Lock } from 'lucide-react';
import { AppLockNative, detectPlatform } from '../engine/sync/platform';
import { useBudget } from '../store/useBudgetStore';

const PIN_HASH_KEY = 'akchadas_pin_hash_v1';
const LOCK_ENABLED_KEY = 'akchadas_lock_enabled_v1';

export async function hashPin(pin: string): Promise<string> {
  const bytes = new TextEncoder().encode(`akchadas:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function isPinLockEnabled(): boolean {
  try {
    return localStorage.getItem(LOCK_ENABLED_KEY) === '1' && Boolean(localStorage.getItem(PIN_HASH_KEY));
  } catch {
    return false;
  }
}

export async function savePinLock(pin: string): Promise<void> {
  const h = await hashPin(pin);
  localStorage.setItem(PIN_HASH_KEY, h);
  localStorage.setItem(LOCK_ENABLED_KEY, '1');
}

export function clearPinLock(): void {
  localStorage.removeItem(PIN_HASH_KEY);
  localStorage.removeItem(LOCK_ENABLED_KEY);
}

interface LockScreenProps {
  onUnlock: () => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({ onUnlock }) => {
  const { t } = useBudget();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const isAndroid = detectPlatform() === 'android';

  const checkPin = async (candidate: string) => {
    const stored = localStorage.getItem(PIN_HASH_KEY);
    if (!stored) {
      onUnlock();
      return;
    }
    const h = await hashPin(candidate);
    if (h === stored) {
      setError('');
      onUnlock();
    } else {
      setError(t.settings.wrongPin);
      setPin('');
      try {
        navigator.vibrate?.(40);
      } catch {
        // ignore
      }
    }
  };

  const pushDigit = (d: string) => {
    if (pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    setError('');
    if (next.length === 4) {
      checkPin(next);
    }
  };

  const handleDeviceAuth = async () => {
    try {
      const res = await AppLockNative.authenticateDevice({
        title: 'akchadas',
        subtitle: t.settings.enterPinToUnlock,
      });
      if (res.ok) onUnlock();
    } catch {
      // user cancelled or unavailable
    }
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center p-6 safe-top safe-bottom"
      style={{ backgroundColor: 'var(--ak-bg)', color: 'var(--ak-text)' }}
    >
      <div className="w-full max-w-xs flex flex-col items-center gap-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="w-14 h-14 rounded-2xl bg-brand-500/15 text-brand-500 flex items-center justify-center">
            <Lock className="w-7 h-7" />
          </div>
          <div className="font-extrabold text-xl tracking-tight">akchadas</div>
          <div className="text-xs opacity-65">{t.settings.enterPinToUnlock}</div>
        </div>

        {/* Dots */}
        <div className="flex items-center gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`w-4 h-4 rounded-full border-2 transition-all ${
                pin.length > idx
                  ? 'bg-brand-500 border-brand-500 scale-110'
                  : 'border-[var(--ak-border)] bg-transparent'
              }`}
            />
          ))}
        </div>

        {error ? <div className="text-xs font-bold text-rose-500 h-4">{error}</div> : <div className="h-4" />}

        {/* Keypad */}
        <div className="grid grid-cols-3 gap-3 w-full">
          {keys.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => pushDigit(k)}
              className="numpad-key h-15 rounded-2xl ak-surface-alt border border-[var(--ak-border)] text-2xl font-bold cursor-pointer num-tabular"
            >
              {k}
            </button>
          ))}
          {isAndroid ? (
            <button
              type="button"
              onClick={handleDeviceAuth}
              className="numpad-key h-15 rounded-2xl bg-brand-500/12 border border-brand-500/30 text-brand-500 flex items-center justify-center cursor-pointer"
              aria-label={t.settings.useDeviceAuth}
            >
              <Fingerprint className="w-6 h-6" />
            </button>
          ) : (
            <div />
          )}
          <button
            type="button"
            onClick={() => pushDigit('0')}
            className="numpad-key h-15 rounded-2xl ak-surface-alt border border-[var(--ak-border)] text-2xl font-bold cursor-pointer num-tabular"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => setPin((p) => p.slice(0, -1))}
            className="numpad-key h-15 rounded-2xl ak-surface-alt border border-[var(--ak-border)] flex items-center justify-center opacity-80 cursor-pointer"
            aria-label="Backspace"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>

        {isAndroid && (
          <button
            type="button"
            onClick={handleDeviceAuth}
            className="text-xs font-bold text-brand-500 hover:underline cursor-pointer"
          >
            {t.settings.useDeviceAuth}
          </button>
        )}
      </div>
    </div>
  );
};

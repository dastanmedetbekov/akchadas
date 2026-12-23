import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { SharedReceiptPayload } from '../../types/budget';

export type RuntimePlatform = 'linux' | 'android' | 'web';

export interface NativeHttpRequest {
  url: string;
  method: string;
  headers?: Record<string, string>;
  bodyBase64?: string;
}

export interface NativeHttpResponse {
  statusCode: number;
  statusMessage: string;
  headers: Record<string, string>;
  bodyBase64: string;
  url: string;
}

export interface NativeHttpPlugin {
  request(options: NativeHttpRequest): Promise<NativeHttpResponse>;
}

export interface WifiServerStatus {
  running: boolean;
  ip: string;
  port: number;
  url: string;
  token: string;
}

export interface WifiSyncPlugin {
  startServer(options: { port: number; token: string }): Promise<WifiServerStatus>;
  stopServer(): Promise<{ running: boolean }>;
  getStatus(): Promise<WifiServerStatus>;
  updateSnapshot(options: { payload: string }): Promise<{ ok: boolean }>;
  consumePendingMerge(): Promise<{ hasPending: boolean; payload?: string }>;
}

export interface ShareReceiptPlugin {
  consumePendingReceipt(): Promise<{
    hasPending: boolean;
    mimeType?: string;
    fileName?: string;
    base64?: string;
    text?: string;
  }>;
  consumePendingWidgetAction?(): Promise<{ hasAction: boolean; action?: string }>;
  addListener(
    eventName: 'receiptReady',
    listenerFunc: (data: SharedReceiptPayload) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'widgetAction',
    listenerFunc: (data: { action: string }) => void
  ): Promise<PluginListenerHandle>;
}

export interface ReminderItem {
  id: number;
  title: string;
  body: string;
  triggerAtMs: number;
}

export interface ReminderPlugin {
  syncReminders(options: { items: ReminderItem[] }): Promise<{ scheduled: number }>;
  clearReminders(): Promise<{ ok: boolean }>;
}

export interface AppLockPlugin {
  authenticateDevice(options: { title: string; subtitle?: string }): Promise<{ ok: boolean; error?: string }>;
}

export interface WidgetBridgePlugin {
  updateWidget(options: { balanceText: string; incomeText: string; expenseText: string; hideBalances: boolean }): Promise<{ ok: boolean }>;
}

export interface QrPayPlugin {
  shareQrImageToBank(options: { base64: string; title?: string }): Promise<{ ok: boolean }>;
  openQrLink(options: { url: string }): Promise<{ ok: boolean }>;
}

export const NativeHttp = registerPlugin<NativeHttpPlugin>('NativeHttp');
export const WifiSyncNative = registerPlugin<WifiSyncPlugin>('WifiSync');
export const ShareReceiptNative = registerPlugin<ShareReceiptPlugin>('ShareReceipt');
export const ReminderNative = registerPlugin<ReminderPlugin>('Reminder');
export const AppLockNative = registerPlugin<AppLockPlugin>('AppLock');
export const WidgetBridgeNative = registerPlugin<WidgetBridgePlugin>('WidgetBridge');
export const QrPayNative = registerPlugin<QrPayPlugin>('QrPay');

declare global {
  interface Window {
    __AKCHADAS_DESKTOP__?: boolean;
    __AKCHADAS_API_BASE__?: string;
  }
}

let cachedPlatform: RuntimePlatform | null = null;

export function detectPlatform(): RuntimePlatform {
  if (cachedPlatform) return cachedPlatform;
  if (typeof window !== 'undefined' && window.__AKCHADAS_DESKTOP__) {
    cachedPlatform = 'linux';
    return cachedPlatform;
  }
  if (Capacitor.isNativePlatform()) {
    cachedPlatform = 'android';
    return cachedPlatform;
  }
  cachedPlatform = 'web';
  return cachedPlatform;
}

export function getDesktopApiBase(): string {
  if (typeof window !== 'undefined' && window.__AKCHADAS_API_BASE__) {
    return window.__AKCHADAS_API_BASE__;
  }
  return '';
}

export async function probeDesktopBackend(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) return false;
  if (typeof window !== 'undefined' && window.__AKCHADAS_DESKTOP__) return true;
  try {
    const res = await fetch(`${getDesktopApiBase()}/api/health`, { method: 'GET' });
    if (res.ok) {
      const data = await res.json();
      if (data && data.app === 'akchadas-linux') {
        window.__AKCHADAS_DESKTOP__ = true;
        cachedPlatform = 'linux';
        return true;
      }
    }
  } catch {
    // not running inside desktop server
  }
  return false;
}

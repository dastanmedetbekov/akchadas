import { Buffer } from 'buffer';
import type { BudgetDocument } from '../../types/budget';
import { mergeBudgetDocuments } from '../../store/mergeEngine';
import {
  detectPlatform,
  getDesktopApiBase,
  NativeHttp,
  WifiSyncNative,
  type WifiServerStatus,
} from './platform';

export async function getWifiServerStatus(): Promise<WifiServerStatus> {
  const platform = detectPlatform();
  if (platform === 'linux') {
    const res = await fetch(`${getDesktopApiBase()}/api/wifi/status`);
    if (res.ok) return (await res.json()) as WifiServerStatus;
  } else if (platform === 'android') {
    return await WifiSyncNative.getStatus();
  }
  return { running: false, ip: '', port: 38421, url: '', token: '' };
}

export async function startWifiServer(port: number, token: string, currentDoc: BudgetDocument): Promise<WifiServerStatus> {
  const platform = detectPlatform();
  if (platform === 'linux') {
    const res = await fetch(`${getDesktopApiBase()}/api/wifi/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ port, token, document: currentDoc }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to start Wi-Fi server');
    return data as WifiServerStatus;
  }
  if (platform === 'android') {
    await WifiSyncNative.updateSnapshot({ payload: JSON.stringify(currentDoc) });
    return await WifiSyncNative.startServer({ port, token });
  }
  throw new Error('Local Wi-Fi server requires Linux Desktop or Android app');
}

export async function stopWifiServer(): Promise<void> {
  const platform = detectPlatform();
  if (platform === 'linux') {
    await fetch(`${getDesktopApiBase()}/api/wifi/stop`, { method: 'POST' });
  } else if (platform === 'android') {
    await WifiSyncNative.stopServer();
  }
}

export async function pushSnapshotToLocalWifiServer(doc: BudgetDocument): Promise<void> {
  const platform = detectPlatform();
  try {
    if (platform === 'android') {
      await WifiSyncNative.updateSnapshot({ payload: JSON.stringify(doc) });
    } else if (platform === 'linux') {
      await fetch(`${getDesktopApiBase()}/api/data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(doc),
      });
    }
  } catch {
    // ignore background snapshot errors
  }
}

export async function pollIncomingWifiMerge(localDoc: BudgetDocument, deviceId: string): Promise<BudgetDocument | null> {
  const platform = detectPlatform();
  try {
    if (platform === 'android') {
      const pending = await WifiSyncNative.consumePendingMerge();
      if (pending.hasPending && pending.payload) {
        const remoteDoc = JSON.parse(pending.payload) as BudgetDocument;
        const merged = mergeBudgetDocuments(localDoc, remoteDoc, deviceId);
        await WifiSyncNative.updateSnapshot({ payload: JSON.stringify(merged.document) });
        return merged.document;
      }
    } else if (platform === 'linux') {
      const res = await fetch(`${getDesktopApiBase()}/api/wifi/poll`);
      if (res.ok) {
        const data = await res.json();
        if (data.hasPending && data.document) {
          const merged = mergeBudgetDocuments(localDoc, data.document as BudgetDocument, deviceId);
          return merged.document;
        }
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export interface WifiSyncResult {
  document: BudgetDocument;
  addedCount: number;
  updatedCount: number;
}

export async function syncWithWifiPeer(
  localDoc: BudgetDocument,
  peerUrl: string,
  peerToken: string,
  deviceId: string
): Promise<WifiSyncResult> {
  const cleanUrl = peerUrl.trim().replace(/\/+$/, '');
  if (!cleanUrl) throw new Error('Peer Wi-Fi URL is required');
  const endpoint = `${cleanUrl}/api/wifi/merge`;
  const platform = detectPlatform();

  let responseText = '';

  if (platform === 'android') {
    const bodyBase64 = Buffer.from(JSON.stringify({ document: localDoc, deviceId }), 'utf8').toString('base64');
    const res = await NativeHttp.request({
      url: endpoint,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Akchadas-Token': peerToken.trim(),
      },
      bodyBase64,
    });
    if (res.statusCode < 200 || res.statusCode >= 300) {
      const errMsg = res.bodyBase64 ? Buffer.from(res.bodyBase64, 'base64').toString('utf8') : `HTTP ${res.statusCode}`;
      throw new Error(`Wi-Fi peer error (${res.statusCode}): ${errMsg}`);
    }
    responseText = Buffer.from(res.bodyBase64, 'base64').toString('utf8');
  } else if (platform === 'linux') {
    const res = await fetch(`${getDesktopApiBase()}/api/wifi/sync-peer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        peerUrl: cleanUrl,
        peerToken: peerToken.trim(),
        document: localDoc,
        deviceId,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.message || 'Wi-Fi sync failed');
    }
    const remoteDoc = data.document as BudgetDocument;
    const merged = mergeBudgetDocuments(localDoc, remoteDoc, deviceId);
    return {
      document: merged.document,
      addedCount: merged.addedCount,
      updatedCount: merged.updatedCount,
    };
  } else {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Akchadas-Token': peerToken.trim(),
      },
      body: JSON.stringify({ document: localDoc, deviceId }),
    });
    if (!res.ok) throw new Error(`Wi-Fi peer error: HTTP ${res.status}`);
    responseText = await res.text();
  }

  const parsed = JSON.parse(responseText);
  const remoteDoc = (parsed.document || parsed) as BudgetDocument;
  const merged = mergeBudgetDocuments(localDoc, remoteDoc, deviceId);
  return {
    document: merged.document,
    addedCount: merged.addedCount,
    updatedCount: merged.updatedCount,
  };
}

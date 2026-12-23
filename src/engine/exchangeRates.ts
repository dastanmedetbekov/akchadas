import { Buffer } from 'buffer';
import { detectPlatform, getDesktopApiBase, NativeHttp } from './sync/platform';

export interface LiveRatesResult {
  rates: Record<string, number>;
  source: string;
  timestamp: number;
}

function roundRate(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 1;
  return val >= 10 ? Math.round(val * 100) / 100 : Math.round(val * 10000) / 10000;
}

async function fetchJsonText(url: string): Promise<string> {
  const platform = detectPlatform();
  if (platform === 'android') {
    const res = await NativeHttp.request({ url, method: 'GET', headers: { Accept: 'application/json' } });
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw new Error(`HTTP ${res.statusCode}`);
    }
    return Buffer.from(res.bodyBase64, 'base64').toString('utf8');
  }
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}

/**
 * Fetches live exchange rates converted to akchadas format:
 * value of 1 unit of foreign currency expressed in `baseCurrency`.
 */
export async function fetchLiveExchangeRates(
  baseCurrency: string,
  targetCodes: string[]
): Promise<LiveRatesResult> {
  const base = baseCurrency.toUpperCase();
  const platform = detectPlatform();

  // On Linux Desktop, proxy through local Python backend (avoids WebKit CORS/TLS quirks)
  if (platform === 'linux') {
    const res = await fetch(`${getDesktopApiBase()}/api/rates?base=${encodeURIComponent(base)}`);
    const data = await res.json();
    if (!res.ok || !data.ok || !data.rates) {
      throw new Error(data.message || 'Could not fetch live exchange rates');
    }
    return normalizeApiRates(base, targetCodes, data.rates, data.source || 'open.er-api.com');
  }

  // Primary: open.er-api.com
  try {
    const text = await fetchJsonText(`https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`);
    const parsed = JSON.parse(text);
    if (parsed && parsed.rates && typeof parsed.rates === 'object') {
      return normalizeApiRates(base, targetCodes, parsed.rates, 'open.er-api.com');
    }
  } catch {
    // fall through to secondary provider
  }

  // Fallback: @fawazahmed0/currency-api via jsDelivr
  const lower = base.toLowerCase();
  const text2 = await fetchJsonText(
    `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${encodeURIComponent(lower)}.json`
  );
  const parsed2 = JSON.parse(text2);
  const map2 = parsed2?.[lower];
  if (!map2 || typeof map2 !== 'object') {
    throw new Error('Invalid exchange rate response');
  }
  const upperMap: Record<string, number> = {};
  for (const [k, v] of Object.entries(map2)) {
    if (typeof v === 'number') upperMap[k.toUpperCase()] = v;
  }
  return normalizeApiRates(base, targetCodes, upperMap, 'currency-api');
}

function normalizeApiRates(
  base: string,
  targetCodes: string[],
  apiRates: Record<string, number>,
  source: string
): LiveRatesResult {
  // apiRates maps FOREIGN -> "units of FOREIGN per 1 BASE"
  // We store FOREIGN -> "units of BASE per 1 FOREIGN" = 1 / apiRates[FOREIGN]
  const out: Record<string, number> = { [base]: 1 };
  for (const code of targetCodes) {
    const up = code.toUpperCase();
    if (up === base) {
      out[up] = 1;
      continue;
    }
    if (up === 'USDT') {
      const usdPerBase = apiRates.USD;
      if (usdPerBase && usdPerBase > 0) out.USDT = roundRate(1 / usdPerBase);
      continue;
    }
    const perBase = apiRates[up];
    if (typeof perBase === 'number' && perBase > 0) {
      out[up] = roundRate(1 / perBase);
    }
  }
  return { rates: out, source, timestamp: Date.now() };
}

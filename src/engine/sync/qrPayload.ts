import type { QRTransferBundle } from '../../types/budget';
import { decryptText, encryptText, type EncryptedEnvelope } from '../../store/mergeEngine';

const PREFIX_PLAIN = 'FPQR1:';
const PREFIX_ENC = 'FPQRE1:';

function utf8ToBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(b64: string): string {
  let padded = b64.replace(/-/g, '+').replace(/_/g, '/');
  while (padded.length % 4 !== 0) padded += '=';
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export async function encodeQRBundle(bundle: QRTransferBundle, pin?: string): Promise<string> {
  const json = JSON.stringify(bundle);
  if (pin && pin.trim().length > 0) {
    const env = await encryptText(json, pin.trim());
    return PREFIX_ENC + utf8ToBase64Url(JSON.stringify(env));
  }
  return PREFIX_PLAIN + utf8ToBase64Url(json);
}

export function isEncryptedQRPayload(raw: string): boolean {
  return raw.trim().startsWith(PREFIX_ENC);
}

export function isValidQRPayload(raw: string): boolean {
  const t = raw.trim();
  return t.startsWith(PREFIX_PLAIN) || t.startsWith(PREFIX_ENC);
}

export async function decodeQRBundle(raw: string, pin?: string): Promise<QRTransferBundle> {
  const trimmed = raw.trim();
  if (trimmed.startsWith(PREFIX_PLAIN)) {
    const json = base64UrlToUtf8(trimmed.slice(PREFIX_PLAIN.length));
    const bundle = JSON.parse(json) as QRTransferBundle;
    if (bundle.v !== 1) throw new Error('UNSUPPORTED_QR_VERSION');
    return bundle;
  }
  if (trimmed.startsWith(PREFIX_ENC)) {
    if (!pin || !pin.trim()) throw new Error('PIN_REQUIRED');
    const envJson = base64UrlToUtf8(trimmed.slice(PREFIX_ENC.length));
    const env = JSON.parse(envJson) as EncryptedEnvelope;
    try {
      const plain = await decryptText(env, pin.trim());
      const bundle = JSON.parse(plain) as QRTransferBundle;
      if (bundle.v !== 1) throw new Error('UNSUPPORTED_QR_VERSION');
      return bundle;
    } catch {
      throw new Error('INVALID_PIN');
    }
  }
  throw new Error('INVALID_QR_FORMAT');
}

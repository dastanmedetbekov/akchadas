import type { BudgetDocument, SyncEntity } from '../types/budget';

function mergeEntityList<T extends SyncEntity>(local: T[], remote: T[]): { merged: T[]; added: number; updated: number } {
  const map = new Map<string, T>();
  let added = 0;
  let updated = 0;

  for (const item of local) {
    map.set(item.id, item);
  }

  for (const rItem of remote) {
    const existing = map.get(rItem.id);
    if (!existing) {
      map.set(rItem.id, rItem);
      added++;
    } else if ((rItem.updatedAt || 0) > (existing.updatedAt || 0)) {
      map.set(rItem.id, rItem);
      updated++;
    }
  }

  return { merged: Array.from(map.values()), added, updated };
}

export interface MergeSummary {
  document: BudgetDocument;
  addedCount: number;
  updatedCount: number;
}

export function mergeBudgetDocuments(local: BudgetDocument, remote: BudgetDocument, deviceId: string): MergeSummary {
  const accounts = mergeEntityList(local.accounts || [], remote.accounts || []);
  const categories = mergeEntityList(local.categories || [], remote.categories || []);
  const transactions = mergeEntityList(local.transactions || [], remote.transactions || []);
  const budgets = mergeEntityList(local.budgets || [], remote.budgets || []);
  const recurring = mergeEntityList(local.recurring || [], remote.recurring || []);
  const goals = mergeEntityList(local.goals || [], remote.goals || []);
  const debts = mergeEntityList(local.debts || [], remote.debts || []);
  const savedQrs = mergeEntityList(local.savedQrs || [], remote.savedQrs || []);
  const quickTemplates = mergeEntityList(local.quickTemplates || [], remote.quickTemplates || []);

  const mergedRules = {
    ...(local.preferences?.merchantRules || {}),
    ...(remote.preferences?.merchantRules || {}),
  };

  const basePrefs =
    (remote.preferences?.updatedAt || 0) > (local.preferences?.updatedAt || 0)
      ? { ...local.preferences, ...remote.preferences }
      : local.preferences;

  const preferences = {
    ...basePrefs,
    merchantRules: mergedRules,
  };

  const mergedDoc: BudgetDocument = {
    schemaVersion: Math.max(local.schemaVersion || 2, remote.schemaVersion || 2),
    lastModifiedAt: Math.max(local.lastModifiedAt || 0, remote.lastModifiedAt || 0, Date.now()),
    lastModifiedBy: deviceId,
    preferences,
    accounts: accounts.merged,
    categories: categories.merged,
    transactions: transactions.merged,
    budgets: budgets.merged,
    recurring: recurring.merged,
    goals: goals.merged,
    debts: debts.merged,
    savedQrs: savedQrs.merged,
    quickTemplates: quickTemplates.merged,
  };

  return {
    document: mergedDoc,
    addedCount:
      accounts.added +
      categories.added +
      transactions.added +
      budgets.added +
      recurring.added +
      goals.added +
      debts.added +
      savedQrs.added +
      quickTemplates.added,
    updatedCount:
      accounts.updated +
      categories.updated +
      transactions.updated +
      budgets.updated +
      recurring.updated +
      goals.updated +
      debts.updated +
      savedQrs.updated +
      quickTemplates.updated,
  };
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function fromBase64(str: string): Uint8Array {
  const binary = atob(str);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 100000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export interface EncryptedEnvelope {
  akchadasEncrypted?: true;
  finpulseEncrypted?: true;
  v: 1;
  salt: string;
  iv: string;
  data: string;
}

export async function encryptText(plainText: string, passphrase: string): Promise<EncryptedEnvelope> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const encoded = new TextEncoder().encode(plainText);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return {
    akchadasEncrypted: true,
    v: 1,
    salt: toBase64(salt),
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(cipher)),
  };
}

export async function decryptText(envelope: EncryptedEnvelope, passphrase: string): Promise<string> {
  const salt = fromBase64(envelope.salt);
  const iv = fromBase64(envelope.iv);
  const cipher = fromBase64(envelope.data);
  const key = await deriveKey(passphrase, salt);
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, cipher as BufferSource);
  return new TextDecoder().decode(plainBuf);
}

export async function serializeDocumentForSync(doc: BudgetDocument, passphrase?: string): Promise<string> {
  const json = JSON.stringify(doc, null, 2);
  if (passphrase && passphrase.trim().length > 0) {
    const env = await encryptText(json, passphrase.trim());
    return JSON.stringify(env, null, 2);
  }
  return json;
}

export async function deserializeDocumentFromSync(raw: string, passphrase?: string): Promise<BudgetDocument> {
  const parsed = JSON.parse(raw);
  if (parsed && (parsed.akchadasEncrypted === true || parsed.finpulseEncrypted === true)) {
    if (!passphrase || !passphrase.trim()) {
      throw new Error('ENCRYPTED_NO_KEY');
    }
    const decrypted = await decryptText(parsed as EncryptedEnvelope, passphrase.trim());
    return JSON.parse(decrypted) as BudgetDocument;
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.transactions)) {
    throw new Error('INVALID_LEDGER_FORMAT');
  }
  return parsed as BudgetDocument;
}

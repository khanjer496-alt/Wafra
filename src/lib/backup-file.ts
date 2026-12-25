// Portable backups contain the existing store export only. The v2 envelope
// fixes its algorithms and costs in code. No file controls the amount of KDF
// work and no financial details, counts or dates live outside the ciphertext.
import { gcm } from '@noble/ciphers/aes.js';
import { scryptAsync } from '@noble/hashes/scrypt.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { base64 } from '@scure/base';
import { getRandomValues } from 'expo-crypto';
import type { AppState } from '@/lib/types';

const MiB = 1024 * 1024;
export const BACKUP_FILE_LIMIT = 32 * MiB;
const MAX_PRIVATE_BYTES = 16 * MiB;
const TAG_BYTES = 16;
const PROFILE = { app: 'wafra', version: 2, cipher: 'aes-256-gcm', kdf: 'scrypt-32768-8-3' } as const;
const SCRYPT = { N: 32768, r: 8, p: 3, dkLen: 32, maxmem: 34 * MiB, asyncTick: 8 };

type ParseRestore = (content: string) => Partial<Omit<AppState, 'hydrated'>> | null;
type LockedFile = { kind: 'locked'; salt: string; nonce: string; ciphertext: string };
export type BackupPreview = {
  kind: 'preview'; content: string; exportedAt: string | null;
  accounts: number; transactions: number; bills: number;
  firstDate: string | null; lastDate: string | null;
};
/** A real Wafra backup whose contents this version will not restore. Said on its
 * own: calling it a wrong password, or not a backup, invites someone to throw
 * away the only copy of their data. */
type RefusedFile = { kind: 'refused' };
const REFUSED: RefusedFile = { kind: 'refused' };
export type BackupFile = LockedFile | BackupPreview | RefusedFile;

export class BackupTooLargeError extends Error {}
export function validBackupPassword(password: string): boolean {
  return password.length <= 256 && Array.from(password.trim()).length >= 12 &&
    !/[\r\n\uD800-\uDFFF]/u.test(password);
}

// Chunk by a multiple of three to avoid internal padding. @scure/base's JS
// fallback uses temporary number arrays, which must stay small on phones.
const BLOCK = 12 * 1024;
function encodeBody(bytes: Uint8Array): string {
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += BLOCK) chunks.push(base64.encode(bytes.subarray(i, i + BLOCK)));
  return chunks.join('');
}

function decodeBody(text: string): Uint8Array {
  const length = text.length / 4 * 3 - (text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0);
  if (length > MAX_PRIVATE_BYTES + TAG_BYTES || length <= TAG_BYTES) throw new Error('Invalid backup length');
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i += BLOCK) {
    const chunk = text.slice(i / 3 * 4, (i + BLOCK) / 3 * 4);
    bytes.set(base64.decode(chunk), i);
  }
  return bytes;
}

async function deriveKey(password: string, salt: string): Promise<Uint8Array> {
  if (!validBackupPassword(password)) throw new Error('Invalid password');
  const secret = utf8ToBytes(password);
  try {
    // Give the progress indicator a frame before starting the async KDF.
    await new Promise<void>(resolve => setTimeout(resolve, 32));
    return await scryptAsync(secret, hexToBytes(salt), SCRYPT);
  } finally {
    secret.fill(0);
  }
}

const header = (salt: string, nonce: string) => ({ ...PROFILE, salt, nonce });
const aad = (salt: string, nonce: string) => utf8ToBytes(JSON.stringify(header(salt, nonce)));

export async function encryptBackup(content: string, password: string): Promise<string> {
  if (content.length > MAX_PRIVATE_BYTES) throw new BackupTooLargeError();
  const salt = bytesToHex(getRandomValues(new Uint8Array(16)));
  const nonce = bytesToHex(getRandomValues(new Uint8Array(12)));
  const plaintext = new TextEncoder().encode(content);
  let key: Uint8Array | undefined;
  try {
    if (plaintext.length > MAX_PRIVATE_BYTES) throw new BackupTooLargeError();
    key = await deriveKey(password, salt);
    const bytes = gcm(key, hexToBytes(nonce), aad(salt, nonce)).encrypt(plaintext);
    return JSON.stringify({ ...header(salt, nonce), ciphertext: encodeBody(bytes) });
  } finally {
    key?.fill(0);
    plaintext.fill(0);
  }
}

/** Validate with the store's actual restore code, then count the migrated
 * rows. The exact same immutable string is passed to the final restore. */
function preview(content: string, exportedAt: unknown, parse: ParseRestore): BackupPreview | null {
  const state = parse(content);
  if (!state?.transactions) return null;
  let firstDate: string | null = null;
  let lastDate: string | null = null;
  for (const { date } of state.transactions) {
    if (firstDate === null || date < firstDate) firstDate = date;
    if (lastDate === null || date > lastDate) lastDate = date;
  }
  return {
    kind: 'preview', content, firstDate, lastDate, accounts: state.accounts?.length ?? 0,
    transactions: state.transactions.length, bills: state.bills?.length ?? 0,
    exportedAt: typeof exportedAt === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(exportedAt) &&
      Number.isFinite(Date.parse(exportedAt)) && new Date(exportedAt).toISOString() === exportedAt ? exportedAt : null,
  };
}

export function readBackupFile(content: string, parse: ParseRestore): BackupFile | null {
  if (typeof content !== 'string' || content.length > BACKUP_FILE_LIMIT) return null;
  try {
    const file = JSON.parse(content);
    if (!file || file.app !== PROFILE.app) return null;
    // Written by a later Wafra, in a shape this one does not know.
    if (Number.isInteger(file.version) && file.version > PROFILE.version) return REFUSED;
    if (file.version !== PROFILE.version) {
      if (['cipher', 'kdf', 'salt', 'nonce', 'ciphertext'].some(key => key in file)) return null;
      if (!file.data || typeof file.data !== 'object' || !('transactions' in file.data)) return null;
      return preview(content, file.exportedAt, parse) ?? REFUSED;
    }
    const { salt, nonce, ciphertext } = file;
    if (file.cipher !== PROFILE.cipher || file.kdf !== PROFILE.kdf || Object.keys(file).length !== 7 ||
      typeof salt !== 'string' || !/^[a-f0-9]{32}$/.test(salt) ||
      typeof nonce !== 'string' || !/^[a-f0-9]{24}$/.test(nonce) ||
      typeof ciphertext !== 'string' || ciphertext.length < 24 || ciphertext.length % 4 !== 0 ||
      ciphertext.length > 4 * Math.ceil((MAX_PRIVATE_BYTES + TAG_BYTES) / 3) ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(ciphertext)) return null;
    return { kind: 'locked', salt, nonce, ciphertext };
  } catch {
    return null;
  }
}

export async function unlockBackup(
  file: LockedFile, password: string, parse: ParseRestore,
): Promise<BackupPreview | RefusedFile | null> {
  let key: Uint8Array | undefined;
  let plaintext: Uint8Array;
  try {
    const bytes = decodeBody(file.ciphertext);
    key = await deriveKey(password, file.salt);
    plaintext = gcm(key, hexToBytes(file.nonce), aad(file.salt, file.nonce)).decrypt(bytes);
  } catch {
    // A wrong password and a damaged or modified file give the same answer.
    return null;
  } finally {
    key?.fill(0);
  }
  try {
    // It opened, so the password was right. Anything wrong from here is the
    // content, and the person must not be sent back to the password.
    const result = readBackupFile(new TextDecoder().decode(plaintext), parse);
    return result?.kind === 'preview' ? result : REFUSED;
  } finally {
    plaintext.fill(0);
  }
}

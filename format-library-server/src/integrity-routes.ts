import { keySerialsAreValid, verifyKeyAttestation, verifyKeySignature, verifyPlayIntegrity } from './attestation';
import type { AttestationEnv } from './attestation';

export type IntegrityAction = 'register' | 'contribute' | 'demote';
export interface IntegrityEnvelope {
  kid: string;
  token: string;
  signature: string;
  body: string;
}
type IntegrityEnv = AttestationEnv & { DB: D1Database };
type Enrollment = { spki: string; serials: string };

export const integrityVerifier = { keySerialsAreValid, verifyKeyAttestation, verifyKeySignature, verifyPlayIntegrity };
export type IntegrityVerifier = typeof integrityVerifier;

const encoder = new TextEncoder();
const base64url = /^[A-Za-z0-9_-]+$/u;
const keyId = /^[A-Za-z0-9_-]{43}$/u;
const challengeFormat = /^(\d{10})-([a-f0-9]{32})-([a-f0-9]{64})$/u;
const hashHex = (bytes: ArrayBuffer | Uint8Array): string =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
const digest = (value: string) => crypto.subtle.digest('SHA-256', encoder.encode(value));
const digestUrl = async (value: string) =>
  btoa(String.fromCharCode(...new Uint8Array(await digest(value)))).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');

const CHALLENGE_TTL = 5 * 60;
export const KEY_TTL = 90 * 86_400;

export function validKeyId(value: unknown): value is string {
  return typeof value === 'string' && keyId.test(value);
}

export function validEnvelope(value: Record<string, unknown> | null): IntegrityEnvelope | null {
  if (!value) return null;
  const { kid, token, signature, body } = value;
  if (!validKeyId(kid) || typeof token !== 'string' || token.length < 20 || token.length > 16_384 ||
    typeof signature !== 'string' || signature.length < 8 || signature.length > 120 || !base64url.test(signature) ||
    typeof body !== 'string' || !body.length) return null;
  return { kid, token, signature, body };
}

type Mac = (value: string) => Promise<string>;

export async function issueKeyChallenge(mac: Mac, now: number): Promise<string> {
  const prefix = `${now + CHALLENGE_TTL}-${hashHex(crypto.getRandomValues(new Uint8Array(16)))}`;
  return `${prefix}-${await mac(`challenge\u0000${prefix}`)}`;
}

async function validChallenge(mac: Mac, challenge: string, now: number): Promise<boolean> {
  const match = challengeFormat.exec(challenge);
  if (!match || Number(match[1]) <= now || Number(match[1]) > now + CHALLENGE_TTL) return false;
  const expected = await mac(`challenge\u0000${match[1]}-${match[2]}`);
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ match[3].charCodeAt(i);
  return diff === 0;
}

const transcript = (action: IntegrityAction, envelope: IntegrityEnvelope) =>
  `wafra-format-library:v2\n${action}\n${envelope.kid}\n${envelope.body}`;

async function verifyRequest(env: IntegrityEnv, verifier: IntegrityVerifier, action: IntegrityAction, envelope: IntegrityEnvelope,
  spki: string, now: number): Promise<boolean> {
  const message = transcript(action, envelope);
  if (!(await verifier.verifyKeySignature(spki, message, envelope.signature)) ||
    !(await verifier.verifyPlayIntegrity(env, envelope.token, await digestUrl(message)))) return false;
  // Standard Play tokens also have replay protection. D1 consumes the exact
  // token once even if two requests verify concurrently on different isolates.
  const used = await env.DB.prepare(
    'INSERT OR IGNORE INTO fl_used_integrity_tokens (digest, expires_at) VALUES (?1, ?2) RETURNING digest',
  ).bind(hashHex(await digest(envelope.token)), now + CHALLENGE_TTL * 2).first();
  return used !== null;
}

const enrollmentId = (mac: Mac, kid: string) => mac(`key\u0000${kid}`);

export async function keyRegistered(env: IntegrityEnv, mac: Mac, kid: string, now: number): Promise<boolean> {
  return Boolean(await env.DB.prepare('SELECT 1 FROM fl_attested_keys WHERE ch = ?1 AND last_seen >= ?2 AND valid_until > ?3')
    .bind(await enrollmentId(mac, kid), now - KEY_TTL, now).first());
}

export async function registerKey(env: IntegrityEnv, verifier: IntegrityVerifier, mac: Mac, envelope: IntegrityEnvelope,
  body: Record<string, unknown> | null, now: number, startMaintenance: () => Promise<void>): Promise<boolean> {
  const { challenge, certificates } = body ?? {};
  if (typeof challenge !== 'string' || !Array.isArray(certificates) || certificates.length < 2 ||
    certificates.length > 8 || !certificates.every((cert) => typeof cert === 'string' && cert.length <= 6_144) ||
    !(await validChallenge(mac, challenge, now))) return false;

  const key = await verifier.verifyKeyAttestation(env, certificates, challenge, envelope.kid);
  if (!key || !(await verifyRequest(env, verifier, 'register', envelope, key.spki, now))) return false;
  await startMaintenance();
  const ch = await enrollmentId(mac, envelope.kid);
  const challengeHash = await mac(`used-challenge\u0000${challenge}`);
  const row = await env.DB.prepare(
    `INSERT OR IGNORE INTO fl_attested_keys (ch, spki, serials, challenge, valid_until, last_seen)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6) RETURNING ch`,
  ).bind(ch, key.spki, JSON.stringify(key.serials), challengeHash, key.validUntil, now).first();
  return row !== null;
}

export async function authorizeContributor(env: IntegrityEnv, verifier: IntegrityVerifier, mac: Mac,
  action: 'contribute' | 'demote', envelope: IntegrityEnvelope, now: number): Promise<string | null> {
  const ch = await enrollmentId(mac, envelope.kid);
  const key = await env.DB.prepare(
    'SELECT spki, serials FROM fl_attested_keys WHERE ch = ?1 AND last_seen >= ?2 AND valid_until > ?3',
  ).bind(ch, now - KEY_TTL, now).first<Enrollment>();
  if (!key || !(await verifier.keySerialsAreValid(JSON.parse(key.serials))) ||
    !(await verifyRequest(env, verifier, action, envelope, key.spki, now))) return null;
  await env.DB.prepare('UPDATE fl_attested_keys SET last_seen = ?2 WHERE ch = ?1').bind(ch, now).run();
  return ch;
}

import { fetch } from 'expo/fetch';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

type Action = 'contribute' | 'demote';
type Allowed = () => boolean;
type Transport = (url: string, init: RequestInit) => Promise<Response>;
type Enrollment = { kid: string; certificates: string[] };
type Envelope = { kid: string; token: string; signature: string; body: string };

interface NativeIntegrity {
  keyId(): Promise<string | null>;
  createKey(challenge: string, previousKid: string | null): Promise<Enrollment>;
  authorize(action: Action | 'register', kid: string, body: string): Promise<Envelope>;
  eraseKey(): Promise<void>;
}

const nativeIntegrity = () => Platform.OS === 'android'
  ? requireOptionalNativeModule<NativeIntegrity>('WafraFormatIntegrity') : null;
const defaultTransport: Transport = (url, init) => fetch(url, init) as unknown as Promise<Response>;
const endpoint = (url: string) => url.replace(/\/+$/u, '');
const keyIdPattern = /^[A-Za-z0-9_-]{43}$/u;
const challengePattern = /^[A-Za-z0-9._~-]{16,128}$/u;
const requestTimeoutMs = 15_000;
const retryDelayMs = 30_000;

let registered: { base: string; kid: string } | null = null;
let enrolling: { base: string; result: Promise<string | null> } | null = null;
let erasing: Promise<void> | null = null;
let generation = 0;
let retryAt = 0;

async function post<T>(
  transport: Transport,
  url: string,
  body: string,
  allowed: Allowed,
  decode: (response: Response) => T | Promise<T>,
): Promise<T | null> {
  if (!allowed()) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), requestTimeoutMs);
  try {
    const response = await transport(url, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
      body,
    });
    return response.ok && allowed() ? await decode(response) : null;
  } finally {
    clearTimeout(timer);
  }
}

async function enroll(
  native: NativeIntegrity, base: string, allowed: Allowed, transport: Transport,
): Promise<string | null> {
  if (!allowed()) return null;
  const previousKid = await native.keyId();
  if (!allowed()) return null;
  if (previousKid !== null) {
    if (!keyIdPattern.test(previousKid)) return null;
    const status = await post(transport, `${base}/v1/key-status`, JSON.stringify({ kid: previousKid }), allowed,
      async (response) => (await response.json()) as { registered?: unknown } | null);
    // A failed status check is not grounds to replace an existing hardware key.
    if (status?.registered === true) return previousKid;
    if (status?.registered !== false) return null;
  }

  const response = await post(transport, `${base}/v1/key-challenge`, '{}', allowed,
    async (result) => (await result.json()) as { challenge?: unknown } | null);
  const challenge = response?.challenge;
  if (typeof challenge !== 'string' || !challengePattern.test(challenge) || !allowed()) return null;
  const { kid, certificates } = await native.createKey(challenge, previousKid);
  if (!allowed() || !keyIdPattern.test(kid)) return null;
  const body = JSON.stringify({ challenge, certificates });
  const envelope = await native.authorize('register', kid, body);
  const created = await post(transport, `${base}/v1/register`, JSON.stringify(envelope), allowed, () => true);
  return created ? kid : null;
}

function registeredKey(native: NativeIntegrity, base: string, allowed: Allowed, transport: Transport): Promise<string | null> {
  if (registered?.base === base) return Promise.resolve(registered.kid);
  if (enrolling) return enrolling.base === base ? enrolling.result : Promise.resolve(null);

  const result = enroll(native, base, allowed, transport).then((kid) => {
    if (!kid || !allowed()) return null;
    registered = { base, kid };
    return kid;
  }).finally(() => { enrolling = null; });
  enrolling = { base, result };
  return result;
}

/** Prepare a new, request-bound integrity proof. A disabled or unavailable proof stays queued locally. */
export async function authorizeFormatLibraryRequest(
  baseUrl: string,
  action: Action,
  body: string,
  allowed: Allowed = () => true,
  transport: Transport = defaultTransport,
): Promise<string | null> {
  const activeGeneration = generation;
  const canShare = () => !erasing && activeGeneration === generation && allowed();
  try {
    const base = endpoint(baseUrl);
    if (!base.startsWith('https://') || Date.now() < retryAt || !canShare()) return null;
    const native = nativeIntegrity();
    if (!native) return null;
    const kid = await registeredKey(native, base, canShare, transport);
    if (!canShare()) return null;
    if (!kid) {
      retryAt = Date.now() + retryDelayMs;
      return null;
    }
    const envelope = await native.authorize(action, kid, body);
    return canShare() ? JSON.stringify(envelope) : null;
  } catch {
    // One failed enrollment or Play request must not trigger retries for every queued pattern.
    if (activeGeneration === generation && !erasing) retryAt = Date.now() + retryDelayMs;
    return null;
  }
}

/** Forget the local registration check after a server rejection. Keep the key until its status is known. */
export function forgetFormatLibraryRegistration(baseUrl: string): void {
  if (registered?.base === endpoint(baseUrl)) registered = null;
}

export function eraseFormatLibraryIntegrityKey(): Promise<void> {
  if (erasing) return erasing;
  generation++;
  registered = null;
  retryAt = 0;
  erasing = (async () => {
    // A queued native key creation must finish before the key is deleted.
    await enrolling?.result.catch(() => null);
    await nativeIntegrity()?.eraseKey();
  })().finally(() => { erasing = null; });
  return erasing;
}

import { BitString, Boolean as AsnBoolean, Constructed, Enumerated, fromDER, Integer, OctetString, Sequence, Set as AsnSet } from 'asn1js';
import type { AsnType } from 'asn1js';
import { BasicConstraints, Certificate, CertificateChainValidationEngine, CryptoEngine } from 'pkijs';

export interface AttestationEnv {
  PLAY_INTEGRITY_SERVICE_ACCOUNT?: string;
  PLAY_INTEGRITY_SIGNERS?: string;
}

const PACKAGE_NAME = 'app.wafra.android';
const PLAY_SCOPE = 'https://www.googleapis.com/auth/playintegrity';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_DECODE_URL = `https://playintegrity.googleapis.com/v1/${PACKAGE_NAME}:decodeIntegrityToken`;
const REVOCATION_URL = 'https://android.googleapis.com/attestation/status';
const KEY_DESCRIPTION_OID = '1.3.6.1.4.1.11129.2.1.17';
const PROVISIONING_OID = '1.3.6.1.4.1.11129.2.1.30';
const BASIC_CONSTRAINTS_OID = '2.5.29.19';
const KEY_USAGE_OID = '2.5.29.15';
const MAX_CHAIN_CERTIFICATES = 6;
const CHALLENGE = /^[A-Za-z0-9_-]{22,160}$/u;
const SHA256_BASE64URL = /^[A-Za-z0-9_-]{43}$/u;
const SERIAL = /^(?:0|[1-9a-f][0-9a-f]{0,39})$/u;
const PKCS8_PEM = /^-----BEGIN PRIVATE KEY-----\s+([A-Za-z0-9+/=\r\n]+)\s*-----END PRIVATE KEY-----\s*$/u;
const textEncoder = new TextEncoder();
const strictUtf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/u.test(value)) throw new Error('Invalid Base64');
  return Uint8Array.from(atob(value.replace(/-/gu, '+').replace(/_/gu, '/')), (char) => char.charCodeAt(0));
}

function base64Url(data: Uint8Array): string {
  return btoa(Array.from(data, (byte) => String.fromCharCode(byte)).join(''))
    .replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
}

function hex(data: Uint8Array): string {
  return Array.from(data, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function canonicalDigest(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  const unseparated = value.replace(/:/gu, '').toLowerCase();
  if (/^[0-9a-f]{64}$/u.test(unseparated)) return unseparated;
  try {
    const bytes = decodeBase64(value);
    if (bytes.length === 32) return hex(bytes);
  } catch {
    return;
  }
}

function signerSet(config: string | undefined): ReadonlySet<string> {
  return new Set((config ?? '').split(',').flatMap((value) => {
    const digest = canonicalDigest(value.trim());
    return digest ? [digest] : [];
  }));
}

function digestAllowed(signers: ReadonlySet<string>, value: unknown): boolean {
  const digest = canonicalDigest(value);
  return digest !== undefined && signers.has(digest);
}

/** Apply the same app, package, signer and device checks to every Google verdict. */
export function validPlayVerdict(result: unknown, requestHash: string, signers: string, now = Date.now()): boolean {
  const payload = object(object(result)?.tokenPayloadExternal);
  const request = object(payload?.requestDetails);
  const app = object(payload?.appIntegrity);
  const device = object(payload?.deviceIntegrity);
  const account = object(payload?.accountDetails);
  const allowed = signerSet(signers);
  const timestampMs = request?.timestampMillis;
  const timestamp = typeof timestampMs === 'string' && /^\d{13}$/u.test(timestampMs) ? Number(timestampMs) : NaN;
  return SHA256_BASE64URL.test(requestHash) &&
    request?.requestPackageName === PACKAGE_NAME &&
    request?.requestHash === requestHash &&
    timestamp >= now - 120_000 && timestamp <= now + 15_000 &&
    app?.packageName === PACKAGE_NAME &&
    app.appRecognitionVerdict === 'PLAY_RECOGNIZED' &&
    typeof app.versionCode === 'string' && /^[1-9]\d{0,9}$/u.test(app.versionCode) &&
    Array.isArray(app.certificateSha256Digest) && app.certificateSha256Digest.length > 0 &&
    app.certificateSha256Digest.every((value) => digestAllowed(allowed, value)) &&
    account?.appLicensingVerdict === 'LICENSED' &&
    Array.isArray(device?.deviceRecognitionVerdict) &&
    device.deviceRecognitionVerdict.includes('MEETS_DEVICE_INTEGRITY');
}

let cachedToken: { credentials: string; token: string; expiresAt: number } | undefined;

async function googleAccessToken(credentials: string): Promise<string | undefined> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken?.credentials === credentials && cachedToken.expiresAt > now + 60) return cachedToken.token;
  const account = object(JSON.parse(credentials));
  const email = account?.client_email;
  const pem = typeof account?.private_key === 'string' ? PKCS8_PEM.exec(account.private_key) : null;
  if (account?.type !== 'service_account' || typeof email !== 'string' || !email.endsWith('.iam.gserviceaccount.com') || !pem) return;

  // The signed JWT can only be exchanged at Google's fixed token URL.
  const header = base64Url(textEncoder.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = base64Url(textEncoder.encode(JSON.stringify({
    iss: email, scope: PLAY_SCOPE, aud: GOOGLE_TOKEN_URL, iat: now, exp: now + 3600,
  })));
  const message = `${header}.${claims}`;
  const key = await crypto.subtle.importKey('pkcs8', decodeBase64(pem[1].replace(/\s+/gu, '')),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, textEncoder.encode(message));
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${message}.${base64Url(new Uint8Array(signature))}`,
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) return;
  const result = object(await response.json());
  if (typeof result?.access_token !== 'string' || !/^Bearer$/iu.test(String(result.token_type)) ||
      typeof result.expires_in !== 'number' || !Number.isSafeInteger(result.expires_in) || result.expires_in <= 0) return;
  cachedToken = { credentials, token: result.access_token, expiresAt: now + Math.min(result.expires_in, 3600) };
  return result.access_token;
}

export async function verifyPlayIntegrity(env: AttestationEnv, token: string, requestHash: string): Promise<boolean> {
  if (!env.PLAY_INTEGRITY_SERVICE_ACCOUNT || !signerSet(env.PLAY_INTEGRITY_SIGNERS).size ||
      !SHA256_BASE64URL.test(requestHash) || token.length < 16 || token.length > 16_384 ||
      !/^[A-Za-z0-9_.=+/\-]+$/u.test(token)) return false;
  try {
    const accessToken = await googleAccessToken(env.PLAY_INTEGRITY_SERVICE_ACCOUNT);
    if (!accessToken) return false;
    const response = await fetch(GOOGLE_DECODE_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ integrity_token: token }),
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
    });
    if (response.status === 401) cachedToken = undefined;
    return response.ok && validPlayVerdict(await response.json(), requestHash, env.PLAY_INTEGRITY_SIGNERS ?? '');
  } catch {
    return false;
  }
}

let cachedRevocations: { serials: ReadonlySet<string>; expiresAt: number } | undefined;

/** Check one chain, or a whole internal cohort, against one revocation snapshot. */
export async function keySerialsAreValid(serials: string[], additionalChains: string[][] = []): Promise<boolean> {
  if (additionalChains.length > 99) return false;
  const chains = [serials, ...additionalChains];
  if (!chains.every((chain) => Array.isArray(chain) && chain.length >= 2 && chain.length <= MAX_CHAIN_CERTIFICATES &&
      chain.every((serial) => typeof serial === 'string' && SERIAL.test(serial)))) return false;

  try {
    const now = Date.now();
    let suspended = cachedRevocations && cachedRevocations.expiresAt > now ? cachedRevocations.serials : undefined;
    if (!suspended) {
      // Each request fetches at most once. Only parsed data crosses request contexts.
      const response = await fetch(REVOCATION_URL, { redirect: 'error', signal: AbortSignal.timeout(8_000) });
      if (!response.ok) return false;
      const entries = object(object(await response.json())?.entries);
      if (!entries) return false;
      // Only non-valid serials appear in this list. Treat any listed status as invalid.
      suspended = new Set(Object.keys(entries));
      const ttl = Number(/(?:^|,)\s*max-age=(\d+)/iu.exec(response.headers.get('cache-control') ?? '')?.[1] ?? 0);
      const age = Number(response.headers.get('age') ?? 0);
      if (Number.isFinite(age) && age >= 0 && ttl > age) {
        cachedRevocations = { serials: suspended, expiresAt: now + Math.min(ttl - age, 3_600) * 1000 };
      }
    }
    const revocations = suspended;
    return chains.every((chain) => chain.every((serial) => !revocations.has(serial)));
  } catch {
    return false;
  }
}

function strictDer(bytes: ArrayBuffer | Uint8Array, maxDepth = 16): AsnType | undefined {
  const { offset, result } = fromDER(bytes, { maxDepth, maxNodes: 512, maxContentLength: 6000 });
  return offset === bytes.byteLength ? result : undefined;
}

function explicitTags(sequence: AsnType): ReadonlyMap<number, AsnType> | undefined {
  if (!(sequence instanceof Sequence)) return;
  const tags = new Map<number, AsnType>();
  for (const node of sequence.valueBlock.value) {
    if (!(node instanceof Constructed) || node.idBlock.tagClass !== 3 ||
        node.valueBlock.value.length !== 1 || tags.has(node.idBlock.tagNumber)) return;
    tags.set(node.idBlock.tagNumber, node.valueBlock.value[0]);
  }
  return tags;
}

function isInteger(value: AsnType | undefined, expected: number): boolean {
  return value instanceof Integer && !(value instanceof Enumerated) && !value.valueBlock.isHexOnly && value.valueBlock.valueDec === expected;
}

function isIntegerSet(value: AsnType | undefined, expected: number): boolean {
  return value instanceof AsnSet && value.valueBlock.value.length === 1 && isInteger(value.valueBlock.value[0], expected);
}

function hardwareLevel(value: AsnType): boolean {
  return value instanceof Enumerated && !value.valueBlock.isHexOnly &&
    (value.valueBlock.valueDec === 1 || value.valueBlock.valueDec === 2);
}

function isWafraApplication(value: AsnType | undefined, signers: ReadonlySet<string>): boolean {
  if (!(value instanceof OctetString)) return false;
  const app = strictDer(value.getValue());
  if (!(app instanceof Sequence) || app.valueBlock.value.length !== 2) return false;
  const [packages, digests] = app.valueBlock.value;
  if (!(packages instanceof AsnSet) || packages.valueBlock.value.length !== 1 ||
      !(digests instanceof AsnSet) || digests.valueBlock.value.length === 0) return false;
  const pkg = packages.valueBlock.value[0];
  if (!(pkg instanceof Sequence) || pkg.valueBlock.value.length !== 2) return false;
  const [name, version] = pkg.valueBlock.value;
  return name instanceof OctetString && strictUtf8.decode(name.getValue()) === PACKAGE_NAME &&
    version instanceof Integer && !(version instanceof Enumerated) && version.toBigInt() > 0n &&
    digests.valueBlock.value.every((digest) => digest instanceof OctetString &&
      digest.getValue().byteLength === 32 && signers.has(hex(new Uint8Array(digest.getValue()))));
}

function verifiedBoot(value: AsnType | undefined): boolean {
  if (!(value instanceof Sequence) || value.valueBlock.value.length < 3 || value.valueBlock.value.length > 4) return false;
  const [bootKey, locked, state, bootHash] = value.valueBlock.value;
  return bootKey instanceof OctetString && new Uint8Array(bootKey.getValue()).some((byte) => byte !== 0) &&
    locked instanceof AsnBoolean && locked.valueBlock.value &&
    state instanceof Enumerated && !state.valueBlock.isHexOnly && state.valueBlock.valueDec === 0 &&
    (bootHash === undefined || bootHash instanceof OctetString);
}

/** Interpret only the Google-signed attestation extension, never a client-reported property. */
export function validKeyDescription(extension: ArrayBuffer | Uint8Array, challenge: string, signers: string): boolean {
  try {
    const data = strictDer(extension);
    if (!(data instanceof Sequence) || data.valueBlock.value.length !== 8) return false;
    const [attVersion, attLevel, keyVersion, keyLevel, nonce, uniqueId, softwareList, hardwareList] = data.valueBlock.value;
    if (!(attVersion instanceof Integer) || !(keyVersion instanceof Integer) || !hardwareLevel(attLevel) || !hardwareLevel(keyLevel) ||
        !(nonce instanceof OctetString) || !CHALLENGE.test(challenge) ||
        strictUtf8.decode(nonce.getValue()) !== challenge ||
        !(uniqueId instanceof OctetString) || uniqueId.getValue().byteLength !== 0) return false;
    const software = explicitTags(softwareList);
    const hardware = explicitTags(hardwareList);
    if (!hardware || !software || hardware.has(600) || software.has(600) || hardware.has(709)) return false;
    // Reject attested serial, IMEI, MEID or second IMEI. The protocol uses an app-scoped public key.
    if ([713, 714, 715, 720, 723].some((id) => hardware.has(id) || software.has(id))) return false;
    return isIntegerSet(hardware.get(1), 2) &&   // SIGN
      isInteger(hardware.get(2), 3) &&            // EC
      isInteger(hardware.get(3), 256) &&          // key size
      isIntegerSet(hardware.get(5), 4) &&         // SHA-256
      isInteger(hardware.get(10), 1) &&           // P-256
      isInteger(hardware.get(702), 0) &&          // generated in hardware
      verifiedBoot(hardware.get(704)) &&
      isWafraApplication(software.get(709), signerSet(signers));
  } catch {
    return false;
  }
}

function parseCertificate(encoded: string): Certificate {
  if (encoded.length > 8_000) throw new Error('Invalid certificate size');
  const der = strictDer(decodeBase64(encoded));
  if (!(der instanceof Sequence)) throw new Error('Invalid certificate');
  const certificate = new Certificate({ schema: der });
  const oids = certificate.extensions?.map((extension) => extension.extnID) ?? [];
  if (new Set(oids).size !== oids.length) throw new Error('Duplicate certificate extension');
  return certificate;
}

function extensionOf(certificate: Certificate, oid: string) {
  return certificate.extensions?.find((extension) => extension.extnID === oid);
}

function keyUsageAllowsSigning(certificate: Certificate): boolean {
  const usage = extensionOf(certificate, KEY_USAGE_OID)?.parsedValue;
  return usage instanceof BitString && (usage.valueBlock.valueHexView[0] & 0x80) !== 0;
}

function certSerial(certificate: Certificate): string {
  return hex(certificate.serialNumber.valueBlock.valueHexView).replace(/^0+(?=[0-9a-f])/u, '');
}

let trustedRoots: Certificate[] | undefined;

export async function verifyKeyAttestation(
  env: AttestationEnv,
  certificates: string[],
  challenge: string,
  kid: string,
): Promise<{ spki: string; serials: string[]; validUntil: number } | null> {
  if (!SHA256_BASE64URL.test(kid) || !CHALLENGE.test(challenge) ||
      !signerSet(env.PLAY_INTEGRITY_SIGNERS).size ||
      certificates.length < 2 || certificates.length > MAX_CHAIN_CERTIFICATES) return null;
  try {
    const chain = certificates.map(parseCertificate);
    const keyDescription = extensionOf(chain[0], KEY_DESCRIPTION_OID);
    // The enrolled key must be the only attested key in the returned path.
    // A provisioning-information certificate, if present, must directly sign it.
    if (!keyDescription || chain.slice(1).some((certificate) => extensionOf(certificate, KEY_DESCRIPTION_OID)) ||
        chain.some((certificate, index) => index !== 1 && extensionOf(certificate, PROVISIONING_OID)) ||
        !validKeyDescription(keyDescription.extnValue.getValue(), challenge, env.PLAY_INTEGRITY_SIGNERS ?? '') ||
        !keyUsageAllowsSigning(chain[0])) return null;
    const leafConstraints = extensionOf(chain[0], BASIC_CONSTRAINTS_OID)?.parsedValue;
    if (leafConstraints instanceof BasicConstraints && leafConstraints.cA) return null;
    if (chain[0].extensions?.some((extension) => extension.critical && !extension.parsedValue)) return null;
    for (let i = 1; i < chain.length; i++) {
      const constraints = extensionOf(chain[i], BASIC_CONSTRAINTS_OID)?.parsedValue;
      if (!(constraints instanceof BasicConstraints) || !constraints.cA ||
          (constraints.pathLenConstraint !== undefined &&
            (typeof constraints.pathLenConstraint !== 'number' || constraints.pathLenConstraint < i - 1))) return null;
    }

    const roots = trustedRoots ??= GOOGLE_ROOT_CERTIFICATES.map(parseCertificate);
    const rootLast = GOOGLE_ROOT_CERTIFICATES.includes(base64Url(decodeBase64(certificates[chain.length - 1])));
    const candidates = rootLast ? chain.slice(0, -1) : chain;
    const engine = new CertificateChainValidationEngine({ certs: [...candidates].reverse(), trustedCerts: roots });
    // Workers augments SubtleCrypto with this method in its declarations.
    const webCrypto = Object.assign(new CryptoEngine({ name: 'WebCrypto', crypto }), {
      timingSafeEqual: (a: BufferSource, b: BufferSource) => crypto.subtle.timingSafeEqual(a, b),
    });
    const result = await engine.verify({}, webCrypto);
    const path = result.certificatePath;
    if (!result.result || !path || path.length !== candidates.length + 1 ||
        !candidates.every((certificate, index) => certificate === path[index]) ||
        !roots.includes(path[path.length - 1])) return null;
    if (rootLast && certSerial(chain[chain.length - 1]) !== certSerial(path[path.length - 1])) return null;

    const spki = new Uint8Array(chain[0].subjectPublicKeyInfo.toSchema().toBER(false));
    const expectedKid = base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', spki)));
    if (expectedKid !== kid) return null;
    await crypto.subtle.importKey('spki', spki, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const serials = path.map(certSerial);
    const validUntil = Math.floor(Math.min(...path.map((certificate) => certificate.notAfter.value.getTime())) / 1000);
    return await keySerialsAreValid(serials) ? { spki: base64Url(spki), serials, validUntil } : null;
  } catch {
    return null;
  }
}

/** Android SHA256withECDSA produces DER. Web Crypto takes raw 32-byte r and s. */
function ecdsaRaw(signature: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]{8,100}$/u.test(signature)) return null;
  const der = strictDer(decodeBase64(signature), 2);
  if (!(der instanceof Sequence) || der.valueBlock.value.length !== 2) return null;
  const output = new Uint8Array(64);
  for (const [index, value] of der.valueBlock.value.entries()) {
    if (!(value instanceof Integer) || value.toBigInt() <= 0n) return null;
    const bytes = value.valueBlock.valueHexView;
    const magnitude = bytes[0] === 0 ? bytes.subarray(1) : bytes;
    if (magnitude.length > 32) return null;
    output.set(magnitude, 32 * (index + 1) - magnitude.length);
  }
  return output;
}

export async function verifyKeySignature(spki: string, message: string, signature: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{100,130}$/u.test(spki)) return false;
  try {
    const raw = ecdsaRaw(signature);
    if (!raw) return false;
    const key = await crypto.subtle.importKey('spki', decodeBase64(spki), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, raw, textEncoder.encode(message));
  } catch {
    return false;
  }
}

// Both official Google Hardware Attestation roots, published at
// https://android.googleapis.com/attestation/root (retrieved 2026-11-29).
// Keep the trust anchors pinned rather than trusting an enrollment-supplied root.
const GOOGLE_ROOT_CERTIFICATES = [
  'MIIFHDCCAwSgAwIBAgIJAPHBcqaZ6vUdMA0GCSqGSIb3DQEBCwUAMBsxGTAXBgNVBAUTEGY5MjAwOWU4NTNiNmIwNDUwHhcNMjIwMzIwMTgwNzQ4WhcNNDIwMzE1MTgwNzQ4WjAbMRkwFwYDVQQFExBmOTIwMDllODUzYjZiMDQ1MIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAr7bHgiuxpwHsK7Qui8xUFmOr75gvMsd_dTEDDJdSSxtf6An7xyqpRR90PL2abxM1dEqlXnf2tqw1Ne4Xwl5jlRfdnJLmN0pTy_4lj4_7tv0Sk3iiKkypnEUtR6WfMgH0QZfKHM1-di-y9TFRtv6y__0rb-T-W8a9nsNL_ggjnar86461qO0rOs2cXjp3kOG1FEJ5MVmFmBGtnrKpa73XpXyTqRxB_M0n1n_W9nGqC4FSYa04T6N5RIZGBN2z2MT5IKGbFlbC8UrW0DxW7AYImQQcHtGl_m00QLVWutHQoVJYnFPlXTcHYvASLu-RhhsbDmxMgJJ0mcDpvsC4PjvB-TxywElgS70vE0XmLD-OJtvsBslHZvPBKCOdT0MS-tgSOIfga-z1Z1g7-DVagf7quvmag8jfPioyKvxnK_EgsTUVi2ghzq8wm27ud_mIM7AY2qEORR8Go3TVB4HzWQgpZrt3i5MIlCaY504LzSRiigHCzAPlHws-W0rB5N-er5_2pJKnfBSDiCiFAVtCLOZ7gLiMm0jhO2B6tUXHI_-MRPjy02i59lINMRRev56GKtcd9qO_0kUJWdZTdA2XoS82ixPvZtXQpUpuL12ab-9EaDK8Z4RHJYYfCT3Q5vNAXaiWQ-8PTWm2QgBR_bkwSWc-NpUFgNPN9PvQi8WEg5UmAGMCAwEAAaNjMGEwHQYDVR0OBBYEFDZh4QB8iAUJUYtEbEf_GkzJ6k8SMB8GA1UdIwQYMBaAFDZh4QB8iAUJUYtEbEf_GkzJ6k8SMA8GA1UdEwEB_wQFMAMBAf8wDgYDVR0PAQH_BAQDAgIEMA0GCSqGSIb3DQEBCwUAA4ICAQB8cMqTllHc8U-qCrOlg3H7174lmaCsbo_bJ0C17JEgMLb4kvrqsXZs01U3mB_qABg_1t5Pd5AORHARs1hhqGICW_nKMav574f9rZN4PC2ZlufGXb7sIdJpGiO9ctRhiLuYuly10JccUZGEHpHSYM2GtkgYbZba6lsCPYAAP83cyDV-1aOkTf1RCp_lM0PKvmxYN10RYsK631jrleGdcdkxoSK__mSQbgcWnmAEZrzHoF1_0gso1HZgIn0YLzVhLSA_iXCX4QT2h3J5z3znluKG1nv8NQdxei2DIIhASWfu804CA96cQKTTlaae2fweqXjdN1_v2nqOhngNyz1361mFmr4XmaKH_ItTwOe72NI9ZcwS1lVaCvsIkTDCEXdm9rCNPAY10iTunIHFXRh-7KPzlHGewCq_8TOohBRn0_NNfh7uRslOSZ_xKbN9tMBtw37Z8d2vvnXq_YWdsm1-JLVwn6yYD_yacNJBlwpddla8eaVMjsF6nBnIgQOf9zKSe06nSTqvgwUHosgOECZJZ1EuzbH4yswbt02tKtKEFhx-v-OTge_06V-jGsqTWLsfrOCNLuA8H--z-pUENmpqnnHovaI47gC-TNpkgYGkkBT6B_m_U01BuOBBTzhIlMEZq9qkDWuM2cA5kW5V3FJUcfHnw1IdYIg2Wxg7yHcQZemFQg',
  'MIICIjCCAaigAwIBAgIRAISp0Cl7DrWK5_8OgN52BgUwCgYIKoZIzj0EAwMwUjEcMBoGA1UEAwwTS2V5IEF0dGVzdGF0aW9uIENBMTEQMA4GA1UECwwHQW5kcm9pZDETMBEGA1UECgwKR29vZ2xlIExMQzELMAkGA1UEBhMCVVMwHhcNMjUwNzE3MjIzMjE4WhcNMzUwNzE1MjIzMjE4WjBSMRwwGgYDVQQDDBNLZXkgQXR0ZXN0YXRpb24gQ0ExMRAwDgYDVQQLDAdBbmRyb2lkMRMwEQYDVQQKDApHb29nbGUgTExDMQswCQYDVQQGEwJVUzB2MBAGByqGSM49AgEGBSuBBAAiA2IABCPaI3FO3z5bBQo8cuiEas4HjqCtG_mLFfRT0MsIssPBEEU5Cfbt6sH5yOAxqEi5QagpU1yX4HwnGb7OtBYpDTB57uH5Eczm34A5FNijV3s0_f0UPl7zbJcTx6xwqMIRq6NCMEAwDwYDVR0TAQH_BAUwAwEB_zAOBgNVHQ8BAf8EBAMCAQYwHQYDVR0OBBYEFFIyuyz7RkOb3NaBqQ5lZuA0QepAMAoGCCqGSM49BAMDA2gAMGUCMETfjPO_HwqReR2CS7p0ZWoD_LHs6hDi422opifHEUaYLxwGlT9SLdjkVpz0UUOR5wIxAIoGyxGKRHVTpqpGRFiJtQEOOTp_-s1GcxeYuR2zh_80lQyu9vAFCj6E4AXc-osmRg',
];

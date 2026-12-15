const assert = require('node:assert/strict');
const { generateKeyPairSync, sign, verify, createHash } = require('node:crypto');
const { test } = require('node:test');
const {
  keySerialsAreValid,
  validKeyDescription,
  validPlayVerdict,
  verifyKeyAttestation,
  verifyKeySignature,
  verifyPlayIntegrity,
} = require('../.test-build/attestation.cjs');

const packageName = 'app.wafra.android';
const goodDigest = Buffer.alloc(32, 41);
const allowedDigest = goodDigest.toString('hex');
const requestHash = Buffer.alloc(32, 19).toString('base64url');
const challenge = Buffer.alloc(32, 7).toString('base64url');
const now = 1795968000000;

function googleVerdict(timestamp = now) {
  return { tokenPayloadExternal: {
    requestDetails: { requestPackageName: packageName, requestHash, timestampMillis: String(timestamp) },
    appIntegrity: {
      appRecognitionVerdict: 'PLAY_RECOGNIZED', packageName,
      certificateSha256Digest: [goodDigest.toString('base64url')],
      versionCode: '420',
    },
    accountDetails: { appLicensingVerdict: 'LICENSED' },
    deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_DEVICE_INTEGRITY'] },
  } };
}

test('Play verdict must bind the exact request and recognized, licensed Wafra signer', () => {
  assert.equal(validPlayVerdict(googleVerdict(), requestHash, allowedDigest, now), true);
  assert.equal(validPlayVerdict(googleVerdict(now - 120_001), requestHash, allowedDigest, now), false);
  assert.equal(validPlayVerdict(googleVerdict(now + 15_001), requestHash, allowedDigest, now), false);
  assert.equal(validPlayVerdict(googleVerdict(), 'A'.repeat(43), allowedDigest, now), false);
  assert.equal(validPlayVerdict(googleVerdict(), requestHash, '', now), false);
  for (const [group, key, altered] of [
    ['appIntegrity', 'appRecognitionVerdict', 'UNRECOGNIZED_VERSION'],
    ['appIntegrity', 'packageName', 'app.wafra.fake'],
    ['appIntegrity', 'certificateSha256Digest', ['AA']],
    ['appIntegrity', 'certificateSha256Digest', [allowedDigest, Buffer.alloc(32, 42).toString('base64url')]],
    ['accountDetails', 'appLicensingVerdict', 'UNEVALUATED'],
    ['deviceIntegrity', 'deviceRecognitionVerdict', ['MEETS_VIRTUAL_INTEGRITY']],
    ['requestDetails', 'requestPackageName', 'app.wafra.fake'],
  ]) {
    const verdict = googleVerdict();
    verdict.tokenPayloadExternal[group][key] = altered;
    assert.equal(validPlayVerdict(verdict, requestHash, allowedDigest, now), false, key);
  }
});

test('key attestation validates challenge, hardware enforcement, locked boot, app and signer', async () => {
  const { Boolean: Bool, Constructed, Enumerated, Integer, OctetString, Sequence, Set: AsnSet } = await import('asn1js');
  const octets = (value) => new OctetString({ valueHex: Uint8Array.from(value) });
  const integer = (value) => new Integer({ value });
  const enumerated = (value) => new Enumerated({ value });
  const seq = (...value) => new Sequence({ value });
  const set = (...value) => new AsnSet({ value });
  const tag = (tagNumber, value) => new Constructed({ idBlock: { tagClass: 3, tagNumber }, value: [value] });

  function keyDescription({
    nonce = challenge, attLevel = 1, keyLevel = 1, locked = true, bootState = 0,
    includeDuplicate = false, replacePurposeWith = 2, app = packageName,
    appDigest = goodDigest, uniqueId = Buffer.alloc(0), deviceId = false,
  } = {}) {
    const application = seq(set(seq(octets(Buffer.from(app)), integer(420))), set(octets(appDigest)));
    const softwareTags = [tag(709, octets(new Uint8Array(application.toBER(false))))];
    const hardwareTags = [
      tag(1, set(integer(replacePurposeWith))), tag(2, integer(3)), tag(3, integer(256)),
      tag(5, set(integer(4))), tag(10, integer(1)), tag(702, integer(0)),
      tag(704, seq(octets(Buffer.alloc(32, 12)), new Bool({ value: locked }),
        enumerated(bootState), octets(Buffer.alloc(32, 24)))),
    ];
    if (includeDuplicate) hardwareTags.push(tag(702, integer(0)));
    if (deviceId) hardwareTags.push(tag(714, octets(Buffer.from('synthetic-device-id'))));
    return new Uint8Array(seq(integer(300), enumerated(attLevel), integer(300), enumerated(keyLevel),
      octets(Buffer.from(nonce)), octets(uniqueId), seq(...softwareTags), seq(...hardwareTags)).toBER(false));
  }

  assert.equal(validKeyDescription(keyDescription(), challenge, allowedDigest), true);
  assert.equal(validKeyDescription(keyDescription({ attLevel: 2, keyLevel: 2 }), challenge, allowedDigest), true);
  for (const variant of [
    { attLevel: 0 }, { keyLevel: 0 }, { locked: false }, { bootState: 1 }, { bootState: 2 },
    { nonce: Buffer.alloc(32, 15).toString('base64url') }, { includeDuplicate: true }, { replacePurposeWith: 3 },
    { app: 'app.wafra.fake' }, { appDigest: Buffer.alloc(32, 42) }, { uniqueId: Buffer.alloc(16, 2) },
    { deviceId: true },
  ]) {
    assert.equal(validKeyDescription(keyDescription(variant), challenge, allowedDigest), false, JSON.stringify(variant));
  }
  assert.equal(validKeyDescription(Buffer.concat([keyDescription(), Buffer.from([0, 0])]), challenge, allowedDigest), false);
  assert.equal(await verifyKeyAttestation({ PLAY_INTEGRITY_SIGNERS: allowedDigest }, ['bogus', 'bogus'], challenge, requestHash), null);
});

test('verifies Android DER ECDSA and rejects tampering and trailing bytes', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const spki = publicKey.export({ type: 'spki', format: 'der' }).toString('base64url');
  const message = 'wafra-format-library:v2\ncontribute\nexample';
  const proof = sign('sha256', Buffer.from(message), privateKey);
  assert.equal(await verifyKeySignature(spki, message, proof.toString('base64url')), true);
  assert.equal(await verifyKeySignature(spki, message + 'tampered', proof.toString('base64url')), false);
  assert.equal(await verifyKeySignature(spki, message, Buffer.concat([proof, Buffer.from([0])]).toString('base64url')), false);
  const otherKey = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).publicKey;
  assert.equal(await verifyKeySignature(otherKey.export({ type: 'spki', format: 'der' }).toString('base64url'), message, proof.toString('base64url')), false);
});

test('exchanges a bound service-account assertion with Google and rejects errors', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const email = 'fixture@demo-project.iam.gserviceaccount.com';
  const env = {
    PLAY_INTEGRITY_SERVICE_ACCOUNT: JSON.stringify({
      type: 'service_account', client_email: email, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    }),
    PLAY_INTEGRITY_SIGNERS: allowedDigest,
  };
  const priorFetch = global.fetch;
  const destinations = [];
  let decodeFailed = false;
  global.fetch = async (url, request) => {
    destinations.push(url);
    if (destinations.length === 1) {
      const [header, claims, signature] = request.body.get('assertion').split('.');
      assert.equal(url, 'https://oauth2.googleapis.com/token');
      assert.equal(verify('RSA-SHA256', Buffer.from(`${header}.${claims}`), publicKey, Buffer.from(signature, 'base64url')), true);
      const body = JSON.parse(Buffer.from(claims, 'base64url'));
      assert.equal(body.iss, email);
      assert.equal(body.aud, url);
      assert.equal(body.scope, 'https://www.googleapis.com/auth/playintegrity');
      return Response.json({ token_type: 'Bearer', access_token: 'test-access-token', expires_in: 300 });
    }
    assert.equal(url, `https://playintegrity.googleapis.com/v1/${packageName}:decodeIntegrityToken`);
    assert.equal(request.headers.authorization, 'Bearer test-access-token');
    assert.deepEqual(JSON.parse(request.body), { integrity_token: 'synthetic-integrity-token' });
    if (decodeFailed) return new Response('', { status: 401 });
    return Response.json(googleVerdict(Date.now()));
  };
  try {
    assert.equal(await verifyPlayIntegrity(env, 'synthetic-integrity-token', requestHash), true);
    decodeFailed = true;
    assert.equal(await verifyPlayIntegrity(env, 'synthetic-integrity-token', requestHash), false);
    assert.equal(await verifyPlayIntegrity({}, 'synthetic-integrity-token', requestHash), false);
    assert.equal(destinations.length, 3);
  } finally {
    global.fetch = priorFetch;
  }
});

test('checks official revocation status and rejects unavailable or malformed responses', async () => {
  const priorFetch = global.fetch;
  const serials = ['1', createHash('sha256').update('cert serial').digest('hex').slice(0, 20)];
  try {
    global.fetch = async (url) => {
      assert.equal(url, 'https://android.googleapis.com/attestation/status');
      return Response.json({ entries: { [serials[1]]: { status: 'SUSPENDED' } } });
    };
    assert.equal(await keySerialsAreValid(serials), false);
    assert.equal(await keySerialsAreValid(['1', 'ab']), true);
    assert.equal(await keySerialsAreValid(['1', '00ab']), false);
    global.fetch = async () => Response.json({ unexpected: true });
    assert.equal(await keySerialsAreValid(serials), false);
    global.fetch = async () => new Response('', { status: 503 });
    assert.equal(await keySerialsAreValid(serials), false);
  } finally {
    global.fetch = priorFetch;
  }
});
